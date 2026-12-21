import type { Answer, Audit as AuditShape, Checklist as ChecklistShape, Element as ElementShape, Engine, Question as QuestionShape, Section as SectionShape } from '@gaf/checklist-schema';
import { elKey, secKey } from '@gaf/checklist-schema';
import type { Prisma } from '../../generated/prisma/client';

/** Converts database rows into the shapes the console, field app and scoring engine share (@gaf/checklist-schema). */
export const day = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);

export const QUESTION_INCLUDE = { element: { include: { section: true } } } satisfies Prisma.QuestionInclude;
type QuestionRow = Prisma.QuestionGetPayload<{ include: typeof QUESTION_INCLUDE }>;

export const questionShape = (q: QuestionRow): QuestionShape => ({
  id: q.key, code: q.code, scope: q.scope, type: q.type, section: q.element.section?.code ?? '', element: q.element.code,
  text: q.text, points: q.points ?? undefined, alt: q.alt || undefined, guidance: q.guidance ?? undefined, prompt: q.prompt ?? undefined,
  ship: q.allShipTypes ? 'all' : q.shipTypes, added: q.added || undefined,
});

type ElementRow = Prisma.ElementGetPayload<{ include: { section: true } }>;
export const elementShape = (e: ElementRow): ElementShape => ({
  key: elKey({ scope: e.scope, type: e.type, element: e.code }), code: e.code, name: e.name, section: e.section?.code,
  scope: e.scope, type: e.type, roles: e.roles, max: e.maxPoints ?? undefined, min: e.minPoints ?? undefined,
});

export const sectionShape = (s: Prisma.SectionGetPayload<object>): SectionShape => ({
  key: secKey({ scope: s.scope, type: s.type, section: s.code }), code: s.code, name: s.name, scope: s.scope, type: s.type,
});

export const CHECKLIST_INCLUDE = {
  items: { orderBy: { position: 'asc' }, include: { question: { select: { key: true } } } },
  limits: { include: { element: true } },
  assignments: { include: { shipType: true, auditType: true } },
  starts: { include: { shipType: true, auditType: true } },
} satisfies Prisma.ChecklistInclude;
export type ChecklistRow = Prisma.ChecklistGetPayload<{ include: typeof CHECKLIST_INCLUDE }>;

export const checklistShape = (c: ChecklistRow): ChecklistShape & { key: string; status: string; scheme: string } => ({
  id: c.id, key: c.key, scheme: c.scheme, status: c.status, name: c.name, version: c.version,
  auditTypes: [...new Set([...c.assignments, ...c.starts].map((a) => a.auditType.code))],
  shipTypes: [...new Set([...c.assignments, ...c.starts].map((a) => a.shipType.code))],
  items: c.items.map((i) => i.question.key),
  limits: Object.fromEntries(c.limits.map((l) => [elKey({ scope: l.element.scope, type: l.element.type, element: l.element.code }), { max: l.maxPoints, min: l.minPoints }])),
  engine: c.engines || undefined, published: day(c.publishedAt) ?? '', source: c.source ?? undefined, startsOn: day(c.starts[0]?.startsOn),
});

export const AUDIT_INCLUDE = {
  vessel: { include: { shipType: true, company: true } },
  auditType: true,
  answers: { include: { item: { include: { question: { select: { key: true } } } } } },
  engines: { orderBy: { position: 'asc' } },
  findings: { orderBy: { createdAt: 'asc' } },
} satisfies Prisma.AuditInclude;
export type AuditRow = Prisma.AuditGetPayload<{ include: typeof AUDIT_INCLUDE }>;

export const answersShape = (rows: AuditRow['answers']): Record<string, Answer & { version: number }> =>
  Object.fromEntries(rows.map((a) => [a.item.question.key, { v: a.value ?? undefined, pts: a.pts ?? undefined, remark: a.remark ?? undefined, photos: a.photos || undefined, asked: a.asked.length ? a.asked : undefined, version: a.version }]));

export const enginesShape = (rows: AuditRow['engines']): Engine[] => rows.map((e) => ({
  name: e.name, app: e.application, fuel: e.fuel, after: e.afterTreatment, nox: e.nox === 'CCR1' ? 'CCR 1' : e.nox === 'CCR2' ? 'CCR 2' : e.nox === 'EUStageV' ? 'EU Stage V' : e.nox,
  pm: e.pm === 'CCR1' ? 'CCR 1' : e.pm === 'CCR2' ? 'CCR 2' : e.pm === 'EUStageV' ? 'EU Stage V' : e.pm, kw: e.kw?.toString() ?? '', hours: e.hours?.toString() ?? '',
}));

export const STATUS_LABEL = { Planned: 'Planned', InProgress: 'In progress', Submitted: 'Submitted', Approved: 'Approved' } as const;

export const findingShape = (f: Prisma.FindingGetPayload<object>, questionKey?: string) => ({
  id: f.id, auditId: f.auditId, question: questionKey ?? null, severity: f.severity, text: f.text, dueDate: day(f.dueDate), status: f.status,
  response: f.response, respondedAt: f.respondedAt, closedNote: f.closedNote, closedAt: f.closedAt, createdAt: f.createdAt,
});

export const auditShape = (a: AuditRow, checklistKey?: string, person?: string, questionKeys?: Map<string, string>): AuditShape & Record<string, unknown> => ({
  id: a.id, ref: a.ref, scheme: a.scheme, vesselId: a.vesselId, vessel: { id: a.vessel.id, name: a.vessel.name, ref: a.vessel.ref, type: a.vessel.shipType.code, company: a.vessel.company.name },
  auditType: a.auditType.code, checklistId: a.checklistId, checklistKey, person: person ?? '', auditorUserId: a.auditorUserId,
  date: day(a.plannedDate)!, status: STATUS_LABEL[a.status], score: a.score, place: a.place, days: a.days, version: a.version,
  confirmation: a.confirmation, requestedDate: day(a.requestedDate), requestNote: a.requestNote,
  documents: { agenda: day(a.agendaOn), note: day(a.noteOn), report: day(a.reportOn), letter: day(a.letterOn), notes: a.notes },
  submittedAt: a.submittedAt, approvedAt: a.approvedAt, answers: answersShape(a.answers), engines: enginesShape(a.engines), findings: a.findings.map((f) => findingShape(f, questionKeys?.get(f.questionId ?? ''))),
});
