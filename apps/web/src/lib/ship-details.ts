import type { SchemeKey } from '@gaf/checklist-schema';
import { fmtDate } from './format';

export interface ShipField { key: string; label: string; numeric?: boolean; type?: 'date' | 'long'; hint?: string }

const HISTORY_SEA: ShipField[] = [
  { key: 'certifiedInitial', label: 'First certified', type: 'date' },
  ...[1, 2, 3, 4, 5].map((n): ShipField => ({ key: `renewal${n}`, label: `Renewal ${n}`, type: 'date' })),
  { key: 'scoreInitial', label: 'Score, initial survey', numeric: true },
  ...[1, 2, 3, 4, 5].map((n): ShipField => ({ key: `score${n}`, label: `Score, renewal ${n}`, numeric: true })),
];
const HISTORY_INLAND: ShipField[] = [
  { key: 'certifiedInitial', label: 'First certified', type: 'date' },
  { key: 'levelInitial', label: 'Level at first certification' },
  ...[1, 2].flatMap((n): ShipField[] => [{ key: `renewal${n}`, label: `Renewal ${n}`, type: 'date' }, { key: `level${n}`, label: `Level at renewal ${n}` }]),
];
const APPLICATION: ShipField[] = [
  { key: 'applied', label: 'Application received', type: 'date' },
  { key: 'docsChecked', label: 'Documents checked on', type: 'date' },
  { key: 'docsCheckedBy', label: 'Documents checked by' },
  { key: 'applicationRemark', label: 'Application remark', type: 'long' },
];
const STATUS: ShipField[] = [
  { key: 'withdrawn', label: 'Withdrawn on', type: 'date' },
  { key: 'withdrawnReason', label: 'Reason for withdrawal' },
  { key: 'withdrawnRemark', label: 'Withdrawal remark', type: 'long' },
  { key: 'tempWithdrawn', label: 'Temporarily withdrawn on', type: 'date' },
  { key: 'tempWithdrawnReason', label: 'Reason for temporary withdrawal' },
  { key: 'remark', label: 'Remark', type: 'long' },
];

/**
 * More data about a ship: the fields of the "ships" table in Green Award's own Access databases (seagoing and
 * inland), next to the name, number, type, company, owner and flag that the register itself holds. Kept in the
 * console (this browser) until the Green Award service stores them.
 */
export const SHIP_GROUPS: Record<SchemeKey, { title: string; fields: ShipField[] }[]> = {
  sea: [
    { title: 'Ship particulars', fields: [
      { key: 'gt', label: 'Gross tonnage', numeric: true, hint: 'Also used by the tariff rules for invoices.' },
      { key: 'dwt', label: 'Deadweight (t)', numeric: true },
      { key: 'hull', label: 'Hull type', hint: 'For example double hull / double bottom.' },
      { key: 'classSociety', label: 'Classification society' },
      { key: 'yard', label: 'Builder' },
      { key: 'delivered', label: 'Delivery date', type: 'date' },
      { key: 'formerNames', label: 'Former names' },
      { key: 'shipEmail', label: 'Ship email' },
    ] },
    { title: 'Application', fields: APPLICATION },
    { title: 'Certification history', fields: HISTORY_SEA },
    { title: 'Status and remarks', fields: STATUS },
    { title: 'Other (not in Access)', fields: [
      { key: 'callSign', label: 'Call sign' },
      { key: 'mmsi', label: 'MMSI', numeric: true },
      { key: 'registry', label: 'Port of registry' },
      { key: 'pandi', label: 'P&I club' },
      { key: 'ism', label: 'ISM manager (DOC holder)' },
      { key: 'tech', label: 'Technical manager' },
      { key: 'loa', label: 'Length overall (m)', numeric: true },
      { key: 'beam', label: 'Breadth (m)', numeric: true },
    ] },
  ],
  inland: [
    { title: 'Vessel particulars', fields: [
      { key: 'tonnage', label: 'Deadweight (t)', numeric: true },
      { key: 'hull', label: 'Hull type' },
      { key: 'surface', label: 'Largest surface (m²)', numeric: true },
      { key: 'formerNames', label: 'Former names' },
      { key: 'shipEmail', label: 'Vessel email' },
      { key: 'insurance', label: 'Insurance company' },
      { key: 'bank', label: 'Bank relation' },
      { key: 'ais', label: 'AIS on board', hint: 'Yes or no.' },
      { key: 'fuelMeter', label: 'Fuel consumption meter', hint: 'Yes or no.' },
    ] },
    { title: 'Application', fields: APPLICATION },
    { title: 'Certification history', fields: HISTORY_INLAND },
    { title: 'Status and remarks', fields: STATUS },
    { title: 'Other (not in Access)', fields: [
      { key: 'loa', label: 'Length (m)', numeric: true },
      { key: 'beam', label: 'Breadth (m)', numeric: true },
      { key: 'draught', label: 'Draught (m)', numeric: true },
      { key: 'power', label: 'Engine power (kW)', numeric: true },
      { key: 'passengers', label: 'Passengers or beds', numeric: true },
      { key: 'registry', label: 'Place of registry' },
      { key: 'yard', label: 'Shipyard' },
    ] },
  ],
};

export const shipFieldText = (f: ShipField, v?: string) => (!v ? '–' : f.type === 'date' ? fmtDate(v) : v);
