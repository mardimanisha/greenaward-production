import type { GhgRecord, IncentiveProvider, RequirementType, SchemeKey, Scope, Vessel } from '@gaf/checklist-schema';
import type { Certificate, Invoice } from './operations';
import type { Permission } from './access';
import type { RoleId } from './staff';

export interface ShipType { id: string; name: string; note?: string }
export interface AuditType { id: string; name: string; scope: Scope; where: string; when: string }
export interface Part { id: RequirementType | 'engine'; name: string; hint: string }

export interface SchemeConfig {
  key: SchemeKey;
  name: string;
  team: string;
  audit: string;
  audits: string;
  person: string;
  unit: string;
  units: string;
  idLabel: string;
  people: string[];
  shipTypes: ShipType[];
  auditTypes: AuditType[];
  scopes: { id: Scope; name: string }[];
  parts: Part[];
  vessels: Vessel[];
  site: string;
  /** API mode: the real certificates (they replace the sample ones everywhere), and the months whose amendment list was sent. */
  certs?: Certificate[];
  /** API mode: the yearly GHG records, for the staff who follow them up. */
  ghg?: { level2From: number; records: GhgRecord[] };
  /** Signed in: the incentive providers. Undefined when the person may not see them, or the API cannot send them yet. */
  incentives?: IncentiveProvider[];
  /** API mode: the parts this API does not have yet (it answers 404). They are then kept in this browser. */
  missing?: { ghg: boolean; incentives: boolean };
  /** API mode: the real invoices, with the ones waiting to be raised as "To raise". */
  invs?: Invoice[];
  amendmentsSent?: Record<string, string>;
}

export const SCHEMES: Record<SchemeKey, SchemeConfig> = {
  sea: {
    key: 'sea', name: 'Seagoing', team: 'Seagoing certification team',
    audit: 'Audit', audits: 'Audits', person: 'Surveyor', unit: 'Ship', units: 'Ships', idLabel: 'IMO',
    people: ['Rahul Menon', 'Tomás Ribeiro', 'Grace Okafor', 'Erik Lindqvist'],
    shipTypes: [
      { id: 'oil', name: 'Oil tanker' }, { id: 'chem', name: 'Chemical tanker' }, { id: 'bulk', name: 'Bulk carrier' },
      { id: 'gcc', name: 'General cargo carrier', note: 'Listed under Bulk carriers on greenaward.org' },
      { id: 'cement', name: 'Cement carrier', note: 'Listed under Bulk carriers on greenaward.org' },
      { id: 'lng', name: 'LNG carrier' }, { id: 'lpg', name: 'LPG carrier' }, { id: 'cont', name: 'Container carrier' },
      { id: 'off', name: 'Offshore vessel' }, { id: 'roro', name: 'Ro-Ro cargo ship' },
    ],
    auditTypes: [
      { id: 'office', name: 'Office audit', scope: 'office', where: "At the ship manager's office", when: 'Before the first ship survey, renewed every 3 years' },
      { id: 'initial', name: 'Initial ship survey', scope: 'ship', where: 'On board', when: 'After the office audit and desk review' },
      { id: 'annual1', name: 'Annual 1 ship survey', scope: 'ship', where: 'On board', when: 'About 1 year after the certificate is issued' },
      { id: 'annual2', name: 'Annual 2 ship survey', scope: 'ship', where: 'On board', when: 'About 2 years after the certificate is issued' },
      { id: 'intermediate', name: 'Intermediate ship survey', scope: 'ship', where: 'On board', when: 'One survey about 1.5 years after issue, instead of Annual 1 and 2 (ships the Bureau agrees are eligible)' },
      { id: 'renewal', name: 'Renewal ship survey', scope: 'ship', where: 'On board', when: 'Every 3 years' },
    ],
    scopes: [{ id: 'office', name: 'Office audit' }, { id: 'ship', name: 'Ship survey' }],
    parts: [
      { id: 'basic', name: 'Basic', hint: 'Statutory items. Every one must be met.' },
      { id: 'ranking', name: 'Ranking', hint: 'Points per item. Each element has a minimum score.' },
      { id: 'visual', name: 'Visual', hint: 'Visual inspection guidance. Not scored.' },
    ],
    vessels: [
      { id: 'v1', name: 'Nordic Aurora', type: 'oil', ref: '9734512', company: 'Halvorsen Tankers AS', owner: 'Nordic Aurora Shipping KS', flag: 'NO' },
      { id: 'v10', name: 'Stavanger Spirit', type: 'oil', ref: '9802233', company: 'Halvorsen Tankers AS', owner: 'Stavanger Spirit Shipping KS', flag: 'NO' },
      { id: 'v11', name: 'Aegean Dawn', type: 'oil', ref: '9691470', company: 'Kyma Tanker Management', owner: 'Aegean Dawn Maritime Co.', flag: 'GR' },
      { id: 'v2', name: 'Marina Celeste', type: 'chem', ref: '9681203', company: 'Adriatica Chemical Shipping', owner: 'Marina Celeste Ltd', flag: 'MT' },
      { id: 'v3', name: 'Kestrel Bay', type: 'bulk', ref: '9590117', company: 'Bluewater Bulk Management', owner: 'Kestrel Bay Holdings Ltd', flag: 'LR' },
      { id: 'v4', name: 'Pacific Lumen', type: 'lng', ref: '9812045', company: 'Meridian Gas Carriers', owner: 'Pacific Lumen Gas Carriers Ltd', flag: 'GR' },
      { id: 'v5', name: 'Orion Trader', type: 'cont', ref: '9703388', company: 'Westerly Container Lines', owner: 'Orion Trader Pte Ltd', flag: 'SG' },
      { id: 'v6', name: 'Atlas Cement', type: 'cement', ref: '9458821', company: 'Bluewater Bulk Management', owner: 'Atlas Cement Navigation Ltd', flag: 'CY' },
      { id: 'v7', name: 'Sea Pioneer', type: 'off', ref: '9766130', company: 'Northbank Offshore', owner: 'Sea Pioneer Offshore BV', flag: 'NL' },
      { id: 'v8', name: 'Baltic Roller', type: 'roro', ref: '9622574', company: 'Hanse Ro-Ro Lines', owner: 'Baltic Roller Reederei GmbH', flag: 'DE' },
      { id: 'v9', name: 'Iberia Gas', type: 'lpg', ref: '9745566', company: 'Meridian Gas Carriers', owner: 'Iberia Gas Transportes Lda', flag: 'PT' },
    ],
    site: 'https://greenaward.org/sea-shipping/',
  },
  inland: {
    key: 'inland', name: 'Inland', team: 'Inland certification team',
    audit: 'Inspection', audits: 'Inspections', person: 'Inspector', unit: 'Vessel', units: 'Vessels', idLabel: 'ENI',
    people: ['Lukas Becker', 'Femke de Graaf', 'Julien Moreau'],
    shipTypes: [
      { id: 'dry', name: 'Dry cargo vessel' }, { id: 'tanker', name: 'Inland tanker' }, { id: 'container', name: 'Container barge' },
      { id: 'push', name: 'Push boat' }, { id: 'ferry', name: 'Ferry' }, { id: 'cruise', name: 'River cruise ship', note: 'Own programme of requirements' },
      { id: 'sand', name: 'Sand and gravel barge' }, { id: 'roro', name: 'Ro-Ro vessel' },
      { id: 'terminal', name: 'River cruise terminal', note: 'A site, not a vessel. Own programme of requirements' },
    ],
    auditTypes: [
      { id: 'initial', name: 'Initial inspection', scope: 'ship', where: 'On board or on site', when: 'After the desk review of the application' },
      { id: 'interim', name: 'Interim inspection', scope: 'ship', where: 'On board or on site', when: 'New-build vessels, before the first Green Award certificate, if they meet the requirements (interim certificate)' },
      { id: 'reinsp', name: 'Re-inspection', scope: 'ship', where: 'On board or on site', when: 'Every 3 years, before the certificate expires' },
    ],
    scopes: [{ id: 'ship', name: 'Vessel inspection' }],
    parts: [
      { id: 'engine', name: 'A. Engine performance', hint: 'List A. Points per engine, weighted by its share of energy use.' },
      { id: 'ranking', name: 'B. Additional requirements', hint: 'List B. Points per measure; alternatives are capped per section.' },
    ],
    vessels: [
      { id: 'i1', name: 'Rijnvaart 7', type: 'dry', ref: '02334567', company: 'Van Dijk Binnenvaart', owner: 'J. van Dijk', flag: 'NL' },
      { id: 'i2', name: 'Mosella', type: 'tanker', ref: '04801234', company: 'Rheinland Tankschiff GmbH', owner: 'Mosella Tankschiff KG', flag: 'DE' },
      { id: 'i3', name: 'Waalstroom', type: 'container', ref: '02336789', company: 'Delta Container Barging', owner: 'Waalstroom Beheer BV', flag: 'NL' },
      { id: 'i4', name: 'Donaukraft II', type: 'push', ref: '04807788', company: 'Donau Schub GmbH', owner: 'Donaukraft Reederei GmbH', flag: 'AT' },
      { id: 'i5', name: 'Amadora', type: 'cruise', ref: '02339011', company: 'Riverline Cruises', owner: 'Riverline Fleet AG', flag: 'CH' },
      { id: 'i6', name: 'Zandloper', type: 'sand', ref: '02331122', company: 'Maas Zand en Grind', owner: 'Zandloper VOF', flag: 'NL' },
      { id: 'i7', name: 'Pier Rheinau', type: 'terminal', ref: 'TRM-0003', company: 'Rheinhafen Terminal Köln', owner: 'Rheinhafen Köln Betriebs GmbH', flag: 'DE' },
    ],
    site: 'https://greenaward.org/inland-shipping/',
  },
};

export const SCHEME_KEYS = Object.keys(SCHEMES) as SchemeKey[];
export const isSchemeKey = (v: string): v is SchemeKey => v === 'sea' || v === 'inland';

export interface User {
  id: string; name: string; role: string; schemes: SchemeKey[]; admin: boolean;
  /** Role ids and the permissions they add up to (see access.ts). */
  roles: RoleId[]; perms: Permission[];
}

/** The signed-in staff member, built from their account on Users and roles (see `toUser` in staff.ts). */

/** Types clients can choose on an application form that have no checklists of their own here. */
const FORM_TYPES: Record<string, string> = { oilchem: 'Oil/chemical tanker', passenger: 'Passenger ship', other: 'Other' };
export const typeName = (S: SchemeConfig, id: string) => S.shipTypes.find((t) => t.id === id)?.name ?? FORM_TYPES[id] ?? id;
export const atName = (S: SchemeConfig, id: string) => S.auditTypes.find((t) => t.id === id)?.name ?? id;
export const atScope = (S: SchemeConfig, id: string): Scope => S.auditTypes.find((t) => t.id === id)?.scope ?? 'ship';
/** Who does this audit: an auditor in the office, a surveyor on board a seagoing ship, an inspector for inland. */
export const personFor = (S: SchemeConfig, auditType: string) => (atScope(S, auditType) === 'office' ? 'Auditor' : S.person);
export const shipList = (S: SchemeConfig, ship: 'all' | string[]) => (ship === 'all' ? 'All types' : ship.map((t) => typeName(S, t)).join(', '));
