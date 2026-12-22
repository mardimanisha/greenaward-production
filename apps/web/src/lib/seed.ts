/**
 * Starting data for the front end until the API exists.
 * Checklist content is GAF's real data (public/data/gaf-checklists.json); ships, people and answers are samples.
 */
import { applies, makeIndex, type Answer, type Audit, type AuditStatus, type BankIndex, type Checklist, type ChecklistData, type Element, type Engine, type Question, type SchemeKey, type Scope, type Section, type Vessel, type WasteRecord } from '@gaf/checklist-schema';
import { limitsFor, type EngineConfig } from '@gaf/scoring-engine';
import { sampleApplications, type Application } from './applications';
import type { RegisterVessel } from './api-data';
import type { ScheduledChecklist } from './assignments';
import { SCHEMES, type AuditType, type ShipType } from './schemes';
import { sampleDay } from './sample-date';

export interface SchemeData {
  questions: Question[];
  sections: Section[];
  elements: Element[];
  checklists: Checklist[];
  /** `${shipType}|${auditType}` → checklist id */
  assignments: Record<string, string | null>;
  /** Signed in: the service keeps interviewees and improvement notes and can delete checklists (an older one cannot). */
  checklistTools?: boolean;
  /** New versions that replace the assigned checklist from a date (undefined in API mode = the API cannot keep dates yet). */
  scheduled?: ScheduledChecklist[];
  audits: Audit[];
  applications: Application[];
  /** Sea: the Ship Waste module records of the role preview, once a step was taken (undefined = the samples). */
  waste?: WasteRecord[];
  /** Ships added by accepting an application. */
  registered: Vessel[];
  /** Role preview: ship details changed on the Ships page, by ship id. */
  shipEdits?: Record<string, Partial<RegisterVessel>>;
  seq: number;
  /** Inland: the engine table's points and option lists, as edited in the question bank (undefined = GAF defaults). */
  engineCfg?: EngineConfig;
  /** Vessel and inspection types edited on the Types page (undefined = the built-in list). */
  shipTypes?: ShipType[];
  auditTypes?: AuditType[];
  /** Tags and interview roles edited under Edit lists in the question bank (undefined = the starting list). */
  tagList?: string[];
  roleList?: Partial<Record<Scope, string[]>>;
}
export type PlatformData = Record<SchemeKey, SchemeData>;

/**
 * Data saved in this browser by an earlier version: the one Sea audit type "annual" became Annual 1, Annual 2 and Intermediate,
 * and Inland gained the Interim inspection. Safe to run on data that is already current.
 */
export function migrateSaved(data: PlatformData, fresh?: PlatformData): PlatformData {
  const SPLIT = ['annual1', 'annual2', 'intermediate'];
  const sea = data.sea;
  const swap = (ids: string[]) => (ids.includes('annual') ? [...ids.filter((x) => x !== 'annual'), ...SPLIT.filter((x) => !ids.includes(x))] : ids);
  const assignments = { ...sea.assignments };
  for (const [k, v] of Object.entries(sea.assignments)) {
    if (!k.endsWith('|annual')) continue;
    delete assignments[k];
    for (const t of SPLIT) assignments[`${k.slice(0, -'annual'.length)}${t}`] ??= v;
  }
  const seaTypes = sea.auditTypes?.some((t) => t.id === 'annual')
    ? sea.auditTypes.flatMap((t) => (t.id === 'annual' ? SCHEMES_SEA_SPLIT() : [t]))
    : sea.auditTypes;
  // Saved before some of the sample applications were added: put those in.
  const withSamples = (saved: Application[], scheme: SchemeKey) => [...saved, ...sampleApplications(scheme).filter((s) => !saved.some((a) => a.id === s.id))];
  const inland = data.inland;
  const inlandTypes = inland.auditTypes && !inland.auditTypes.some((t) => t.id === 'interim')
    ? inland.auditTypes.flatMap((t) => (t.id === 'initial' ? [t, INTERIM()] : [t]))
    : inland.auditTypes;
  // Saved before versions knew which checklist they belong to: the same name is the same checklist.
  const keyed = (list: Checklist[]) => list.map((c) => (c.key ? c : { ...c, key: list.find((x) => x.name === c.name)!.id }));
  return {
    sea: { ...sea, applications: withSamples(sea.applications, 'sea'), assignments, auditTypes: seaTypes, audits: [...sea.audits, ...(fresh?.sea.audits ?? []).filter((a) => LATER_AUDITS.includes(a.id) && !sea.audits.some((x) => x.id === a.id))].map((a) => (a.auditType === 'annual' ? { ...a, auditType: 'annual1' } : a)), checklists: keyed(sea.checklists).map((c) => ({ ...c, auditTypes: swap(c.auditTypes) })) },
    inland: {
      ...inland, applications: withSamples(inland.applications, 'inland'), auditTypes: inlandTypes,
      checklists: keyed(inland.checklists).map((c) => (c.auditTypes.includes('initial') && !c.auditTypes.includes('interim') && c.id === 'CLI01' ? { ...c, auditTypes: ['initial', 'interim', ...c.auditTypes.filter((x) => x !== 'initial')] } : c)),
      assignments: Object.fromEntries(Object.entries(inland.assignments).flatMap(([k, v]) => (k.endsWith('|initial') && !(`${k.slice(0, -'initial'.length)}interim` in inland.assignments) ? [[k, v], [`${k.slice(0, -'initial'.length)}interim`, v]] : [[k, v]]))),
    },
  };
}
/** Sample audits added after the first version: put in saved data that does not have them. */
const LATER_AUDITS = ['A096'];
const SCHEMES_SEA_SPLIT = () => SCHEMES.sea.auditTypes.filter((t) => ['annual1', 'annual2', 'intermediate'].includes(t.id));
const INTERIM = () => SCHEMES.inland.auditTypes.find((t) => t.id === 'interim')!;

function assign(sd: SchemeData) {
  for (const c of sd.checklists) for (const a of c.auditTypes) for (const t of c.shipTypes) sd.assignments[`${t}|${a}`] = c.id;
}

function sampleAnswers(ix: BankIndex, cl: Checklist, vesselType: string, fraction: number, offset = 0): Record<string, Answer> {
  const qs = cl.items.map((id) => ix.q.get(id)).filter((q): q is Question => !!q && applies(q, [vesselType]));
  const n = Math.round(qs.length * fraction);
  const out: Record<string, Answer> = {};
  qs.slice(0, n).forEach((q, at) => {
    const i = at + offset;
    let v: Answer['v'];
    if (q.type === 'basic') v = 'yes';
    else if (q.type === 'visual') v = i % 23 === 7 ? 'nok' : 'ok';
    else if (q.alt) v = 'no';
    else v = i % 9 === 4 ? 'no' : i % 31 === 11 ? 'na' : 'yes';
    const a: Answer = q.id.startsWith('IB-') && v !== 'na' ? { v: 'pts', pts: v === 'yes' ? q.points ?? 0 : 0 } : { v };
    if (at === 6) a.remark = 'Records sampled for the last three months; all complete.';
    if (at === 9) a.photos = 2;
    if (v === 'no' && i % 3 === 0) a.finding = i % 2 ? 'Minor' : 'Major';
    if (v === 'nok') a.finding = 'Observation';
    out[q.id] = a;
  });
  return out;
}

export function seed(raw: ChecklistData): PlatformData {
  const sea: SchemeData = { questions: raw.sea.questions, sections: raw.sea.sections, elements: raw.sea.elements, checklists: [], assignments: {}, audits: [], applications: sampleApplications('sea'), registered: [], seq: 110 };
  const inland: SchemeData = { questions: raw.inland.questions, sections: [], elements: raw.inland.elements, checklists: [], assignments: {}, audits: [], applications: sampleApplications('inland'), registered: [], seq: 205 };
  const ixS = makeIndex(sea), ixI = makeIndex(inland);

  const office = sea.questions.filter((q) => q.scope === 'office').map((q) => q.id);
  const ship = sea.questions.filter((q) => q.scope === 'ship').map((q) => q.id);
  sea.checklists = [
    { id: 'CLS01', key: 'CLS01', name: 'Oil tanker · Office audit', version: '2025 1.1', auditTypes: ['office'], shipTypes: ['oil'], items: office, limits: limitsFor(ixS, office), published: sampleDay('2026-01-15'), source: raw.source.sea.office },
    { id: 'CLS02', key: 'CLS02', name: 'Oil tanker · Ship survey', version: '2025 1.1', auditTypes: ['initial', 'annual1', 'annual2', 'intermediate', 'renewal'], shipTypes: ['oil'], items: ship, limits: limitsFor(ixS, ship), published: sampleDay('2026-01-15'), source: raw.source.sea.ship },
  ];
  const inItems = inland.questions.map((q) => q.id);
  inland.checklists = [
    { id: 'CLI01', key: 'CLI01', name: 'Inland navigation · Programme of Requirements', version: '2023', auditTypes: ['initial', 'interim', 'reinsp'], shipTypes: ['dry', 'tanker', 'container', 'push', 'sand', 'roro'], items: inItems, limits: limitsFor(ixI, inItems), engine: true, published: sampleDay('2023-06-01'), source: raw.source.inland.file },
  ];
  assign(sea);
  assign(inland);

  const make = (scheme: SchemeKey, sd: SchemeData, ix: BankIndex, id: string, ref: string, vesselId: string, auditType: string, person: string, date: string, status: AuditStatus, fraction: number, engines: Engine[] = [], offset = 0): Audit => {
    const vessel = SCHEMES[scheme].vessels.find((v) => v.id === vesselId)!;
    const checklistId = sd.assignments[`${vessel.type}|${auditType}`] ?? '';
    const cl = sd.checklists.find((c) => c.id === checklistId);
    return { id, ref, vesselId, auditType, checklistId, person, date, status, answers: cl ? sampleAnswers(ix, cl, vessel.type, fraction, offset) : {}, engines };
  };

  sea.audits = [
    make('sea', sea, ixS, 'A102', 'SUR-2026-0102', 'v1', 'initial', 'Rahul Menon', sampleDay('2026-11-20'), 'In progress', 0.4),
    make('sea', sea, ixS, 'A101', 'OFF-2026-0101', 'v10', 'office', 'Grace Okafor', sampleDay('2026-12-03'), 'Planned', 0),
    make('sea', sea, ixS, 'A103', 'SUR-2026-0103', 'v11', 'annual1', 'Tomás Ribeiro', sampleDay('2026-11-12'), 'Submitted', 1),
    make('sea', sea, ixS, 'A104', 'OFF-2026-0104', 'v11', 'office', 'Erik Lindqvist', sampleDay('2026-10-28'), 'Approved', 1),
    make('sea', sea, ixS, 'A105', 'SUR-2026-0105', 'v10', 'initial', 'Rahul Menon', sampleDay('2026-12-15'), 'Planned', 0),
    // An earlier survey of the same ship, so the statistics can show how its findings changed over the years.
    make('sea', sea, ixS, 'A096', 'SUR-2024-0096', 'v11', 'renewal', 'Tomás Ribeiro', sampleDay('2024-11-25'), 'Approved', 1, [], 4),
  ];
  const engA: Engine[] = [
    { name: 'Main engine 1', app: 'Drive', fuel: 'Diesel (fossil)', after: 'SCR+DPF', nox: 'CCR 2', pm: 'CCR 2', kw: '1100', hours: '3200' },
    { name: 'Generator', app: 'Generator', fuel: 'Diesel (fossil)', after: 'No', nox: 'CCR 2', pm: 'CCR 2', kw: '120', hours: '2500' },
    { name: 'Bow thruster', app: 'Bow thruster', fuel: 'Diesel (fossil)', after: 'No', nox: 'CCR 1', pm: 'CCR 1', kw: '350', hours: '400' },
  ];
  const engB: Engine[] = [
    { name: 'Main engine', app: 'Drive', fuel: 'Diesel (fossil)', after: 'No', nox: 'EU Stage V', pm: 'EU Stage V', kw: '900', hours: '3600' },
    { name: 'Generator', app: 'Generator', fuel: 'HVO (Biofuel)', after: 'No', nox: 'EU Stage V', pm: 'EU Stage V', kw: '90', hours: '2000' },
  ];
  const engC: Engine[] = [
    { name: 'Main engine', app: 'Drive', fuel: 'Diesel (fossil)', after: 'No', nox: 'CCR 2', pm: 'CCR 2', kw: '1200', hours: '3400' },
    { name: 'Generator', app: 'Generator', fuel: 'Diesel (fossil)', after: 'No', nox: 'CCR 1', pm: 'CCR 1', kw: '110', hours: '2600' },
  ];
  inland.audits = [
    make('inland', inland, ixI, 'B200', 'INS-2025-0200', 'i3', 'initial', 'Femke de Graaf', sampleDay('2025-12-09'), 'Approved', 1, engC),
    make('inland', inland, ixI, 'B201', 'INS-2026-0201', 'i1', 'initial', 'Lukas Becker', sampleDay('2026-11-21'), 'In progress', 0.5, engA),
    make('inland', inland, ixI, 'B202', 'INS-2026-0202', 'i2', 'initial', 'Julien Moreau', sampleDay('2026-11-10'), 'Submitted', 1, engB),
    make('inland', inland, ixI, 'B203', 'INS-2026-0203', 'i3', 'reinsp', 'Femke de Graaf', sampleDay('2026-12-08'), 'Planned', 0),
    make('inland', inland, ixI, 'B204', 'INS-2026-0204', 'i4', 'initial', 'Lukas Becker', sampleDay('2026-12-11'), 'Planned', 0),
  ];
  return { sea, inland };
}
