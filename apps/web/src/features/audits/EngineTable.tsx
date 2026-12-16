'use client';

import type { Engine } from '@gaf/checklist-schema';
import { engineScore, getEngineConfig } from '@gaf/scoring-engine';
import { useState } from 'react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Icon } from '@/components/Icon';

const NEW_ENGINE = (n: number): Engine => ({ name: `Engine ${n}`, app: 'Generator', fuel: 'Diesel (fossil)', after: 'No', nox: 'CCR 2', pm: 'CCR 2', kw: '', hours: '' });

/** Inland List A: every main and auxiliary engine, scored per GAF's engine score table. */
export function EngineTable({ engines, onChange, locked, compact, notes, onNotes, previous }: {
  engines: Engine[]; onChange: (list: Engine[]) => void; locked: boolean; compact?: boolean;
  /** The inspector's notes on the engines and running hours. */
  notes?: string; onNotes?: (text: string) => void;
  /** The vessel's last inspection with an engine table, shown as a reference. */
  previous?: { ref: string; date: string; engines: Engine[] } | null;
}) {
  const [removing, setRemoving] = useState<number | null>(null);
  const sc = engineScore(engines);
  const cfg = getEngineConfig();
  const levels = Object.keys(cfg.levels);
  const set = (i: number, k: keyof Engine, v: string) => onChange(engines.map((e, j) => (j === i ? ({ ...e, [k]: v } as Engine) : e)));
  const select = (i: number, k: 'app' | 'fuel' | 'after' | 'nox' | 'pm', options: string[], label: string) => (
    <select className="input" id={`eng-${i}-${k}`} aria-label={label} disabled={locked} value={engines[i][k]}
      onChange={(e) => set(i, k, e.target.value)}>
      {(options.includes(engines[i][k]) ? options : [engines[i][k], ...options]).map((o) => <option key={o}>{o}</option>)}
    </select>
  );
  const input = (i: number, k: 'name' | 'kw' | 'hours', placeholder: string) => (
    <input className="input num" id={`eng-${i}-${k}`} aria-label={placeholder} disabled={locked} placeholder={placeholder} value={engines[i][k]} onChange={(e) => set(i, k, e.target.value)} />
  );

  return (
    <div className="card engines" style={{ display: 'grid' }}>
      <div className="card-h">
        <div><h2>A. Engine performance</h2><p className="small muted">Record every main and auxiliary engine. Points per engine come from its NOx and PM level, weighted by its share of the vessel&apos;s energy use.</p></div>
        <div style={{ textAlign: 'right' }}><div className="lvl num">{sc.score} / {sc.max}</div><div className="small muted">List A points</div></div>
      </div>
      {sc.stopper ? (
        <div className="offline-banner" style={{ margin: '12px 16px 0', background: 'var(--bad-tint)', color: 'var(--bad)', borderColor: 'var(--bad)' }}>
          <b>Not eligible for a certificate.</b> The certification of a main engine is unknown or missing.
        </div>
      ) : null}
      <div style={{ overflowX: 'auto' }}>
        <table>
          <thead><tr><th>Engine</th><th>Application</th>{compact ? null : <th>Fuel</th>}<th>After-treatment</th><th>NOx level</th><th>PM level</th><th>kW</th><th>h/year</th><th>Share</th><th>Points</th>{locked ? null : <th><span className="sr-only">Actions</span></th>}</tr></thead>
          <tbody>
            {engines.map((e, i) => (
              <tr key={i}>
                <td style={{ minWidth: 120 }}>{input(i, 'name', 'Name')}</td>
                <td>{select(i, 'app', cfg.applications, 'Application')}</td>
                {compact ? null : <td>{select(i, 'fuel', cfg.fuels, 'Fuel')}</td>}
                <td>{select(i, 'after', cfg.afterTreatment, 'After-treatment')}</td>
                <td>{select(i, 'nox', levels, 'NOx level')}</td>
                <td>{select(i, 'pm', levels, 'PM level')}</td>
                <td style={{ minWidth: 80 }}>{input(i, 'kw', 'kW')}</td>
                <td style={{ minWidth: 80 }}>{input(i, 'hours', 'h')}</td>
                <td className="num">{Math.round(sc.rows[i].share * 100)}%</td>
                <td className="num"><b>{sc.rows[i].total}</b><div className="small muted">NOx {sc.rows[i].nox} · PM {sc.rows[i].pm}</div></td>
                {locked ? null : <td><button className="btn sm ghost" aria-label={`Remove ${e.name}`} onClick={() => setRemoving(i)}>Remove</button></td>}
              </tr>
            ))}
            {!engines.length ? <tr><td colSpan={11} className="empty">No engines recorded yet.</td></tr> : null}
          </tbody>
        </table>
      </div>
      {removing !== null && engines[removing] ? (
        <ConfirmDialog title="Remove this engine?" confirm="Remove engine" danger onClose={() => setRemoving(null)} onConfirm={() => onChange(engines.filter((_, j) => j !== removing))}>
          <p><b>{engines[removing].name}</b> and what was entered for it are removed from the engine table. The score is calculated again.</p>
        </ConfirmDialog>
      ) : null}
      <div style={{ padding: '12px 16px', display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
        {locked ? <span /> : <button className="btn" onClick={() => onChange([...engines, NEW_ENGINE(engines.length + 1)])}><Icon n="plus" s={16} />Add engine</button>}
       <span className="hint">Score table: {Object.entries(cfg.levels).map(([k, v]) => `${k} ${v}`).join(', ')} (each for NOx and PM). SCR lifts CCR 2 NOx to {cfg.ccr2Bonus}, DPF lifts CCR 2 PM to {cfg.ccr2Bonus}. Electric {cfg.electric} + {cfg.electric}.</span>
      </div>
      {previous ? <PreviousEngines previous={previous} locked={locked} hasEngines={engines.length > 0} onUse={() => onChange(previous.engines.map((e) => ({ ...e })))} /> : null}
      <details className="eng-ref" style={{ padding: '0 16px 12px' }}>
        <summary style={{ cursor: 'pointer', fontWeight: 600 }}>Emission limits for inland engines (reference from GAF sheet A)</summary>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/images/engine-emission-limits.png" alt="Emission limits for IWT engines (power above 300 kW): EU Stage V, Euro VI, CCNR Stage II and IIIa, CCNR Stage I. Source: CCNR." style={{ maxWidth: '100%', width: 640, height: 'auto', marginTop: 10, background: '#fff', borderRadius: 8, border: '1px solid var(--line)' }} />
      </details>
      {onNotes ? (
        <div className="field" style={{ padding: '0 16px 16px' }}>
          <label htmlFor="engine-notes">Notes on engines and running hours</label>
          <textarea className="input" id="engine-notes" rows={4} disabled={locked} value={notes ?? ''} placeholder="e.g. hour counter reading, engine replaced, source of the hours (logbook, meter, owner statement)"
            onChange={(e) => onNotes(e.target.value)} />
        </div>
      ) : null}
    </div>
  );
}

function PreviousEngines({ previous, locked, hasEngines, onUse }: { previous: { ref: string; date: string; engines: Engine[] }; locked: boolean; hasEngines: boolean; onUse: () => void }) {
  const sc = engineScore(previous.engines);
  return (
    <details style={{ padding: '0 16px 12px' }}>
      <summary style={{ cursor: 'pointer', fontWeight: 600 }}>Previous engine table · {previous.ref} · {previous.date} · {sc.score} / {sc.max} points</summary>
      <div style={{ overflowX: 'auto', marginTop: 8 }}>
        <table>
          <thead><tr><th>Engine</th><th>Application</th><th>Fuel</th><th>After-treatment</th><th>NOx</th><th>PM</th><th>kW</th><th>h/year</th></tr></thead>
          <tbody>{previous.engines.map((e, i) => <tr key={i}><td>{e.name}</td><td>{e.app}</td><td>{e.fuel}</td><td>{e.after}</td><td>{e.nox}</td><td>{e.pm}</td><td className="num">{e.kw}</td><td className="num">{e.hours}</td></tr>)}</tbody>
        </table>
      </div>
      {!locked ? <button className="btn sm" style={{ marginTop: 8 }} disabled={hasEngines} title={hasEngines ? 'Remove the engines below first to copy these' : undefined} onClick={onUse}>Use as starting point</button> : null}
    </details>
  );
}
