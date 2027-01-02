import { applyGhg, type GhgAction, type GhgData, type GhgRecord } from '@gaf/checklist-schema';
import { realToday } from './format';

/** Invented GHG records for the sample ships, one for each place in the follow-up. The figures belong to no real ship. */
const YEAR = Number(realToday().slice(0, 4));
const ago = (days: number) => new Date(Date.parse(realToday()) - days * 864e5).toISOString().slice(0, 10);
type Step = [on: string, action: GhgAction];

const make = (vesselId: string, year: number, steps: Step[], previous?: GhgRecord): GhgRecord =>
  steps.reduce<GhgRecord | undefined>((r, [today, a]) => applyGhg(r, a, { vesselId, year, today, by: 'Iris de Wit', previous }), undefined)!;
const data = (year: number, d: GhgData): GhgAction => ({ kind: 'data', data: { method: 'Bunker delivery notes', from: `${year - 1}-01-01`, to: `${year - 1}-12-31`, ...d } });
/** Data received up to a label. */
const labelled = (year: number, on: (n: number) => string, label: string, d: GhgData, reason?: string): Step[] => [
  [on(0), { kind: 'request', on: on(0) }], [on(1), data(year, d)], [on(2), { kind: 'assess', label, reason }],
];
const last = (n: number) => `${YEAR - 1}-0${n + 5}-12`;
const now = (n: number) => ago(75 - n * 12);
const consented = (on: (n: number) => string): Step[] => [[on(3), { kind: 'inform', on: on(3) }], [on(4), { kind: 'consent', answer: 'Yes', on: on(4) }], [on(4), { kind: 'publish', on: on(4) }]];

const lumen = { engine: 'Low-pressure dual fuel LNG with EGR', methane: 'Yes' as const, verifier: 'DNV' };
const lumenLast = make('v4', YEAR - 1, [...labelled(YEAR - 1, last, 'CO2 Level 2; CH4', { ...lumen, fuels: { dogo: 1200, lng: 9400 } }), ...consented(last)]);
const orion = { engine: 'Dual fuel LNG', methane: 'Yes' as const, verifier: 'LR' };
const orionLast = make('v5', YEAR - 1, labelled(YEAR - 1, last, 'CO2 Level 1; CH4', { ...orion, fuels: { dogo: 900, hfo: 5200, lng: 2100 } }));
const pioneer = { engine: 'Dual fuel methanol', methane: 'Not applicable' as const, verifier: 'BV' };
const pioneerLast = make('v7', YEAR - 1, labelled(YEAR - 1, last, 'CO2 Level 1', { ...pioneer, fuels: { dogo: 2600, methanol: 700 } }));
const kestrelLast = make('v3', YEAR - 1, [[last(1), { kind: 'exclude', on: last(1) }]]);

export const GHG_SAMPLE: GhgRecord[] = [
  lumenLast, orionLast, pioneerLast, kestrelLast,
  // Published; the consent of last year still counts.
  make('v4', YEAR, [...labelled(YEAR, now, 'CO2 Level 2; CH4', { ...lumen, fuels: { dogo: 1050, lng: 9800 }, cii: 5.12 }), [now(3), { kind: 'inform', on: now(3) }], [now(4), { kind: 'publish', on: now(4) }]], lumenLast),
  // Waiting for the client's consent.
  make('v5', YEAR, [...labelled(YEAR, now, 'CO2 Level 1; CH4', { ...orion, fuels: { dogo: 850, hfo: 4300, lng: 3900 }, cii: 8.4 }), [now(3), { kind: 'inform', on: now(3) }], [now(4), { kind: 'askConsent', on: now(4) }]], orionLast),
  // Research decided otherwise; the client still has to be told.
  make('v7', YEAR, labelled(YEAR, now, 'CO2 Level 2', { ...pioneer, fuels: { dogo: 1720, methanol: 1580 } }, 'Ran on methanol only since the conversion in March'), pioneerLast),
  // The client refused publication: the label stays internal.
  make('v11', YEAR, [...labelled(YEAR, now, 'CO2 Level 1', { engine: 'Dual fuel LPG', methane: 'No', fuels: { dogo: 640, hfo: 3900, lpgPropane: 720 } }), [now(3), { kind: 'inform', on: now(3) }], [now(4), { kind: 'consent', answer: 'No', on: now(4) }]]),
  // Data received, to assess.
  make('v2', YEAR, [[now(1), { kind: 'request', on: now(1) }], [now(4), data(YEAR, { engine: 'Dual fuel methanol', verifier: 'RINA', fuels: { dogo: 1900, methanol: 2350 } })]]),
  // Asked, no answer yet.
  make('v8', YEAR, [[now(2), { kind: 'request', on: now(2) }], [now(5), { kind: 'note', note: 'Reminder sent; the company collects the bunker delivery notes.' }]]),
];
