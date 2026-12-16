import type { SchemeKey, Scope } from '@gaf/checklist-schema';

/**
 * Reference lists and sample register for the seed.
 * Copied from apps/web/src/lib/schemes.ts. Once the screens read from the API, that file stops being the source.
 */
export interface ShipTypeSeed { code: string; name: string; note?: string }
export interface AuditTypeSeed { code: string; name: string; scope: Scope; location: string; timing: string }
export interface VesselSeed { name: string; type: string; ref: string; company: string; flag: string }

export const SHIP_TYPES: Record<SchemeKey, ShipTypeSeed[]> = {
  sea: [
    { code: 'oil', name: 'Oil tanker' }, { code: 'chem', name: 'Chemical tanker' }, { code: 'oilchem', name: 'Oil/chemical tanker' }, { code: 'bulk', name: 'Bulk carrier' },
    { code: 'gcc', name: 'General cargo carrier', note: 'Listed under Bulk carriers on greenaward.org' },
    { code: 'cement', name: 'Cement carrier', note: 'Listed under Bulk carriers on greenaward.org' },
    { code: 'lng', name: 'LNG carrier' }, { code: 'lpg', name: 'LPG carrier' }, { code: 'cont', name: 'Container carrier' },
    { code: 'off', name: 'Offshore vessel' }, { code: 'roro', name: 'Ro-Ro cargo ship' },
    // Only on the Ship Waste module application form.
    { code: 'passenger', name: 'Passenger ship', note: 'Ship Waste module only' }, { code: 'other', name: 'Other', note: 'Ship Waste module only. Type written on the application' },
  ],
  inland: [
    { code: 'dry', name: 'Dry cargo vessel' }, { code: 'tanker', name: 'Inland tanker' }, { code: 'container', name: 'Container barge' },
    { code: 'push', name: 'Push boat' }, { code: 'ferry', name: 'Ferry' }, { code: 'cruise', name: 'River cruise ship', note: 'Own programme of requirements' },
    { code: 'sand', name: 'Sand and gravel barge' }, { code: 'roro', name: 'Ro-Ro vessel' },
    { code: 'terminal', name: 'River cruise terminal', note: 'A site, not a vessel. Own programme of requirements' },
    // On the greenaward.org application form, so clients can choose them when they register.
    { code: 'barge', name: 'Barge' }, { code: 'vehicle', name: 'Vehicle carrier' },
    { code: 'daypass', name: 'Day passenger vessel', note: 'River cruise programme' }, { code: 'other', name: 'Other', note: 'Type written on the application' },
  ],
};

export const AUDIT_TYPES: Record<SchemeKey, AuditTypeSeed[]> = {
  sea: [
    { code: 'office', name: 'Office audit', scope: 'office', location: "At the ship manager's office", timing: 'Before the first ship survey, renewed every 3 years' },
    { code: 'initial', name: 'Initial ship survey', scope: 'ship', location: 'On board', timing: 'After the office audit and desk review' },
    { code: 'annual1', name: 'Annual 1 ship survey', scope: 'ship', location: 'On board', timing: 'About 1 year after the certificate is issued' },
    { code: 'annual2', name: 'Annual 2 ship survey', scope: 'ship', location: 'On board', timing: 'About 2 years after the certificate is issued' },
    { code: 'intermediate', name: 'Intermediate ship survey', scope: 'ship', location: 'On board', timing: 'One survey about 1.5 years after issue, instead of Annual 1 and 2 (ships the Bureau agrees are eligible)' },
    { code: 'renewal', name: 'Renewal ship survey', scope: 'ship', location: 'On board', timing: 'Every 3 years' },
  ],
  inland: [
    { code: 'initial', name: 'Initial inspection', scope: 'ship', location: 'On board or on site', timing: 'After the desk review of the application' },
    { code: 'interim', name: 'Interim inspection', scope: 'ship', location: 'On board or on site', timing: 'New-build vessels, before the first Green Award certificate, if they meet the requirements (interim certificate)' },
    { code: 'reinsp', name: 'Re-inspection', scope: 'ship', location: 'On board or on site', timing: 'Every 3 years, before the certificate expires' },
  ],
};

/** Sample ships and vessels for development. Not real records. */
export const SAMPLE_VESSELS: Record<SchemeKey, VesselSeed[]> = {
  sea: [
    { name: 'Nordic Aurora', type: 'oil', ref: '9734512', company: 'Halvorsen Tankers AS', flag: 'NO' },
    { name: 'Stavanger Spirit', type: 'oil', ref: '9802233', company: 'Halvorsen Tankers AS', flag: 'NO' },
    { name: 'Aegean Dawn', type: 'oil', ref: '9691470', company: 'Kyma Tanker Management', flag: 'GR' },
    { name: 'Marina Celeste', type: 'chem', ref: '9681203', company: 'Adriatica Chemical Shipping', flag: 'MT' },
    { name: 'Kestrel Bay', type: 'bulk', ref: '9590117', company: 'Bluewater Bulk Management', flag: 'LR' },
    { name: 'Pacific Lumen', type: 'lng', ref: '9812045', company: 'Meridian Gas Carriers', flag: 'GR' },
    { name: 'Orion Trader', type: 'cont', ref: '9703388', company: 'Westerly Container Lines', flag: 'SG' },
    { name: 'Atlas Cement', type: 'cement', ref: '9458821', company: 'Bluewater Bulk Management', flag: 'CY' },
    { name: 'Sea Pioneer', type: 'off', ref: '9766130', company: 'Northbank Offshore', flag: 'NL' },
    { name: 'Baltic Roller', type: 'roro', ref: '9622574', company: 'Hanse Ro-Ro Lines', flag: 'DE' },
    { name: 'Iberia Gas', type: 'lpg', ref: '9745566', company: 'Meridian Gas Carriers', flag: 'PT' },
  ],
  inland: [
    { name: 'Rijnvaart 7', type: 'dry', ref: '02334567', company: 'Van Dijk Binnenvaart', flag: 'NL' },
    { name: 'Mosella', type: 'tanker', ref: '04801234', company: 'Rheinland Tankschiff GmbH', flag: 'DE' },
    { name: 'Waalstroom', type: 'container', ref: '02336789', company: 'Delta Container Barging', flag: 'NL' },
    { name: 'Donaukraft II', type: 'push', ref: '04807788', company: 'Donau Schub GmbH', flag: 'AT' },
    { name: 'Amadora', type: 'cruise', ref: '02339011', company: 'Riverline Cruises', flag: 'CH' },
    { name: 'Zandloper', type: 'sand', ref: '02331122', company: 'Maas Zand en Grind', flag: 'NL' },
    { name: 'Pier Rheinau', type: 'terminal', ref: 'TRM-0003', company: 'Rheinhafen Terminal Köln', flag: 'DE' },
  ],
};

/** The checklists GAF publishes today, as set up in the browser version (apps/web/src/lib/seed.ts). */
export interface ChecklistSeed {
  scheme: SchemeKey;
  key: string;
  name: string;
  version: string;
  auditTypes: string[];
  shipTypes: string[];
  /** Which bank questions go in, in bank order. */
  pick: { scope?: Scope };
  engines: boolean;
  published: string;
  source: (s: { sea: { office: string; ship: string }; inland: { file: string } }) => string;
}

export const CHECKLISTS: ChecklistSeed[] = [
  { scheme: 'sea', key: 'CLS01', name: 'Oil tanker · Office audit', version: '2025 1.1', auditTypes: ['office'], shipTypes: ['oil'], pick: { scope: 'office' }, engines: false, published: '2026-01-15', source: (s) => s.sea.office },
  { scheme: 'sea', key: 'CLS02', name: 'Oil tanker · Ship survey', version: '2025 1.1', auditTypes: ['initial', 'annual1', 'annual2', 'intermediate', 'renewal'], shipTypes: ['oil'], pick: { scope: 'ship' }, engines: false, published: '2026-01-15', source: (s) => s.sea.ship },
  { scheme: 'inland', key: 'CLI01', name: 'Inland navigation · Programme of Requirements', version: '2023', auditTypes: ['initial', 'interim', 'reinsp'], shipTypes: ['dry', 'tanker', 'container', 'push', 'sand', 'roro'], pick: {}, engines: true, published: '2023-06-01', source: (s) => s.inland.file },
];

/**
 * Sample client records for development: one client company per workspace, with contacts, certificates, an application
 * and invoices, so the Client Portal has something to show. Dates are days from the day the seed runs. Not real records.
 */
export interface ClientSeed {
  company: string;
  details: { country: string; address: string; vat: string; registration: string; imoNumber?: string; phone: string; email: string; invoiceEmail: string; website?: string };
  contacts: { name: string; role: string; email: string; phone: string; main?: boolean }[];
  certificates: { number: string; scope: Scope; vessel?: string; issued: number; expires: number; nextSurvey?: number }[];
  applications: {
    ref: string; vessel: string; programme: string; status: 'Submitted' | 'InProgress' | 'ActionNeeded' | 'Certified'; stage: number; officeNeeded: boolean;
    submitted: number; contact: string; steps: { step: number; day: number; note?: string }[]; note?: string;
  }[];
  invoices: { number: string; vessel?: string; application?: string; issued: number; due: number; description: string; amount: number; paid?: number }[];
}

export const SAMPLE_CLIENTS: Record<SchemeKey, ClientSeed> = {
  sea: {
    company: 'Meridian Gas Carriers',
    details: {
      country: 'Greece', address: 'Akti Miaouli 47\n185 36 Piraeus', vat: 'EL099123456', registration: '123456701000', imoNumber: '5873421',
      phone: '+30 210 555 0140', email: 'fleet@meridian-gas.example', invoiceEmail: 'invoices@meridian-gas.example', website: 'www.meridian-gas.example',
    },
    contacts: [
      { name: 'Sanne Visser', role: 'Fleet manager', email: 'fleet@meridian-gas.example', phone: '+30 210 555 0140', main: true },
      { name: 'Ahmed Haddad', role: 'Designated Person Ashore', email: 'dpa@meridian-gas.example', phone: '+30 210 555 0141' },
      { name: 'Ruth Jansen', role: 'Accounts payable', email: 'invoices@meridian-gas.example', phone: '+30 210 555 0150' },
    ],
    certificates: [
      { number: 'GA-O-2024-0098', scope: 'office', issued: -712, expires: 383 },
      { number: 'GA-S-2024-0412', scope: 'ship', vessel: 'Iberia Gas', issued: -688, expires: 407, nextSurvey: 58 },
    ],
    applications: [
      {
        ref: 'APP-S-1043', vessel: 'Pacific Lumen', programme: 'ship', status: 'InProgress', stage: 4, officeNeeded: false, submitted: -38, contact: 'Sanne Visser',
        steps: [{ step: 0, day: -38 }, { step: 1, day: -21, note: 'Desk review complete. No questions.' }],
      },
      {
        ref: 'APP-S-0951', vessel: 'Iberia Gas', programme: 'ship', status: 'Certified', stage: 7, officeNeeded: true, submitted: -760, contact: 'Sanne Visser',
        steps: [{ step: 0, day: -760 }, { step: 1, day: -742 }, { step: 2, day: -722 }, { step: 3, day: -712 }, { step: 4, day: -700 }, { step: 5, day: -692 }, { step: 6, day: -688 }],
      },
    ],
    invoices: [
      { number: 'GA-2026-0811', vessel: 'Pacific Lumen', application: 'APP-S-1043', issued: -21, due: 9, description: 'Initial review and ship survey', amount: 4650 },
      { number: 'GA-2024-0390', vessel: 'Iberia Gas', application: 'APP-S-0951', issued: -700, due: -670, description: 'Office audit and initial ship survey', amount: 7900, paid: -676 },
    ],
  },
  inland: {
    company: 'Van Dijk Binnenvaart',
    details: {
      country: 'Netherlands', address: 'Maasboulevard 12\n3011 TX Rotterdam', vat: 'NL001234567B01', registration: '24123456',
      phone: '+31 10 555 0200', email: 'kantoor@vandijk-binnenvaart.example', invoiceEmail: 'facturen@vandijk-binnenvaart.example',
    },
    contacts: [
      { name: 'Joost van Dijk', role: 'Owner and operator', email: 'joost@vandijk-binnenvaart.example', phone: '+31 6 1234 5678', main: true },
      { name: 'Marieke de Boer', role: 'Office manager', email: 'kantoor@vandijk-binnenvaart.example', phone: '+31 10 555 0200' },
    ],
    certificates: [
      { number: 'GA-I-2024-0051', scope: 'ship', vessel: 'Rijnvaart 7', issued: -540, expires: 555 },
    ],
    applications: [
      {
        ref: 'APP-I-0288', vessel: 'Rijnvaart 7', programme: 'cargo', status: 'Certified', stage: 5, officeNeeded: false, submitted: -600, contact: 'Joost van Dijk',
        steps: [{ step: 0, day: -600 }, { step: 1, day: -585 }, { step: 2, day: -560 }, { step: 3, day: -548 }, { step: 4, day: -540 }],
      },
    ],
    invoices: [
      { number: 'GA-2024-0517', vessel: 'Rijnvaart 7', application: 'APP-I-0288', issued: -560, due: -530, description: 'Initial inspection', amount: 1850, paid: -541 },
    ],
  },
};

/** Company details for the other sample companies (the sample client above has its own). Not real organisations. */
export const SAMPLE_COMPANY_DETAILS: Record<string, ClientSeed['details'] & { contact: { name: string; role: string; email: string; phone: string } }> = {
  'Halvorsen Tankers AS': { country: 'Norway', address: 'Strandkaien 12\n4005 Stavanger', vat: 'NO 912 345 678 MVA', registration: '912345678', imoNumber: '5120431', phone: '+47 51 55 01 20', email: 'fleet@halvorsen-tankers.example', invoiceEmail: 'invoices@halvorsen-tankers.example', website: 'www.halvorsen-tankers.example', contact: { name: 'Ingrid Solberg', role: 'Fleet manager', email: 'ingrid.solberg@halvorsen-tankers.example', phone: '+47 51 55 01 21' } },
  'Kyma Tanker Management': { country: 'Greece', address: 'Akti Kondyli 20\n185 45 Piraeus', vat: 'EL099765432', registration: '765432101000', imoNumber: '5340917', phone: '+30 210 555 0220', email: 'ops@kyma-tankers.example', invoiceEmail: 'accounts@kyma-tankers.example', website: 'www.kyma-tankers.example', contact: { name: 'Nikos Papadakis', role: 'Technical director', email: 'n.papadakis@kyma-tankers.example', phone: '+30 210 555 0221' } },
  'Adriatica Chemical Shipping': { country: 'Malta', address: 'Triq il-Port 8\nValletta VLT 1021', vat: 'MT 1234-5678', registration: 'C 54321', imoNumber: '5411208', phone: '+356 2123 4400', email: 'fleet@adriatica-chem.example', invoiceEmail: 'invoices@adriatica-chem.example', contact: { name: 'Maria Camilleri', role: 'DPA', email: 'dpa@adriatica-chem.example', phone: '+356 2123 4401' } },
  'Bluewater Bulk Management': { country: 'Cyprus', address: 'Leoforos Archiepiskopou 3\n3036 Limassol', vat: 'CY10234567X', registration: 'HE 234567', imoNumber: '5502716', phone: '+357 25 555 310', email: 'fleet@bluewater-bulk.example', invoiceEmail: 'accounts@bluewater-bulk.example', website: 'www.bluewater-bulk.example', contact: { name: 'Andreas Georgiou', role: 'Fleet superintendent', email: 'a.georgiou@bluewater-bulk.example', phone: '+357 25 555 311' } },
  'Westerly Container Lines': { country: 'Singapore', address: '10 Anson Road #20-01\nSingapore 079903', vat: 'M2-0123456-7', registration: '201234567K', imoNumber: '5610093', phone: '+65 6555 0140', email: 'fleet@westerly-lines.example', invoiceEmail: 'ap@westerly-lines.example', website: 'www.westerly-lines.example', contact: { name: 'Wei Ling Tan', role: 'Vessel manager', email: 'weiling.tan@westerly-lines.example', phone: '+65 6555 0141' } },
  'Northbank Offshore': { country: 'Netherlands', address: 'Wilhelminakade 91\n3072 AP Rotterdam', vat: 'NL8123.45.678.B01', registration: '24123456', imoNumber: '5703318', phone: '+31 10 555 0170', email: 'fleet@northbank-offshore.example', invoiceEmail: 'invoices@northbank-offshore.example', contact: { name: 'Pieter de Boer', role: 'Marine manager', email: 'p.deboer@northbank-offshore.example', phone: '+31 10 555 0171' } },
  'Hanse Ro-Ro Lines': { country: 'Germany', address: 'Am Strande 5\n18055 Rostock', vat: 'DE 123 456 789', registration: 'HRB 12345', imoNumber: '5804420', phone: '+49 381 555 0160', email: 'flotte@hanse-roro.example', invoiceEmail: 'rechnung@hanse-roro.example', website: 'www.hanse-roro.example', contact: { name: 'Katrin Vogel', role: 'Flottenmanagerin', email: 'k.vogel@hanse-roro.example', phone: '+49 381 555 0161' } },
  'Rheinland Tankschiff GmbH': { country: 'Germany', address: 'Hafenstraße 14\n47119 Duisburg', vat: 'DE 234 567 890', registration: 'HRB 23456', phone: '+49 203 555 0130', email: 'info@rheinland-tank.example', invoiceEmail: 'buchhaltung@rheinland-tank.example', contact: { name: 'Jens Brandt', role: 'Disponent', email: 'j.brandt@rheinland-tank.example', phone: '+49 203 555 0131' } },
  'Delta Container Barging': { country: 'Netherlands', address: 'Waalhaven Z.z. 20\n3089 JH Rotterdam', vat: 'NL8234.56.789.B01', registration: '24234567', phone: '+31 10 555 0190', email: 'planning@delta-barging.example', invoiceEmail: 'facturen@delta-barging.example', website: 'www.delta-barging.example', contact: { name: 'Mark Hofman', role: 'Planner', email: 'm.hofman@delta-barging.example', phone: '+31 10 555 0191' } },
  'Donau Schub GmbH': { country: 'Austria', address: 'Handelskai 94\n1200 Wien', vat: 'ATU12345678', registration: 'FN 123456a', phone: '+43 1 555 0120', email: 'office@donau-schub.example', invoiceEmail: 'rechnung@donau-schub.example', contact: { name: 'Lukas Gruber', role: 'Geschäftsführer', email: 'l.gruber@donau-schub.example', phone: '+43 1 555 0121' } },
  'Riverline Cruises': { country: 'Switzerland', address: 'Rheinstrasse 25\n4052 Basel', vat: 'CHE-123.456.789 MWST', registration: 'CH-270.3.012.345-6', phone: '+41 61 555 0140', email: 'fleet@riverline.example', invoiceEmail: 'finance@riverline.example', website: 'www.riverline.example', contact: { name: 'Anja Keller', role: 'Fleet operations', email: 'a.keller@riverline.example', phone: '+41 61 555 0141' } },
  'Maas Zand en Grind': { country: 'Netherlands', address: 'Havenweg 3\n6001 Weert', vat: 'NL8345.67.890.B01', registration: '24345678', phone: '+31 495 555 010', email: 'info@maaszand.example', invoiceEmail: 'administratie@maaszand.example', contact: { name: 'Sjef Verhoeven', role: 'Owner', email: 'sjef@maaszand.example', phone: '+31 495 555 011' } },
  'Rheinhafen Terminal Köln': { country: 'Germany', address: 'Hafenstraße 1\n50678 Köln', vat: 'DE 345 678 901', registration: 'HRB 34567', phone: '+49 221 555 0100', email: 'terminal@rheinhafen-koeln.example', invoiceEmail: 'buchhaltung@rheinhafen-koeln.example', contact: { name: 'Sabine Lehmann', role: 'Terminalleiterin', email: 's.lehmann@rheinhafen-koeln.example', phone: '+49 221 555 0101' } },
};

/** Who to reach about a sample ship or vessel. A ship not listed falls back to its company's main contact. */
export const SAMPLE_VESSEL_CONTACTS: Record<string, { name: string; role: string; email: string; phone: string; main?: boolean }[]> = {
  'Nordic Aurora': [
    { name: 'Captain Erik Dahl', role: 'Master', email: 'master.nordicaurora@halvorsen-tankers.example', phone: '+47 51 55 02 01', main: true },
    { name: 'Silje Moe', role: 'Technical superintendent', email: 's.moe@halvorsen-tankers.example', phone: '+47 51 55 01 25' },
  ],
  'Stavanger Spirit': [{ name: 'Tor Haugland', role: 'Technical superintendent', email: 't.haugland@halvorsen-tankers.example', phone: '+47 51 55 01 26', main: true }],
  'Aegean Dawn': [{ name: 'Captain Yannis Stavrou', role: 'Master', email: 'master.aegeandawn@kyma-tankers.example', phone: '+30 210 555 0230', main: true }],
  'Pacific Lumen': [
    { name: 'Captain Dimitris Kostas', role: 'Master', email: 'master.pacificlumen@meridian-gas.example', phone: '+30 210 555 0160', main: true },
    { name: 'Eleni Marinou', role: 'Superintendent', email: 'e.marinou@meridian-gas.example', phone: '+30 210 555 0142' },
  ],
  'Iberia Gas': [{ name: 'Joana Ferreira', role: 'Superintendent', email: 'j.ferreira@meridian-gas.example', phone: '+351 21 555 0100', main: true }],
  'Orion Trader': [{ name: 'Rahul Menon', role: 'Technical superintendent', email: 'r.menon@westerly-lines.example', phone: '+65 6555 0145', main: true }],
  'Rijnvaart 7': [{ name: 'Joost van Dijk', role: 'Schipper', email: 'rijnvaart7@vandijk-binnenvaart.example', phone: '+31 6 5555 0107', main: true }],
  'Mosella': [{ name: 'Thomas Weber', role: 'Schiffsführer', email: 'mosella@rheinland-tank.example', phone: '+49 171 555 0104', main: true }],
  'Amadora': [{ name: 'Kapitän Reto Frei', role: 'Captain', email: 'amadora@riverline.example', phone: '+41 79 555 0109', main: true }],
};
