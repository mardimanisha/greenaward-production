import { BadRequestException, ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { can } from '@gaf/access';
import { INLAND_LEVELS, levelText, PLATINUM_LABELS, wasteExpiry, type SchemeKey } from '@gaf/checklist-schema';
import { AuditLogService } from '../../audit-log/audit-log.service';
import type { Actor } from '../../auth/actor';
import { assertInScheme } from '../../auth/scheme-access';
import { DatabaseService } from '../../database/database.service';
import { MailService } from '../../mail/mail.service';
import { companyRecipients, defaultTo, financeStaff, nameFor, vesselRecipients } from '../../mail/recipients';
import { certificateExtended, certificateSent, certificateWithdrawn } from '../../mail/templates';
import type { Prisma } from '../../generated/prisma/client';
import { logoFiles } from './brand-files';
import { certificatePdfName, renderCertificatePdf } from './certificate-pdf';
import type { ExtendDto, IssueCertificateDto, LabelsDto, RevokeDto } from './certificates.dto';

const INCLUDE = {
  company: { select: { id: true, name: true } },
  vessel: { select: { id: true, name: true, ref: true, owner: true } },
  events: { orderBy: [{ happenedOn: 'asc' }, { createdAt: 'asc' }], include: { invoices: { where: { status: { not: 'Cancelled' } }, select: { number: true } } } },
} satisfies Prisma.CertificateInclude;
type Row = Prisma.CertificateGetPayload<{ include: typeof INCLUDE }>;

const ymd = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);
const day = (s: string) => new Date(`${s}T00:00:00Z`);
const todayUtc = () => day(new Date().toISOString().slice(0, 10));
const addYears = (d: Date, n: number) => { const x = new Date(d); x.setUTCFullYear(x.getUTCFullYear() + n); return x; };
/** Until when a certificate is valid. Inland: the same day three years later (29 February becomes 28 February). Seagoing: three years less a day. */
export const validUntil = (scheme: SchemeKey, issued: Date) => (scheme === 'inland' ? day(wasteExpiry(ymd(issued)!)) : new Date(addYears(issued, 3).getTime() - 864e5));
/** What is valid until: the extended date when there is one. */
const endOf = (c: { expiresOn: Date; extendedTo: Date | null }) => c.extendedTo && c.extendedTo > c.expiresOn ? c.extendedTo : c.expiresOn;
const isLive = (c: { expiresOn: Date; extendedTo: Date | null; withdrawnAt: Date | null }) => !c.withdrawnAt && endOf(c) >= todayUtc();

/** Certificates, their versions and changes, and the monthly amendment list for the incentive providers. */
@Injectable()
export class CertificatesService {
  constructor(private readonly database: DatabaseService, private readonly log: AuditLogService, private readonly mail: MailService) {}
  private get db() { return this.database.db; }

  /** `billing`: include what Finance did with each extension; only for people who may see invoices. */
  private view(c: Row, billing = true) {
    return {
      id: c.id, scheme: c.scheme, number: c.number, scope: c.scope, company: c.company, vessel: c.vessel, auditId: c.auditId,
      level: c.level, platinum: c.platinum, ghgLabel: c.ghgLabel, intermediate: c.intermediate, version: c.version,
      issued: ymd(c.issuedOn), expires: ymd(c.expiresOn), extendedTo: ymd(c.extendedTo), nextSurvey: ymd(c.nextSurveyOn),
      revoked: ymd(c.withdrawnAt), revokedNote: c.withdrawnNote, reviewedOn: ymd(c.reviewedOn), sentOn: ymd(c.sentOn),
      events: c.events.map((e) => ({
        id: e.id, kind: e.kind, date: ymd(e.happenedOn), from: ymd(e.fromOn), to: ymd(e.toOn), note: e.note, decidedOn: ymd(e.decidedOn),
        ...(billing && e.kind === 'Extension' ? { billing: { status: e.billing ?? 'To check', on: ymd(e.billedOn), note: e.billingNote, invoice: e.invoices[0]?.number ?? null } } : {}),
      })),
    };
  }

  async list(scheme: SchemeKey, billing: boolean) {
    const [rows, sent] = await Promise.all([
      this.db.certificate.findMany({ where: { scheme }, include: INCLUDE, orderBy: { issuedOn: 'desc' } }),
      this.db.amendmentDispatch.findMany({ where: { scheme } }),
    ]);
    return { certificates: rows.map((r) => this.view(r, billing)), amendmentsSent: Object.fromEntries(sent.map((s) => [s.month, ymd(s.sentOn)])) };
  }

  private async load(actor: Actor, id: string) {
    return assertInScheme(actor, await this.db.certificate.findUnique({ where: { id }, include: INCLUDE }));
  }

  /** GA-S-2026-0012: workspace letter (O for office), year, one more than the highest number so far that year. */
  private async nextNumber(tx: Prisma.TransactionClient, scheme: SchemeKey, scope: 'ship' | 'office', year: number) {
    const prefix = `GA-${scope === 'office' ? 'O' : scheme === 'sea' ? 'S' : 'I'}-${year}-`;
    const numbers = await tx.certificate.findMany({ where: { number: { startsWith: prefix } }, select: { number: true } });
    const max = numbers.reduce((m, r) => Math.max(m, Number(r.number.slice(prefix.length)) || 0), 0);
    return `${prefix}${String(max + 1).padStart(4, '0')}`;
  }

  async issue(actor: Actor, scheme: SchemeKey, dto: IssueCertificateDto) {
    const issuedOn = dto.issuedOn ? day(dto.issuedOn) : todayUtc();
    const office = dto.scope === 'office';
    let companyId: string, vesselId: string | null = null, auditId: string | null = null, applicationId: string | null = null;

    if (office) {
      if (!dto.companyId) throw new BadRequestException('An office certificate needs a companyId.');
      if (!(await this.db.company.findFirst({ where: { id: dto.companyId, scheme } }))) throw new BadRequestException('That company is not in this workspace.');
      companyId = dto.companyId;
    } else {
      if (!dto.vesselId || !dto.auditId) throw new BadRequestException('A ship certificate needs a vesselId and the approved auditId it is issued on.');
      const vessel = await this.db.vessel.findFirst({ where: { id: dto.vesselId, scheme } });
      if (!vessel) throw new BadRequestException('That ship is not in this workspace.');
      const audit = await this.db.audit.findFirst({ where: { id: dto.auditId, vesselId: vessel.id } });
      if (!audit) throw new BadRequestException('That audit is not an audit of this ship.');
      if (audit.status !== 'Approved') throw new ConflictException('Certificates are issued on an approved audit.');
      companyId = vessel.companyId; vesselId = vessel.id; auditId = audit.id; applicationId = audit.applicationId;
    }
    if (dto.auditId && office) auditId = dto.auditId;

    const level = office ? 'Office certificate' : scheme === 'sea' ? 'Green Award' : dto.level;
    if (!office && scheme === 'inland' && !(INLAND_LEVELS as readonly string[]).includes(level ?? '')) throw new BadRequestException(`level must be one of: ${INLAND_LEVELS.join(', ')}`);

    // A renewed ship keeps the GHG label it was last given (the yearly GHG record).
    const ghg = scheme === 'sea' && vesselId && dto.ghgLabel === undefined ? await this.db.ghgRecord.findFirst({ where: { vesselId, assessedOn: { not: null } }, orderBy: { year: 'desc' }, select: { label: true } }) : null;
    const existing = await this.db.certificate.findMany({ where: { scheme, ...(office ? { companyId, scope: 'office' as const } : { vesselId }) } });
    const live = existing.find(isLive);
    if (live) throw new ConflictException(`${live.number} is still valid. Withdraw it before issuing another.`);

    return this.db.$transaction(async (tx) => {
      const number = await this.nextNumber(tx, scheme, dto.scope, issuedOn.getUTCFullYear());
      const c = await tx.certificate.create({
        data: {
          scheme, number, scope: office ? 'office' : 'ship', companyId, vesselId, auditId, applicationId, level,
          issuedOn, expiresOn: validUntil(scheme, issuedOn), nextSurveyOn: !office && scheme === 'sea' ? addYears(issuedOn, 1) : null,
          platinum: scheme === 'inland' && !office ? PLATINUM_LABELS.filter((p) => dto.platinum?.includes(p)) : [],
          ghgLabel: scheme === 'sea' && !office ? dto.ghgLabel ?? ghg?.label : undefined, intermediate: scheme === 'sea' && !office ? !!dto.intermediate : false,
          events: { create: { kind: 'Issued', happenedOn: issuedOn, userId: actor.userId } },
        },
        include: INCLUDE,
      });
      // The application it came from is finished once its ship certificate is issued.
      if (applicationId && !office) {
        const done = await tx.application.updateMany({ where: { id: applicationId, status: { in: ['Submitted', 'InProgress', 'ActionNeeded'] } }, data: { status: 'Certified', stage: scheme === 'sea' ? 7 : 5 } });
        // The last step of the tracker: certificates issued (Seagoing step 6, Inland step 4).
        const step = scheme === 'sea' ? 6 : 4;
        if (done.count) await tx.applicationStep.upsert({ where: { applicationId_step: { applicationId, step } }, create: { applicationId, step, doneOn: issuedOn, doneBy: actor.userId, note: number }, update: {} });
      }
      await this.log.record(actor, { action: 'certificate.issue', entity: 'certificate', entityId: c.id, scheme, after: { number, scope: dto.scope, level: level ?? null, vesselId, companyId } }, tx);
      return this.view(c);
    });
  }

  /**
   * Certificates are generated, not issued by hand: once a ship's audit is approved and every invoice for that audit is paid,
   * the certificate is created. Seagoing certificates have all the information then; an inland certificate also needs its
   * level, so it waits until the level is recorded (see `issue`). Returns the new certificate, or null when it is not time yet.
   */
  async autoIssue(actor: Actor, vesselId: string) {
    const vessel = await this.db.vessel.findUnique({ where: { id: vesselId }, select: { id: true, scheme: true, companyId: true } });
    if (!vessel || vessel.scheme !== 'sea') return null;
    const audit = await this.db.audit.findFirst({ where: { vesselId, status: 'Approved' }, orderBy: [{ approvedAt: 'desc' }, { plannedDate: 'desc' }], select: { id: true, auditType: { select: { scope: true } } } });
    if (!audit) return null;
    const invoices = await this.db.invoice.findMany({ where: { auditId: audit.id, status: { not: 'Cancelled' } }, select: { status: true } });
    if (!invoices.length || invoices.some((i) => i.status !== 'Paid')) return null;
    // An approved office audit gives the company its office certificate; a ship survey gives the ship its certificate.
    const office = audit.auditType.scope === 'office';
    const existing = await this.db.certificate.findMany({ where: { scheme: 'sea', ...(office ? { companyId: vessel.companyId, scope: 'office' as const } : { vesselId }) } });
    if (existing.some(isLive)) return null;
    try { return await this.issue(actor, 'sea', office ? { scope: 'office', companyId: vessel.companyId, auditId: audit.id } : { scope: 'ship', vesselId, auditId: audit.id }); }
    catch { return null; } // never fail the payment because the certificate could not be generated
  }

  /** Runs a change on a certificate, with its event and audit log entry in one transaction. */
  private async change(actor: Actor, id: string, action: string, apply: (c: Row) => { data: Prisma.CertificateUpdateInput; event?: Prisma.CertificateEventCreateWithoutCertificateInput; log?: Record<string, string> }) {
    const before = await this.load(actor, id);
    const { data, event, log } = apply(before);
    return this.db.$transaction(async (tx) => {
      // Only the version that was checked: two people changing it at once cannot both go through.
      const { count } = await tx.certificate.updateMany({ where: { id, version: before.version }, data: { updatedAt: new Date() } });
      if (!count) throw new ConflictException(`${before.number} was just changed by someone else. Reload and try again.`);
      const c = await tx.certificate.update({ where: { id }, data: { ...data, ...(event ? { events: { create: { ...event, userId: actor.userId } } } : {}) }, include: INCLUDE });
      await this.log.record(actor, { action, entity: 'certificate', entityId: id, scheme: before.scheme, before: { version: before.version, expires: ymd(before.expiresOn), extendedTo: ymd(before.extendedTo) }, after: { version: c.version, expires: ymd(c.expiresOn), extendedTo: ymd(c.extendedTo), ...(event?.note ? { note: event.note } : {}), ...log } }, tx);
      return this.view(c);
    });
  }

  private open(c: Row) {
    if (c.withdrawnAt) throw new ConflictException(`${c.number} has been withdrawn.`);
    return c;
  }

  /**
   * Changes the level or Platinum label of an Inland ship, or the GHG label of a Seagoing ship. Level and Platinum label are
   * printed on the certificate, so changing them makes a new version that has to be reviewed and sent again. The GHG label is not.
   */
  labels(actor: Actor, id: string, dto: LabelsDto) {
    // Research (certificates.ghg without certificates.issue) may only give or change the GHG label.
    if (!can(actor, 'certificates.issue') && (dto.level !== undefined || dto.platinum !== undefined)) throw new ForbiddenException('Your role may only change the GHG label.');
    return this.change(actor, id, 'certificate.labels', (c) => {
      this.open(c);
      const inland = c.scheme === 'inland' && c.scope === 'ship', sea = c.scheme === 'sea' && c.scope === 'ship';
      if (!inland && (dto.level !== undefined || dto.platinum !== undefined)) throw new BadRequestException('Only an Inland ship certificate has a level and a Platinum label.');
      if (!sea && dto.ghgLabel !== undefined) throw new BadRequestException('Only a Seagoing ship certificate has a GHG label.');
      const level = dto.level ?? c.level, platinum = dto.platinum ? PLATINUM_LABELS.filter((p) => dto.platinum!.includes(p)) : c.platinum;
      const ghgLabel = dto.ghgLabel === undefined ? c.ghgLabel : dto.ghgLabel;
      const from = levelText(c.level, c.platinum), to = levelText(level, platinum);
      if (from === to && ghgLabel === c.ghgLabel) throw new BadRequestException('Nothing was changed.');
      if (from === to) return { data: { ghgLabel }, log: { ghgLabel: `${c.ghgLabel ?? 'none'} → ${ghgLabel ?? 'none'}` } };
      return {
        data: { level, platinum, version: { increment: 1 }, reviewedOn: null, sentOn: null },
        event: { kind: 'Level change', happenedOn: todayUtc(), note: `${from || 'No level'} → ${to || 'No level'}` },
      };
    });
  }

  /**
   * Gives the certificate a later expiry date. The original expiry date stays on record, the new version has to be reviewed
   * and sent again, and Finance gets an email and finds the extension on the Invoices page until it is invoiced or marked as no charge.
   */
  async extend(actor: Actor, id: string, dto: ExtendDto) {
    const c = this.open(await this.load(actor, id));
    const today = todayUtc(), until = day(dto.until), decidedOn = day(dto.decidedOn), end = endOf(c);
    if (until <= end) throw new BadRequestException(`The new expiry date must be after ${ymd(end)}.`);
    if (until < today) throw new BadRequestException('The new expiry date is in the past.');
    if (until > addYears(c.expiresOn, 1)) throw new BadRequestException(`A certificate can be extended to at most one year after its original expiry date (${ymd(c.expiresOn)}).`);
    // A day's margin: in the Netherlands the next day starts before it does in UTC.
    if (decidedOn.getTime() > today.getTime() + 864e5) throw new BadRequestException('The decision date is in the future.');
    const others = await this.db.certificate.findMany({ where: { scheme: c.scheme, id: { not: c.id }, ...(c.vesselId ? { vesselId: c.vesselId } : { companyId: c.companyId, scope: 'office' as const }) } });
    const newer = others.find((x) => isLive(x) && x.issuedOn >= c.issuedOn);
    if (newer) throw new ConflictException(`${newer.number} has replaced this certificate, so it cannot be extended.`);

    const note = dto.note.trim();
    const v = await this.change(actor, id, 'certificate.extend', (x) => {
      if (this.open(x).version !== c.version) throw new ConflictException(`${x.number} was just changed by someone else. Reload and try again.`);
      return { data: { extendedTo: until, version: { increment: 1 }, reviewedOn: null, sentOn: null }, event: { kind: 'Extension', happenedOn: today, fromOn: end, toOn: until, decidedOn, note } };
    });
    const emailedTo = await this.mail.send(certificateExtended({
      to: (await financeStaff(this.db, v.scheme)).map((s) => s.email), workspace: v.scheme, number: v.number, holder: v.vessel?.name ?? null, company: v.company.name,
      original: v.expires!, from: ymd(end)!, until: ymd(until)!, decidedOn: ymd(decidedOn)!, reason: note, by: actor.name, url: `${this.mail.consoleUrl}/${v.scheme}/invoices/`,
    }));
    return { ...v, emailedTo };
  }

  revoke(actor: Actor, id: string, dto: RevokeDto) {
    return this.change(actor, id, 'certificate.revoke', (c) => {
      this.open(c);
      const on = day(dto.date);
      return { data: { withdrawnAt: on, withdrawnNote: dto.note.trim() }, event: { kind: 'Revoked', happenedOn: on, note: dto.note.trim() } };
    }).then(async (v) => {
      // The holder hears that the certificate is no longer valid, from when and why.
      const list = v.vessel ? await vesselRecipients(this.db, v.vessel.id) : await companyRecipients(this.db, v.company.id);
      const emailedTo = await this.mail.send(certificateWithdrawn({
        to: defaultTo(list), name: nameFor(list, defaultTo(list)), scheme: v.scheme, number: v.number, holder: v.vessel ? v.vessel.name : v.company.name, scope: v.scope === 'office' ? 'Company office' : v.scheme === 'inland' ? 'Vessel' : 'Ship',
        on: v.revoked!, reason: v.revokedNote ?? '',
      }));
      return { ...v, emailedTo };
    });
  }

  review(actor: Actor, id: string) {
    return this.change(actor, id, 'certificate.review', (c) => { this.open(c); return { data: { reviewedOn: todayUtc() } }; });
  }

  /** The certificate's current version as a one-page PDF, for the console to download. */
  async pdf(actor: Actor, id: string) {
    return this.document(await this.load(actor, id));
  }

  private async document(c: Row) {
    const office = c.scope === 'office' ? await this.db.company.findUnique({ where: { id: c.companyId }, select: { address: true, country: true } }) : null;
    // A Seagoing ship certificate carries its annual surveys: the approved ones on this ship since the certificate was issued.
    let surveys: { date: string; place: string | null; surveyor: string | null }[] = [];
    if (c.scheme === 'sea' && c.scope === 'ship' && c.vesselId) {
      const audits = await this.db.audit.findMany({
        where: { vesselId: c.vesselId, status: 'Approved', plannedDate: { gte: c.issuedOn }, auditType: { code: { in: ['annual1', 'annual2', 'intermediate'] } } },
        orderBy: { plannedDate: 'asc' }, select: { plannedDate: true, place: true, auditorUserId: true },
      });
      const ids = [...new Set(audits.map((a) => a.auditorUserId).filter((x): x is string => !!x))];
      const staff = ids.length ? await this.db.staff.findMany({ where: { userId: { in: ids } }, select: { userId: true, name: true } }) : [];
      const names = new Map(staff.map((s) => [s.userId, s.name]));
      surveys = audits.map((a) => ({ date: ymd(a.plannedDate)!, place: a.place, surveyor: a.auditorUserId ? names.get(a.auditorUserId) ?? null : null }));
    }
    const content = await renderCertificatePdf({
      scheme: c.scheme, scope: c.scope, number: c.number, holder: c.vessel?.name ?? c.company.name, shipRef: c.vessel?.ref, company: c.company.name, owner: c.vessel?.owner,
      address: office ? [office.address, office.country].filter(Boolean).join('\n') : null,
      level: c.level, platinum: c.platinum, intermediate: c.intermediate, surveys, version: c.version,
      issued: ymd(c.issuedOn)!, validUntil: ymd(endOf(c))!, withdrawn: ymd(c.withdrawnAt),
    });
    return { filename: certificatePdfName(c.number, c.version), content, version: c.version };
  }

  private sendable(c: Row) {
    this.open(c);
    if (!c.reviewedOn) throw new ConflictException('Review this version of the certificate before sending it.');
    if (c.sentOn) throw new ConflictException('This version has already been sent.');
    return c;
  }

  async send(actor: Actor, id: string) {
    // The PDF is made before the version is marked as sent, so a failure leaves it unsent and it can be sent again.
    const doc = await this.document(this.sendable(await this.load(actor, id)));
    const v = await this.change(actor, id, 'certificate.send', (c) => {
      this.sendable(c);
      if (c.version !== doc.version) throw new ConflictException('The certificate changed while it was being sent. Send it again.');
      return { data: { sentOn: todayUtc() } };
    });
    // The client gets the certificate as a PDF with its details; the vessel's contacts for a ship certificate, the company's for an office one.
    const list = v.vessel ? await vesselRecipients(this.db, v.vessel.id) : await companyRecipients(this.db, v.company.id);
    const emailedTo = await this.mail.send(certificateSent({
      to: defaultTo(list), name: nameFor(list, defaultTo(list)), scheme: v.scheme, number: v.number, holder: v.vessel ? v.vessel.name : v.company.name, scope: v.scope === 'office' ? 'Company office' : v.scheme === 'inland' ? 'Vessel' : 'Ship',
      level: v.scheme === 'inland' ? levelText(v.level, v.platinum) : null, issued: v.issued!, validUntil: (v.extendedTo && v.extendedTo > v.expires! ? v.extendedTo : v.expires)!, version: v.version,
      extendedFrom: v.extendedTo && v.extendedTo > v.expires! ? v.expires : null,
      attachment: { filename: doc.filename, content: doc.content, contentType: 'application/pdf' },
      logos: logoFiles({ scheme: v.scheme, scope: v.scope, level: v.level, platinum: v.platinum }),
    }));
    return { ...v, emailedTo };
  }

  /** Marks a month's amendment list as sent to the incentive providers. */
  async amendmentsSent(actor: Actor, scheme: SchemeKey, month: string) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new BadRequestException('month must look like 2026-11.');
    const sentOn = todayUtc();
    await this.db.$transaction(async (tx) => {
      await tx.amendmentDispatch.upsert({ where: { scheme_month: { scheme, month } }, create: { scheme, month, sentOn, userId: actor.userId }, update: { sentOn, userId: actor.userId } });
      await this.log.record(actor, { action: 'certificate.amendments-sent', entity: 'amendments', entityId: `${scheme}:${month}`, scheme, after: { month, sentOn: ymd(sentOn) } }, tx);
    });
    return { month, sentOn: ymd(sentOn) };
  }
}
