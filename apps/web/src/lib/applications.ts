/**
 * Applications waiting for Green Award: ships asking to be registered, and companies that signed up
 * in the Client Portal. Sample records until the public website and portal send them through the API.
 */
import type { SchemeKey, Vessel } from '@gaf/checklist-schema';
import { TODAY } from './format';
import { sampleDay } from './sample-date';

export type ApplicationStatus = 'New' | 'Under review' | 'More information needed' | 'Accepted' | 'Rejected';
export type ApplicationKind = 'ship' | 'company';

export interface ApplicationEvent { date: string; by: string; status: ApplicationStatus; note?: string }

export interface FormSection { title: string; rows: [string, string][] }

export interface Application {
  id: string;
  kind: ApplicationKind;
  ref: string;
  company: string;
  contact: string;
  email: string;
  received: string;
  source: 'Public website' | 'Client Portal';
  status: ApplicationStatus;
  /** For the Ship Waste module (Regulation (EU) 2022/91) instead of certification: verified on board, no survey or certificate. */
  shipWaste?: boolean;
  /** Ship applications only. */
  ship?: { name: string; type: string; number: string; flag: string };
  /** Company registrations only. */
  organisation?: { type: string; country: string };
  history: ApplicationEvent[];
  /** The application form as the client filled it in, section by section. */
  form?: FormSection[];
  /** Documents the client sent; `uploaded` is false when only the file's details reached Green Award. */
  files?: { id: string; name: string; size: number | null; uploaded: boolean }[];
  /** Seagoing, API mode: the application fee invoice made when it was accepted just now. */
  feeInvoice?: { number: string; financeNotified: boolean };
}

export const APPLICATION_STATUSES: ApplicationStatus[] = ['New', 'Under review', 'More information needed', 'Accepted', 'Rejected'];

export const applicationTone = (s: ApplicationStatus): string =>
  ({ New: 'brand', 'Under review': 'warn', 'More information needed': 'warn', Accepted: 'good', Rejected: 'bad' })[s];

/** The word staff and clients both see. The email to the client also says "not accepted". */
export const applicationStatusLabel = (s: ApplicationStatus): string => (s === 'Rejected' ? 'Not accepted' : s);

export const programmeLabel = (a: Application) => (a.shipWaste ? 'Ship Waste module' : 'Certification');

export const isOpen = (a: Application) => a.status !== 'Accepted' && a.status !== 'Rejected';

/** What certification checks in the initial review, before an application can be accepted. */
export const REVIEW_STEPS: [id: string, label: string][] = [
  ['form', 'Application form is complete'],
  ['documents', 'Documents received and checked'],
  ['parties', 'Company, owner and other parties checked'],
];
/** The ship's certification application that certification has not finished reviewing, if any. Ship Waste applications do not hold up a survey. */
export const underReview = (applications: Application[], ref: string): Application | undefined =>
  applications.find((a) => a.kind === 'ship' && !a.shipWaste && isOpen(a) && !!a.ship && sameShip(a.ship.number, ref));

export const applicationTitle = (a: Application) => a.ship?.name ?? a.company;

/** What a reviewer can do next from each status. */
export const NEXT_STATUSES: Record<ApplicationStatus, ApplicationStatus[]> = {
  New: ['Under review'],
  'Under review': ['Accepted', 'More information needed', 'Rejected'],
  'More information needed': ['Under review', 'Rejected'],
  Accepted: [],
  Rejected: [],
};

/** These decisions must say why, so the applicant can be told. */
export const needsNote = (s: ApplicationStatus) => s === 'More information needed' || s === 'Rejected';

export const decide = (a: Application, status: ApplicationStatus, by: string, note?: string): Application => ({
  ...a, status, history: [...a.history, { date: TODAY, by, status, ...(note ? { note } : {}) }],
});

/** IMO or ENI number as it is compared: "IMO 973 4512" and "9734512" are the same ship. */
export const shipNumber = (v: string) => v.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^(IMO|ENI)(?=\d)/, '');
export const sameShip = (a: string, b: string) => shipNumber(a) !== '' && shipNumber(a) === shipNumber(b);
const companyKey = (v: string) => v.trim().toLowerCase().replace(/[.,]/g, '').replace(/\s+/g, ' ');
export const sameCompany = (a: string, b: string) => companyKey(a) === companyKey(b);

/** The day it was accepted, or undefined. */
export const acceptedOn = (a: Application) => [...a.history].reverse().find((h) => h.status === 'Accepted')?.date;

export const vesselFrom = (a: Application): Vessel | null =>
  a.ship ? { id: `v-${a.id}`, name: a.ship.name, type: a.ship.type, ref: a.ship.number, company: a.company, flag: a.ship.flag } : null;

type Sample = Omit<Application, 'history' | 'status'> & { status?: ApplicationStatus; note?: string };

/** Adds the history that leads to each sample's status. */
function sample({ status = 'New', note, ...a }: Sample): Application {
  const history: ApplicationEvent[] = [{ date: a.received, by: a.contact, status: 'New' }];
  if (status !== 'New') history.push({ date: sampleDay('2026-11-18'), by: 'Manisha Mardi', status: 'Under review' });
  if (status === 'More information needed') history.push({ date: sampleDay('2026-11-19'), by: 'Manisha Mardi', status, note });
  return { ...a, status, history };
}

/** The Ship Waste module form as the portal sends it: the same sections and labels, with the empty fields left out. */
const wasteForm = (x: { applicant: string; company: string; relation: string; email: string; phone: string; ship: string; imo: string; type: string; gt: string; ismManager: string; motivation: string; remarks?: string }): FormSection[] => [
  { title: 'The applicant', rows: [['Applicant name', x.applicant], ['Company name', x.company], ['Relation to the ship', x.relation], ['Email (contact person)', x.email], ['Telephone', x.phone]] },
  { title: 'The ship', rows: [['Ship name', x.ship], ['IMO number', x.imo], ['Ship type', x.type], ['Gross tonnage', x.gt], ['ISM manager', x.ismManager]] },
  { title: 'Applying for', rows: [['Programme', 'Ship Waste module, Regulation (EU) 2022/91'], ['Motivation', x.motivation], ...(x.remarks ? [['Remarks', x.remarks] as [string, string]] : [])] },
  { title: 'Statement of agreement', rows: [['Agreed', 'Yes']] },
];

export const sampleApplications = (scheme: SchemeKey): Application[] => (scheme === 'sea'
  ? [
    sample({ id: 'ap1', kind: 'ship', ref: 'APP-2026-0041', company: 'Halvorsen Tankers AS', contact: 'Ingrid Halvorsen', email: 'ingrid@example.org', received: sampleDay('2026-11-23'), source: 'Public website', ship: { name: 'Bergen Star', type: 'oil', number: '9856321', flag: 'NO' } }),
    sample({ id: 'ap2', kind: 'ship', ref: 'APP-2026-0040', company: 'Adriatica Chemical Shipping', contact: 'Marco Bellini', email: 'marco@example.org', received: sampleDay('2026-11-21'), source: 'Public website', ship: { name: 'Marina Aurea', type: 'chem', number: '9778410', flag: 'MT' } }),
    sample({ id: 'ap3', kind: 'ship', ref: 'APP-2026-0038', company: 'Meridian Gas Carriers', contact: 'Eleni Pappas', email: 'eleni@example.org', received: sampleDay('2026-11-15'), source: 'Public website', status: 'Under review', ship: { name: 'Aegean Gas', type: 'lpg', number: '9790126', flag: 'GR' } }),
    sample({ id: 'ap4', kind: 'ship', ref: 'APP-2026-0036', company: 'Westerly Container Lines', contact: 'Daniel Tan', email: 'daniel@example.org', received: sampleDay('2026-11-12'), source: 'Public website', status: 'More information needed', note: 'Please send the IMO number certificate and the ship manager’s details.', ship: { name: 'Orion Voyager', type: 'cont', number: '9712204', flag: 'SG' } }),
    sample({ id: 'sw1', kind: 'ship', shipWaste: true, ref: 'APP-2026-0043', company: 'Noordzee Bulk BV', contact: 'Sanne Visser', email: 'sanne@example.org', received: sampleDay('2026-11-24'), source: 'Client Portal', ship: { name: 'Noordzee Pioneer', type: 'bulk', number: '9412359', flag: 'NL' },
      form: wasteForm({ applicant: 'Sanne Visser', company: 'Noordzee Bulk BV', relation: 'Ship manager', email: 'sanne@example.org', phone: '+31 10 555 0143', ship: 'Noordzee Pioneer', imo: '9412359', type: 'Bulk carrier', gt: '32450', ismManager: 'Noordzee Bulk BV', motivation: 'First application', remarks: 'Next call at Rotterdam is planned for mid-December.' }) }),
    sample({ id: 'sw2', kind: 'ship', shipWaste: true, ref: 'APP-2026-0037', company: 'Baltic Feeder Lines', contact: 'Jonas Berg', email: 'jonas@example.org', received: sampleDay('2026-11-14'), source: 'Client Portal', status: 'Under review', ship: { name: 'Baltic Trader', type: 'cont', number: '9534107', flag: 'SE' },
      form: wasteForm({ applicant: 'Jonas Berg', company: 'Baltic Feeder Lines', relation: 'Ship owner', email: 'jonas@example.org', phone: '+46 31 555 0178', ship: 'Baltic Trader', imo: '9534107', type: 'Container carrier', gt: '17880', ismManager: 'Baltic Feeder Lines', motivation: 'Extension' }) }),
    // Already on the register: accepting it must not make a second Marina Celeste.
    sample({ id: 'ap5', kind: 'ship', ref: 'APP-2026-0044', company: 'Adriatica Chemical Shipping', contact: 'Marco Bellini', email: 'marco@example.org', received: sampleDay('2026-11-17'), source: 'Public website', status: 'Under review', ship: { name: 'Marina Celeste', type: 'chem', number: 'IMO 9681203', flag: 'MT' } }),
    sample({ id: 'cr1', kind: 'company', ref: 'REG-2026-0012', company: 'Fjordline Tankers AS', contact: 'Sven Olsen', email: 'sven@example.org', received: sampleDay('2026-11-22'), source: 'Client Portal', organisation: { type: 'Ship owner or ship manager', country: 'Norway' } }),
  ]
  : [
    sample({ id: 'ap11', kind: 'ship', ref: 'APP-2026-0042', company: 'Van Dijk Binnenvaart', contact: 'Joost van Dijk', email: 'joost@example.org', received: sampleDay('2026-11-22'), source: 'Public website', ship: { name: 'Rijnvaart 12', type: 'dry', number: '02341188', flag: 'NL' } }),
    sample({ id: 'ap12', kind: 'ship', ref: 'APP-2026-0039', company: 'Rheinland Tankschiff GmbH', contact: 'Katrin Vogel', email: 'katrin@example.org', received: sampleDay('2026-11-17'), source: 'Public website', status: 'Under review', ship: { name: 'Lorelei', type: 'tanker', number: '04812290', flag: 'DE' } }),
    // Already on the register: a renewal after 3 years, and one from another company than the register has.
    sample({ id: 'ap15', kind: 'ship', ref: 'APP-2026-0047', company: 'Delta Container Barging', contact: 'Mark Hofman', email: 'mark@example.org', received: sampleDay('2026-11-17'), source: 'Public website', status: 'Under review', ship: { name: 'Waalstroom', type: 'container', number: '02336789', flag: 'NL' } }),
    sample({ id: 'ap14', kind: 'ship', ref: 'APP-2026-0046', company: 'Mosel Reederei KG', contact: 'Paul Braun', email: 'paul@example.org', received: sampleDay('2026-11-17'), source: 'Public website', status: 'Under review', ship: { name: 'Mosella', type: 'tanker', number: '04801234', flag: 'DE' } }),
    // Test data for the two own programmes: a river cruise ship and a river cruise terminal (a site, not a vessel).
    sample({ id: 'ap16', kind: 'ship', ref: 'APP-2026-0048', company: 'Danube Riverlines GmbH', contact: 'Anna Huber', email: 'anna@example.org', received: sampleDay('2026-11-23'), source: 'Public website', ship: { name: 'Donauperle', type: 'cruise', number: '07001234', flag: 'AT' },
      form: [
        { title: 'The applicant', rows: [['Applicant name', 'Anna Huber'], ['Company name', 'Danube Riverlines GmbH'], ['Email (contact person)', 'anna@example.org'], ['Telephone', '+43 1 555 0110']] },
        { title: 'The vessel', rows: [['Vessel name', 'Donauperle'], ['ENI number', '07001234'], ['Vessel type', 'River cruise / hotel ship'], ['Passengers (beds)', '180'], ['Crew', '48'], ['Length × breadth', '135 m × 11.4 m'], ['Home port', 'Vienna']] },
        { title: 'Applying for', rows: [['Programme', 'Green Award for river cruise ships 2023'], ['Motivation', 'First application']] },
      ] }),
    sample({ id: 'ap17', kind: 'ship', ref: 'APP-2026-0049', company: 'Port of Basel Cruise Terminals AG', contact: 'Lukas Meier', email: 'lukas@example.org', received: sampleDay('2026-11-24'), source: 'Public website', ship: { name: 'Basel St. Johann Terminal', type: 'terminal', number: 'TRM-0007', flag: 'CH' },
      form: [
        { title: 'The applicant', rows: [['Applicant name', 'Lukas Meier'], ['Organisation', 'Port of Basel Cruise Terminals AG'], ['Email (contact person)', 'lukas@example.org'], ['Telephone', '+41 61 555 0190']] },
        { title: 'The terminal', rows: [['Terminal name', 'Basel St. Johann Terminal'], ['Site ID', 'TRM-0007'], ['Location', 'Basel, Switzerland (Rhine km 168)'], ['Berths', '6'], ['Shore power', 'Yes, 4 berths'], ['Waste reception', 'Yes']] },
        { title: 'Applying for', rows: [['Programme', 'Green Award for river cruise terminals 2025'], ['Motivation', 'First application']] },
      ] }),
    sample({ id: 'cr11', kind: 'company', ref: 'REG-2026-0013', company: 'Waal Cargo BV', contact: 'Mila Peeters', email: 'mila@example.org', received: sampleDay('2026-11-20'), source: 'Client Portal', organisation: { type: 'Inland vessel owner or operator', country: 'Netherlands' } }),
  ]);
