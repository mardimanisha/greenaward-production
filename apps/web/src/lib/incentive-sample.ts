import type { IncentiveProvider, OpsState } from './ops-store';
import { sampleDay } from './sample-date';

type Sample = Omit<IncentiveProvider, 'updatedOn' | 'updatedBy'> & { on: string };
const both: IncentiveProvider['schemes'] = ['sea', 'inland'];

/** Made-up incentive providers for the role preview, one for every case the page has to show. None of them is a real organisation. */
const SAMPLE: Sample[] = [
  { id: 'ip-s1', name: 'Noordhaven Port Authority', kind: 'Port', country: 'Netherlands', schemes: both, incentive: '6% reduction on port dues for every call of a Green Award certified ship or vessel.', levels: 'All certified', website: 'noordhaven.example', contact: 'Eva Prins', email: 'dues@noordhaven.example', address: 'Havenkade 12\n3000 AA Noordhaven', amendments: true, onWebsite: true, active: true, on: '2026-11-10' },
  { id: 'ip-s2', name: 'Port of Santa Brisa', kind: 'Port', country: 'Portugal', schemes: ['sea'], incentive: '5% reduction on the tonnage fee for certified oil, chemical and gas tankers.', levels: 'Tankers and gas carriers', website: 'santabrisa.example', contact: 'Rui Matos', email: 'tariffs@santabrisa.example', amendments: true, onWebsite: true, active: true, validUntil: '2027-01-31', on: '2026-10-02' },
  { id: 'ip-s3', name: 'Lindholm Tank Terminal', kind: 'Terminal', country: 'Sweden', schemes: ['sea'], incentive: 'Priority berthing and a fixed reduction of € 500 per call for certified tankers.', levels: 'Oil and chemical tankers', website: 'lindholm-terminal.example', contact: 'Maja Berg', email: 'berths@lindholm-terminal.example', amendments: true, onWebsite: true, active: true, on: '2026-09-18' },
  { id: 'ip-s4', name: 'Corvina Energy Chartering', kind: 'Charterer', country: 'Norway', schemes: ['sea'], incentive: 'Certified ships are preferred when two offers are equal.', website: 'corvina.example', contact: 'Henrik Dahl', email: 'vetting@corvina.example', amendments: true, onWebsite: false, active: true, note: 'Asked not to be named on the website.', on: '2026-08-27' },
  { id: 'ip-s5', name: 'Rijnpoort Inland Ports', kind: 'Port', country: 'Netherlands', schemes: ['inland'], incentive: '15% reduction on inland port dues with a Bronze, 20% with a Silver and 30% with a Gold certificate.', levels: 'Bronze, Silver and Gold', website: 'rijnpoort.example', contact: 'Joost Bakker', email: 'binnenvaart@rijnpoort.example', amendments: true, onWebsite: true, active: true, on: '2026-11-15' },
  { id: 'ip-s6', name: 'Schipperbank', kind: 'Bank or insurer', country: 'Netherlands', schemes: ['inland'], incentive: '0.2% lower interest on a loan for a cleaner engine.', levels: 'Gold and Platinum', website: 'schipperbank.example', email: 'zakelijk@schipperbank.example', amendments: false, onWebsite: true, active: true, on: '2026-07-06' },
  { id: 'ip-s7', name: 'Meridian Marine Mutual', kind: 'Bank or insurer', country: 'United Kingdom', schemes: both, incentive: '2% lower hull premium at renewal.', website: 'meridian-mutual.example', contact: 'Alice Grant', email: 'hull@meridian-mutual.example', amendments: false, onWebsite: true, active: true, on: '2026-06-12' },
  { id: 'ip-s8', name: 'Port of Kaldvik', kind: 'Port', country: 'Norway', schemes: ['sea'], incentive: '3% reduction on port dues.', website: 'kaldvik.example', amendments: false, onWebsite: false, active: false, note: 'Ended the incentive in 2025.', on: '2025-12-31' },
];

/** The providers on the list: what staff saved, and in the role preview the sample ones that were not changed. */
export function incentiveProviders(ops: Pick<OpsState, 'incentiveProviders'>, remote: boolean): IncentiveProvider[] {
  if (remote) return ops.incentiveProviders;
  const saved = new Set(ops.incentiveProviders.map((p) => p.id));
  return [...SAMPLE.filter((p) => !saved.has(p.id)).map(({ on, validUntil, ...p }) => ({ ...p, ...(validUntil ? { validUntil: sampleDay(validUntil) } : {}), updatedOn: sampleDay(on), updatedBy: 'Maria Santos' })), ...ops.incentiveProviders];
}
