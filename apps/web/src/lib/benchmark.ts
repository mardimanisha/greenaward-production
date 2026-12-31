import type { BankIndex, SchemeKey, Vessel } from '@gaf/checklist-schema';
import { scoreAudit, type ResultTone } from '@gaf/scoring-engine';
import { isActive } from './api-data';
import type { Certificate } from './operations';
import { sampleDay } from './sample-date';
import { atScope, type SchemeConfig } from './schemes';
import type { SchemeData } from './seed';

/*
 * The numbers behind the benchmark reports: every certified ship's latest approved survey, every company's average, and
 * the office audits, which are compared among companies only. The Reporting page and both reports use the same numbers.
 */

/** Below this many, an average or a highest score would give away what a single client scored. */
export const FLEET_MIN_SHIPS = 5;

export interface FleetAverage { avg: number; ships: number; enough: boolean }

/** One subject of the topics page: a ranking element, with the goals it belongs to. */
export interface Topic { code: string; name: string; sdg: number[]; esg: string }
/** The subjects Green Award's own report compares seagoing ships on (Benchmarking, 31-12-2024). */
const SEA_TOPICS: Topic[] = [
  { code: '5810', name: 'Stern tube lubrication', sdg: [6, 9, 14], esg: 'E' },
  { code: '7500', name: 'Fatigue management', sdg: [8], esg: 'SG' },
  { code: '5500', name: 'Sewage management', sdg: [6, 9, 14], esg: 'E' },
  { code: '5510', name: 'Grey water management', sdg: [6, 12, 14], esg: 'E' },
  { code: '7200', name: 'Extra personnel', sdg: [3, 8], esg: 'SG' },
];
/** Inland has no such list: the parts of its List B. */
export const topicsFor = (scheme: SchemeKey, ix: BankIndex): Topic[] => (scheme === 'sea' ? SEA_TOPICS
  : [...ix.el.values()].filter((e) => /^B\d/.test(e.code)).map((e) => ({ code: e.code, name: e.name, sdg: [], esg: '' })));

export interface BenchResult {
  id: string; vessel: Vessel; ref: string; auditType: string; date: string; result: string; tone: ResultTone; pct: number;
  /** Score per topic code, in % of its maximum. */
  topics: Record<string, number>;
}
export interface CompanyScore { company: string; ships: BenchResult[]; avg: number }
export interface OfficeScore { company: string; ref: string; date: string; pct: number }
export interface Bench {
  /** Every approved survey of a certified ship, newest first. */
  results: BenchResult[];
  /** The latest one of each ship, best first. */
  ships: BenchResult[];
  /** The average of each company's ships, best first. */
  companies: CompanyScore[];
  /** The latest approved office audit of each company, best first. */
  offices: OfficeScore[];
  fleet: FleetAverage;
}

const mean = (xs: number[]) => (xs.length ? Math.round(xs.reduce((n, x) => n + x, 0) / xs.length) : 0);
export const average = (xs: number[]): FleetAverage => ({ avg: mean(xs), ships: xs.length, enough: xs.length >= FLEET_MIN_SHIPS });
/** 1 is the best; equal scores share a position. */
export const positionOf = (pct: number, all: number[]) => 1 + all.filter((p) => p > pct).length;

/** The preview's certified ships whose survey is not in the sample audits: ship, reference, type, date, score, topics. Invented. */
type SampleRow = [vessel: string, ref: string, auditType: string, date: string, pct: number, topics: number[]];
const SAMPLE: Record<SchemeKey, { ships: SampleRow[]; offices: [company: string, ref: string, date: string, pct: number][] }> = {
  sea: {
    ships: [
      ['v2', 'SUR-2023-0071', 'renewal', '2023-11-28', 71, [40, 78, 64, 40, 67]],
      ['v3', 'SUR-2023-0064', 'renewal', '2023-09-12', 68, [25, 63, 44, 20, 50]],
      ['v4', 'SUR-2025-0009', 'initial', '2025-02-18', 79, [83, 89, 100, 80, 100]],
      ['v5', 'SUR-2024-0038', 'renewal', '2024-05-22', 74, [42, 84, 64, 40, 83]],
      ['v6', 'SUR-2025-0033', 'initial', '2025-05-13', 73, [50, 74, 89, 60, 67]],
      ['v7', 'SUR-2024-0006', 'renewal', '2024-01-23', 76, [67, 79, 78, 40, 83]],
      ['v8', 'SUR-2025-0090', 'initial', '2025-12-16', 70, [25, 68, 56, 0, 67]],
    ],
    offices: [
      ['Adriatica Chemical Shipping', 'OFF-2023-0040', '2023-10-31', 70], ['Bluewater Bulk Management', 'OFF-2023-0036', '2023-08-22', 67],
      ['Meridian Gas Carriers', 'OFF-2024-0003', '2024-01-16', 78], ['Westerly Container Lines', 'OFF-2024-0019', '2024-04-17', 73],
      ['Northbank Offshore', 'OFF-2023-0052', '2023-12-12', 75], ['Hanse Ro-Ro Lines', 'OFF-2025-0061', '2025-11-19', 69],
    ],
  },
  inland: {
    ships: [
      ['i4', 'INS-2026-0188', 'interim', '2026-09-29', 61, [50, 58, 61, 72, 66, 80, 36]],
      ['i5', 'INS-2025-0051', 'initial', '2025-03-19', 78, [83, 74, 70, 85, 81, 88, 71]],
      ['i6', 'INS-2024-0083', 'initial', '2024-05-02', 66, [50, 63, 55, 77, 70, 74, 54]],
      ['i7', 'INS-2025-0104', 'initial', '2025-06-17', 58, [33, 47, 52, 69, 63, 78, 43]],
    ],
    offices: [],
  },
};

export function benchmarkData(scheme: SchemeKey, S: SchemeConfig, sd: SchemeData, ix: BankIndex, certs: Certificate[], sample: boolean): Bench {
  /* Only completed surveys count: the ship has been through its survey and a certificate was issued. */
  const certified = new Set(certs.filter((c) => c.vesselId && !c.revoked).map((c) => c.vesselId as string));
  const topics = topicsFor(scheme, ix);
  const results: BenchResult[] = [];
  const offices = new Map<string, OfficeScore>();
  const office = (o: OfficeScore) => { const had = offices.get(o.company); if (!had || o.date > had.date) offices.set(o.company, o); };
  for (const a of sd.audits) {
    if (a.status !== 'Approved') continue;
    const vessel = S.vessels.find((v) => v.id === a.vesselId);
    const cl = sd.checklists.find((c) => c.id === a.checklistId);
    if (!vessel || !cl) continue;
    const r = scoreAudit(scheme, ix, cl, a, vessel);
    if (!r.max) continue;
    const pct = Math.round((r.score / r.max) * 100);
    if (atScope(S, a.auditType) === 'office') { office({ company: vessel.company, ref: a.ref, date: a.date, pct }); continue; }
    if (!certified.has(vessel.id)) continue;
    results.push({ id: a.id, vessel, ref: a.ref, auditType: a.auditType, date: a.date, result: r.result, tone: r.tone, pct,
      topics: Object.fromEntries(topics.flatMap((t) => { const e = r.els.find((x) => x.code === t.code); return e && e.max && e.status !== 'na' ? [[t.code, Math.round((e.score / e.max) * 100)]] : []; })) });
  }
  if (sample) {
    for (const [id, ref, auditType, date, pct, scores] of SAMPLE[scheme].ships) {
      const vessel = S.vessels.find((v) => v.id === id && isActive(v));
      if (!vessel || !certified.has(id) || results.some((r) => r.vessel.id === id)) continue;
      results.push({ id: `sample-${id}`, vessel, ref, auditType, date: sampleDay(date), result: scheme === 'sea' ? 'Meets the requirements' : 'Complete', tone: 'good', pct,
        topics: Object.fromEntries(topics.map((t, i) => [t.code, scores[i] ?? 0])) });
    }
    for (const [company, ref, date, pct] of SAMPLE[scheme].offices) if (!offices.has(company) && S.vessels.some((v) => isActive(v) && v.company === company)) office({ company, ref, date: sampleDay(date), pct });
  }
  results.sort((a, b) => b.date.localeCompare(a.date));
  const latest = new Map<string, BenchResult>();
  for (const r of results) if (!latest.has(r.vessel.id)) latest.set(r.vessel.id, r);
  const ships = [...latest.values()].sort((a, b) => b.pct - a.pct || a.vessel.name.localeCompare(b.vessel.name));
  const groups = new Map<string, BenchResult[]>();
  for (const x of ships) groups.set(x.vessel.company, [...(groups.get(x.vessel.company) ?? []), x]);
  return {
    results, ships,
    companies: [...groups.entries()].map(([company, xs]) => ({ company, ships: xs, avg: mean(xs.map((x) => x.pct)) })).sort((a, b) => b.avg - a.avg || a.company.localeCompare(b.company)),
    offices: [...offices.values()].sort((a, b) => b.pct - a.pct || a.company.localeCompare(b.company)),
    fleet: average(ships.map((x) => x.pct)),
  };
}
