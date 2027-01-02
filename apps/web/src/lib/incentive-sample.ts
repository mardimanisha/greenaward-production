import { INCENTIVE_SHIP_TYPES, type IncentiveProvider, type SchemeKey } from '@gaf/checklist-schema';
import type { OpsState } from './ops-store';
import { sampleDay } from './sample-date';
import type { SchemeConfig } from './schemes';

type Sample = Omit<IncentiveProvider, 'updatedOn' | 'updatedBy' | 'version'> & { on: string };
const ALL = INCENTIVE_SHIP_TYPES.slice(0, 8), TANKERS = ['Chemical tankers', 'LNG carriers', 'LPG carriers', 'Oil tankers'];

/** Made-up providers for the role preview, with the same fields as Green Award's own list. None of them is a real organisation. */
const SAMPLE: Sample[] = [
  { id: 'ip-s1', scheme: 'sea', kind: 'Port', name: 'Noordhaven Port Authority', incentive: '6% reduction on port dues for all Green Award certified ships', shipTypes: ALL, address: 'Havenkade 12\n3000 AA Noordhaven', country: 'Netherlands', phone: '+31 10 555 0112', website: 'www.noordhaven.example', email: 'dues@noordhaven.example', amendments: true, active: true, on: '2026-11-10' },
  { id: 'ip-s2', scheme: 'sea', kind: 'Port', name: 'Port of Santa Brisa', incentive: '5% reduction on the tonnage fee for oil, chemical and gas tankers', shipTypes: TANKERS, address: 'Rua do Cais 94\n1349-026 Santa Brisa', country: 'Portugal', phone: '+351 21 555 0100', website: 'www.santabrisa.example', email: 'tariffs@santabrisa.example', amendments: true, active: true, on: '2026-10-02' },
  { id: 'ip-s3', scheme: 'sea', kind: 'Port', name: 'Hoshikawa Port Bureau', incentive: '15% discount on port dues for all Green Award certified sea-going ships', shipTypes: ALL, address: '5-10 Minatomachi\nHoshikawa 650-0042', country: 'Japan', website: 'www.hoshikawa-port.example', amendments: false, active: true, on: '2026-09-18' },
  { id: 'ip-s4', scheme: 'sea', kind: 'Service provider', name: 'Aegis Marine Training', incentive: '10% discount on all training courses, for the staff of certified companies and ships', shipTypes: [...ALL, 'Incentive providers'], address: '14 Akti Street\n185 38 Piraeus', country: 'Greece', phone: '+30 210 555 0146', website: 'www.aegis-training.example', contact: 'Eleni Marinou', email: 'courses@aegis-training.example', amendments: true, active: true, note: 'Call before the yearly review.', on: '2026-08-27' },
  { id: 'ip-s5', scheme: 'sea', kind: 'Service provider', name: 'Lindholm Water Analysis', incentive: 'Green Award certified ships receive:\n5% discount on ballast water sampling\n10% discount on drinking water analysis', shipTypes: ALL, address: 'Kajgatan 3\n413 27 Gothenburg', country: 'Sweden', phone: '+46 31 555 01 90', website: 'www.lindholm-water.example', contact: 'Maja Berg', amendments: false, active: true, on: '2026-06-12' },
  { id: 'ip-s6', scheme: 'sea', kind: 'Port', name: 'Port of Kaldvik', incentive: '3% reduction on port dues', shipTypes: ALL, address: 'Kaiveien 1\n5003 Kaldvik', country: 'Norway', website: 'www.kaldvik.example', amendments: false, active: false, note: 'Ended the incentive in 2025.', on: '2025-12-31' },
  { id: 'ip-s7', scheme: 'inland', kind: 'Port', name: 'Rijnpoort Inland Ports', incentive: 'Discount on port dues by certificate level:\nBronze 5%\nSilver 10%\nGold 15%\nPlatinum 20%', shipTypes: [], address: 'Postbus 900\n6040 AX Rijnpoort', country: 'Netherlands', phone: '+31 475 555 010', website: 'www.rijnpoort.example', email: 'havens@rijnpoort.example', amendments: true, active: true, on: '2026-11-15' },
  { id: 'ip-s8', scheme: 'inland', kind: 'Port', name: 'Municipality of Waalkade', incentive: '15% discount on the harbour dues', shipTypes: [], address: 'Postbus 200\n2920 AE Waalkade', country: 'Netherlands', phone: '+31 180 555 020', website: 'www.waalkade.example', email: 'havenmeester@waalkade.example', amendments: true, active: true, on: '2026-10-20' },
  { id: 'ip-s9', scheme: 'inland', kind: 'Service provider', name: 'Schroefwerk Visser', incentive: '25% discount on a low-noise propeller edge', shipTypes: [], address: 'Industrieweg 2\n3361 HJ Sliedam', country: 'Netherlands', phone: '+31 184 555 030', website: 'www.schroefwerk-visser.example', contact: 'Joost Visser', amendments: false, active: true, on: '2026-07-06' },
  { id: 'ip-s10', scheme: 'inland', kind: 'Service provider', name: 'Delta Binnenvaart Chartering', incentive: 'Pays back 100% of the certification costs for vessels under a fixed contract', shipTypes: [], address: 'Hafenstrasse 8\n47119 Duisburg', country: 'Germany', website: 'www.delta-chartering.example', amendments: false, active: false, on: '2026-03-02' },
];

/**
 * The providers of a workspace. Signed in: the list in the database. Role preview: the sample ones, with what was changed in this
 * browser. Signed in to an API that has no list yet: the ones saved in this browser, also those from before the list got its present
 * fields.
 */
export function incentiveProviders(S: Pick<SchemeConfig, 'incentives' | 'missing'>, ops: Pick<OpsState, 'incentiveProviders'>, scheme: SchemeKey, remote: boolean): IncentiveProvider[] {
  if (remote && !S.missing?.incentives) return S.incentives ?? [];
  const own = ops.incentiveProviders.filter((p) => p.scheme), saved = new Set(own.map((p) => p.id));
  if (remote) {
    const before = (ops.incentiveProviders as (Omit<IncentiveProvider, 'kind'> & { kind: string; schemes?: SchemeKey[] })[])
      .filter((p) => !p.scheme && p.schemes?.includes(scheme))
      .map((p): IncentiveProvider => ({ ...p, id: `${p.id}-${scheme}`, scheme, kind: p.kind === 'Port' ? 'Port' : 'Service provider', shipTypes: [], version: 1 }));
    return [...before.filter((p) => !saved.has(p.id)), ...own].filter((p) => p.scheme === scheme);
  }
  return [...SAMPLE.filter((p) => !saved.has(p.id)).map(({ on, ...p }) => ({ ...p, updatedOn: sampleDay(on), updatedBy: 'Maria Santos', version: 1 })), ...own].filter((p) => p.scheme === scheme);
}
