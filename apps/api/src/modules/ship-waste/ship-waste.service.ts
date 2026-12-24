import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { can } from '@gaf/access';
import { mandatoryMet, WASTE_CRITERIA, wasteExpiry, type WasteRecord, wasteStep, type WasteStep } from '@gaf/checklist-schema';
import { AuditLogService } from '../../audit-log/audit-log.service';
import type { Actor } from '../../auth/actor';
import { DatabaseService } from '../../database/database.service';
import type { Prisma } from '../../generated/prisma/client';
import { MailService } from '../../mail/mail.service';
import { companyRecipients, defaultTo, nameFor, vesselRecipients } from '../../mail/recipients';
import { applicationDecision, wasteAssigned, wasteReportIssued, wasteVisitPlanned } from '../../mail/templates';
import { SHIP_WASTE } from '../applications/programmes';
import type { PlanWasteDto, VerifyWasteDto } from './ship-waste.dto';
import { renderWasteReport, wasteReportName } from './waste-report-pdf';

const INCLUDE = {
  company: { select: { name: true } },
  application: { select: { id: true, ref: true } },
  vessel: { select: { certificates: { where: { scope: 'ship' }, select: { withdrawnAt: true, expiresOn: true, extendedTo: true }, orderBy: { issuedOn: 'desc' } } } },
} satisfies Prisma.ShipWasteVerificationInclude;
type Row = Prisma.ShipWasteVerificationGetPayload<{ include: typeof INCLUDE }>;
type Change = Prisma.ShipWasteVerificationUncheckedUpdateManyInput;

const ymd = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
const date = (s: string) => {
  const d = new Date(`${s}T00:00:00Z`);
  if (Number.isNaN(+d) || ymd(d) !== s) throw new BadRequestException(`${s} is not a date.`);
  return d;
};
const today = () => new Date().toISOString().slice(0, 10);
const ascending = (l: number[]) => [...l].sort((a, b) => a - b);

/** For the message when a step is taken out of turn. */
const WAITING: Record<WasteStep, string> = {
  verify: 'the onboard verification', assess: 'the assessment', approve: 'the approval', issue: 'the report', client: 'the client’s answer', publish: 'publication',
};

/** The Ship Waste module after an application is accepted: verification, assessment, approval, report, client's answer, publication. */
@Injectable()
export class ShipWasteService {
  constructor(private readonly database: DatabaseService, private readonly log: AuditLogService, private readonly mail: MailService) {}
  private get db() { return this.database.db; }

  private async view(rows: Row[]): Promise<WasteRecord[]> {
    const ids = [...new Set(rows.flatMap((r) => [r.verifierId, r.assessorId, r.approverId]).filter((x): x is string => !!x))];
    const staff = ids.length ? await this.db.staff.findMany({ where: { userId: { in: ids } }, select: { userId: true, name: true } }) : [];
    const names = new Map(staff.map((s) => [s.userId, s.name]));
    const name = (id: string | null) => (id ? names.get(id) ?? 'Former staff member' : null);
    const now = today();
    return rows.map((r) => {
      const certs = r.vessel?.certificates ?? [];
      const valid = certs.some((c) => !c.withdrawnAt && ymd(c.extendedTo && c.extendedTo > c.expiresOn ? c.extendedTo : c.expiresOn)! >= now);
      return {
        id: r.id, imo: r.imo, name: r.name, type: r.shipType, company: r.company?.name ?? r.companyName, companyId: r.companyId, vesselId: r.vesselId,
        met: r.met, na: r.na, remarks: r.remarks, issued: ymd(r.issuedOn), validUntil: ymd(r.validUntil), applicationRef: r.application?.ref ?? null,
        certificate: valid ? 'valid' : certs[0]?.withdrawnAt ? 'withdrawn' : 'none', started: ymd(r.startedOn),
        visitOn: ymd(r.visitOn), port: r.port, verifierId: r.verifierId, verifier: name(r.verifierId), verifiedOn: ymd(r.verifiedOn),
        assessor: name(r.assessorId), assessedOn: ymd(r.assessedOn), approver: name(r.approverId), approvedOn: ymd(r.approvedOn),
        clientAgrees: r.clientAgrees, clientOn: ymd(r.clientOn), publishedOn: ymd(r.publishedOn),
        closedOn: ymd(r.closedOn), closedNote: r.closedNote, returnNote: r.returnNote,
      };
    });
  }

  async list() {
    const [criteria, rows] = await Promise.all([
      this.db.shipWasteCriterion.findMany({ orderBy: { number: 'asc' } }),
      this.db.shipWasteVerification.findMany({ orderBy: [{ name: 'asc' }, { imo: 'asc' }, { issuedOn: 'desc' }], include: INCLUDE }),
    ]);
    return {
      criteria: criteria.length ? criteria.map((c) => ({ n: c.number, code: c.code, text: c.text, annex: c.annex, mandatory: c.mandatory })) : WASTE_CRITERIA,
      ships: await this.view(rows),
    };
  }

  private async load(actor: Actor, id: string) {
    if (!actor.schemes.includes('sea')) throw new NotFoundException();
    const row = await this.db.shipWasteVerification.findUnique({ where: { id }, include: INCLUDE });
    if (!row) throw new NotFoundException();
    return { row, record: (await this.view([row]))[0]! };
  }

  /**
   * Saves one step. The record must be waiting for one of `steps`. The fields that decide the step are matched again when
   * saving, so two people cannot both take it.
   */
  private async move(actor: Actor, id: string, steps: WasteStep[], action: string, change: (r: WasteRecord) => Change,
    also?: (tx: Prisma.TransactionClient, row: Row) => Promise<unknown>): Promise<{ before: WasteRecord; after: WasteRecord }> {
    const { row, record } = await this.load(actor, id);
    const step = wasteStep(record);
    if (!step || !steps.includes(step)) throw new ConflictException(step ? `This verification is waiting for ${WAITING[step]}.` : 'This verification has no steps left to do.');
    const data = change(record);
    await this.db.$transaction(async (tx) => {
      const { verifiedOn, assessedOn, approvedOn, issuedOn, clientAgrees, publishedOn, closedOn } = row;
      const done = await tx.shipWasteVerification.updateMany({ where: { id, verifiedOn, assessedOn, approvedOn, issuedOn, clientAgrees, publishedOn, closedOn }, data });
      if (!done.count) throw new ConflictException('A colleague has just changed this verification. Reload the page.');
      await also?.(tx, row);
      await this.log.record(actor, { action: `ship-waste.${action}`, entity: 'ship-waste', entityId: id, scheme: 'sea', before: { step }, after: JSON.parse(JSON.stringify(data)) as Prisma.InputJsonObject }, tx);
    });
    return { before: record, after: (await this.load(actor, id)).record };
  }

  /** Moves the application it came from along, so the client's tracker follows. */
  private async applicationStep(tx: Prisma.TransactionClient, row: Row, step: number, doneOn: Date, actor: Actor, data: Prisma.ApplicationUpdateInput) {
    const applicationId = row.applicationId;
    if (!applicationId) return;
    await tx.applicationStep.upsert({ where: { applicationId_step: { applicationId, step } }, create: { applicationId, step, doneOn, doneBy: actor.userId }, update: { doneOn, doneBy: actor.userId } });
    await tx.application.update({ where: { id: applicationId }, data });
  }

  /** The client's people for an email about this ship. */
  private async recipients(r: WasteRecord) {
    const list = r.vesselId ? await vesselRecipients(this.db, r.vesselId) : r.companyId ? await companyRecipients(this.db, r.companyId) : [];
    const to = defaultTo(list);
    return { to, name: nameFor(list, to) };
  }

  async start(actor: Actor, vesselId: string) {
    const v = await this.db.vessel.findFirst({ where: { id: vesselId, scheme: 'sea', active: true }, include: { shipType: true, company: true } });
    if (!v) throw new NotFoundException('That ship is not in the register.');
    const now = date(today());
    // The surveyor records the ship waste criteria during the survey, before certification has decided on the ship.
    const survey = await this.db.audit.findFirst({ where: { vesselId, auditorUserId: actor.userId, auditType: { scope: 'ship' }, status: { in: ['Planned', 'InProgress', 'Submitted'] } } });
    if (!survey && !can(actor, 'applications.decide') && !can(actor, 'audits.fillAny')) throw new ForbiddenException('You can only record this for a ship you survey yourself.');
    const certified = survey ?? await this.db.certificate.findFirst({ where: { vesselId, scope: 'ship', withdrawnAt: null, OR: [{ expiresOn: { gte: now } }, { extendedTo: { gte: now } }] } });
    if (!certified) throw new ConflictException(`${v.name} has no valid Green Award certificate. It needs a Ship Waste module application first.`);
    const applied = await this.db.application.findFirst({ where: { vesselId, programme: SHIP_WASTE, status: { in: ['Submitted', 'InProgress', 'ActionNeeded'] } } });
    if (applied) throw new ConflictException(`${v.name} already has a Ship Waste module application (${applied.ref}). Open it on the Applications page.`);
    if (await this.db.shipWasteVerification.findFirst({ where: { imo: v.ref, issuedOn: null, closedOn: null } })) throw new ConflictException(`${v.name} already has a verification in progress.`);
    const row = await this.db.$transaction(async (tx) => {
      const c = await tx.shipWasteVerification.create({
        data: { imo: v.ref, name: v.name, shipType: v.shipType.code, companyName: v.company.name, companyId: v.companyId, vesselId, startedOn: now, met: [], ...(survey ? { verifierId: actor.userId } : {}) }, include: INCLUDE,
      });
      await this.log.record(actor, { action: 'ship-waste.start', entity: 'ship-waste', entityId: c.id, scheme: 'sea', after: { vessel: v.name, imo: v.ref } }, tx);
      return c;
    });
    return (await this.view([row]))[0]!;
  }

  async plan(actor: Actor, id: string, dto: PlanWasteDto) {
    const port = dto.port?.trim() || null;
    if (dto.verifierId && !(await this.db.staff.findFirst({ where: { userId: dto.verifierId, status: 'Active', schemes: { has: 'sea' } } }))) {
      throw new BadRequestException('The surveyor is not an active staff member in this scheme.');
    }
    const { before, after } = await this.move(actor, id, ['verify'], 'plan', () => ({ visitOn: date(dto.visitOn), port, verifierId: dto.verifierId ?? null }));
    const same = before.visitOn === after.visitOn && before.port === after.port;
    const ship = after.name ?? `IMO ${after.imo}`;
    const emailedTo = same ? [] : await this.mail.send(wasteVisitPlanned({ ...(await this.recipients(after)), ship, imo: after.imo, date: after.visitOn!, port, surveyor: after.verifier, changed: !!before.visitOn }));
    if (after.verifierId && after.verifierId !== actor.userId && (after.verifierId !== before.verifierId || !same)) {
      const staff = await this.db.staff.findMany({ where: { userId: { in: [after.verifierId, actor.userId] } }, select: { userId: true, name: true, email: true } });
      const to = staff.find((s) => s.userId === after.verifierId), by = staff.find((s) => s.userId === actor.userId);
      if (to) {
        await this.mail.send(wasteAssigned({
          to: to.email, name: to.name, ship, imo: after.imo, company: after.company ?? '–', date: after.visitOn!, port, by: by?.name ?? 'Green Award', url: `${this.mail.consoleUrl}/sea/ship-waste/?id=${id}`,
        }));
      }
    }
    return { ...after, emailedTo };
  }

  async verify(actor: Actor, id: string, dto: VerifyWasteDto) {
    if (dto.met.some((n) => dto.na.includes(n))) throw new BadRequestException('A criterion cannot be both met and not applicable.');
    if (WASTE_CRITERIA.some((c) => c.mandatory && dto.na.includes(c.n))) throw new BadRequestException('The mandatory criteria always apply: choose met or not met.');
    const doneOn = date(dto.verifiedOn);
    if (dto.verifiedOn > today()) throw new BadRequestException('The verification date cannot be in the future.');
    const anyShip = can(actor, 'audits.fillAny') || can(actor, 'applications.decide');
    const { after } = await this.move(actor, id, ['verify'], 'verify', (r) => {
      if (!anyShip && r.verifierId !== actor.userId) throw new ForbiddenException('This verification is not assigned to you.');
      return { verifiedOn: doneOn, met: ascending(dto.met), na: ascending(dto.na), remarks: dto.remarks?.trim() || null, verifierId: r.verifierId ?? actor.userId, returnNote: null };
    }, (tx, row) => this.applicationStep(tx, row, 2, doneOn, actor, { stage: 3 }));
    return after;
  }

  async assess(actor: Actor, id: string) {
    return (await this.move(actor, id, ['assess'], 'assess', () => ({ assessorId: actor.userId, assessedOn: date(today()) }))).after;
  }

  /** Back to the survey team, with the reason. The answers stay so they can be corrected. */
  async sendBack(actor: Actor, id: string, note: string) {
    if (!note.trim()) throw new BadRequestException('Say what has to be corrected.');
    const change = { verifiedOn: null, assessorId: null, assessedOn: null, returnNote: note.trim() };
    return (await this.move(actor, id, ['assess', 'approve'], 'return', () => change, async (tx, row) => {
      if (!row.applicationId) return;
      await tx.applicationStep.deleteMany({ where: { applicationId: row.applicationId, step: 2 } });
      await tx.application.update({ where: { id: row.applicationId }, data: { stage: 2 } });
    })).after;
  }

  private needMandatory(r: WasteRecord) {
    if (!mandatoryMet(r)) throw new ConflictException('The ship does not meet both mandatory criteria (1 and 2), so no report can be issued. Return it to the surveyor, or close it.');
  }

  async approve(actor: Actor, id: string) {
    return (await this.move(actor, id, ['approve'], 'approve', (r) => {
      this.needMandatory(r);
      return { approverId: actor.userId, approvedOn: date(today()) };
    })).after;
  }

  async issue(actor: Actor, id: string) {
    const on = today();
    const { after } = await this.move(actor, id, ['issue'], 'issue', (r) => {
      this.needMandatory(r);
      return { issuedOn: date(on), validUntil: date(wasteExpiry(on)) };
    }, (tx, row) => this.applicationStep(tx, row, 3, date(on), actor, { status: 'Certified', stage: 4 }));
    const emailedTo = await this.mail.send(wasteReportIssued({
      ...(await this.recipients(after)), ship: after.name ?? `IMO ${after.imo}`, imo: after.imo, issued: after.issued!, validUntil: after.validUntil!, met: after.met.length, total: WASTE_CRITERIA.length,
      attachment: { filename: wasteReportName(after), content: await renderWasteReport(after), contentType: 'application/pdf' },
    }));
    return { ...after, emailedTo };
  }

  async client(actor: Actor, id: string, agrees: boolean) {
    return (await this.move(actor, id, ['client'], 'client', () => ({ clientAgrees: agrees, clientOn: date(today()) }))).after;
  }

  async publish(actor: Actor, id: string) {
    return (await this.move(actor, id, ['publish'], 'publish', () => ({ publishedOn: date(today()) }))).after;
  }

  /** Stops a verification before its report. When it came from an application, the client is told why. */
  async close(actor: Actor, id: string, note: string) {
    if (!note.trim()) throw new BadRequestException('Give the reason for closing.');
    const { after } = await this.move(actor, id, ['verify', 'assess', 'approve', 'issue'], 'close', () => ({ closedOn: date(today()), closedNote: note.trim() }), async (tx, row) => {
      if (row.applicationId) await tx.application.update({ where: { id: row.applicationId }, data: { status: 'Declined', note: note.trim() } });
    });
    let emailedTo: string[] = [];
    if (after.applicationRef) {
      const { to, name } = await this.recipients(after);
      emailedTo = await this.mail.send(applicationDecision({ to, scheme: 'sea', name: name ?? after.company ?? 'client', ref: after.applicationRef, ship: after.name ?? undefined, decision: 'decline', note: note.trim() }));
    }
    return { ...after, emailedTo };
  }

  async report(actor: Actor, id: string) {
    const { record } = await this.load(actor, id);
    if (!record.issued) throw new ConflictException('The report has not been issued yet.');
    // The list that was taken over does not say which criteria were not applicable, so its reports are not made again here.
    if (!record.started) throw new ConflictException('This report was issued before the platform. Use the copy in Green Award’s own files.');
    return { filename: wasteReportName(record), content: await renderWasteReport(record) };
  }
}
