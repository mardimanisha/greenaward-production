'use client';

import Link from 'next/link';
import { useState } from 'react';
import { apiDownload } from '@gaf/auth';
import { mandatoryMet, wasteStep, type SchemeKey, type WasteCriterion, type WasteRecord, type WasteStep } from '@gaf/checklist-schema';
import type { Vessel } from '@gaf/checklist-schema';
import { Drawer } from '@/components/Drawer';
import { Icon } from '@/components/Icon';
import { Modal } from '@/components/Modal';
import { can } from '@/lib/access';
import { fmtDate, realToday, TODAY } from '@/lib/format';
import { routes } from '@/lib/routes';
import type { User } from '@/lib/schemes';
import { canDecideWaste, canTake, STEP_INFO, type WasteAction } from '@/lib/ship-waste';
import { useWastePrint } from './WasteReport';

export type Validity = 'valid' | 'expiring' | 'expired';
export const SOON_DAYS = 180;
export const VALIDITY: Record<Validity, string> = { valid: 'Valid', expiring: 'Expiring soon', expired: 'Expired' };
export const stateOf = (validUntil: string): Validity => {
  const days = (Date.parse(validUntil) - Date.parse(TODAY)) / 86_400_000;
  return days < 0 ? 'expired' : days <= SOON_DAYS ? 'expiring' : 'valid';
};
export const shipName = (s: WasteRecord) => s.name ?? `IMO ${s.imo}`;
export const ValidityBadge = ({ state }: { state: Validity }) => <span className={`co-badge ww-${state}`}>{VALIDITY[state]}</span>;

/** Ten small squares, one per criterion: filled when the ship meets it, with the count beside them. */
export function Dots({ ship, total }: { ship: WasteRecord; total: WasteCriterion[] }) {
  return (
    <span className="ww-dots" title={`${ship.met.length} of ${total.length} criteria met`}>
      <span className="ww-sq">{total.map((c) => <i key={c.n} className={ship.met.includes(c.n) ? 'on' : ''} />)}</span>
      <span className="small muted">{ship.met.length}/{total.length}</span>
    </span>
  );
}

const CERTIFICATE = { valid: 'Valid', withdrawn: 'Withdrawn', none: 'No valid certificate' } as const;
type Act = (a: WasteAction, done: string) => Promise<string | null>;

/** One ship in a side panel: what has to happen next, the ten criteria, and what was done when and by whom. */
export function WasteDrawer({ ship, earlier, criteria, user, remote, surveyors, onAct, onClose, scheme }: {
  ship: WasteRecord; earlier: WasteRecord[]; criteria: WasteCriterion[]; user: User; remote: boolean; surveyors: { userId: string; name: string }[];
  onAct: Act; onClose: () => void; scheme: SchemeKey;
}) {
  const step = wasteStep(ship);
  const [error, setError] = useState('');
  const report = useWastePrint();
  const done: [string, string | null, string | null][] = [
    [ship.applicationRef ? `Started from application ${ship.applicationRef}` : 'Started by Green Award', ship.started, null],
    ['Visit planned for', ship.verifiedOn ? null : ship.visitOn, [ship.port, ship.verifier].filter(Boolean).join(' · ')],
    ['Verified on board', ship.verifiedOn, [ship.verifier, ship.port].filter(Boolean).join(' · ')],
    ['Assessed', ship.assessedOn, ship.assessor],
    ['Approved', ship.approvedOn, ship.approver],
    ['Report issued', ship.started ? ship.issued : null, null],
    [ship.clientAgrees ? 'Client agreed to publication' : 'Client refused publication', ship.clientOn, null],
    ['Published', ship.publishedOn, null],
    ['Closed without report', ship.closedOn, ship.closedNote],
  ];
  const history = done.filter((d): d is [string, string, string | null] => !!d[1]);

  return (
    <Drawer className="co-drawer" label={shipName(ship)} onClose={onClose}>
      <div className="co-head">
        <div style={{ minWidth: 0 }}>
          <div className="small muted">Ship waste verification{ship.applicationRef ? ` · ${ship.applicationRef}` : ''}</div>
          <h2>{shipName(ship)}</h2>
          <div className="meta">
            {ship.validUntil ? <ValidityBadge state={stateOf(ship.validUntil)} /> : ship.closedOn ? <span className="pill neutral">Closed</span> : null}
            {step ? <span className="pill brand">{STEP_INFO[step].label}</span> : null}
            {ship.issued || ship.verifiedOn ? <span className="pill neutral">{ship.met.length} of {criteria.length} criteria met</span> : null}
          </div>
        </div>
        <button className="co-x" onClick={onClose} aria-label="Close" title="Close"><Icon n="close" s={20} /></button>
      </div>

      {step ? <NextStep ship={ship} step={step} criteria={criteria} user={user} remote={remote} surveyors={surveyors} onAct={onAct} /> : null}

      <section className="co-sec"><h3>Ship</h3>
        <dl className="card co-dl">
          <div><dt>IMO number</dt><dd>{ship.imo}</dd></div>
          <div><dt>Company</dt><dd>{ship.company ? (ship.companyId ? <Link href={routes.companies(scheme, ship.companyId)}>{ship.company}</Link> : ship.company) : '–'}</dd></div>
          <div><dt>Green Award certificate</dt><dd>{CERTIFICATE[ship.certificate] ?? '–'}</dd></div>
          <div><dt>Surveyor</dt><dd>{ship.verifier ?? '–'}</dd></div>
          <div><dt>Issue date</dt><dd>{ship.issued ? fmtDate(ship.issued) : 'Not issued yet'}</dd></div>
          <div><dt>Expiry date</dt><dd>{ship.validUntil ? fmtDate(ship.validUntil) : '–'}</dd></div>
        </dl>
        {ship.issued && ship.started ? (
          <div className="ww-actions">
            {remote
              ? <button type="button" className="btn" onClick={() => { setError(''); apiDownload(`/ship-waste/${ship.id}/report`, `ship-waste-report-${ship.imo}-${ship.issued}.pdf`).catch((e: Error) => setError(e.message)); }}>Download report (PDF)</button>
              : <button type="button" className="btn" onClick={() => report.print({ ship, criteria })}>Print report or save as PDF</button>}
          </div>
        ) : null}
        {error ? <div className="notice small" role="alert">{error}</div> : null}
      </section>

      {ship.issued || ship.verifiedOn ? (
        <section className="co-sec co-ships"><h3>Criteria</h3>
          {!mandatoryMet(ship) ? <div className="notice">At least one of the two mandatory criteria is not met.</div> : null}
          <div className="tablewrap">
            <table>
              <thead><tr><th>No.</th><th>Criterion</th><th>Result</th></tr></thead>
              <tbody>
                {criteria.map((c) => {
                  const met = ship.met.includes(c.n);
                  return (
                    <tr key={c.n}>
                      <td className="mono small" style={{ whiteSpace: 'nowrap' }}>{c.n}</td>
                      <td>{c.text}<span className="sub">{c.mandatory ? 'Mandatory' : 'Optional'} · MARPOL {c.annex}{c.code ? ` · ${c.code}` : ''}</span></td>
                      <td><span className={`co-badge ${met ? 'ww-valid' : 'ww-none'}`}>{met ? 'Met' : ship.na.includes(c.n) ? 'Not applicable' : 'Not met'}</span></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {ship.remarks ? <p className="small"><b>Remarks:</b> {ship.remarks}</p> : null}
        </section>
      ) : null}

      {history.length ? (
        <section className="co-sec"><h3>History</h3>
          {history.map(([label, date, by]) => <div key={label} className="small"><b>{label}</b> <span className="muted">· {fmtDate(date)}{by ? ` · ${by}` : ''}</span></div>)}
        </section>
      ) : null}
      {earlier.length ? (
        <section className="co-sec"><h3>Earlier and other reports</h3>
          {earlier.map((r) => <div key={r.id} className="small">{fmtDate(r.issued!)} to {fmtDate(r.validUntil!)} <span className="muted">· {r.met.length} of {criteria.length} criteria met</span></div>)}
        </section>
      ) : null}
      {report.node()}
    </Drawer>
  );
}

/** The step the ship is waiting for, with the form or buttons for whoever may take it. */
function NextStep({ ship, step, criteria, user, remote, surveyors, onAct }: {
  ship: WasteRecord; step: WasteStep; criteria: WasteCriterion[]; user: User; remote: boolean; surveyors: { userId: string; name: string }[]; onAct: Act;
}) {
  const info = STEP_INFO[step];
  const decides = canDecideWaste(user);
  const allowed = canTake(user, ship, step);
  const [form, setForm] = useState<'plan' | 'verify' | 'return' | 'close' | 'issue' | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async (a: WasteAction, done: string) => {
    if (busy) return;
    setBusy(true);
    setError('');
    const problem = await onAct(a, done);
    setBusy(false);
    if (problem) setError(problem); else setForm(null);
  };
  const show = (f: typeof form) => { setError(''); setNote(''); setForm(f); };
  const blocked = (step === 'approve' || step === 'issue') && !mandatoryMet(ship);
  const mayClose = decides && (step === 'verify' || step === 'assess' || step === 'approve' || step === 'issue');

  return (
    <section className="card ww-step" aria-label="Next step">
      <div><div className="small muted">Next step · {step === 'verify' ? ship.verifier ?? info.who : info.who}</div><h3>{info.label}</h3></div>
      <p className="small" style={{ margin: 0 }}>{info.todo}</p>
      {ship.returnNote && step === 'verify' ? <div className="notice small"><b>Sent back:</b> {ship.returnNote}</div> : null}
      {blocked ? <div className="notice small">The ship does not meet both mandatory criteria, so no report can be issued. Send it back to the surveyor, or close it.</div> : null}

      {form === 'plan' ? <PlanForm ship={ship} surveyors={surveyors} busy={busy} onBack={() => show(null)} onSave={(a) => void run(a, 'visit planned.')} /> : null}
      {form === 'verify' ? <ResultForm ship={ship} criteria={criteria} busy={busy} onBack={() => show(null)} onSave={(a) => void run(a, 'result saved, ready for assessment.')} /> : null}
      {form === 'return' || form === 'close' ? (
        <form className="ww-form" onSubmit={(e) => { e.preventDefault(); if (!note.trim()) setError(form === 'return' ? 'Say what has to be corrected.' : 'Give the reason for closing.'); else void run({ kind: form, note: note.trim() }, form === 'return' ? 'sent back to the surveyor.' : 'closed without a report.'); }}>
          <div className="field">
            <label htmlFor="ww-note">{form === 'return' ? 'What has to be corrected?' : 'Reason for closing'}</label>
            <textarea className="input" id="ww-note" autoFocus maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} />
            {form === 'close' && ship.applicationRef ? <span className="hint">The application is declined and the client gets this reason by email.</span> : null}
          </div>
          <div className="ww-actions">
            <button className="btn primary" disabled={busy}>{form === 'return' ? 'Send back to surveyor' : ship.applicationRef ? 'Close and email client' : 'Close verification'}</button>
            <button type="button" className="btn" disabled={busy} onClick={() => show(null)}>Back</button>
          </div>
        </form>
      ) : null}
      {form === 'issue' ? (
        <div className="ww-form">
          <p className="small" style={{ margin: 0 }}>The report is dated today and emailed to the client as a PDF. It cannot be changed afterwards.</p>
          <div className="ww-actions">
            <button type="button" className="btn primary" disabled={busy} onClick={() => void run({ kind: 'issue' }, 'report issued.')}>Issue and email client</button>
            <button type="button" className="btn" disabled={busy} onClick={() => show(null)}>Back</button>
          </div>
        </div>
      ) : null}

      {error ? <div className="notice small" role="alert">{error}</div> : null}
      {form === null ? (
        <div className="ww-actions">
          {step === 'verify' && decides ? <button type="button" className={`btn${ship.visitOn ? '' : ' primary'}`} onClick={() => show('plan')}>{ship.visitOn ? 'Change visit' : 'Plan visit'}</button> : null}
          {step === 'verify' && allowed ? <button type="button" className={`btn${ship.visitOn ? ' primary' : ''}`} onClick={() => show('verify')}>Record result</button> : null}
          {step === 'assess' && allowed ? <button type="button" className="btn primary" disabled={busy} onClick={() => void run({ kind: 'assess' }, 'assessed, ready for approval.')}>Confirm assessment</button> : null}
          {step === 'approve' && allowed ? <button type="button" className="btn primary" disabled={busy || blocked} onClick={() => void run({ kind: 'approve' }, 'approved, ready for the report.')}>Approve</button> : null}
          {step === 'issue' && allowed ? <button type="button" className="btn primary" disabled={busy || blocked} onClick={() => show('issue')}>Issue report</button> : null}
          {step === 'client' && allowed ? (
            <>
              <button type="button" className="btn primary" disabled={busy} onClick={() => void run({ kind: 'client', agrees: true }, 'client agrees to publication.')}>Client agrees</button>
              <button type="button" className="btn" disabled={busy} onClick={() => void run({ kind: 'client', agrees: false }, 'client refused, kept off the lists.')}>Client refuses</button>
            </>
          ) : null}
          {step === 'publish' && allowed ? <button type="button" className="btn primary" disabled={busy} onClick={() => void run({ kind: 'publish' }, 'marked as published.')}>Mark as published</button> : null}
          {(step === 'assess' || step === 'approve') && decides ? <button type="button" className="btn" onClick={() => show('return')}>Send back to surveyor</button> : null}
          {mayClose ? <button type="button" className="btn ghost" style={{ color: 'var(--bad)' }} onClick={() => show('close')}>Close without report</button> : null}
        </div>
      ) : null}
      {!allowed ? <p className="hint" style={{ margin: 0 }}>{step === 'verify' ? 'Only the surveyor of this ship or the certification team can record the result.' : can(user, 'applications.decide') || step !== 'approve' ? `This step is for the ${info.who.toLowerCase()}.` : 'This step is for the certification manager.'}</p> : null}
      {!remote && allowed && form === null && step !== 'verify' ? <p className="hint" style={{ margin: 0 }}>Sample data: no emails are sent.</p> : null}
    </section>
  );
}

function PlanForm({ ship, surveyors, busy, onSave, onBack }: { ship: WasteRecord; surveyors: { userId: string; name: string }[]; busy: boolean; onSave: (a: WasteAction) => void; onBack: () => void }) {
  const [visitOn, setVisitOn] = useState(ship.visitOn ?? realToday());
  const [port, setPort] = useState(ship.port ?? '');
  const [verifierId, setVerifierId] = useState(ship.verifierId ?? '');
  return (
    <form className="ww-form" onSubmit={(e) => { e.preventDefault(); onSave({ kind: 'plan', visitOn, port: port.trim(), verifierId, verifier: surveyors.find((s) => s.userId === verifierId)?.name ?? '' }); }}>
      <div className="ww-fields">
        <div className="field"><label htmlFor="ww-visit">Date of the visit</label><input className="input" type="date" id="ww-visit" required min={visitOn === ship.visitOn ? undefined : realToday()} value={visitOn} onChange={(e) => setVisitOn(e.target.value)} /></div>
        <div className="field"><label htmlFor="ww-port">Port</label><input className="input" id="ww-port" maxLength={120} value={port} onChange={(e) => setPort(e.target.value)} /></div>
        <div className="field"><label htmlFor="ww-surveyor">Surveyor</label>
          <select className="input" id="ww-surveyor" value={verifierId} onChange={(e) => setVerifierId(e.target.value)}>
            <option value="">Not chosen yet</option>
            {surveyors.map((s) => <option key={s.userId} value={s.userId}>{s.name}</option>)}
            {verifierId && !surveyors.some((s) => s.userId === verifierId) ? <option value={verifierId}>{ship.verifier}</option> : null}
          </select>
        </div>
      </div>
      <span className="hint">The client and the surveyor get the date and port by email.</span>
      <div className="ww-actions">
        <button className="btn primary" disabled={busy}>Save and email</button>
        <button type="button" className="btn" disabled={busy} onClick={onBack}>Back</button>
      </div>
    </form>
  );
}

type Result = 'met' | 'not' | 'na';

export function ResultForm({ ship, criteria, busy, onSave, onBack }: { ship: WasteRecord; criteria: WasteCriterion[]; busy: boolean; onSave: (a: WasteAction) => void; onBack: () => void }) {
  // After it was sent back, the surveyor corrects the earlier answers; otherwise every criterion needs an answer.
  const [results, setResults] = useState<Record<number, Result | undefined>>(() => (ship.returnNote
    ? Object.fromEntries(criteria.map((c) => [c.n, ship.met.includes(c.n) ? 'met' : ship.na.includes(c.n) ? 'na' : 'not'])) : {}));
  const [verifiedOn, setVerifiedOn] = useState(ship.visitOn && ship.visitOn <= TODAY ? ship.visitOn : TODAY);
  const [remarks, setRemarks] = useState(ship.remarks ?? '');
  const [error, setError] = useState('');
  const save = () => {
    const open = criteria.filter((c) => !results[c.n]);
    if (open.length) return setError(`Answer every criterion. Still open: ${open.map((c) => c.n).join(', ')}.`);
    const of = (r: Result) => criteria.filter((c) => results[c.n] === r).map((c) => c.n);
    setError('');
    onSave({ kind: 'verify', verifiedOn, met: of('met'), na: of('na'), remarks: remarks.trim() });
  };
  return (
    <form className="ww-form" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <div className="field"><label htmlFor="ww-done">Date of the verification</label><input className="input" type="date" id="ww-done" required max={TODAY} value={verifiedOn} onChange={(e) => setVerifiedOn(e.target.value)} /></div>
      {criteria.map((c) => (
        <fieldset key={c.n} className="ww-q">
          <legend><b>{c.n}.</b> {c.text}{c.mandatory ? <span className="muted"> (mandatory)</span> : null}</legend>
          <div className="ww-answers">
            {([['met', 'Met'], ['not', 'Not met'], ...(c.mandatory ? [] : [['na', 'Not applicable']])] as [Result, string][]).map(([id, label]) => (
              <label key={id}><input type="radio" name={`ww-c${c.n}`} checked={results[c.n] === id} onChange={() => setResults((r) => ({ ...r, [c.n]: id }))} /> {label}</label>
            ))}
          </div>
        </fieldset>
      ))}
      <div className="field"><label htmlFor="ww-remarks">Remarks (not on the report)</label><textarea className="input" id="ww-remarks" maxLength={2000} value={remarks} onChange={(e) => setRemarks(e.target.value)} /></div>
      {error ? <div className="notice small" role="alert">{error}</div> : null}
      <div className="ww-actions">
        <button className="btn primary" disabled={busy}>Save result</button>
        <button type="button" className="btn" disabled={busy} onClick={onBack}>Back</button>
      </div>
    </form>
  );
}

/** Starts a verification for a ship that has a Green Award certificate. Other ships apply first. */
export function StartDialog({ ships, onStart, onClose }: { ships: Vessel[]; onStart: (vesselId: string) => Promise<string | null>; onClose: () => void }) {
  const [id, setId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const go = async () => {
    setBusy(true);
    const problem = await onStart(id);
    if (problem) { setError(problem); setBusy(false); }
  };
  return (
    <Modal title="Start verification" onClose={onClose}>
      <form className="ww-form" onSubmit={(e) => { e.preventDefault(); void go(); }}>
        <p style={{ margin: 0 }}>For ships with a valid Green Award certificate. Other ships need a Ship Waste module application, which you accept on the Applications page.</p>
        <div className="field"><label htmlFor="ww-ship">Ship</label>
          <select className="input" id="ww-ship" required value={id} onChange={(e) => setId(e.target.value)}>
            <option value="">Choose a ship</option>
            {ships.map((v) => <option key={v.id} value={v.id}>{v.name} (IMO {v.ref}), {v.company}</option>)}
          </select>
        </div>
        {error ? <div className="notice small" role="alert">{error}</div> : null}
        <div className="ww-actions">
          <button className="btn primary" disabled={busy || !id}>Start verification</button>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </Modal>
  );
}
