'use client';

import { useState, type ReactNode } from 'react';
import {
  GHG_CONSENTS, GHG_ENGINES, GHG_FIRST_YEAR, GHG_FUELS, GHG_LABELS, GHG_METHANE, GHG_METHODS, ghgOutcome, ghgPercent, ghgShare, suggestGhg,
  type GhgAction, type GhgConsent, type GhgData, type GhgFuel, type GhgFuels, type GhgRecord, type GhgStep,
} from '@gaf/checklist-schema';
import { Drawer } from '@/components/Drawer';
import { InfoTip } from '@/components/InfoTip';
import { Req } from '@/components/Req';
import { fmtDate, TODAY } from '@/lib/format';
import { GHG_STALE, ghgBefore, ghgOf, ghgRows, ghgStepOf, ghgYear, useGhg } from '@/lib/ghg';
import { certificates } from '@/lib/operations';
import { useOps } from '@/lib/ops-store';
import { useWorkspace } from '@/lib/platform';
import { GhgChip } from './GhgChip';

const NEXT: Record<Exclude<GhgStep, 'Closed'>, string> = {
  'Request data': 'Ask the company for the fuel data by email, then record the date here.',
  'Waiting for data': 'Enter the fuel data below when it arrives.',
  Assess: 'Check the data below, then confirm the label or decide otherwise.',
  'Inform client': 'Tell the client about the label by email, then record the date here.',
  'Ask consent': 'Ask the client whether the label may be published. If they already answered, record the answer.',
  'Waiting for consent': 'Record the answer of the client. Without consent the label stays internal.',
  Publish: 'The client agreed. Add the label to the published list, then record the date here.',
};

const text = (n?: number) => (n === undefined ? '' : String(n));
/** A comma is a decimal sign here, as in the tariffs. Undefined when empty, NaN when it is not a number. */
const num = (s: string) => { const t = s.trim().replace(/\s/g, '').replace(',', '.'); return t === '' ? undefined : /^\d+(\.\d+)?$/.test(t) ? Number(t) : NaN; };

type Fields = Record<'engine' | 'method' | 'verifier' | 'from' | 'to' | 'cii' | 'otherSource' | 'otherShare' | 'methane' | GhgFuel, string> & { newShip: boolean };
const fieldsOf = (d: GhgData, year: number): Fields => ({
  engine: d.engine ?? '', newShip: !!d.newShip, method: d.method ?? '', verifier: d.verifier ?? '', from: d.from ?? `${year - 1}-01-01`, to: d.to ?? `${year - 1}-12-31`,
  cii: text(d.cii), otherSource: d.otherSource ?? '', otherShare: text(d.otherShare), methane: d.methane ?? '',
  ...(Object.fromEntries(GHG_FUELS.map((f) => [f.key, text(d.fuels?.[f.key])])) as Record<GhgFuel, string>),
});
/** The form as data, or the first field that is not a number. */
function dataOf(f: Fields): { data: GhgData; bad?: string } {
  const fuels: GhgFuels = {};
  let bad: string | undefined;
  for (const x of GHG_FUELS) { const n = num(f[x.key]); if (Number.isNaN(n)) bad ??= x.label; else if (n !== undefined) fuels[x.key] = n; }
  const cii = num(f.cii), otherShare = num(f.otherShare);
  if (Number.isNaN(cii)) bad ??= 'CII';
  if (Number.isNaN(otherShare)) bad ??= 'Share it adds';
  return { bad, data: {
    engine: f.engine || undefined, newShip: f.newShip || undefined, fuels: Object.keys(fuels).length ? fuels : undefined, method: f.method || undefined, verifier: f.verifier.trim() || undefined,
    from: f.from || undefined, to: f.to || undefined, cii: cii || undefined, otherSource: f.otherSource.trim() || undefined, otherShare: otherShare || undefined, methane: (f.methane || undefined) as GhgData['methane'],
  } };
}

const Field = ({ id, label, children }: { id: string; label: ReactNode; children: ReactNode }) => <div className="field"><label htmlFor={id}>{label}</label>{children}</div>;

/** One ship's GHG label: the year's steps with the client, the fuel data with the label that follows from it, and the note. */
export function GhgDrawer({ vesselId, year: first = ghgYear(), onClose }: { vesselId: string; year?: number; onClose: () => void }) {
  const [year, setYear] = useState(first);
  const [stale, setStale] = useState({ n: 0, show: false });
  const { S, sd } = useWorkspace('sea');
  const { ops } = useOps();
  const ghg = useGhg();
  const ship = S.vessels.find((v) => v.id === vesselId);
  const record = ghgOf(ghg.records, vesselId, year), before = ghgBefore(ghg.records, vesselId, year);
  const certs = certificates(S, ops, sd).filter((c) => c.vesselId === vesselId);
  const row = ghgRows(S, ghg.records, certs, year).find((r) => r.vesselId === vesselId);
  const previous = row?.previous ?? before?.label;
  /* Kept in this browser before the records were stored with the ship. */
  const old = certs.map((c) => ops.ghgFollow[c.id]).find(Boolean);
  const years = Array.from({ length: ghgYear() - GHG_FIRST_YEAR + 1 }, (_, i) => ghgYear() - i);
  return (
    <Drawer label={`GHG label of ${ship?.name ?? 'this ship'}`} style={{ width: 'min(760px, 100vw)', maxWidth: '100vw' }} onClose={onClose}>
      <div className="drawer-head stay"><h2 className="ph-title">{ship?.name} <InfoTip label="About the GHG label">Each ship has one record per year. The label of a year follows from the fuel the ship used the year before.</InfoTip></h2><button type="button" className="btn sm" aria-label="Close panel" onClick={onClose}>Close</button></div>
      <div className="ghg-top">
        <p className="small muted">{S.idLabel} {ship?.ref} · {ship?.company}</p>
        <div className="field ghg-year"><label htmlFor="ghg-year">Label year</label><select id="ghg-year" className="input" value={year} onChange={(e) => setYear(Number(e.target.value))}>{years.map((y) => <option key={y}>{y}</option>)}</select></div>
      </div>
      <p className="small">Previous label: {previous ? <GhgChip label={previous} /> : <span className="muted">none</span>}</p>
      {stale.show ? <div className="notice small" role="alert">{GHG_STALE}</div> : null}
      {/* Another year, or a colleague's change, starts the forms again. Saving one part leaves what was typed in the others. */}
      <Year key={`${year}|${stale.n}`} year={year} record={record} before={before} step={ghgStepOf(ghg.records, vesselId, year)} level2From={ghg.level2From}
        oldNote={record?.note || year !== ghgYear() ? undefined : old && [old.step !== 'To assess' ? old.step : '', old.note].filter(Boolean).join(': ')} onAct={async (a) => { const wrong = await ghg.act(vesselId, year, a); setStale(({ n }) => (wrong === GHG_STALE ? { n: n + 1, show: true } : { n, show: false })); return wrong; }} />
      <div className="chips"><button type="button" className="btn cancel" onClick={onClose}>Cancel</button></div>
    </Drawer>
  );
}

function Year({ year, record: r, before, step, level2From, oldNote, onAct }: { year: number; record?: GhgRecord; before?: GhgRecord; step: GhgStep; level2From: number; oldNote?: string; onAct: (a: GhgAction) => Promise<string> }) {
  const { toast } = useWorkspace('sea');
  const start = r ?? { engine: before?.engine, methane: before?.methane, verifier: before?.verifier };
  const [f, setF] = useState<Fields>(() => fieldsOf(start, year));
  const [on, setOn] = useState(TODAY);
  const [answer, setAnswer] = useState<GhgConsent | ''>('');
  const [note, setNote] = useState(r?.note ?? oldNote ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ at: 'step' | 'data' | 'label' | 'note'; text: string } | null>(null);
  const locked = !!r?.assessedOn;

  const { data, bad } = dataOf(f);
  const changed = !!bad || JSON.stringify(data) !== JSON.stringify(dataOf(fieldsOf(start, year)).data);
  const share = ghgShare(data), s = suggestGhg(data, level2From);
  /** What the person picked; until then the suggestion. */
  const [picked, setPicked] = useState<string | null>(null);
  const [reason, setReason] = useState(r?.reason ?? '');
  const label = picked ?? (s.known ? s.label : '');
  const differs = !s.known || label !== s.label;

  const run = async (at: NonNullable<typeof error>['at'], action: GhgAction, done: string) => {
    setBusy(true); setError(null);
    const wrong = await onAct(action);
    setBusy(false);
    if (wrong) { setError({ at, text: wrong }); return; }
    if (at === 'data' || at === 'label') setPicked(null);
    toast(done);
  };
  const set = (k: keyof Fields) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  const saveData = () => { if (bad) { setError({ at: 'data', text: `${bad}: enter a number of 0 or more, without a thousands separator.` }); return; } void run('data', { kind: 'data', data }, `Fuel data for ${year} saved.`); };
  const problem = (at: NonNullable<typeof error>['at']) => (error?.at === at ? <div className="notice small" role="alert">{error.text}</div> : null);
  const step1 = (kind: 'request' | 'refuse' | 'exclude' | 'inform' | 'askConsent' | 'publish', name: string, done: string, primary = false) => (
    <button type="button" className={`btn${primary ? ' primary' : ''}`} disabled={busy || !on} onClick={() => void run('step', { kind, on }, done)}>{name}</button>
  );

  const dates: [string, string | undefined, string?][] = [
    ['Data requested', r?.requestedOn],
    ['Data received', r?.receivedOn, r?.refusedOn ? `Not shared, ${fmtDate(r.refusedOn)}` : undefined],
    ['Label decided', r?.assessedOn, r?.assessedBy],
    ['Client informed', r?.informedOn],
    ['Consent asked', r?.consentAskedOn],
    ['Consent', r?.consent ? r.consentOn : undefined, r?.consent],
    ['Published', r?.publishedOn],
  ];
  const canConsent = !!r?.label && !!r.informedOn;

  return (
    <>
      <section className="card ghg-card" aria-label="Steps">
        <h3>{step === 'Closed' ? `${year}: ${ghgOutcome(r, before).toLowerCase()}` : `Next: ${step.toLowerCase()}`}</h3>
        <p className="small muted">{step === 'Closed'
          ? { Published: 'The label is given and published.', 'Internal only': 'The client gave no consent to publish. The label is only visible in this console.', 'No label': 'Assessed: this ship gets no GHG label this year.', 'Data not shared': 'The company does not want to share its fuel data.', 'Not eligible': r ? 'This ship uses no low-carbon fuel or other clean energy.' : 'Marked as not eligible in an earlier year. If that changed, record the data request or enter the fuel data.' }[ghgOutcome(r, before)]
          : NEXT[step]}</p>
        <dl className="ghg-dates">{dates.map(([k, d, extra]) => <div key={k}><dt className="small muted">{k}</dt><dd>{d ? fmtDate(d) : extra ? '' : '–'}{extra ? <span className={d ? 'small muted' : ''}>{d ? ' · ' : ''}{extra}</span> : null}</dd></div>)}</dl>
        {step !== 'Assess' && !(step === 'Closed' && !canConsent && r?.assessedOn) ? (
          <div className="ghg-act">
            <Field id="ghg-on" label="Date"><input id="ghg-on" type="date" className="input" value={on} max={TODAY} onChange={(e) => setOn(e.target.value)} /></Field>
            {step === 'Request data' || step === 'Waiting for data' || !locked ? <>
              {step1('request', r?.requestedOn ? 'Record a new request' : 'Record data request', 'Data request recorded.', step === 'Request data')}
              {!r?.refusedOn ? step1('refuse', 'Data not shared', 'Recorded: the company does not share its data.') : null}
              {!r?.excludedOn && (r || !before?.excludedOn) ? step1('exclude', 'Not eligible', 'Recorded: this ship is not eligible.') : null}
            </> : null}
            {step === 'Inform client' ? step1('inform', 'Record client informed', 'Recorded: the client was informed.', true) : null}
            {step === 'Ask consent' ? step1('askConsent', 'Record consent request', 'Consent request recorded.', true) : null}
            {step === 'Publish' ? step1('publish', 'Record as published', 'Recorded: the label is published.', true) : null}
            {canConsent ? <>
              <Field id="ghg-answer" label="Answer of the client"><select id="ghg-answer" className="input" value={answer} onChange={(e) => setAnswer(e.target.value as GhgConsent)}><option value="">Choose…</option>{GHG_CONSENTS.map((c) => <option key={c} value={c}>{c === 'Yes' ? 'Yes, may be published' : c === 'No' ? 'No, keep it internal' : c}</option>)}</select></Field>
              <button type="button" className={`btn${step === 'Waiting for consent' ? ' primary' : ''}`} disabled={busy || !answer || !on} onClick={() => answer && void run('step', { kind: 'consent', answer, on }, 'Answer recorded.')}>Record answer</button>
            </> : null}
          </div>
        ) : null}
        {problem('step')}
      </section>

      <section className="card ghg-card" aria-label="Label">
        <h3 className="ph-title">Label {year} <InfoTip label="About the label">The share is the low-carbon fuel (LPG, LNG, methanol and ethanol) divided by all fuel used, plus what another energy source adds. From {level2From}% it is CO2 Level 2, below that CO2 Level 1. CH4 is for low or no methane-slip technology.</InfoTip></h3>
        <div className="ghg-sum">
          <div><span className="small muted">Low-carbon share</span><b>{ghgPercent(share.level)}</b></div>
          <div><span className="small muted">Suggested</span>{s.known || s.label ? s.label ? <GhgChip label={s.label} /> : <b>No label</b> : <b className="muted">–</b>}</div>
          {locked ? <div><span className="small muted">Decided</span>{r?.label ? <GhgChip label={r.label} /> : <b>No label</b>}</div> : null}
        </div>
        {!locked ? <p className="small muted">{s.why}.</p> : null}
        {locked ? <>
          <p className="small muted">{r?.suggested ? `The calculation gave ${r.suggested} (Level 2 from ${r.level2From}%).` : 'There was not enough data for a calculation.'}{r?.reason ? ` Reason: ${r.reason}` : ''}</p>
          <div className="chips"><button type="button" className="btn" disabled={busy} onClick={() => void run('label', { kind: 'reopen' }, 'Reopened. The data can be changed again.')}>Reopen assessment</button><span className="small muted">Clears the decision, and the dates of informing, asking consent and publishing.</span></div>
        </> : (
          <div className="ghg-act">
            <Field id="ghg-label" label="Label"><select id="ghg-label" className="input" value={label} onChange={(e) => setPicked(e.target.value)}><option value="">No GHG label</option>{GHG_LABELS.map((g) => <option key={g}>{g}</option>)}</select></Field>
            {differs ? <div className="field ghg-wide"><label htmlFor="ghg-reason">{s.known ? 'Reason for another label' : 'Reason'}<Req /></label><input id="ghg-reason" className="input" aria-required="true" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} /></div> : null}
            <button type="button" className={`btn${step === 'Assess' ? ' primary' : ''}`} disabled={busy || changed || (differs && !reason.trim())} title={changed ? 'Save the fuel data first' : undefined}
              onClick={() => void run('label', { kind: 'assess', label, reason: differs ? reason.trim() : undefined }, `GHG label ${year}: ${label || 'none'}.`)}>{differs ? 'Record this decision' : 'Confirm label'}</button>
            {changed ? <span className="small muted">Save the fuel data first.</span> : null}
          </div>
        )}
        {problem('label')}
      </section>

      <section className="card ghg-card" aria-label="Fuel data">
        <h3>Fuel used in {year - 1}</h3>
        <fieldset disabled={locked || busy} className="ghg-form">
          <Field id="ghg-engine" label="Engine type"><select id="ghg-engine" className="input" value={f.engine} onChange={set('engine')}><option value="">Not recorded</option>{GHG_ENGINES.map((e) => <option key={e.name}>{e.name}</option>)}</select></Field>
          <Field id="ghg-from" label="Period from"><input id="ghg-from" type="date" className="input" value={f.from} onChange={set('from')} /></Field>
          <Field id="ghg-to" label="Period to"><input id="ghg-to" type="date" className="input" value={f.to} onChange={set('to')} /></Field>
          <label className="ghg-check"><input type="checkbox" checked={f.newShip} onChange={(e) => setF((x) => ({ ...x, newShip: e.target.checked }))} /> New ship, no full year of data yet</label>
          <h4>Fuel, in tonnes</h4>
          {GHG_FUELS.map((x) => <Field key={x.key} id={`ghg-${x.key}`} label={x.label}><input id={`ghg-${x.key}`} className="input num" inputMode="decimal" autoComplete="off" value={f[x.key]} onChange={set(x.key)} /></Field>)}
          <h4>Other details</h4>
          <Field id="ghg-other" label="Other energy source"><input id="ghg-other" className="input" maxLength={120} placeholder="e.g. wind assistance" value={f.otherSource} onChange={set('otherSource')} /></Field>
          <Field id="ghg-share" label="Share it adds (%)"><input id="ghg-share" className="input num" inputMode="decimal" autoComplete="off" value={f.otherShare} onChange={set('otherShare')} /></Field>
          <Field id="ghg-methane" label="Low methane-slip technology"><select id="ghg-methane" className="input" value={f.methane} onChange={set('methane')}><option value="">Not recorded</option>{GHG_METHANE.map((m) => <option key={m}>{m}</option>)}</select></Field>
          <Field id="ghg-method" label="How it was measured"><select id="ghg-method" className="input" value={f.method} onChange={set('method')}><option value="">Not recorded</option>{GHG_METHODS.map((m) => <option key={m}>{m}</option>)}</select></Field>
          <Field id="ghg-verifier" label="Verified by (class or flag)"><input id="ghg-verifier" className="input" maxLength={60} value={f.verifier} onChange={set('verifier')} /></Field>
          <Field id="ghg-cii" label="CII"><input id="ghg-cii" className="input num" inputMode="decimal" autoComplete="off" value={f.cii} onChange={set('cii')} /></Field>
        </fieldset>
        {locked ? <p className="small muted">The label is decided. Reopen the assessment to change the data.</p>
          : <div className="chips"><button type="button" className={`btn${changed ? ' primary' : ''}`} disabled={busy || !changed} onClick={saveData}>Save fuel data</button></div>}
        {problem('data')}
      </section>

      <section className="card ghg-card" aria-label="Note">
        <Field id="ghg-note" label={<b>Note</b>}><textarea id="ghg-note" className="input" rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        {oldNote && !r?.note ? <p className="small muted">This text was only kept in this browser. Save it to keep it with the ship.</p> : null}
        <div className="chips"><button type="button" className="btn" disabled={busy || note.trim() === (r?.note ?? '')} onClick={() => void run('note', { kind: 'note', note }, 'Note saved.')}>Save note</button>{r ? <span className="small muted">Last changed {fmtDate(r.updatedOn)} by {r.updatedBy}</span> : null}</div>
        {problem('note')}
      </section>
    </>
  );
}
