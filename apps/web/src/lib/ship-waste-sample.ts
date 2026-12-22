/** Sample Ship Waste module records for the role preview, where there is no sign-in and so no database. Not real ships or results. */
import type { WasteRecord } from '@gaf/checklist-schema';
import { newWaste } from './ship-waste';
import { sampleDay } from './sample-date';

type Reported = Pick<WasteRecord, 'id' | 'imo' | 'met'> & { name: string; type: string; company: string; issued: string; validUntil: string } & Partial<WasteRecord>;
/** In the register without steps, like the records taken over from Green Award's own list. */
const reported = (r: Reported): WasteRecord => ({ ...newWaste({ ...r, certificate: 'valid', vesselId: undefined, applicationRef: undefined }, ''), started: null, ...r });
const underWay = (r: { id: string; imo: string; name: string; type: string; company: string } & Partial<WasteRecord>): WasteRecord =>
  ({ ...newWaste({ ...r, certificate: 'valid', vesselId: undefined, applicationRef: undefined }, sampleDay('2026-11-02')), ...r });

export const SAMPLE_WASTE: WasteRecord[] = [
  reported({ id: 'sws1', name: 'Baltic Trader', imo: '9534107', type: 'cont', company: 'Baltic Feeder Lines', issued: sampleDay('2024-01-15'), validUntil: sampleDay('2027-01-15'), met: [1, 2, 5, 8, 10] }),
  reported({ id: 'sws2', name: 'Cape Merula', imo: '9461271', type: 'bulk', company: 'Merula Shipping SA', issued: sampleDay('2025-09-03'), validUntil: sampleDay('2028-09-03'), met: [1, 2, 3, 5, 7, 8, 10] }),
  reported({ id: 'sws3', name: 'Delfzijl Star', imo: '9508330', type: 'oilchem', company: 'Eems Tankers BV', issued: sampleDay('2026-03-18'), validUntil: sampleDay('2029-03-18'), met: [1, 2, 4, 5, 8, 9, 10] }),
  reported({ id: 'sws4', name: 'Fjord Carrier', imo: '9388467', type: 'bulk', company: 'Fjordline Bulk AS', issued: sampleDay('2023-10-10'), validUntil: sampleDay('2026-10-10'), met: [1, 2, 5, 10], certificate: 'none' }),
  reported({
    id: 'sws5', name: 'Gulf Harmony', imo: '9615729', type: 'lpg', company: 'Harmony Gas Management', issued: sampleDay('2026-11-09'), validUntil: sampleDay('2029-11-09'), met: [1, 2, 3, 4, 5, 7, 8, 9, 10], na: [6],
    started: sampleDay('2026-10-05'), visitOn: sampleDay('2026-10-19'), port: 'Antwerp', verifier: 'Grace Okafor', verifierId: 'Grace Okafor', verifiedOn: sampleDay('2026-10-19'), assessor: 'Daan Smit', assessedOn: sampleDay('2026-10-26'), approver: 'Sofia Marino', approvedOn: sampleDay('2026-11-06'), clientAgrees: true, clientOn: sampleDay('2026-11-18'),
  }),
  reported({ id: 'sws6', name: 'Isola Bianca', imo: '9294159', type: 'passenger', company: 'Isola Cruises Srl', issued: sampleDay('2024-04-29'), validUntil: sampleDay('2027-04-29'), met: [1, 2, 3, 8, 9, 10] }),
  reported({ id: 'sws7', name: 'Port Amadeus', imo: '9477608', type: 'cont', company: 'Westerly Container Lines', issued: sampleDay('2025-02-12'), validUntil: sampleDay('2028-02-12'), met: [1, 2, 5, 8] }),
  reported({
    id: 'sws8', name: 'Scheldt Trader', imo: '9362592', type: 'roro', company: 'Scheldt Ro-Ro NV', issued: sampleDay('2026-11-17'), validUntil: sampleDay('2029-11-17'), met: [1, 2, 3, 5, 8, 10], na: [6],
    started: sampleDay('2026-10-12'), visitOn: sampleDay('2026-10-28'), port: 'Rotterdam', verifier: 'Rahul Menon', verifierId: 'Rahul Menon', verifiedOn: sampleDay('2026-10-28'), assessor: 'Daan Smit', assessedOn: sampleDay('2026-11-04'), approver: 'Sofia Marino', approvedOn: sampleDay('2026-11-16'),
  }),
  underWay({ id: 'sws9', name: 'Nordic Tern', imo: '9450636', type: 'bulk', company: 'Ternholm Shipping AB', visitOn: sampleDay('2026-11-23'), port: 'Rotterdam', verifier: 'Rahul Menon', verifierId: 'Rahul Menon' }),
  underWay({ id: 'sws10', name: 'Adriatic Dawn', imo: '9587207', type: 'chem', company: 'Adriatica Chemical Shipping', visitOn: sampleDay('2026-11-16'), port: 'Amsterdam', verifier: 'Tomás Ribeiro', verifierId: 'Tomás Ribeiro', verifiedOn: sampleDay('2026-11-16'), met: [1, 2, 5, 7, 8], na: [6], remarks: 'Garbage record book and delivery receipts seen for the last six months.' }),
  underWay({ id: 'sws11', name: 'Hanze Pride', imo: '9641302', type: 'cont', company: 'Hanze Container Lines', visitOn: sampleDay('2026-11-10'), port: 'Rotterdam', verifier: 'Grace Okafor', verifierId: 'Grace Okafor', verifiedOn: sampleDay('2026-11-10'), met: [1, 2, 3, 5, 8, 10], assessor: 'Daan Smit', assessedOn: sampleDay('2026-11-19') }),
];
