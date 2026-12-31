'use client';

import { Req } from '@/components/Req';
import Link from 'next/link';
import { useState } from 'react';
import { apiDownload } from '@gaf/auth';
import { InfoTip, FieldTip } from '@/components/InfoTip';
import { useDialog } from '@/components/use-dialog';
import { applicationStatusLabel, applicationTitle, applicationTone, isOpen, needsNote, sameShip, NEXT_STATUSES, REVIEW_STEPS, type Application, type ApplicationStatus } from '@/lib/applications';
import { fmtDate, TODAY } from '@/lib/format';
import { useOps } from '@/lib/ops-store';
import { useWorkspace } from '@/lib/platform';
import { routes } from '@/lib/routes';
import { money, type Invoice } from '@/lib/operations';
import { typeName, type SchemeConfig } from '@/lib/schemes';
import { RegisterNotice, type RegisterCheck } from './RegisterNotice';

const actionLabel = (from: ApplicationStatus, to: ApplicationStatus, kind: Application['kind']): string => {
  if (to === 'Under review') return from === 'New' ? 'Start initial review' : 'Information received';
  if (to === 'Accepted') return kind === 'ship' ? 'Accept and email client' : 'Approve company and email client';
  if (to === 'More information needed') return 'Email client for information';
  return 'Reject and email client';
};

/** One application: details, history and the reviewer's next step. */
export function ApplicationDrawer({ S, app, check, fee, invoice, canDecide, canPlan, onClose, onDecide }: {
  S: SchemeConfig; app: Application; check: RegisterCheck;
  /** Euros invoiced on acceptance, 0 for none. */ fee: number;
  /** The application fee invoice, for people who may see invoices. */ invoice?: Invoice; canDecide: boolean; canPlan: boolean; onClose: () => void;
  onDecide: (status: ApplicationStatus, note?: string) => string | null | Promise<string | null>;
}) {
  const box = useDialog<HTMLDivElement>(onClose);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState<ApplicationStatus | null>(null);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const next = NEXT_STATUSES[app.status];
  /* The initial review: every step is ticked by certification before a ship's application can be accepted. */
  const { user } = useWorkspace(S.key);
  const { ops, save } = useOps();
  const review = ops.initialReviews?.[app.id];
  const reviewing = app.kind === 'ship' && next.includes('Accepted');
  const reviewed = REVIEW_STEPS.every(([id]) => review?.done.includes(id));
  const tick = (id: string) => save((o) => {
    const done = o.initialReviews?.[app.id]?.done ?? [];
    return { ...o, initialReviews: { ...o.initialReviews, [app.id]: { done: done.includes(id) ? done.filter((x) => x !== id) : [...done, id], by: user.name, on: TODAY } } };
  });
  /* A river cruise terminal is a site, not a vessel. */
  const site = app.ship?.type === 'terminal';
  const vessel = app.ship ? S.vessels.find((v) => sameShip(v.ref, app.ship!.number)) : undefined;
  const rows: [string, string][] = [
    ...(app.ship
      ? (site
        ? [['Type', typeName(S, app.ship.type)], ['Site ID', app.ship.number], ['Country', app.ship.flag || '–'], ['Organisation', app.company]]
        : [[`${S.unit} type`, typeName(S, app.ship.type)], [S.idLabel, app.ship.number], ['Flag', app.ship.flag || '–'], ['Company', app.company]]) as [string, string][]
      : [['Organisation type', app.organisation?.type ?? '–'], ['Country', app.organisation?.country ?? '–']] as [string, string][]),
    ['Contact person', app.contact],
    ['Email', app.email],
    ['Received', fmtDate(app.received)],
    ['Source', app.source],
  ];

  const act = async (status: ApplicationStatus) => {
    if (busy) return;
    setError('');
    if (needsNote(status) && asking !== status) { setAsking(status); return; }
    if (needsNote(status) && !note.trim()) return setError(status === 'Rejected' ? 'Give the reason for rejecting.' : 'Say what information is needed.');
    setBusy(true);
    const problem = await onDecide(status, needsNote(status) ? note.trim() : undefined);
    setBusy(false);
    if (problem) return setError(problem);
    setAsking(null);
    setNote('');
  };

  return (
    <div className="drawer-back" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`drawer ws-${S.key}`} role="dialog" aria-modal="true" ref={box} aria-label={`Application ${app.ref}`}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <div>
            <div className="small mono muted">{app.ref} · {app.shipWaste ? 'Ship Waste module' : app.kind === 'ship' ? (site ? 'Terminal registration' : `${S.unit} registration`) : 'Company registration'}</div>
            <h2>{applicationTitle(app)}</h2>
          </div>
          <button type="button" className="btn sm ghost" onClick={onClose}>Close</button>
        </div>
        <span className={`pill status ${applicationTone(app.status)}`} style={{ justifySelf: 'start' }}>{applicationStatusLabel(app.status)}</span>
        <div className="card" style={{ padding: '12px 16px', display: 'grid', gap: 8 }}>
          {rows.map(([k, v]) => <div key={k} className="kv"><span className="muted">{k}</span><span style={{ textAlign: 'right', overflowWrap: 'anywhere' }}>{v}</span></div>)}
        </div>

        {isOpen(app) ? <RegisterNotice S={S} app={app} check={check} /> : null}
        {invoice ? (
          <div className="notice small">Application fee invoice: {invoice.no === '–' ? '' : `${invoice.no}, `}{money(invoice.net + invoice.vat)}, {invoice.status.toLowerCase()}. <Link href={routes.invoices(S.key, invoice.status === 'Raised' ? 'Raised' : undefined)}>Open invoices</Link></div>
        ) : null}

        {app.form?.length ? (
          <details open={app.shipWaste}>
            <summary><b>Application form</b></summary>
            <div style={{ display: 'grid', gap: 14, marginTop: 10 }}>
              {app.form.map((s) => (
                <section key={s.title} style={{ display: 'grid', gap: 6 }}>
                  <h3>{s.title}</h3>
                  {s.rows.map(([k, v], i) => <div key={`${k}${i}`} className="kv small"><span className="muted">{k}</span><span style={{ overflowWrap: 'anywhere', whiteSpace: 'pre-line' }}>{v}</span></div>)}
                </section>
              ))}
            </div>
          </details>
        ) : null}

        {app.files?.length ? (
          <div style={{ display: 'grid', gap: 8 }}>
            <h3>Documents</h3>
            {app.files.map((f) => (
              <div key={f.id} className="kv small">
                <span style={{ overflowWrap: 'anywhere' }}>{f.name}{f.size ? <span className="muted"> · {Math.max(1, Math.round(f.size / 1024))} KB</span> : null}</span>
                {f.uploaded
                  ? <button type="button" className="btn sm" onClick={() => { setError(''); apiDownload(`/documents/${f.id}/content`, f.name).catch((e: Error) => setError(e.message)); }}>Download</button>
                  : <span className="muted">Not uploaded</span>}
              </div>
            ))}
          </div>
        ) : null}

        {reviewing ? (
          <fieldset className="af-group">
            <legend>Initial review <InfoTip label="About the initial review">Certification ticks all {REVIEW_STEPS.length} before the application can be accepted.{app.shipWaste ? '' : ` Until then no first ${S.audit.toLowerCase()} can be planned.`}</InfoTip></legend>
            <div style={{ display: 'grid', gap: 8 }}>
              {REVIEW_STEPS.map(([id, label]) => (
                <label key={id} className={`af-check${review?.done.includes(id) ? ' on' : ''}`}>
                  <input type="checkbox" checked={!!review?.done.includes(id)} disabled={!canDecide} onChange={() => tick(id)} /><span>{label}</span>
                </label>
              ))}
            </div>
            {reviewed ? <p className="small muted" style={{ marginTop: 8 }}>Review complete, {review!.by}, {fmtDate(review!.on)}.</p> : null}
          </fieldset>
        ) : app.kind === 'ship' && app.status === 'Accepted' && review ? <p className="small muted" style={{ margin: 0 }}>Initial review completed by {review.by}, {fmtDate(review.on)}.</p> : null}

        <div style={{ display: 'grid', gap: 8 }}>
          <h3>History</h3>
          {app.history.map((h, i) => (
            <div key={i} className="small">
              <b>{h.status === 'New' ? 'Received' : applicationStatusLabel(h.status)}</b> <span className="muted">· {fmtDate(h.date)} · {h.by}</span>
              {h.note ? <div className="muted">“{h.note}”</div> : null}
            </div>
          ))}
        </div>

        {app.status === 'Accepted' && app.shipWaste && app.ship ? (
          <div style={{ display: 'grid', gap: 8, justifyItems: 'start' }}>
            <InfoTip label="About the next steps">The next steps are on the Ship waste module page: the onboard verification, the assessment and the report. It is not planned as a certification {S.audit.toLowerCase()}.</InfoTip>
            <Link className="btn primary" href={routes.shipWaste(S.key, app.ship.number)}>Open in Ship waste module</Link>
          </div>
        ) : null}
        {app.status === 'Accepted' && vessel && !app.shipWaste ? (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {canPlan ? <Link className="btn primary" href={routes.newAudit(S.key, vessel.id)}>Plan {S.audit.toLowerCase()}</Link> : null}
            <Link className="btn" href={routes.ships(S.key)}>View {S.units.toLowerCase()}</Link>
          </div>
        ) : null}

        {asking ? (
          <div className="field">
            <label htmlFor="ap-note">{asking === 'Rejected' ? 'Reason for rejecting' : 'What is needed from the applicant?'}<Req /></label>
            <textarea className="input" id="ap-note" aria-required="true" autoFocus aria-describedby="ap-note-h" value={note} onChange={(e) => setNote(e.target.value)} />
            <FieldTip id="ap-note-h">{app.email ? `${app.contact || 'The client'} gets this text by email (${app.email}).` : 'The client gets this text by email.'}</FieldTip>
          </div>
        ) : null}
        {error ? <div className="notice small" role="alert">{error}</div> : null}

        {!canDecide && next.length ? <p className="hint">Only an administrator, certification manager or certification officer can decide on applications.</p> : null}
        {canDecide && next.length ? (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {asking ? (
              <>
                <button type="button" className="btn primary" disabled={busy} onClick={() => void act(asking)}>{asking === 'Rejected' ? 'Send rejection to client' : 'Send request to client'}</button>
                <button type="button" className="btn" onClick={() => { setAsking(null); setError(''); }}>Back</button>
              </>
            ) : next.map((s, i) => (
              <button key={s} type="button" className={`btn${i === 0 ? ' primary' : ''}`} style={s === 'Rejected' ? { color: 'var(--bad)' } : undefined} disabled={busy || (s === 'Accepted' && (check.otherCompany || (reviewing && !reviewed)))} onClick={() => void act(s)}>
                {actionLabel(app.status, s, app.kind)}
              </button>
            ))}
          </div>
        ) : null}
        {canDecide && next.includes('Accepted') && !asking && (check.otherCompany || (reviewing && !reviewed)) ? (
          <p className="small ux-reason">{check.otherCompany ? 'Accept is locked: the ship is on the register under another company.' : `Accept is locked until all ${REVIEW_STEPS.length} initial review steps are ticked.`}</p>
        ) : null}
        {canDecide && next.includes('Accepted') && !asking ? <InfoTip label="About deciding">The client is emailed as soon as you accept, ask for information or reject.{fee ? ` Accepting also creates the application fee invoice (${money(fee)}) and puts it on Finance’s to-do list.` : ''}</InfoTip> : null}
      </div>
    </div>
  );
}
