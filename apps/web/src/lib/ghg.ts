'use client';

/**
 * The yearly GHG labels in the console: records from the API, or in the role preview sample records plus what was changed
 * in this browser. The rules themselves are shared with the API (packages/checklist-schema/src/ghg.ts).
 */
import { applyGhg, GHG_LEVEL2_FROM, GhgError, ghgStep, latestGhg, type GhgAction, type GhgRecord, type GhgStep } from '@gaf/checklist-schema';
import { ApiError } from '@gaf/auth';
import { can } from './access';
import { ghgAct, ghgLevel2, isActive, labelCertificate, loadGhg } from './api-data';
import { TODAY } from './format';
import { GHG_SAMPLE } from './ghg-sample';
import { certificates, certStatus, type Certificate } from './operations';
import { useOps, type OpsState } from './ops-store';
import { useWorkspace } from './platform';
import type { SchemeConfig, User } from './schemes';
import type { SchemeData } from './seed';

/** The label year people work on now: this year, about last year's fuel. */
export const ghgYear = () => Number(TODAY.slice(0, 4));

/** Whether this person can see the follow-up here. With an API from before the yearly records, they are kept in this browser. */
export const seesGhg = (user: User, S: SchemeConfig, remote: boolean) => S.key === 'sea' && can(user, 'certificates.ghg') && (!remote || !!S.ghg || !!S.missing?.ghg);

/** All yearly records. The samples belong to the sample ships, so they stay out of the way of real certificates. */
export function ghgRecords(S: SchemeConfig, ops: OpsState): GhgRecord[] {
  if (S.ghg) return S.ghg.records;
  const own = ops.ghgRecords ?? {};
  return [...(S.certs ? [] : GHG_SAMPLE.filter((r) => !own[`${r.vesselId}|${r.year}`])), ...Object.values(own)];
}

export const ghgOf = (records: readonly GhgRecord[], vesselId: string, year: number) => records.find((r) => r.vesselId === vesselId && r.year === year);
/** The record of the last earlier year that has one. */
export const ghgBefore = (records: readonly GhgRecord[], vesselId: string, year: number) => records.filter((r) => r.vesselId === vesselId && r.year < year).sort((a, b) => b.year - a.year)[0];
export const ghgStepOf = (records: readonly GhgRecord[], vesselId: string, year: number): GhgStep => ghgStep(ghgOf(records, vesselId, year), ghgBefore(records, vesselId, year));

export interface GhgRow { vesselId: string; name: string; ref: string; company: string; cert?: Certificate; record?: GhgRecord; step: GhgStep; before?: GhgRecord; /** Label of the year before; from the certificate while the ship has no earlier record. */ previous: string }

/** The ships of a label year: this year every certified ship, for earlier years the ships with a record. */
export function ghgRows(S: SchemeConfig, records: readonly GhgRecord[], certs: readonly Certificate[], year: number): GhgRow[] {
  const current = new Map<string, Certificate>();
  for (const c of [...certs].sort((a, b) => a.issued.localeCompare(b.issued))) if (c.kind === 'Ship' && c.vesselId && !c.revoked) current.set(c.vesselId, c);
  return S.vessels.filter((v) => ghgOf(records, v.id, year) || (year === ghgYear() && isActive(v) && current.has(v.id))).map((v) => {
    const cert = current.get(v.id), before = ghgBefore(records, v.id, year);
    const known = latestGhg(records, v.id);
    return {
      vesselId: v.id, name: v.name, ref: v.ref, company: v.company, cert, record: ghgOf(records, v.id, year), before, step: ghgStepOf(records, v.id, year),
      previous: latestGhg(records, v.id, year - 1)?.label ?? (known ? '' : cert?.ghg ?? ''),
    };
  });
}

/** Ship → the GHG label it has now: the one of its certificate in force. */
export const ghgLabels = (certs: readonly Certificate[]) => new Map([...certs].filter((c) => c.kind === 'Ship' && c.vesselId && c.ghg && !['Revoked', 'Expired'].includes(certStatus(c)))
  .sort((a, b) => a.issued.localeCompare(b.issued)).map((c) => [c.vesselId!, c.ghg!] as const));

/** How many ships still need something this year (menu counts and the dashboard). */
export const ghgToDo = (S: SchemeConfig, sd: SchemeData, ops: OpsState) => ghgRows(S, ghgRecords(S, ops), certificates(S, ops, sd), ghgYear()).filter((r) => r.step !== 'Closed').length;

/** What `act` answers when a colleague was first: their record is loaded, and the open forms start again from it. */
export const GHG_STALE = 'Someone else just changed this record. It now shows their change: check it and try again.';
const problem = (e: unknown) => (e instanceof GhgError || e instanceof ApiError ? e.message : 'It was not saved. Check the connection and try again.');

export function useGhg() {
  const { S, sd, user, remote, setGhg, setCertificates } = useWorkspace('sea');
  const { ops, save } = useOps();
  const records = ghgRecords(S, ops);
  const inApi = remote && !S.missing?.ghg;
  const level2From = S.ghg?.level2From ?? ops.ghgLevel2From ?? GHG_LEVEL2_FROM;

  /** Does one step. Gives back what went wrong, or an empty text. */
  const act = async (vesselId: string, year: number, action: GhgAction): Promise<string> => {
    const now = ghgOf(records, vesselId, year);
    try {
      if (inApi) {
        const { record, certificate } = await ghgAct(vesselId, year, now?.version ?? 0, action);
        setGhg((g) => ({ ...g, records: [...g.records.filter((r) => !(r.vesselId === vesselId && r.year === year)), record] }));
        if (certificate) setCertificates((c) => ({ ...c, certs: c.certs.map((x) => (x.id === certificate.id ? { ...x, ghg: certificate.ghgLabel ?? undefined } : x)) }));
        return '';
      }
      const next = applyGhg(now, action, { vesselId, year, today: TODAY, by: user.name, level2From, previous: ghgBefore(records, vesselId, year) });
      /* As the API does: the label of the latest year is also the certificate's label. */
      const latest = action.kind === 'assess' && !records.some((r) => r.vesselId === vesselId && r.year > year && r.assessedOn);
      const cert = latest ? certificates(S, ops, sd).filter((c) => c.kind === 'Ship' && c.vesselId === vesselId && !c.revoked).sort((a, b) => b.issued.localeCompare(a.issued))[0] : undefined;
      /* The records are not in the API yet, but the label of a certificate is. */
      if (remote && cert && (cert.ghg ?? '') !== (next.label ?? '')) { const c = await labelCertificate(cert.id, { ghgLabel: next.label || null }); setCertificates((x) => ({ ...x, certs: x.certs.map((y) => (y.id === c.id ? c : y)) })); }
      save((o) => ({ ...o, ghgRecords: { ...o.ghgRecords, [`${vesselId}|${year}`]: next }, ...(cert ? { ghg: { ...o.ghg, [cert.id]: next.label ?? '' } } : {}) }));
      return '';
    } catch (e) {
      /* Someone else changed it: show theirs, so the next try starts from there. */
      if (e instanceof ApiError && e.status === 409) { try { const g = await loadGhg(); setGhg(() => g); return GHG_STALE; } catch { /* the message below */ } }
      return problem(e);
    }
  };
  const setLevel2From = async (n: number): Promise<string> => {
    try {
      if (inApi) { const r = await ghgLevel2(n); setGhg((g) => ({ ...g, level2From: r.level2From })); } else save((o) => ({ ...o, ghgLevel2From: n }));
      return '';
    } catch (e) { return problem(e); }
  };
  return { records, level2From, act, setLevel2From, sees: seesGhg(user, S, remote) };
}
