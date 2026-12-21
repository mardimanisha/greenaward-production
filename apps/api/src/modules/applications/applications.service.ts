import { BadRequestException, ConflictException, Injectable, Logger } from '@nestjs/common';
import type { SchemeKey } from '@gaf/checklist-schema';
import { AuditLogService } from '../../audit-log/audit-log.service';
import type { Actor } from '../../auth/actor';
import { assertInScheme } from '../../auth/scheme-access';
import { DatabaseService } from '../../database/database.service';
import { MailService } from '../../mail/mail.service';
import { companyRecipients, defaultTo, financeStaff } from '../../mail/recipients';
import { applicationDecision, applicationFeeInvoice, nextStepAfterAccept } from '../../mail/templates';
import type { Prisma } from '../../generated/prisma/client';
import { InvoicesService } from '../invoices/invoices.service';
import type { DecideDto } from './applications.dto';
import { isShipWaste, stageAfterReview } from './programmes';

const INCLUDE = {
  company: { select: { id: true, name: true, country: true, email: true } },
  vessel: { select: { id: true, name: true, ref: true, flag: true, shipType: { select: { code: true, name: true } } } },
  steps: { orderBy: { step: 'asc' } },
  documents: { select: { id: true, name: true, size: true, createdAt: true, storageKey: true } },
} satisfies Prisma.ApplicationInclude;

type Row = Prisma.ApplicationGetPayload<{ include: typeof INCLUDE }>;

const ymd = (d: Date) => d.toISOString().slice(0, 10);

/** Where each decision leads. Only these moves are allowed; anything else is a 409. */
const FROM: Record<string, string[]> = {
  review: ['Submitted', 'ActionNeeded'],
  accept: ['InProgress'],
  ask: ['Submitted', 'InProgress'],
  decline: ['Submitted', 'InProgress', 'ActionNeeded'],
};

/** Staff side of the applications that clients send through the portal and the public website. */
@Injectable()
export class ApplicationsService {
  constructor(private readonly database: DatabaseService, private readonly log: AuditLogService, private readonly mail: MailService, private readonly invoices: InvoicesService) {}
  private readonly logger = new Logger('Applications');
  private get db() { return this.database.db; }

  private view(a: Row, history: { date: string; by: string; status: string; note?: string }[]) {
    return {
      id: a.id, ref: a.ref, programme: a.programme, status: a.status, stage: a.stage, officeNeeded: a.officeNeeded,
      received: ymd(a.submittedAt), contact: a.contactName, note: a.note,
      company: a.company, vessel: { id: a.vessel.id, name: a.vessel.name, ref: a.vessel.ref, flag: a.vessel.flag, type: a.vessel.shipType.code },
      form: a.form,
      steps: a.steps.map((s) => ({ step: s.step, date: ymd(s.doneOn), note: s.note })),
      files: a.documents.map((d) => ({ id: d.id, name: d.name, size: d.size, added: ymd(d.createdAt), uploaded: !!d.storageKey })),
      history,
    };
  }

  /** Received, then every decision staff took, read back from the audit log. */
  private async histories(rows: Row[]) {
    const ids = rows.map((r) => r.id);
    const events = ids.length
      ? await this.db.auditLog.findMany({ where: { entity: 'application', entityId: { in: ids }, action: 'application.decide' }, orderBy: { id: 'asc' } })
      : [];
    const users = [...new Set(events.map((e) => e.actorUserId).filter((x): x is string => !!x))];
    const staff = users.length ? await this.db.staff.findMany({ where: { userId: { in: users } }, select: { userId: true, name: true } }) : [];
    const names = new Map(staff.map((s) => [s.userId, s.name]));
    return new Map(rows.map((r) => [r.id, [
      { date: ymd(r.submittedAt), by: r.contactName ?? r.company.name, status: 'Submitted' },
      ...events.filter((e) => e.entityId === r.id).map((e) => {
        const after = (e.after ?? {}) as { status?: string; note?: string; label?: string };
        return { date: ymd(e.at), by: (e.actorUserId && names.get(e.actorUserId)) || 'Green Award', status: after.label ?? after.status ?? '', ...(after.note ? { note: after.note } : {}) };
      }),
    ]]));
  }

  async list(scheme: SchemeKey) {
    const rows = await this.db.application.findMany({ where: { scheme }, include: INCLUDE, orderBy: { submittedAt: 'desc' } });
    const h = await this.histories(rows);
    return rows.map((r) => this.view(r, h.get(r.id)!));
  }

  /**
   * Seagoing certification: an accepted application is charged for straight away. Finance is emailed. The decision stands when
   * this fails; the fee then waits under "To raise" on the Invoices page, as it does for older applications.
   */
  private async chargeApplicationFee(actor: Actor, row: Row) {
    if (row.scheme !== 'sea' || isShipWaste(row.programme)) return null;
    try {
      const i = await this.invoices.raise(actor, 'sea', { applicationId: row.id });
      const told = await this.mail.send(applicationFeeInvoice({
        to: (await financeStaff(this.db, 'sea')).map((s) => s.email), number: i.number, company: row.company.name, ship: row.vessel.name, imo: row.vessel.ref, ref: row.ref,
        amount: new Intl.NumberFormat('en-GB', { style: 'currency', currency: i.currency }).format(i.amount), due: i.due!, by: actor.name, url: `${this.mail.consoleUrl}/sea/invoices/?tab=Raised`,
      }));
      return { number: i.number, financeNotified: told.length > 0 };
    } catch (e) {
      this.logger.error(`No application fee invoice for ${row.ref}: ${e instanceof Error ? e.message : String(e)}`);
      return null;
    }
  }

  async decide(actor: Actor, id: string, dto: DecideDto) {
    const found = assertInScheme(actor, await this.db.application.findUnique({ where: { id }, include: INCLUDE }));
    const note = dto.note?.trim() || undefined;
    if ((dto.decision === 'ask' || dto.decision === 'decline') && !note) {
      throw new BadRequestException(dto.decision === 'ask' ? 'Say what information is needed.' : 'Give the reason for declining.');
    }
    // Once accepted (stage past the first review) the application moves on through audits, not through this inbox.
    const reviewed = found.status === 'InProgress' && found.stage > 1;
    if (!FROM[dto.decision]!.includes(found.status) || reviewed) throw new ConflictException(`An application that is ${found.status} cannot take this decision.`);
    const next = stageAfterReview(found.scheme, found.programme, found.officeNeeded);
    const today = new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00Z`);

    const data: Prisma.ApplicationUpdateInput = {};
    let label: string;
    if (dto.decision === 'review') { data.status = 'InProgress'; data.note = null; label = found.status === 'ActionNeeded' ? 'Information received' : 'Under review'; }
    else if (dto.decision === 'accept') { data.status = 'InProgress'; data.stage = next; data.note = null; label = 'Accepted'; }
    else if (dto.decision === 'ask') { data.status = 'ActionNeeded'; data.note = note; label = 'More information needed'; }
    else { data.status = 'Declined'; data.note = note; label = 'Rejected'; }

    return this.db.$transaction(async (tx) => {
      if (dto.decision === 'accept') {
        await tx.applicationStep.upsert({
          where: { applicationId_step: { applicationId: id, step: 1 } },
          create: { applicationId: id, step: 1, doneOn: today, doneBy: actor.userId },
          update: {},
        });
      }
      await tx.application.update({ where: { id }, data });
      // An accepted Ship Waste module application goes on to its onboard verification, on the Ship waste module page.
      if (dto.decision === 'accept' && isShipWaste(found.programme)) {
        const open = await tx.shipWasteVerification.findFirst({ where: { imo: found.vessel.ref, issuedOn: null, closedOn: null } });
        if (open) await tx.shipWasteVerification.update({ where: { id: open.id }, data: { applicationId: id } });
        else {
          await tx.shipWasteVerification.create({
            data: {
              imo: found.vessel.ref, name: found.vessel.name, shipType: found.vessel.shipType.code, companyName: found.company.name, companyId: found.company.id,
              vesselId: found.vessel.id, applicationId: id, startedOn: today, met: [],
            },
          });
        }
      }
      await this.log.record(actor, {
        action: 'application.decide', entity: 'application', entityId: id, scheme: found.scheme,
        before: { status: found.status, stage: found.stage }, after: { status: data.status as string, label, ...(note ? { note } : {}) },
      }, tx);
      const row = await tx.application.findUniqueOrThrow({ where: { id }, include: INCLUDE });
      return row;
    }).then(async (row) => {
      // Tell the client's main contact (not for 'review', which is internal). The answer says who was emailed.
      let emailedTo: string[] = [];
      if (dto.decision !== 'review') {
        const contact = await this.db.clientContact.findFirst({ where: { companyId: row.companyId, main: true } });
        const to = defaultTo(await companyRecipients(this.db, row.companyId));
        emailedTo = await this.mail.send(applicationDecision({
          to, scheme: row.scheme, name: contact?.name ?? row.company.name, ref: row.ref, ship: row.vessel?.name, decision: dto.decision, note,
          next: nextStepAfterAccept(row.scheme, row.programme, row.officeNeeded),
        }));
      }
      const feeInvoice = dto.decision === 'accept' ? await this.chargeApplicationFee(actor, row) : null;
      return { ...this.view(row, (await this.histories([row])).get(id)!), emailedTo, feeInvoice };
    });
  }
}
