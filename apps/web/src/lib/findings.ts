import { questionIn, type Audit, type BankIndex, type Severity, type Vessel } from '@gaf/checklist-schema';
import { scoreAudit } from '@gaf/scoring-engine';
import { personFor, type SchemeConfig } from './schemes';
import type { StoredFinding } from './api-data';
import type { SchemeData } from './seed';

export interface FindingRow {
  audit: Audit;
  vessel: Vessel;
  title: string;
  code: string;
  severity: Severity;
  kind: string;
  /** Requirement the finding was raised on. */
  qid?: string;
  /** Ranking element that ended below its minimum. */
  elKey?: string;
  /** The finding as the API keeps it (status, client response, closing note). Absent for sample data and calculated rows. */
  stored?: StoredFinding;
}

/**
 * Findings raised by hand on a requirement, plus ranking elements that ended below their minimum.
 * Closed findings are left out unless `closed` is set (the counts show open work only).
 */
export function allFindings(S: SchemeConfig, sd: SchemeData, ix: BankIndex, opts: { closed?: boolean } = {}): FindingRow[] {
  const rows: FindingRow[] = [];
  for (const audit of sd.audits) {
    const vessel = S.vessels.find((v) => v.id === audit.vesselId);
    if (!vessel) continue;
    const stored = (audit as { findings?: StoredFinding[] }).findings ?? [];
    const cl = sd.checklists.find((c) => c.id === audit.checklistId);
    const kind = `Raised by ${personFor(S, audit.auditType).toLowerCase()}`;
    for (const [qid, ans] of Object.entries(audit.answers ?? {})) {
      if (!ans?.finding) continue;
      const q = questionIn(ix, cl, qid);
      rows.push({ audit, vessel, title: q?.text ?? qid, code: q?.code ?? '', severity: ans.finding, kind, qid, stored: stored.find((f) => f.question === qid && f.status !== 'Closed') });
    }
    if (opts.closed) {
      for (const f of stored.filter((x) => x.status === 'Closed')) {
        const q = f.question ? questionIn(ix, cl, f.question) : undefined;
        rows.push({ audit, vessel, title: q?.text ?? f.text, code: q?.code ?? '', severity: f.severity, kind, qid: f.question ?? undefined, stored: f });
      }
    }
    if (!cl) continue;
    for (const e of scoreAudit(S.key, ix, cl, audit, vessel).below) {
      const el = ix.el.get(e.key);
      rows.push({ audit, vessel, title: `${el?.name ?? e.code}: ${e.score} of ${e.min} minimum points`, code: e.code, severity: 'Major', kind: 'Element below minimum', elKey: e.key });
    }
  }
  return rows;
}

export const countGaps = (S: SchemeConfig, sd: SchemeData) =>
  S.shipTypes.length * S.auditTypes.length - Object.values(sd.assignments).filter(Boolean).length;
