import { api } from '@gaf/auth';
import { TODAY } from './format';
import { levelText, type BankIndex, type SchemeKey } from '@gaf/checklist-schema';
import { scoreAudit } from '@gaf/scoring-engine';
import { allFindings } from './findings';
import type { Certificate } from './operations';
import type { SchemeData } from './seed';
import { atName, typeName, type SchemeConfig } from './schemes';

/*
 * A vessel's benchmark and history. With the API these come from the server (the official scores); in the role
 * preview they are worked out from the sample data the same way, so the screens look the same.
 */

export interface BenchmarkAudit { ref: string; type: string; date: string; status: string; result: string; pct: number }
export interface Benchmark {
  vessel: { id: string; name: string; ref: string; type: string; company: string };
  audits: BenchmarkAudit[];
  latest: BenchmarkAudit | null;
  fleet: { average: number | null; vessels: number };
  sameType: { average: number | null; vessels: number };
  rank: number | null;
  generated: string;
}

export interface HistoryAudit {
  ref: string; type: string; date: string; place: string | null; status: string; result: string | null; pct: number | null;
  findings: { severity: string; text: string; status: string; due: string | null; closed: string | null }[];
}
export interface History {
  vessel: { id: string; name: string; ref: string; type: string; company: string };
  audits: HistoryAudit[];
  certificates: { number: string; scope: string; level: string | null; issued: string | null; expires: string | null; extendedTo: string | null; revoked: string | null; version: number }[];
  generated: string;
}

/** A vessel's certification record: is it certified now, at what level and until when, and every certificate it has had. */
export interface CertRecord {
  vessel: { id: string; name: string; ref: string; type: string; company: string };
  status: { label: string; tone: 'ok' | 'warn' | 'bad' | 'muted'; detail: string };
  current: string | null;
  certificates: {
    id: string; number: string; scope: string; level: string | null; ghgLabel: string | null; intermediate: boolean;
    issued: string; expires: string; extendedTo: string | null; validUntil: string; nextSurvey: string | null;
    withdrawn: string | null; withdrawnNote: string | null; version: number; audit: string | null; status: string;
    events: { kind: string; date: string; from: string | null; to: string | null; note: string | null }[];
  }[];
  generated: string;
}

export type ReportKind = 'benchmark' | 'history' | 'certification';
export const REPORT_LABEL: Record<ReportKind, string> = { benchmark: 'benchmark', history: 'history report', certification: 'certification record' };

export interface Recipient { email: string; name: string; role: string; main: boolean }

/** The console's date (fixed in the sample data), so a report is never dated after the other pages' "today". */
const today = () => TODAY;
const avg = (xs: number[]) => (xs.length ? Math.round(xs.reduce((s, x) => s + x, 0) / xs.length) : null);
const SCORED = new Set(['Submitted', 'Approved']);

type Ctx = { scheme: SchemeKey; S: SchemeConfig; sd: SchemeData; ix: BankIndex };

function scoreOf({ scheme, S, sd, ix }: Ctx, a: SchemeData['audits'][number]) {
  const v = S.vessels.find((x) => x.id === a.vesselId);
  const cl = sd.checklists.find((c) => c.id === a.checklistId);
  if (!v || !cl) return null;
  const r = scoreAudit(scheme, ix, cl, a, v);
  return { result: r.result, pct: r.max ? Math.round((r.score / r.max) * 100) : 0 };
}

export function localBenchmark(c: Ctx, vesselId: string): Benchmark | null {
  const v = c.S.vessels.find((x) => x.id === vesselId);
  if (!v) return null;
  const scored = c.sd.audits.filter((a) => SCORED.has(a.status)).sort((a, b) => b.date.localeCompare(a.date));
  const latest = new Map<string, number>();
  for (const a of scored) if (!latest.has(a.vesselId)) { const s = scoreOf(c, a); if (s) latest.set(a.vesselId, s.pct); }
  const fleet = [...latest.entries()];
  const typeOf = (id: string) => c.S.vessels.find((x) => x.id === id)?.type;
  const same = fleet.filter(([id]) => typeOf(id) === v.type);
  const audits = scored.filter((a) => a.vesselId === vesselId).flatMap((a) => {
    const s = scoreOf(c, a);
    return s ? [{ ref: a.ref, type: atName(c.S, a.auditType), date: a.date, status: a.status, ...s }] : [];
  });
  const mine = latest.get(vesselId);
  return {
    vessel: { id: v.id, name: v.name, ref: v.ref, type: typeName(c.S, v.type), company: v.company },
    audits, latest: audits[0] ?? null,
    fleet: { average: avg(fleet.map(([, p]) => p)), vessels: fleet.length },
    sameType: { average: avg(same.map(([, p]) => p)), vessels: same.length },
    rank: mine === undefined ? null : 1 + fleet.filter(([, p]) => p > mine).length,
    generated: today(),
  };
}

export function localHistory(c: Ctx, certs: Certificate[], vesselId: string): History | null {
  const v = c.S.vessels.find((x) => x.id === vesselId);
  if (!v) return null;
  const findings = allFindings(c.S, c.sd, c.ix, { closed: true }).filter((f) => f.vessel.id === vesselId);
  return {
    vessel: { id: v.id, name: v.name, ref: v.ref, type: typeName(c.S, v.type), company: v.company },
    audits: c.sd.audits.filter((a) => a.vesselId === vesselId).sort((a, b) => b.date.localeCompare(a.date)).map((a) => {
      const s = SCORED.has(a.status) ? scoreOf(c, a) : null;
      return {
        ref: a.ref, type: atName(c.S, a.auditType), date: a.date, place: null, status: a.status, result: s?.result ?? null, pct: s?.pct ?? null,
        findings: findings.filter((f) => f.audit.id === a.id).map((f) => ({ severity: f.severity, text: f.stored?.text ?? f.title, status: f.stored?.status ?? 'Open', due: null, closed: null })),
      };
    }),
    certificates: certs.filter((x) => x.vesselId === vesselId).map((x) => ({
      number: x.no, scope: x.kind === 'Office' ? 'office' : 'ship', level: levelText(x.level, x.platinum) || null, issued: x.issued, expires: x.expires,
      extendedTo: x.extendedTo ?? null, revoked: x.revoked ?? null, version: x.version,
    })),
    generated: today(),
  };
}

/** The same rules as the API (reports.service.ts record()): renewal due within 90 days. */
export function localRecord(c: Ctx, certs: Certificate[], vesselId: string): CertRecord | null {
  const v = c.S.vessels.find((x) => x.id === vesselId);
  if (!v) return null;
  const now = today();
  const soon = new Date(Date.now() + 90 * 86_400_000).toISOString().slice(0, 10);
  const list = certs.filter((x) => x.vesselId === vesselId).sort((a, b) => b.issued.localeCompare(a.issued)).map((x) => {
    const validUntil = x.extendedTo && x.extendedTo > x.expires ? x.extendedTo : x.expires;
    const status = x.revoked ? 'Withdrawn' : validUntil < now ? 'Expired' : x.issued > now ? 'Not yet valid' : validUntil <= soon ? 'Expiring' : 'Valid';
    return {
      id: x.id, number: x.no, scope: x.kind === 'Office' ? 'office' : 'ship', level: levelText(x.level, x.platinum) || null, ghgLabel: x.ghg ?? null, intermediate: !!x.intermediate,
      issued: x.issued, expires: x.expires, extendedTo: x.extendedTo ?? null, validUntil, nextSurvey: null, withdrawn: x.revoked ?? null,
      withdrawnNote: x.revokedNote ?? null, version: x.version, audit: null, status,
      events: (x.events ?? []).map((e) => ({ kind: e.kind, date: e.date, from: e.from ?? null, to: e.to ?? null, note: e.note ?? null })),
    };
  });
  const current = list.find((x) => x.status === 'Valid' || x.status === 'Expiring');
  const last = list[0];
  const status: CertRecord['status'] = current
    ? { label: current.status === 'Expiring' ? 'Certified, renewal due' : 'Certified', tone: current.status === 'Expiring' ? 'warn' : 'ok', detail: `${current.level ?? 'Green Award'} certificate ${current.number}, certification date ${current.issued ?? '–'}, valid until ${current.validUntil}.` }
    : last
      ? { label: last.status === 'Withdrawn' ? 'Certificate withdrawn' : 'Not certified', tone: 'bad', detail: `Last certificate ${last.number}: ${last.status === 'Withdrawn' ? `withdrawn on ${last.withdrawn}` : `valid until ${last.validUntil}`}.` }
      : { label: 'Not certified', tone: 'muted', detail: `No Green Award certificate has been issued for this ${c.S.unit.toLowerCase()}.` };
  return { vessel: { id: v.id, name: v.name, ref: v.ref, type: typeName(c.S, v.type), company: v.company }, status, current: current?.id ?? null, certificates: list, generated: now };
}

export const fetchRecord = (vesselId: string) => api<CertRecord>(`/vessels/${vesselId}/certification`);
export const fetchBenchmark = (vesselId: string) => api<Benchmark>(`/vessels/${vesselId}/benchmark`);
export const fetchHistory = (vesselId: string) => api<History>(`/vessels/${vesselId}/history`);
export const fetchRecipients = (vesselId: string) => api<Recipient[]>(`/vessels/${vesselId}/recipients`);
export const shareReport = (vesselId: string, what: ReportKind, to: string[], message?: string) =>
  api<{ sentTo: string[] }>(`/vessels/${vesselId}/${what}/share`, { method: 'POST', body: { to, ...(message ? { message } : {}) } });

/** CSV in the browser, for the role preview (with the API the server builds the export). */
export function downloadCsv(name: string, rows: unknown[][]) {
  const cell = (v: unknown) => {
    let s = v === null || v === undefined ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const url = URL.createObjectURL(new Blob([`﻿${rows.map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`], { type: 'text/csv' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
