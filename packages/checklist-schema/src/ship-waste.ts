/**
 * The Ship Waste module (Regulation (EU) 2022/91), shared by the API and the console so both follow the same steps.
 * Only for ship waste: company and ship certification does not use any of this.
 */

export interface WasteCriterion { n: number; code: string; text: string; annex: string; mandatory: boolean }

/** The ten criteria, in the wording of Green Award's verification report. */
export const WASTE_CRITERIA: WasteCriterion[] = [
  { n: 1, code: 'WASTEGA001', text: 'On-board segregation in accordance with Resolution MEPC.295(71) and ensured delivery to adequate port reception facilities that comply with Article 4(2)(d) of Directive (EU) 2019/883', annex: 'Annex V', mandatory: true },
  { n: 2, code: 'WASTEGA002', text: 'Environmentally sustainable purchasing policies (reduction of packaging materials such as bulk packaging and avoiding single use plastic)', annex: 'Annex V', mandatory: true },
  { n: 3, code: 'WASTEGA003', text: 'Use of alternative fuels and other energy sources during voyage to port of call or at berth (e.g. shore side electricity, wind, solar)', annex: 'Annex I', mandatory: false },
  { n: 4, code: 'WASTEGA004', text: 'Use of a White Box System < 5ppm (to control and monitor the bilge water discharge from the vessel)', annex: 'Annex I', mandatory: false },
  { n: 5, code: 'WASTEGA005', text: 'Oily water separator (OWS) < 5 ppm', annex: 'Annex I', mandatory: false },
  { n: 6, code: 'WASTEGA006', text: 'OWS < 5 ppm + alarm system and automatic stop for ships < 10 000GT', annex: 'Annex I', mandatory: false },
  { n: 7, code: 'WASTEGA007', text: 'Ship does not use oil filtering equipment for discharges, but segregates all bilge water and sludge and subsequently discharges them to port reception facilities', annex: 'Annex I', mandatory: false },
  { n: 8, code: 'WASTEGA008', text: 'Sewage treatment system in compliance with International Maritime Organisation Resolution MEPC.227(64) for all vessels, except for passenger ships when operating in Special Areas covered by Annex IV to the MARPOL Convention', annex: 'Annex IV', mandatory: false },
  { n: 9, code: 'WASTEGA009', text: 'Ship does not discharge any sewage into the sea and delivers all of its untreated and/or treated sewage and/or sewage sludge to port reception facilities', annex: 'Annex IV', mandatory: false },
  { n: 10, code: 'WASTEGA010', text: 'On-board reuse and recycling', annex: 'Annex V', mandatory: false },
];

/**
 * What has to happen next: the survey team verifies on board, certification assesses, a manager approves, the report is
 * issued, the client answers whether the result may be published, and the ship goes on the list for the stakeholders.
 */
export const WASTE_STEPS = ['verify', 'assess', 'approve', 'issue', 'client', 'publish'] as const;
export type WasteStep = (typeof WASTE_STEPS)[number];

/** One verification of one ship, from its start to its place in the register. Dates are yyyy-mm-dd. */
export interface WasteRecord {
  id: string; imo: string; name: string | null; type: string | null;
  company: string | null; companyId: string | null; vesselId: string | null;
  /** Numbers of the criteria the ship meets, and of those that do not apply to it. Any other is not met. */
  met: number[]; na: number[]; remarks: string | null;
  /** Set once the report is issued. */
  issued: string | null; validUntil: string | null;
  /** The application it came from; null when staff started it for a certified ship. */
  applicationRef: string | null;
  /** The ship's Green Award certificate now. */
  certificate: 'valid' | 'withdrawn' | 'none';
  /** Null for records taken over from Green Award's own list: they have no steps to do. */
  started: string | null;
  visitOn: string | null; port: string | null; verifierId: string | null; verifier: string | null;
  verifiedOn: string | null;
  assessor: string | null; assessedOn: string | null;
  approver: string | null; approvedOn: string | null;
  /** Whether the client agrees that the result is published. Null until they answer. */
  clientAgrees: boolean | null; clientOn: string | null; publishedOn: string | null;
  /** Stopped without a report. */
  closedOn: string | null; closedNote: string | null;
  /** Why the result was sent back to the survey team. */
  returnNote: string | null;
}

export type WasteProgress = Pick<WasteRecord, 'started' | 'closedOn' | 'verifiedOn' | 'assessedOn' | 'approvedOn' | 'issued' | 'clientAgrees' | 'publishedOn'>;

/** The next step, or null when there is nothing left to do. */
export function wasteStep(r: WasteProgress): WasteStep | null {
  if (!r.started || r.closedOn) return null;
  if (!r.verifiedOn) return 'verify';
  if (!r.assessedOn) return 'assess';
  if (!r.approvedOn) return 'approve';
  if (!r.issued) return 'issue';
  if (r.clientAgrees === null) return 'client';
  return r.clientAgrees && !r.publishedOn ? 'publish' : null;
}

/** A report is only issued when the ship meets both mandatory criteria. */
export const mandatoryMet = (r: Pick<WasteRecord, 'met'>) => WASTE_CRITERIA.every((c) => !c.mandatory || r.met.includes(c.n));

/** The report is valid for 3 years: the same day, three years on (29 February becomes 28 February). */
export function wasteExpiry(issued: string): string {
  const [y, m, d] = issued.split('-').map(Number) as [number, number, number];
  const last = new Date(Date.UTC(y + 3, m, 0)).getUTCDate();
  return `${y + 3}-${String(m).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`;
}

/**
 * Ships on the list for the ports and other stakeholders: the newest report of each ship, still valid, with the client's
 * agreement. Records taken over from Green Award's own list were published already.
 */
export function wasteListed<T extends WasteRecord>(records: T[], today: string): T[] {
  const latest = new Map<string, T>();
  for (const r of records) {
    if (!r.issued || r.closedOn) continue;
    const had = latest.get(r.imo);
    if (!had || r.issued > had.issued!) latest.set(r.imo, r);
  }
  return [...latest.values()]
    .filter((r) => r.validUntil! >= today && (!r.started || r.clientAgrees === true))
    .sort((a, b) => (a.name ?? a.imo).localeCompare(b.name ?? b.imo));
}
