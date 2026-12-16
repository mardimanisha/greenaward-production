import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { SchemeKey } from '@gaf/checklist-schema';
import { AuditLogService } from '../../audit-log/audit-log.service';
import type { Actor } from '../../auth/actor';
import { assertInScheme } from '../../auth/scheme-access';
import { DatabaseService } from '../../database/database.service';
import { MailService } from '../../mail/mail.service';
import { companyRecipients, defaultTo } from '../../mail/recipients';
import { invoiceReminder } from '../../mail/templates';
import type { Prisma } from '../../generated/prisma/client';
import { SHIP_WASTE } from '../applications/programmes';
import type { RaiseInvoiceDto } from './invoices.dto';
import { CertificatesService } from '../certificates/certificates.service';

const INCLUDE = {
  company: { select: { id: true, name: true } },
  vessel: { select: { id: true, name: true } },
} satisfies Prisma.InvoiceInclude;
type Row = Prisma.InvoiceGetPayload<{ include: typeof INCLUDE }>;

const ymd = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);
const todayUtc = () => new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00Z`);
const num = (d: Prisma.Decimal | number) => Number(d);

/** Fees in euros. Seagoing: Green Award's fee schedule; inland: the inland invoice templates (by vessel type). */
export const SEA_FEES = { application: 1250, office: 3400, survey: 1850 } as const;
export const inlandFee = (type: string) => (type === 'cruise' || type === 'terminal' ? 1925 : type === 'push' ? 620 : type === 'sand' || type === 'dry' ? 885 : 745);
/** 21 % Dutch VAT for Dutch-flagged ships only ("Buiten NL" invoices carry none). */
export const vatFor = (flag: string | null, net: number) => (flag === 'NL' || flag === 'Netherlands' ? Math.round(net * 21) / 100 : 0);

interface Waiting { key: string; auditId: string | null; applicationId: string | null; company: { id: string; name: string }; vessel: { id: string; name: string } | null; what: string; date: string; net: number; vat: number }

/** Invoices: what is waiting to be raised, raised, sent to finance in a batch, and paid. */
@Injectable()
export class InvoicesService {
  constructor(private readonly database: DatabaseService, private readonly log: AuditLogService, private readonly mail: MailService, private readonly certificates: CertificatesService) {}
  private get db() { return this.database.db; }

  private view(i: Row) {
    return {
      id: i.id, scheme: i.scheme, number: i.number, company: i.company, vessel: i.vessel, description: i.description, date: ymd(i.issuedOn), due: ymd(i.dueOn),
      net: num(i.net), vat: num(i.vat), amount: num(i.amount), currency: i.currency,
      status: i.status === 'Paid' ? 'Paid' as const : i.exportedOn ? 'Exported to finance' as const : 'Raised' as const,
      exportedOn: ymd(i.exportedOn), paidOn: ymd(i.paidOn), remindedOn: ymd(i.remindedAt),
    };
  }

  /** Approved audits and accepted applications that have no invoice yet, with the fee the schedule gives. The schedule has no Ship Waste module fee, so those applications are left out. */
  private async waiting(scheme: SchemeKey): Promise<Waiting[]> {
    const [audits, apps, invoiced] = await Promise.all([
      this.db.audit.findMany({
        where: { scheme, status: 'Approved' }, orderBy: { approvedAt: 'asc' },
        include: { auditType: { select: { name: true, scope: true } }, vessel: { select: { id: true, name: true, flag: true, shipType: { select: { code: true } }, company: { select: { id: true, name: true } } } } },
      }),
      scheme === 'sea'
        ? this.db.application.findMany({ where: { scheme, programme: { not: SHIP_WASTE }, OR: [{ status: 'Certified' }, { status: 'InProgress', stage: { gt: 1 } }] }, include: { company: { select: { id: true, name: true } }, vessel: { select: { id: true, name: true } } } })
        : Promise.resolve([]),
      this.db.invoice.findMany({ where: { scheme, status: { not: 'Cancelled' } }, select: { auditId: true, applicationId: true } }),
    ]);
    const doneAudit = new Set(invoiced.map((i) => i.auditId).filter(Boolean));
    const doneApp = new Set(invoiced.filter((i) => !i.auditId).map((i) => i.applicationId).filter(Boolean));
    const out: Waiting[] = [];
    for (const a of audits) {
      if (doneAudit.has(a.id)) continue;
      const office = a.auditType.scope === 'office';
      const net = scheme === 'inland' ? inlandFee(a.vessel.shipType.code) : office ? SEA_FEES.office : SEA_FEES.survey;
      if (net <= 0) continue;
      out.push({
        key: `audit-${a.id}`, auditId: a.id, applicationId: a.applicationId, company: a.vessel.company, vessel: { id: a.vessel.id, name: a.vessel.name },
        what: `${a.ref} · ${scheme === 'inland' ? 'inspection fee' : office ? 'office audit fee' : 'survey fee'}`,
        date: ymd(a.approvedAt ?? a.plannedDate)!, net, vat: vatFor(a.vessel.flag, net),
      });
    }
    for (const p of apps) {
      if (doneApp.has(p.id)) continue;
      out.push({ key: `app-${p.id}`, auditId: null, applicationId: p.id, company: p.company, vessel: p.vessel, what: `${p.ref} · application fee`, date: ymd(p.submittedAt)!, net: SEA_FEES.application, vat: 0 });
    }
    return out;
  }

  async list(scheme: SchemeKey) {
    const [rows, toRaise] = await Promise.all([
      this.db.invoice.findMany({ where: { scheme, status: { not: 'Cancelled' } }, include: INCLUDE, orderBy: [{ issuedOn: 'desc' }, { number: 'desc' }] }),
      this.waiting(scheme),
    ]);
    return { invoices: rows.map((r) => this.view(r)), toRaise };
  }

  /** GA-2026-0812: one more than the highest number so far this year, across both workspaces. */
  private async nextNumber(tx: Prisma.TransactionClient, year: number) {
    const prefix = `GA-${year}-`;
    const rows = await tx.invoice.findMany({ where: { number: { startsWith: prefix } }, select: { number: true } });
    const max = rows.reduce((m, r) => Math.max(m, Number(r.number.slice(prefix.length)) || 0), 0);
    return `${prefix}${String(max + 1).padStart(4, '0')}`;
  }

  async raise(actor: Actor, scheme: SchemeKey, dto: RaiseInvoiceDto) {
    if (!!dto.auditId === !!dto.applicationId) throw new BadRequestException('Give either an auditId or an applicationId.');
    const item = (await this.waiting(scheme)).find((w) => (dto.auditId ? w.auditId === dto.auditId : w.applicationId === dto.applicationId && !w.auditId));
    if (!item) {
      // Not waiting: either it does not exist here, or it has been invoiced already.
      const exists = dto.auditId
        ? await this.db.audit.findFirst({ where: { id: dto.auditId, scheme }, select: { id: true } })
        : await this.db.application.findFirst({ where: { id: dto.applicationId, scheme }, select: { id: true } });
      if (!exists) throw new NotFoundException();
      throw new ConflictException('Nothing to invoice: it has been invoiced already, or it is not ready.');
    }
    const issued = todayUtc();
    return this.db.$transaction(async (tx) => {
      const number = await this.nextNumber(tx, issued.getUTCFullYear());
      const i = await tx.invoice.create({
        data: {
          scheme, number, companyId: item.company.id, vesselId: item.vessel?.id ?? null, applicationId: item.applicationId, auditId: item.auditId,
          issuedOn: issued, dueOn: new Date(issued.getTime() + 30 * 864e5), description: item.what, net: item.net, vat: item.vat, amount: item.net + item.vat,
        },
        include: INCLUDE,
      });
      await this.log.record(actor, { action: 'invoice.raise', entity: 'invoice', entityId: i.id, scheme, after: { number, company: item.company.name, what: item.what, net: item.net, vat: item.vat } }, tx);
      return this.view(i);
    });
  }

  /** Sends every raised invoice that has not gone yet to finance as one batch; the console builds the CSV from the answer. */
  async exportBatch(actor: Actor, scheme: SchemeKey) {
    const batch = await this.db.invoice.findMany({ where: { scheme, status: 'Open', exportedOn: null }, include: INCLUDE, orderBy: { number: 'asc' } });
    if (!batch.length) throw new ConflictException('There are no raised invoices to export.');
    const on = todayUtc();
    return this.db.$transaction(async (tx) => {
      await tx.invoice.updateMany({ where: { id: { in: batch.map((b) => b.id) } }, data: { exportedOn: on } });
      await this.log.record(actor, { action: 'invoice.export', entity: 'invoice', entityId: `${scheme}:${ymd(on)}`, scheme, after: { numbers: batch.map((b) => b.number) } }, tx);
      return { exportedOn: ymd(on), invoices: batch.map((b) => this.view({ ...b, exportedOn: on })) };
    });
  }

  private async mutate(actor: Actor, id: string, action: string, check: (i: Row) => void, data: Prisma.InvoiceUpdateInput) {
    const before = assertInScheme(actor, await this.db.invoice.findUnique({ where: { id }, include: INCLUDE }));
    check(before);
    return this.db.$transaction(async (tx) => {
      const i = await tx.invoice.update({ where: { id }, data, include: INCLUDE });
      await this.log.record(actor, { action, entity: 'invoice', entityId: id, scheme: before.scheme, before: { status: this.view(before).status }, after: { status: this.view(i).status, number: i.number } }, tx);
      return this.view(i);
    });
  }

  pay(actor: Actor, id: string) {
    return this.mutate(actor, id, 'invoice.pay', (i) => {
      if (i.status === 'Paid') throw new ConflictException(`${i.number} is paid already.`);
      if (i.status === 'Cancelled') throw new ConflictException(`${i.number} is cancelled.`);
      if (!i.exportedOn) throw new ConflictException('Export the invoice to finance before marking it paid.');
    }, { status: 'Paid', paidOn: todayUtc() }).then(async (v) => {
      // Once the invoice is paid and the information is complete, the certificate is generated automatically.
      const certificate = v.vessel ? await this.certificates.autoIssue(actor, v.vessel.id) : null;
      return { ...v, certificate: certificate?.number ?? null };
    });
  }

  /** Emails a payment reminder to the client's invoice address (or main contact) and records it. */
  remind(actor: Actor, id: string) {
    return this.mutate(actor, id, 'invoice.remind', (i) => {
      if (i.status !== 'Open') throw new ConflictException(`${i.number} is not open.`);
      if (i.exportedOn) throw new ConflictException('This invoice is with finance; they follow up on payment.');
    }, { remindedAt: new Date() }).then(async (v) => {
      const overdue = Math.floor((Date.now() - Date.parse(`${v.due}T00:00:00Z`)) / 86_400_000);
      const emailedTo = await this.mail.send(invoiceReminder({
        to: defaultTo(await companyRecipients(this.db, v.company.id, { invoice: true })), scheme: v.scheme, number: v.number, company: v.company.name, description: v.description,
        amount: new Intl.NumberFormat('en-GB', { style: 'currency', currency: v.currency }).format(v.amount), issued: v.date!, due: v.due!, overdueDays: Math.max(0, overdue),
      }));
      return { ...v, emailedTo };
    });
  }
}
