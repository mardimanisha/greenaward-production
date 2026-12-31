'use client';

import { useState } from 'react';
import { ENGINE_DEFAULT, type EngineConfig } from '@gaf/scoring-engine';
import type { EmissionLevel } from '@gaf/checklist-schema';
import { Icon } from '@/components/Icon';
import { InfoTip } from '@/components/InfoTip';

/** A list of options the audit sheet offers: rename, remove, add. */
function ListEditor({ title, hint, items, onChange, idp }: { title: string; hint?: string; items: string[]; onChange: (v: string[]) => void; idp: string }) {
  const [nv, setNv] = useState('');
  const add = () => { const v = nv.trim(); if (!v || items.includes(v)) return; onChange([...items, v]); setNv(''); };
  return (
    <div className="field" style={{ alignContent: 'start' }}>
      <span className="flabel" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>{title}{hint ? <InfoTip label={`About ${title.toLowerCase()}`}>{hint}</InfoTip> : null}</span>
      <div style={{ display: 'grid', gap: 6 }}>
        {items.map((it, i) => (
          <div key={i} style={{ display: 'flex', gap: 6 }}>
            <input className="input" id={`${idp}-${i}`} aria-label={`${title} ${i + 1}`} value={it} onChange={(e) => onChange(items.map((x, j) => (j === i ? e.target.value : x)))} />
            <button type="button" className="btn sm ghost" aria-label={`Remove ${it}`} disabled={items.length < 2} onClick={() => onChange(items.filter((_, j) => j !== i))}>Remove</button>
          </div>
        ))}
        <div style={{ display: 'flex', gap: 6 }}>
          <input className="input" id={`${idp}-new`} aria-label={`New ${title.toLowerCase()}`} placeholder="Add an option" value={nv} onChange={(e) => setNv(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} />
          <button type="button" className="btn sm" onClick={add}>Add</button>
        </div>
      </div>
    </div>
  );
}

const asInt = (raw: string, fallback: number) => { const n = Number(raw); return raw === '' || raw === '-' || Number.isNaN(n) ? fallback : Math.round(n); };

/** Inland List A: the engine table's points and option lists, editable like the requirements below it. */
export function EngineConfigCard({ open, onToggle, cfg, onChange, onReset }: { /** Opened and closed like the sections below it. */ open: boolean; onToggle: () => void; cfg: EngineConfig; onChange: (patch: Partial<EngineConfig>) => void; onReset: () => void }) {
  const edited = JSON.stringify(cfg) !== JSON.stringify(ENGINE_DEFAULT);
  const points = (id: string, label: string, value: number, set: (n: number) => void, min?: number) => (
    <input className="input num" style={{ maxWidth: 110 }} id={id} aria-label={label} type="number" step={1} min={min} value={value} onChange={(e) => set(asInt(e.target.value, value))} />
  );
  return (
    <div className={`card sec-card${open ? '' : ' shut'}`} style={{ marginBottom: 16 }}>
      <div className="card-h">
        <div>
          <h2 style={{ display: 'flex', alignItems: 'center', gap: 4 }}><button type="button" className="sec-toggle" aria-expanded={open} onClick={onToggle}><Icon n="caretR" s={18} />A. Engine performance</button><InfoTip label="About the engine table">Scoring table and option lists. Points per engine come from its NOx and PM level, weighted by its share of the vessel&apos;s energy use. A Drive engine with an unknown NOx level always stays a show stopper. Changes apply to the score straight away, also for inspections already started.</InfoTip></h2>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          {edited ? <span className="pill warn">Edited</span> : null}
        </div>
      </div>
      {open ? (
        <div style={{ padding: '4px 16px 16px', display: 'grid', gap: 16 }}>
          <div className="tablewrap">
            <table>
              <thead><tr><th>Emission level</th><th>Points (NOx and PM, each)</th></tr></thead>
              <tbody>
                {(Object.entries(cfg.levels) as [EmissionLevel, number][]).map(([k, v]) => (
                  <tr key={k}><td>{k}</td><td>{points(`lv-${k.replace(/\W+/g, '_')}`, `${k} points`, v, (n) => onChange({ levels: { ...cfg.levels, [k]: n } }))}</td></tr>
                ))}
                <tr><td>CCR 2 with SCR (NOx) or DPF (PM)</td><td>{points('eng-bonus', 'After-treatment points', cfg.ccr2Bonus, (n) => onChange({ ccr2Bonus: n }))}</td></tr>
                <tr><td>Full electric (battery)</td><td>{points('eng-electric', 'Full electric points', cfg.electric, (n) => onChange({ electric: n }))}</td></tr>
                <tr><td><b>Maximum score for part A</b></td><td>{points('eng-max', 'Maximum score for part A', cfg.max, (n) => onChange({ max: Math.max(0, n) }), 0)}</td></tr>
              </tbody>
            </table>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(240px,1fr))', gap: 16, alignItems: 'start' }}>
            <ListEditor title="Applications" idp="ea" items={cfg.applications} onChange={(v) => onChange({ applications: v })} />
            <ListEditor title="Fuels" idp="ef" hint="Fuels or applications containing the word battery score as full electric." items={cfg.fuels} onChange={(v) => onChange({ fuels: v })} />
            <ListEditor title="After-treatment" idp="ex" hint="Names containing SCR or DPF earn the after-treatment points." items={cfg.afterTreatment} onChange={(v) => onChange({ afterTreatment: v })} />
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <button className="btn" disabled={!edited} onClick={onReset}>Reset to GAF defaults</button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
