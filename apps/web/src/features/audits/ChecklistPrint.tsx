'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { severityLabel, elKey, type Answer, type BankIndex, type Engine, type Question } from '@gaf/checklist-schema';
import { engineScore, getEngineConfig, inlandPoints } from '@gaf/scoring-engine';
import { answerSet } from '@/lib/format';
import type { SchemeConfig } from '@/lib/schemes';

export interface PrintJob {
  title: string;
  /** Lines under the title: ship, inspector, date … (blank sheets leave the values empty). */
  meta: [string, string][];
  questions: Question[];
  /** Filled sheets pass the answers; blank sheets leave them out. */
  answers?: Record<string, Answer>;
  engines?: Engine[];
  engineNotes?: string;
  /** Inland: print the List A engine table. */
  engine?: boolean;
  blank: boolean;
}

/**
 * Saves a checklist as PDF through the browser's print dialog ("Save as PDF"): a clean paper layout
 * of the requirements, blank for the inspector to fill in by hand or filled in with the answers.
 */
export function usePrintJob() {
  const [job, setJob] = useState<PrintJob | null>(null);
  useEffect(() => {
    if (!job) return;
    const done = () => setJob(null);
    window.addEventListener('afterprint', done);
    const t = window.setTimeout(() => window.print(), 150);
    return () => { window.removeEventListener('afterprint', done); window.clearTimeout(t); };
  }, [job]);
  return { print: setJob, printing: !!job, node: (S: SchemeConfig, ix: BankIndex): ReactNode => (job && typeof document !== 'undefined' ? createPortal(<PrintDocument S={S} ix={ix} job={job} />, document.body) : null) };
}

const BOX = '☐';

function PrintDocument({ S, ix, job }: { S: SchemeConfig; ix: BankIndex; job: PrintJob }) {
  const inland = S.key === 'inland';
  const groups: { key: string; head: string; qs: Question[] }[] = [];
  for (const q of job.questions) {
    const k = elKey(q);
    let g = groups.find((x) => x.key === k);
    if (!g) {
      const el = ix.el.get(k);
      const sec = !inland ? ix.sec.get(`${q.scope}|${q.type}|${q.section}`) : undefined;
      g = { key: k, head: `${sec ? `${sec.code} ${sec.name} · ` : ''}${el?.code ?? q.element} ${el?.name ?? ''}`.trim(), qs: [] };
      groups.push(g);
    }
    g.qs.push(q);
  }
  const cfg = getEngineConfig();
  const engines = job.engines ?? [];
  const sc = engineScore(engines);
  const rows = job.blank ? Array.from({ length: 6 }, (): Engine | null => null) : engines;

  return (
    <div id="print-root" className="print-doc">
      <header>
        <div className="print-brand">Green Award</div>
        <h1>{job.title}</h1>
        <div className="print-meta">{job.meta.map(([k, v]) => <div key={k}><span>{k}</span><b>{v || ' '}</b></div>)}</div>
      </header>

      {job.engine ? (
        <section>
          <h2>A. Engine performance {job.blank ? '' : `· ${sc.score} / ${sc.max} points`}</h2>
          <table>
            <thead><tr><th>Engine</th><th>Application</th><th>Fuel</th><th>After-treatment</th><th>NOx</th><th>PM</th><th>kW</th><th>h/year</th>{job.blank ? null : <th>Points</th>}</tr></thead>
            <tbody>{rows.map((e, i) => (
              <tr key={i}>{e ? <><td>{e.name}</td><td>{e.app}</td><td>{e.fuel}</td><td>{e.after}</td><td>{e.nox}</td><td>{e.pm}</td><td>{e.kw}</td><td>{e.hours}</td><td>{sc.rows[i]?.total}</td></> : <><td>&nbsp;</td><td /><td /><td /><td /><td /><td /><td /></>}</tr>
            ))}</tbody>
          </table>
          <p className="print-small">Points per level, NOx and PM each: {Object.entries(cfg.levels).map(([k, v]) => `${k} ${v}`).join(', ')}. SCR/DPF on CCR 2: {cfg.ccr2Bonus}. Full electric: {cfg.electric}. Maximum {cfg.max}.</p>
          {/* eslint-disable-next-line @next/next/no-img-element -- printed in a hidden frame; a plain image is what the print needs */}
          <img className="print-chart" src="/images/engine-emission-limits.png" alt="Emission limits for IWT engines" />
          <div className="print-notes"><b>Notes on engines and running hours</b><div>{job.blank ? '' : job.engineNotes}</div></div>
        </section>
      ) : null}

      <section>
        {inland ? <h2>B. Additional requirements</h2> : null}
        {groups.map((g) => (
          <div key={g.key} className="print-group">
            <h3>{g.head}</h3>
            <table>
              <thead><tr><th style={{ width: '9%' }}>Code</th><th>Requirement</th><th style={{ width: inland ? '20%' : '24%' }}>{inland ? 'Score (max)' : 'Answer'}</th><th style={{ width: '22%' }}>Remark</th></tr></thead>
              <tbody>{g.qs.map((q) => {
                const a = job.answers?.[q.id];
                return (
                  <tr key={q.id}>
                    <td className="mono">{q.code}</td>
                    <td>{q.subElement ? <div className="print-small">{q.subElement}</div> : null}{q.prompt ? <div className="print-small">{q.prompt}</div> : null}{q.text}{q.guidance ? <div className="print-small">Focus: {q.guidance}</div> : null}{job.blank && q.interpretation ? <div className="print-small">Interpretation: {q.interpretation}</div> : null}{q.tags?.length ? <div className="print-small">{q.tags.join(' · ')}</div> : null}{q.interview?.length ? <div className="print-small">Interview: {q.interview.join(', ')}</div> : null}</td>
                    <td>{inland ? <InlandCell q={q} a={a} blank={job.blank} /> : <AnswerCell S={S} q={q} a={a} blank={job.blank} />}</td>
                    <td className="print-small">{job.blank ? '' : a?.remark ?? ''}{!job.blank && a?.finding ? ` [Finding: ${severityLabel(a.finding)}]` : ''}{!job.blank && a?.asked?.length ? <div>Asked to: {a.asked.join(', ')}</div> : null}</td>
                  </tr>
                );
              })}</tbody>
            </table>
          </div>
        ))}
      </section>
      <footer>Green Award Foundation · {job.title}{job.blank ? ' · blank checklist' : ''}</footer>
    </div>
  );
}

function InlandCell({ q, a, blank }: { q: Question; a?: Answer; blank: boolean }) {
  const max = q.points ?? 0;
  if (blank) return <span>_____ / {max} &nbsp; {BOX} N/A</span>;
  if (a?.v === 'na') return <b>N/A</b>;
  const p = inlandPoints(q, a);
  return p == null ? <span>– / {max}</span> : <b>{p} / {max}</b>;
}

function AnswerCell({ S, q, a, blank }: { S: SchemeConfig; q: Question; a?: Answer; blank: boolean }) {
  return <span>{answerSet(S, q).map(([val, label]) => <span key={val} style={{ marginRight: 8, whiteSpace: 'nowrap' }}>{blank || a?.v !== val ? BOX : '☒'} {label}</span>)}</span>;
}
