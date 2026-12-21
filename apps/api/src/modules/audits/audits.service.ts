import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { can, permissionsFor } from '@gaf/access';
import { elKey, makeIndex, type Checklist as ChecklistShape, type SchemeKey } from '@gaf/checklist-schema';
import { randomUUID } from 'node:crypto';
import { limitsFor, scoreAudit } from '@gaf/scoring-engine';
import { AuditLogService } from '../../audit-log/audit-log.service';
import type { Actor } from '../../auth/actor';
import { assertInScheme } from '../../auth/scheme-access';
import { DatabaseService } from '../../database/database.service';
import { MailService } from '../../mail/mail.service';
import { defaultTo, nameFor, staffWith, vesselRecipients } from '../../mail/recipients';
import { auditAssigned, auditPlanned, auditResult, auditSubmitted, findingClosed } from '../../mail/templates';
import type { EmissionLevel, Prisma } from '../../generated/prisma/client';
import { SHIP_WASTE } from '../applications/programmes';
import type { AssignChecklistDto, CloseFindingDto, MoveChecklistStartDto, PlanAuditDto, PublishChecklistDto, RaiseFindingDto, RescheduleAuditDto, ReturnAuditDto, SaveAnswersDto, SaveDocumentsDto, SaveEnginesDto, SetFindingDto } from './audits.dto';
import { AUDIT_INCLUDE, type AuditRow, CHECKLIST_INCLUDE, QUESTION_INCLUDE, STATUS_LABEL, auditShape, checklistShape, day, elementShape, findingShape, questionShape, sectionShape } from './shapes';

const LEVEL: Record<string, EmissionLevel> = { Unknown: 'Unknown', 'CCR 1': 'CCR1', 'CCR 2': 'CCR2', 'EU Stage V': 'EUStageV', Zero: 'Zero' };
const date = (s: string) => new Date(`${s.slice(0, 10)}T00:00:00.000Z`);

const todayDate = () => date(new Date().toISOString());

/** The scheme's own words, so Inland staff do not read "ship" and "audit" in a message. */
const words = (scheme: SchemeKey) => (scheme === 'inland' ? { audit: 'inspection', unit: 'vessel', person: 'inspector' } : { audit: 'audit', unit: 'ship', person: 'auditor or surveyor' });

@Injectable()
export class AuditsService {
  constructor(private readonly database: DatabaseService, private readonly log: AuditLogService, private readonly mail: MailService) {}

  /* Client emails: sent after the change is saved; the answer says who got one (emailedTo). */
  private notice(a: AuditRow, person: string | null | undefined) {
    return { ref: a.ref, vessel: a.vessel.name, type: a.auditType.name, date: a.plannedDate.toISOString().slice(0, 10), days: a.days, place: a.place, auditor: person };
  }
  private async mailPlanned(a: AuditRow, person: string | null | undefined, changed: boolean) {
    const list = await vesselRecipients(this.db, a.vesselId), to = defaultTo(list);
    return this.mail.send(auditPlanned({ to, name: nameFor(list, to), scheme: a.scheme, changed, a: this.notice(a, person) }));
  }
  /* Staff emails: the auditor hears an audit was given to them (not when they planned it themselves). */
  private async mailAssigned(actor: Actor, a: AuditRow, person: string | null | undefined) {
    if (!a.auditorUserId || a.auditorUserId === actor.userId) return;
    const s = await this.db.staff.findFirst({ where: { userId: a.auditorUserId, status: 'Active' }, select: { email: true, name: true } });
    if (!s) return;
    await this.mail.send(auditAssigned({
      to: s.email, name: s.name, scheme: a.scheme, a: this.notice(a, person), company: a.vessel.company.name, by: actor.name,
      url: `${this.mail.consoleUrl}/${a.scheme}/audits/sheet/?id=${a.id}`,
    }));
  }
  private get db() { return this.database.db; }

  /**
   * The client's application moves on with its audits: an audit planned for a ship with an accepted application
   * belongs to it, and submitting and approving that audit mark the application's steps done (the portal's tracker).
   * Seagoing steps: 2 office audit, 3 its assessment, 4 ship survey, 5 its assessment; Inland: 2 inspection, 3 assessment.
   */
  private async advanceApplication(tx: Prisma.TransactionClient, actor: Actor, audit: AuditRow, event: 'submitted' | 'approved') {
    if (!audit.applicationId) return;
    const app = await tx.application.findUnique({ where: { id: audit.applicationId }, select: { id: true, status: true, stage: true } });
    if (!app || app.status !== 'InProgress') return;
    const first = audit.scheme === 'inland' ? 2 : audit.auditType.scope === 'office' ? 2 : 4;
    const step = event === 'submitted' ? first : first + 1;
    const today = new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00Z`);
    await tx.applicationStep.upsert({
      where: { applicationId_step: { applicationId: app.id, step } },
      create: { applicationId: app.id, step, doneOn: today, doneBy: actor.userId, note: audit.ref }, update: {},
    });
    if (app.stage <= step) await tx.application.update({ where: { id: app.id }, data: { stage: step + 1 } });
  }

  /* ---------- question bank, checklists, matrix (read) ---------- */

  async bank(scheme: SchemeKey) {
    const [questions, elements, sections] = await Promise.all([
      this.db.question.findMany({ where: { scheme, active: true }, include: QUESTION_INCLUDE, orderBy: [{ element: { code: 'asc' } }, { code: 'asc' }] }),
      this.db.element.findMany({ where: { scheme }, include: { section: true }, orderBy: { code: 'asc' } }),
      this.db.section.findMany({ where: { scheme }, orderBy: { code: 'asc' } }),
    ]);
    return { questions: questions.map(questionShape), elements: elements.map(elementShape), sections: sections.map(sectionShape) };
  }

  async checklists(scheme: SchemeKey) {
    const [rows, log] = await Promise.all([
      this.db.checklist.findMany({ where: { scheme }, include: CHECKLIST_INCLUDE, orderBy: [{ key: 'asc' }, { version: 'desc' }] }),
      this.db.auditLog.findMany({ where: { scheme, entity: 'checklist', action: { in: ['checklist.publish', 'checklist.retire'] } }, select: { action: true, entityId: true, actorUserId: true, at: true, after: true }, orderBy: { at: 'asc' } }),
    ]);
    // The history of the versions: who published each, from which date, and who deleted it.
    const names = await this.names(log.map((l) => l.actorUserId));
    const by = (l?: { actorUserId: string | null }) => (l?.actorUserId ? names.get(l.actorUserId) ?? null : null);
    const entry = new Map(log.map((l) => [`${l.action}|${l.entityId}`, l]));
    return rows.map((c) => {
      const made = entry.get(`checklist.publish|${c.id}`), gone = entry.get(`checklist.retire|${c.id}`);
      const shape = checklistShape(c);
      const at = made?.after as { startsOn?: string; from?: string } | null | undefined;
      return { ...shape, by: by(made), from: at?.from ?? null, startsOn: shape.startsOn ?? at?.startsOn ?? null, removed: c.status === 'Retired' ? { on: day(gone?.at) ?? '', by: by(gone) } : null };
    });
  }

  async matrix(scheme: SchemeKey) {
    const [shipTypes, auditTypes, cells, changes] = await Promise.all([
      this.db.shipType.findMany({ where: { scheme }, orderBy: { name: 'asc' } }),
      this.db.auditType.findMany({ where: { scheme }, orderBy: { name: 'asc' } }),
      this.db.assignment.findMany({ where: { scheme }, include: { shipType: true, auditType: true, checklist: true } }),
      this.db.assignmentChange.findMany({ where: { scheme }, include: { shipType: true, auditType: true, checklist: true }, orderBy: { startsOn: 'asc' } }),
    ]);
    const today = todayDate();
    // Versions whose date has come, the last one per cell: they replaced the assignment.
    const started = new Map(changes.filter((c) => c.startsOn <= today).map((c) => [`${c.shipTypeId}|${c.auditTypeId}`, c]));
    return {
      shipTypes: shipTypes.map((s) => ({ code: s.code, name: s.name, note: s.note })),
      auditTypes: auditTypes.map((a) => ({ code: a.code, name: a.name, scope: a.scope, location: a.location, timing: a.timing })),
      cells: cells.map((c) => {
        const { checklistId, checklist } = started.get(`${c.shipTypeId}|${c.auditTypeId}`) ?? c;
        return { shipType: c.shipType.code, auditType: c.auditType.code, checklistId, checklist: checklist ? `${checklist.key} v${checklist.version}` : null };
      }),
      scheduled: changes.filter((c) => c.startsOn > today).map((c) => ({ shipType: c.shipType.code, auditType: c.auditType.code, checklistId: c.checklistId, from: day(c.startsOn)! })),
    };
  }

  /* ---------- checklists and matrix (write) ---------- */

  /** Publishes a checklist made in the builder. It takes over the matrix cells it covers at once, or on dto.startsOn; audits already planned keep their version. */
  async publishChecklist(actor: Actor, scheme: SchemeKey, dto: PublishChecklistDto) {
    const startsOn = dto.startsOn ? date(dto.startsOn) : todayDate();
    if (startsOn < todayDate()) throw new BadRequestException('The start date cannot be in the past.');
    const later = startsOn > todayDate();
    const base = dto.from ? await this.db.checklist.findFirst({ where: { id: dto.from, scheme } }) : null;
    if (dto.from && !base) throw new NotFoundException('The checklist this is a new version of is not in this workspace.');
    const keys = [...new Set(dto.items)];
    const questions = await this.db.question.findMany({ where: { scheme, key: { in: keys } }, include: QUESTION_INCLUDE });
    const byKey = new Map(questions.map((q) => [q.key, q]));
    const missing = keys.filter((k) => !byKey.has(k));
    if (missing.length) throw new BadRequestException(`Not in the question bank: ${missing.slice(0, 5).join(', ')}.`);
    const [shipTypes, auditTypes] = await Promise.all([
      this.db.shipType.findMany({ where: { scheme, code: { in: dto.shipTypes } } }),
      this.db.auditType.findMany({ where: { scheme, code: { in: dto.auditTypes } } }),
    ]);
    if (shipTypes.length !== new Set(dto.shipTypes).size) throw new BadRequestException('Unknown ship type.');
    if (auditTypes.length !== new Set(dto.auditTypes).size) throw new BadRequestException('Unknown audit type.');

    const all = await this.db.checklist.findMany({ where: { scheme }, select: { key: true, version: true } });
    const prefix = scheme === 'sea' ? 'CLS' : 'CLI';
    let n = all.length + 1;
    while (all.some((c) => c.key === `${prefix}${String(n).padStart(2, '0')}`)) n++;
    const key = base?.key ?? `${prefix}${String(n).padStart(2, '0')}`;
    const year = new Date().getFullYear();
    const latest = Math.max(0, ...all.filter((c) => c.key === key).map((c) => { const m = /^(\d{4})\.(\d+)$/.exec(c.version); return m && Number(m[1]) === year ? Number(m[2]) : 0; }));
    const version = `${year}.${latest + 1}`;

    const elements = questions.map((q) => q.element);
    const ix = makeIndex({ questions: questions.map(questionShape), elements: [...new Map(elements.map((e) => [e.id, e])).values()].map((e) => elementShape({ ...e, section: e.section })) });
    const limits = limitsFor(ix, keys);
    const elementId = new Map(elements.map((e) => [elKey({ scope: e.scope, type: e.type, element: e.code }), e.id]));

    return this.db.$transaction(async (tx) => {
      const id = randomUUID();
      await tx.checklist.create({ data: { id, scheme, key, name: dto.name.trim(), version, engines: base?.engines ?? scheme === 'inland', source: base?.source ?? null } });
      await tx.checklistItem.createMany({
        data: keys.map((k, i) => {
          const q = byKey.get(k)!;
          return { checklistId: id, questionId: q.id, position: i + 1, code: q.code, scope: q.scope, type: q.type, sectionCode: q.element.section?.code, elementCode: q.element.code, text: q.text, points: q.points, alt: q.alt, allShipTypes: q.allShipTypes, shipTypes: q.shipTypes };
        }),
      });
      await tx.checklistLimit.createMany({ data: Object.entries(limits).map(([k, l]) => ({ checklistId: id, elementId: elementId.get(k)!, maxPoints: l.max, minPoints: l.min })) });
      await tx.checklist.update({ where: { id }, data: { status: 'Published', publishedAt: new Date() } });
      for (const s of shipTypes) for (const a of auditTypes) {
        const cell = { shipTypeId: s.id, auditTypeId: a.id };
        await tx.assignment.upsert({
          where: { shipTypeId_auditTypeId: cell },
          create: { scheme, ...cell, checklistId: later ? null : id }, update: later ? {} : { checklistId: id },
        });
        if (later) {
          await tx.assignmentChange.upsert({
            where: { shipTypeId_auditTypeId_startsOn: { ...cell, startsOn } },
            create: { scheme, ...cell, startsOn, checklistId: id }, update: { checklistId: id },
          });
        } else await tx.assignmentChange.deleteMany({ where: { ...cell, startsOn: { lte: startsOn } } });
      }
      await this.log.record(actor, { action: 'checklist.publish', entity: 'checklist', entityId: id, scheme, after: { key, version, name: dto.name.trim(), items: keys.length, cells: shipTypes.length * auditTypes.length, startsOn: day(startsOn), ...(base ? { from: base.id } : {}) } }, tx);
      return { ...checklistShape(await tx.checklist.findUniqueOrThrow({ where: { id }, include: CHECKLIST_INCLUDE })), by: actor.name, from: base?.id ?? null, startsOn: day(startsOn) };
    });
  }

  /** Moves the start date of a version that has not started yet, for all its cells, or calls it off (null). */
  async moveChecklistStart(actor: Actor, scheme: SchemeKey, id: string, dto: MoveChecklistStartDto) {
    const planned = await this.db.assignmentChange.findMany({ where: { scheme, checklistId: id, startsOn: { gt: todayDate() } } });
    if (!planned.length) throw new NotFoundException('This checklist has no start date to change. It may have started already.');
    const startsOn = dto.startsOn ? date(dto.startsOn) : null;
    if (startsOn && startsOn < todayDate()) throw new BadRequestException('The start date cannot be in the past.');
    const cells = planned.map((c) => ({ shipTypeId: c.shipTypeId, auditTypeId: c.auditTypeId }));
    if (startsOn && await this.db.assignmentChange.findFirst({ where: { startsOn, checklistId: { not: id }, OR: cells } })) throw new ConflictException('Another version already starts on that date for the same types. Choose another date.');
    await this.db.$transaction(async (tx) => {
      await tx.assignmentChange.deleteMany({ where: { checklistId: id, startsOn: { gt: todayDate() } } });
      if (startsOn) await tx.assignmentChange.createMany({ data: cells.map((c) => ({ scheme, ...c, startsOn, checklistId: id })) });
      await this.log.record(actor, { action: 'checklist.start', entity: 'checklist', entityId: id, scheme, before: { startsOn: day(planned[0].startsOn) }, after: { startsOn: day(startsOn) } }, tx);
    });
    return { checklistId: id, startsOn: day(startsOn) };
  }

  /**
   * Deletes a checklist: all its versions are retired and leave the matrix, so they cannot be chosen or planned with.
   * Nothing is erased: audits that use a version keep it, and the versions stay in the list with their history.
   */
  async retireChecklist(actor: Actor, scheme: SchemeKey, id: string) {
    const c = await this.db.checklist.findFirst({ where: { id, scheme } });
    if (!c) throw new NotFoundException('That checklist is not in this workspace.');
    const versions = await this.db.checklist.findMany({ where: { scheme, key: c.key, status: 'Published' }, select: { id: true } });
    if (!versions.length) throw new ConflictException('This checklist is already deleted.');
    const ids = versions.map((v) => v.id);
    await this.db.$transaction(async (tx) => {
      const today = todayDate();
      const [cells, changes] = await Promise.all([
        tx.assignment.findMany({ where: { scheme } }),
        tx.assignmentChange.findMany({ where: { scheme, startsOn: { lte: today } }, orderBy: { startsOn: 'asc' } }),
      ]);
      const started = new Map(changes.map((x) => [`${x.shipTypeId}|${x.auditTypeId}`, x.checklistId]));
      for (const x of cells) {
        const inUse = started.get(`${x.shipTypeId}|${x.auditTypeId}`) ?? x.checklistId;
        if (!inUse || !ids.includes(inUse)) continue;
        const cell = { shipTypeId: x.shipTypeId, auditTypeId: x.auditTypeId };
        // The cell becomes empty; what was in use before this checklist does not come back.
        await tx.assignment.update({ where: { shipTypeId_auditTypeId: cell }, data: { checklistId: null } });
        await tx.assignmentChange.deleteMany({ where: { ...cell, startsOn: { lte: today } } });
      }
      await tx.assignmentChange.deleteMany({ where: { checklistId: { in: ids } } });
      await tx.assignment.updateMany({ where: { checklistId: { in: ids } }, data: { checklistId: null } });
      await tx.checklist.updateMany({ where: { id: { in: ids } }, data: { status: 'Retired' } });
      for (const v of ids) await this.log.record(actor, { action: 'checklist.retire', entity: 'checklist', entityId: v, scheme, after: { key: c.key } }, tx);
    }, { timeout: 30_000 });
    return { removed: ids };
  }

  /** Sets (or empties) one matrix cell. Only a published checklist can be assigned. */
  async assignChecklist(actor: Actor, scheme: SchemeKey, dto: AssignChecklistDto) {
    const [s, a] = await Promise.all([
      this.db.shipType.findUnique({ where: { scheme_code: { scheme, code: dto.shipType } } }),
      this.db.auditType.findUnique({ where: { scheme_code: { scheme, code: dto.auditType } } }),
    ]);
    if (!s || !a) throw new BadRequestException('Unknown ship type or audit type.');
    if (dto.checklistId) {
      const c = await this.db.checklist.findFirst({ where: { id: dto.checklistId, scheme } });
      if (!c) throw new NotFoundException('That checklist is not in this workspace.');
      if (c.status !== 'Published') throw new ConflictException('Only a published checklist can be assigned.');
    }
    const checklistId = dto.checklistId ?? null;
    const cell = { shipTypeId: s.id, auditTypeId: a.id };
    await this.db.$transaction([
      this.db.assignment.upsert({ where: { shipTypeId_auditTypeId: cell }, create: { scheme, ...cell, checklistId }, update: { checklistId } }),
      // This choice replaces a version that started before; one that starts later still does.
      this.db.assignmentChange.deleteMany({ where: { ...cell, startsOn: { lte: todayDate() } } }),
    ]);
    await this.log.record(actor, { action: 'matrix.assign', entity: 'assignment', entityId: `${s.code}|${a.code}`, scheme, after: { checklistId } });
    return { shipType: s.code, auditType: a.code, checklistId };
  }

  /* ---------- access ---------- */

  private canSeeAll = (a: Actor) => can(a, 'audits.viewAll');
  private isOwn = (a: Actor, audit: { auditorUserId: string | null }) => audit.auditorUserId === a.userId;

  /** The audit, if the person may see it. Others answer 404, as for a record in the other workspace. */
  private async load(actor: Actor, id: string) {
    const audit = assertInScheme(actor, await this.db.audit.findUnique({ where: { id }, include: AUDIT_INCLUDE }));
    if (!this.canSeeAll(actor) && !this.isOwn(actor, audit)) throw new NotFoundException();
    await this.warm([audit]);
    return audit;
  }

  private assertCanFill(actor: Actor, audit: { auditorUserId: string | null; status: string; scheme: SchemeKey }) {
    if (audit.status === 'Submitted' || audit.status === 'Approved') throw new ConflictException(`This ${words(audit.scheme).audit} is ${audit.status.toLowerCase()} and can no longer be changed.`);
    if (!can(actor, 'audits.fillAny') && !(can(actor, 'audits.fillOwn') && this.isOwn(actor, audit))) throw new ForbiddenException(`This ${words(audit.scheme).audit} is not assigned to you.`);
  }

  /** Question key by question id: findings point at questions by id, the console by key. Questions never change id, so this is kept. */
  private readonly keys = new Map<string, string>();
  private async warm(audits: { findings: { questionId: string | null }[] }[]) {
    const missing = audits.some((a) => a.findings.some((f) => f.questionId && !this.keys.has(f.questionId)));
    if (!missing) return;
    for (const q of await this.db.question.findMany({ select: { id: true, key: true } })) this.keys.set(q.id, q.key);
  }

  /** Staff names by sign-in user id, for the audits' "person" (the console shows names). */
  private async names(ids: (string | null)[]) {
    const userIds = [...new Set(ids.filter((x): x is string => !!x))];
    const rows = userIds.length ? await this.db.staff.findMany({ where: { userId: { in: userIds } }, select: { userId: true, name: true } }) : [];
    return new Map(rows.map((r) => [r.userId!, r.name]));
  }
  private async nameOf(id: string | null) { return id ? (await this.names([id])).get(id) : undefined; }

  /** People who can take an audit in this workspace: active staff with audits.fillOwn. */
  async auditors(scheme: SchemeKey) {
    const rows = await this.db.staff.findMany({ where: { status: 'Active', schemes: { has: scheme }, userId: { not: null } }, orderBy: { name: 'asc' } });
    return rows.filter((r) => permissionsFor(r.roles).includes('audits.fillOwn')).map((r) => ({ userId: r.userId!, name: r.name }));
  }

  private async checklistKeyOf(checklistId: string) {
    const c = await this.db.checklist.findUnique({ where: { id: checklistId }, select: { key: true, version: true } });
    return c ? `${c.key} v${c.version}` : undefined;
  }

  /* ---------- audits ---------- */

  async list(actor: Actor, scheme: SchemeKey) {
    const rows = await this.db.audit.findMany({
      where: { scheme, ...(this.canSeeAll(actor) ? {} : { auditorUserId: actor.userId }) },
      include: AUDIT_INCLUDE, orderBy: [{ plannedDate: 'desc' }, { ref: 'desc' }],
    });
    await this.warm(rows);
    const names = await this.names(rows.map((r) => r.auditorUserId));
    const notes = await this.returnNotes(rows);
    return rows.map((r) => ({ ...auditShape(r, undefined, names.get(r.auditorUserId ?? ''), this.keys), returnNote: notes.get(r.id) ?? null }));
  }

  /**
   * The shared calendar: every audit and ship waste visit in a period, also a colleague's. Only who, where and when;
   * the audit itself stays closed to other surveyors (load).
   */
  async calendar(scheme: SchemeKey, from: string, to: string) {
    const start = date(from), end = date(to);
    if (end < start || end.getTime() - start.getTime() > 100 * 864e5) throw new BadRequestException('Choose a period of at most 100 days.');
    const [audits, waste] = await Promise.all([
      this.db.audit.findMany({
        // An audit of several days can start before the period.
        where: { scheme, plannedDate: { gte: new Date(start.getTime() - 60 * 864e5), lte: end } },
        select: { id: true, ref: true, auditorUserId: true, plannedDate: true, days: true, place: true, status: true, vessel: { select: { name: true, ref: true } }, auditType: { select: { code: true } } },
        orderBy: [{ plannedDate: 'asc' }, { ref: 'asc' }],
      }),
      scheme === 'sea' ? this.db.shipWasteVerification.findMany({
        where: { visitOn: { gte: start, lte: end }, closedOn: null }, orderBy: { visitOn: 'asc' },
        select: { id: true, imo: true, name: true, verifierId: true, visitOn: true, verifiedOn: true, port: true, vessel: { select: { name: true } } },
      }) : [],
    ]);
    const names = await this.names([...audits.map((a) => a.auditorUserId), ...waste.map((w) => w.verifierId)]);
    return [
      ...audits.filter((a) => a.plannedDate.getTime() + (Math.max(1, a.days) - 1) * 864e5 >= start.getTime()).map((a) => ({
        id: a.id, kind: 'audit' as const, ref: a.ref, vessel: a.vessel.name, vesselRef: a.vessel.ref, auditType: a.auditType.code,
        person: names.get(a.auditorUserId ?? '') ?? '', date: day(a.plannedDate)!, days: a.days, place: a.place, status: STATUS_LABEL[a.status],
      })),
      ...waste.map((w) => ({
        id: w.id, kind: 'ship-waste' as const, ref: null, vessel: w.vessel?.name ?? w.name ?? '', vesselRef: w.imo, auditType: null,
        person: names.get(w.verifierId ?? '') ?? '', date: day(w.visitOn)!, days: 1, place: w.port, status: w.verifiedOn ? 'Visited' : 'Planned',
      })),
    ];
  }

  /** Why a reviewer sent an audit back, for audits that are being corrected now. Read from the activity log, where returnToAuditor keeps it. */
  private async returnNotes(audits: { id: string; status: string }[]) {
    const ids = audits.filter((a) => a.status === 'InProgress').map((a) => a.id);
    const rows = ids.length ? await this.db.auditLog.findMany({ where: { entity: 'audit', action: 'audit.return', entityId: { in: ids } }, orderBy: { at: 'asc' }, select: { entityId: true, after: true } }) : [];
    return new Map(rows.map((r) => [r.entityId!, (r.after as { note?: string | null } | null)?.note ?? null]));
  }

  async get(actor: Actor, id: string) {
    const audit = await this.load(actor, id);
    const notes = await this.returnNotes([audit]);
    return { ...auditShape(audit, await this.checklistKeyOf(audit.checklistId), await this.nameOf(audit.auditorUserId), this.keys), returnNote: notes.get(audit.id) ?? null };
  }

  async plan(actor: Actor, scheme: SchemeKey, dto: PlanAuditDto) {
    const vessel = await this.db.vessel.findFirst({ where: { id: dto.vesselId, scheme } });
    if (!vessel) throw new NotFoundException(`That ${words(scheme).unit} is not in this scheme.`);
    const auditType = await this.db.auditType.findUnique({ where: { scheme_code: { scheme, code: dto.auditType } } });
    if (!auditType) throw new BadRequestException(`Unknown audit type "${dto.auditType}".`);
    // The version in use on the planned date: the last one that started by then, otherwise the assigned one.
    const pair = { shipTypeId: vessel.shipTypeId, auditTypeId: auditType.id };
    const started = await this.db.assignmentChange.findFirst({ where: { ...pair, startsOn: { lte: date(dto.plannedDate) } }, orderBy: { startsOn: 'desc' }, include: { checklist: true } });
    const cell = started ?? await this.db.assignment.findUnique({ where: { shipTypeId_auditTypeId: pair }, include: { checklist: true } });
    if (!cell?.checklist || cell.checklist.status !== 'Published') throw new ConflictException(`No checklist is assigned to this ${words(scheme).unit} type and ${words(scheme).audit} type. Ask an administrator to assign one.`);
    // Surveyors, inspectors and office auditors plan for themselves only; the certification team plans for anyone.
    if (!this.canSeeAll(actor)) {
      if (dto.auditorUserId && dto.auditorUserId !== actor.userId) throw new ForbiddenException(`You can only plan an ${words(scheme).audit} for yourself.`);
      dto.auditorUserId = actor.userId;
    }
    if (dto.auditorUserId) {
      const s = await this.db.staff.findFirst({ where: { userId: dto.auditorUserId, status: 'Active', schemes: { has: scheme } } });
      if (!s) throw new BadRequestException(`The ${words(scheme).person} is not an active staff member in this scheme.`);
    }
    const duplicate = await this.db.audit.findFirst({ where: { scheme, vesselId: vessel.id, auditTypeId: auditType.id, plannedDate: date(dto.plannedDate), status: { notIn: ['Submitted', 'Approved'] } }, select: { ref: true } });
    if (duplicate) throw new ConflictException(`${duplicate.ref} is already planned for this ${words(scheme).unit}, ${words(scheme).audit} type and date.`);
    const person = await this.nameOf(dto.auditorUserId ?? null);
    // The ship's accepted application, if it has one: this audit is one of its steps. A certification survey is never a step of a Ship Waste module application.
    const application = await this.db.application.findFirst({ where: { scheme, vesselId: vessel.id, status: 'InProgress', stage: { gt: 1 }, programme: { not: SHIP_WASTE } }, orderBy: { submittedAt: 'desc' }, select: { id: true } });
    const prefix = scheme === 'sea' ? 'AUD-S-' : 'AUD-I-';
    return this.db.$transaction(async (tx) => {
      const last = await tx.audit.findMany({ where: { ref: { startsWith: prefix } }, select: { ref: true } });
      const next = Math.max(1000, ...last.map((r) => Number(r.ref.slice(prefix.length)) || 0)) + 1;
      const created = await tx.audit.create({
        data: {
          scheme, ref: `${prefix}${next}`, vesselId: vessel.id, auditTypeId: auditType.id, checklistId: cell.checklist!.id, auditorUserId: dto.auditorUserId,
          plannedDate: date(dto.plannedDate), place: dto.place, days: dto.days ?? 1, applicationId: application?.id ?? null,
        },
        include: AUDIT_INCLUDE,
      });
      await this.log.record(actor, { action: 'audit.plan', entity: 'audit', entityId: created.id, scheme, after: { ref: created.ref, vessel: vessel.name, auditType: auditType.code, plannedDate: dto.plannedDate, auditorUserId: dto.auditorUserId ?? null } }, tx);
      return { row: created, shape: auditShape(created, `${cell.checklist!.key} v${cell.checklist!.version}`, person, this.keys) };
    }).then(async ({ row, shape }) => {
      await this.mailAssigned(actor, row, person);
      return { ...shape, emailedTo: dto.notifyClient === false ? [] : await this.mailPlanned(row, person, false) };
    });
  }

  async reschedule(actor: Actor, id: string, dto: RescheduleAuditDto) {
    const audit = await this.load(actor, id);
    if (audit.status === 'Submitted' || audit.status === 'Approved') throw new ConflictException(`A submitted ${words(audit.scheme).audit} cannot be rescheduled.`);
    if (!this.canSeeAll(actor) && dto.auditorUserId && dto.auditorUserId !== actor.userId) throw new ForbiddenException(`You can only keep an ${words(audit.scheme).audit} assigned to yourself.`);
    if (dto.auditorUserId) {
      const s = await this.db.staff.findFirst({ where: { userId: dto.auditorUserId, status: 'Active', schemes: { has: audit.scheme } } });
      if (!s) throw new BadRequestException(`The ${words(audit.scheme).person} is not an active staff member in this scheme.`);
    }
    const ck = await this.checklistKeyOf(audit.checklistId);
    const person = await this.nameOf(dto.auditorUserId ?? audit.auditorUserId);
    return this.db.$transaction(async (tx) => {
      const updated = await tx.audit.update({
        where: { id }, include: AUDIT_INCLUDE,
        data: { plannedDate: dto.plannedDate ? date(dto.plannedDate) : undefined, auditorUserId: dto.auditorUserId, place: dto.place, days: dto.days, ...(dto.plannedDate ? { confirmation: 'Proposed', requestedDate: null, requestNote: null } : {}) },
      });
      await this.log.record(actor, { action: 'audit.reschedule', entity: 'audit', entityId: id, scheme: audit.scheme, before: { plannedDate: audit.plannedDate.toISOString().slice(0, 10), auditorUserId: audit.auditorUserId }, after: { ...dto } }, tx);
      return { row: updated, shape: auditShape(updated, ck, person, this.keys) };
    }).then(async ({ row, shape }) => {
      const changed = +row.plannedDate !== +audit.plannedDate || row.place !== audit.place || row.days !== audit.days;
      // A new auditor, or the same auditor with a new date or place, hears about it.
      if (row.auditorUserId !== audit.auditorUserId || changed) await this.mailAssigned(actor, row, person);
      return { ...shape, emailedTo: changed && dto.notifyClient !== false ? await this.mailPlanned(row, person, true) : [] };
    });
  }

  /** The documents around an audit and the staff notes. The letter belongs to whoever issues certificates. */
  async saveDocuments(actor: Actor, id: string, dto: SaveDocumentsDto) {
    const audit = await this.load(actor, id);
    if (!dto.done && dto.notes === undefined) throw new BadRequestException('Nothing to save.');
    const fills = can(actor, 'audits.fillAny') || (can(actor, 'audits.fillOwn') && this.isOwn(actor, audit));
    if (dto.done && !(dto.done === 'letter' ? can(actor, 'certificates.issue') : fills)) throw new ForbiddenException('You cannot mark this document as done.');
    if (dto.notes !== undefined && !fills && !can(actor, 'audits.plan')) throw new ForbiddenException(`You cannot change the notes of this ${words(audit.scheme).audit}.`);
    if (dto.done === 'agenda' ? false : dto.done === 'note' ? audit.status === 'Planned' : dto.done && audit.status !== 'Approved') throw new ConflictException(`This document comes later in the ${words(audit.scheme).audit}.`);
    const today = date(new Date().toISOString().slice(0, 10));
    const on = dto.done === 'agenda' ? { agendaOn: today } : dto.done === 'note' ? { noteOn: today } : dto.done === 'report' ? { reportOn: today } : dto.done === 'letter' ? { letterOn: today } : {};
    const ck = await this.checklistKeyOf(audit.checklistId);
    const person = await this.nameOf(audit.auditorUserId);
    return this.db.$transaction(async (tx) => {
      const row = await tx.audit.update({ where: { id }, include: AUDIT_INCLUDE, data: { ...on, ...(dto.notes !== undefined ? { notes: dto.notes.trim() || null } : {}) } });
      await this.log.record(actor, { action: 'audit.documents', entity: 'audit', entityId: id, scheme: audit.scheme, after: { done: dto.done ?? null, notes: dto.notes !== undefined ? 'changed' : null } }, tx);
      return auditShape(row, ck, person, this.keys);
    });
  }

  /* ---------- answers and engines ---------- */

  async saveAnswers(actor: Actor, id: string, dto: SaveAnswersDto) {
    const audit = await this.load(actor, id);
    this.assertCanFill(actor, audit);
    const items = await this.db.checklistItem.findMany({ where: { checklistId: audit.checklistId }, select: { questionId: true, question: { select: { key: true } } } });
    const byKey = new Map(items.map((i) => [i.question.key, i.questionId]));
    const unknown = dto.answers.filter((a) => !byKey.has(a.question)).map((a) => a.question);
    if (unknown.length) throw new BadRequestException(`Not in this audit's checklist: ${unknown.slice(0, 5).join(', ')}.`);
    const existing = new Map(audit.answers.map((a) => [a.item.question.key, a]));
    const stale = dto.answers.filter((a) => a.version !== undefined && (existing.get(a.question)?.version ?? 0) !== a.version).map((a) => a.question);
    if (stale.length) throw new ConflictException(`Somebody saved these answers first: ${stale.slice(0, 5).join(', ')}. Reload and try again.`);
    const ck = await this.checklistKeyOf(audit.checklistId);
    const person = await this.nameOf(audit.auditorUserId);
    return this.db.$transaction(async (tx) => {
      // New answers in one insert; only answers that already exist are updated one by one.
      const fresh = dto.answers.filter((a) => !existing.has(a.question));
      if (fresh.length) await tx.answer.createMany({ data: fresh.map((a) => ({ auditId: id, checklistId: audit.checklistId, questionId: byKey.get(a.question)!, value: a.value ?? null, pts: a.pts ?? null, remark: a.remark, photos: a.photos ?? 0, asked: a.asked ?? [], updatedBy: actor.userId })) });
      for (const a of dto.answers.filter((x) => existing.has(x.question))) {
        await tx.answer.update({ where: { auditId_questionId: { auditId: id, questionId: byKey.get(a.question)! } }, data: { value: a.value, pts: a.value === undefined ? undefined : (a.value === 'pts' ? a.pts ?? 0 : null), remark: a.remark, photos: a.photos, asked: a.asked, updatedBy: actor.userId, version: { increment: 1 } } });
      }
      if (audit.status === 'Planned') await tx.audit.update({ where: { id }, data: { status: 'InProgress' } });
      await this.log.record(actor, { action: 'audit.answers', entity: 'audit', entityId: id, scheme: audit.scheme, after: { saved: dto.answers.length } }, tx);
      return auditShape(await tx.audit.findUniqueOrThrow({ where: { id }, include: AUDIT_INCLUDE }), ck, person, this.keys);
    }, { timeout: 30_000 });
  }

  async saveEngines(actor: Actor, id: string, dto: SaveEnginesDto) {
    const audit = await this.load(actor, id);
    this.assertCanFill(actor, audit);
    const checklist = await this.db.checklist.findUniqueOrThrow({ where: { id: audit.checklistId }, select: { engines: true } });
    if (!checklist.engines) throw new BadRequestException('This checklist has no engine table.');
    const ck = await this.checklistKeyOf(audit.checklistId);
    const person = await this.nameOf(audit.auditorUserId);
    return this.db.$transaction(async (tx) => {
      await tx.engine.deleteMany({ where: { auditId: id } });
      await tx.engine.createMany({
        data: dto.engines.map((e, position) => ({
          auditId: id, position, name: e.name, application: e.app, fuel: e.fuel, afterTreatment: e.after, nox: LEVEL[e.nox], pm: LEVEL[e.pm],
          kw: e.kw ? e.kw : null, hours: e.hours ? e.hours : null,
        })),
      });
      if (audit.status === 'Planned') await tx.audit.update({ where: { id }, data: { status: 'InProgress' } });
      await this.log.record(actor, { action: 'audit.engines', entity: 'audit', entityId: id, scheme: audit.scheme, after: { engines: dto.engines.length } }, tx);
      return auditShape(await tx.audit.findUniqueOrThrow({ where: { id }, include: AUDIT_INCLUDE }), ck, person, this.keys);
    });
  }

  /* ---------- submit, approve, return ---------- */

  /** The official score: calculated here with the shared scoring engine, never taken from the screen. */
  private async score(audit: Awaited<ReturnType<AuditsService['load']>>) {
    const row = await this.db.checklist.findUniqueOrThrow({ where: { id: audit.checklistId }, include: CHECKLIST_INCLUDE });
    const checklist: ChecklistShape = checklistShape(row);
    const questions = await this.db.question.findMany({ where: { scheme: audit.scheme, key: { in: checklist.items } }, include: QUESTION_INCLUDE });
    const elements = [...new Map(questions.map((q) => [q.element.id, q.element])).values()].map((e) => elementShape({ ...e, section: e.section }));
    const ix = makeIndex({ questions: questions.map(questionShape), elements });
    const a = auditShape(audit);
    const result = scoreAudit(audit.scheme, ix, checklist, { answers: a.answers, engines: a.engines }, { type: audit.vessel.shipType.code });
    return { result, total: result.score + (result.engine?.score ?? 0) };
  }

  /** The official score of an audit, for reports and benchmarking. No access check: the caller checks the workspace. */
  async officialScore(id: string) {
    const audit = await this.db.audit.findUniqueOrThrow({ where: { id }, include: AUDIT_INCLUDE });
    const { result } = await this.score(audit);
    return { result: result.result, tone: result.tone, pct: result.max ? Math.round((result.score / result.max) * 100) : 0 };
  }

  /** Planned → In progress: the surveyor starts the audit once it has been planned. */
  async start(actor: Actor, id: string) {
    const audit = await this.load(actor, id);
    this.assertCanFill(actor, audit);
    if (audit.status !== 'Planned') throw new ConflictException(audit.status === 'InProgress' ? `This ${words(audit.scheme).audit} has started already.` : `This ${words(audit.scheme).audit} can no longer be started.`);
    const ck = await this.checklistKeyOf(audit.checklistId);
    const person = await this.nameOf(audit.auditorUserId);
    return this.db.$transaction(async (tx) => {
      const row = await tx.audit.update({ where: { id }, include: AUDIT_INCLUDE, data: { status: 'InProgress' } });
      await this.log.record(actor, { action: 'audit.start', entity: 'audit', entityId: id, scheme: audit.scheme, after: { ref: audit.ref } }, tx);
      return auditShape(row, ck, person, this.keys);
    });
  }

  async submit(actor: Actor, id: string) {
    const audit = await this.load(actor, id);
    this.assertCanFill(actor, audit);
    const { result, total } = await this.score(audit);
    if (result.answered < result.total) throw new ConflictException(`${result.total - result.answered} ${result.total - result.answered === 1 ? 'requirement is' : 'requirements are'} still open. Answer all of them before submitting.`);
    const ck = await this.checklistKeyOf(audit.checklistId);
    const person = await this.nameOf(audit.auditorUserId);
    return this.db.$transaction(async (tx) => {
      // Every negative answer ("No" / "Not OK") is a finding on this ship, so it reaches the Findings list.
      // A finding the auditor already raised on that question is kept as it is.
      const raised = new Set((await tx.finding.findMany({ where: { auditId: id, status: { not: 'Closed' }, questionId: { not: null } }, select: { questionId: true } })).map((f) => f.questionId));
      for (const a of audit.answers) {
        if (!a.value || !['no', 'nok'].includes(a.value) || raised.has(a.item.questionId)) continue;
        const f = await tx.finding.create({ data: { scheme: audit.scheme, auditId: id, questionId: a.item.questionId, severity: 'Major', text: a.item.text, raisedBy: actor.userId } });
        await this.log.record(actor, { action: 'finding.raise', entity: 'finding', entityId: f.id, scheme: audit.scheme, after: { audit: audit.ref, question: a.item.question.key, severity: f.severity, auto: 'negative answer on submit' } }, tx);
      }
      const updated = await tx.audit.update({ where: { id }, include: AUDIT_INCLUDE, data: { status: 'Submitted', score: total, submittedAt: new Date(), version: { increment: 1 } } });
      await this.log.record(actor, { action: 'audit.submit', entity: 'audit', entityId: id, scheme: audit.scheme, after: { score: total, result: result.result } }, tx);
      await this.advanceApplication(tx, actor, updated, 'submitted');
      return { row: updated, shape: auditShape(updated, ck, person, this.keys) };
    }).then(async ({ row, shape }) => {
      // The reviewers of the workspace hear that an audit is waiting for them.
      const reviewers = await staffWith(this.db, row.scheme, 'audits.review', { except: actor.userId });
      if (reviewers.length) {
        const s = await this.officialScore(id);
        await this.mail.send(auditSubmitted({
          to: reviewers.map((r) => r.email), scheme: row.scheme, ref: row.ref, vessel: row.vessel.name, type: row.auditType.name, by: actor.name,
          result: s.result, pct: s.pct, findings: row.findings.filter((f) => f.status !== 'Closed').length, url: `${this.mail.consoleUrl}/${row.scheme}/audits/sheet/?id=${row.id}`,
        }));
      }
      return shape;
    });
  }

  async approve(actor: Actor, id: string) {
    const audit = await this.load(actor, id);
    if (audit.status !== 'Submitted') throw new ConflictException(`Only a submitted ${words(audit.scheme).audit} can be approved.`);
    const ck = await this.checklistKeyOf(audit.checklistId);
    const person = await this.nameOf(audit.auditorUserId);
    return this.db.$transaction(async (tx) => {
      const updated = await tx.audit.update({ where: { id }, include: AUDIT_INCLUDE, data: { status: 'Approved', approvedAt: new Date(), approvedBy: actor.userId, version: { increment: 1 } } });
      await this.log.record(actor, { action: 'audit.approve', entity: 'audit', entityId: id, scheme: audit.scheme, after: { score: audit.score } }, tx);
      await this.advanceApplication(tx, actor, updated, 'approved');
      return { row: updated, shape: auditShape(updated, ck, person, this.keys) };
    }).then(async ({ row, shape }) => {
      // The client gets the result and the findings to address.
      const s = await this.officialScore(id);
      const list = await vesselRecipients(this.db, row.vesselId), to = defaultTo(list);
      const emailedTo = await this.mail.send(auditResult({
        to, name: nameFor(list, to), scheme: row.scheme, ref: row.ref, vessel: row.vessel.name, type: row.auditType.name, date: row.plannedDate.toISOString().slice(0, 10), result: s.result, pct: s.pct,
        findings: row.findings.filter((f) => f.status !== 'Closed').map((f) => ({ severity: f.severity, text: f.text, due: f.dueDate ? f.dueDate.toISOString().slice(0, 10) : null })),
      }));
      return { ...shape, emailedTo };
    });
  }

  async returnToAuditor(actor: Actor, id: string, dto: ReturnAuditDto) {
    const audit = await this.load(actor, id);
    if (audit.status !== 'Submitted') throw new ConflictException(`Only a submitted ${words(audit.scheme).audit} can be returned.`);
    const ck = await this.checklistKeyOf(audit.checklistId);
    const person = await this.nameOf(audit.auditorUserId);
    return this.db.$transaction(async (tx) => {
      const updated = await tx.audit.update({ where: { id }, include: AUDIT_INCLUDE, data: { status: 'InProgress', score: null, submittedAt: null, version: { increment: 1 } } });
      await this.log.record(actor, { action: 'audit.return', entity: 'audit', entityId: id, scheme: audit.scheme, after: { note: dto.note ?? null } }, tx);
      return { ...auditShape(updated, ck, person, this.keys), returnNote: dto.note ?? null };
    });
  }

  /* ---------- findings ---------- */

  async findings(actor: Actor, scheme: SchemeKey) {
    const rows = await this.db.finding.findMany({
      where: { scheme, ...(this.canSeeAll(actor) ? {} : { audit: { auditorUserId: actor.userId } }) },
      include: { audit: { select: { ref: true, vessel: { select: { name: true } } } } }, orderBy: { createdAt: 'desc' },
    });
    return rows.map((f) => ({ ...findingShape(f), auditRef: f.audit.ref, vessel: f.audit.vessel.name }));
  }

  async raiseFinding(actor: Actor, auditId: string, dto: RaiseFindingDto) {
    const audit = await this.load(actor, auditId);
    if (audit.status === 'Approved') throw new ConflictException(`This ${words(audit.scheme).audit} is approved; findings can no longer be added.`);
    if (!can(actor, 'audits.fillAny') && !(can(actor, 'audits.fillOwn') && this.isOwn(actor, audit))) throw new ForbiddenException(`This ${words(audit.scheme).audit} is not assigned to you.`);
    let questionId: string | undefined;
    if (dto.question) {
      const item = await this.db.checklistItem.findFirst({ where: { checklistId: audit.checklistId, question: { key: dto.question } }, select: { questionId: true } });
      if (!item) throw new BadRequestException('That question is not in this audit\'s checklist.');
      questionId = item.questionId;
    }
    return this.db.$transaction(async (tx) => {
      const f = await tx.finding.create({ data: { scheme: audit.scheme, auditId, questionId, severity: dto.severity, text: dto.text.trim(), dueDate: dto.dueDate ? date(dto.dueDate) : null, raisedBy: actor.userId } });
      await this.log.record(actor, { action: 'finding.raise', entity: 'finding', entityId: f.id, scheme: audit.scheme, after: { audit: audit.ref, severity: f.severity } }, tx);
      return findingShape(f);
    });
  }

  /**
   * The audit sheet's "Raise finding" button: one finding per question. A severity raises it or changes it; null takes it
   * back. A finding the client has already answered cannot be taken back (close it instead).
   */
  async setQuestionFinding(actor: Actor, auditId: string, question: string, dto: SetFindingDto) {
    const audit = await this.load(actor, auditId);
    // A reviewer may raise or change findings while the submitted sheet is under review; everyone else only while it is being filled.
    if (!(audit.status === 'Submitted' && can(actor, 'audits.review'))) this.assertCanFill(actor, audit);
    const item = await this.db.checklistItem.findFirst({ where: { checklistId: audit.checklistId, question: { key: question } }, select: { questionId: true, text: true } });
    if (!item) throw new BadRequestException('That question is not in this audit\'s checklist.');
    const existing = await this.db.finding.findFirst({ where: { auditId, questionId: item.questionId, status: { not: 'Closed' } } });
    return this.db.$transaction(async (tx) => {
      if (dto.severity === null) {
        if (!existing) return { finding: null };
        if (existing.status === 'Responded' || existing.response) throw new ConflictException('The client has already answered this finding, so it cannot be withdrawn. Close it instead.');
        await tx.finding.delete({ where: { id: existing.id } });
        await this.log.record(actor, { action: 'finding.withdraw', entity: 'finding', entityId: existing.id, scheme: audit.scheme, before: { audit: audit.ref, question, severity: existing.severity } }, tx);
        return { finding: null };
      }
      if (existing) {
        const f = existing.severity === dto.severity ? existing : await tx.finding.update({ where: { id: existing.id }, data: { severity: dto.severity } });
        if (f !== existing) await this.log.record(actor, { action: 'finding.severity', entity: 'finding', entityId: f.id, scheme: audit.scheme, before: { severity: existing.severity }, after: { severity: f.severity } }, tx);
        return { finding: findingShape(f, question) };
      }
      const f = await tx.finding.create({ data: { scheme: audit.scheme, auditId, questionId: item.questionId, severity: dto.severity, text: item.text, raisedBy: actor.userId } });
      await this.log.record(actor, { action: 'finding.raise', entity: 'finding', entityId: f.id, scheme: audit.scheme, after: { audit: audit.ref, question, severity: f.severity } }, tx);
      return { finding: findingShape(f, question) };
    });
  }

  async closeFinding(actor: Actor, id: string, dto: CloseFindingDto) {
    const f = assertInScheme(actor, await this.db.finding.findUnique({ where: { id }, include: { audit: { select: { id: true, ref: true, status: true, vesselId: true, vessel: { select: { name: true } } } } } }));
    if (f.status === 'Closed') throw new ConflictException('This finding is already closed.');
    return this.db.$transaction(async (tx) => {
      const closed = await tx.finding.update({ where: { id }, data: { status: 'Closed', closedNote: dto.note.trim(), closedAt: new Date() } });
      await this.log.record(actor, { action: 'finding.close', entity: 'finding', entityId: id, scheme: f.scheme, before: { status: f.status }, after: { status: 'Closed' } }, tx);
      return closed;
    }).then(async (closed) => {
      // The client was told about the finding with the approved result, so they hear when it is closed. A finding of an
      // audit still being filled in or reviewed has not been sent to the client, so it is closed quietly.
      let emailedTo: string[] = [];
      if (f.audit.status === 'Approved') {
        const open = await this.db.finding.count({ where: { status: { not: 'Closed' }, audit: { vesselId: f.audit.vesselId } } });
        const list = await vesselRecipients(this.db, f.audit.vesselId), to = defaultTo(list);
        emailedTo = await this.mail.send(findingClosed({
          to, name: nameFor(list, to), scheme: f.scheme, vessel: f.audit.vessel.name, audit: f.audit.ref, severity: f.severity,
          text: f.text, closedOn: closed.closedAt!.toISOString().slice(0, 10), note: closed.closedNote ?? '', open,
        }));
      }
      return { ...findingShape(closed), emailedTo };
    });
  }
}
