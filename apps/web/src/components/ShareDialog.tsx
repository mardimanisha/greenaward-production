'use client';

import { useEffect, useState } from 'react';
import { ApiError } from '@gaf/auth';
import { fetchRecipients, shareReport, type Recipient, REPORT_LABEL, type ReportKind } from '@/lib/vessel-report';
import { Modal } from './Modal';

/**
 * Emails a vessel's benchmark or history to the client. Only the vessel's and its company's contacts from the
 * register can be chosen; the main contacts are ticked to start with. The report goes as a table in the email,
 * with the same figures attached as a spreadsheet (CSV).
 */
export function ShareDialog({ vesselId, vesselName, what, onClose, onSent }: {
  vesselId: string; vesselName: string; what: ReportKind; onClose: () => void; onSent: (to: string[]) => void;
}) {
  const [list, setList] = useState<Recipient[] | null>(null);
  const [to, setTo] = useState<string[]>([]);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    fetchRecipients(vesselId)
      .then((r) => { if (live) { setList(r); setTo(r.filter((x) => x.main).map((x) => x.email)); } })
      .catch((e: Error) => { if (live) { setList([]); setError(e.message); } });
    return () => { live = false; };
  }, [vesselId]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!to.length) return setError('Choose at least one person.');
    setBusy(true);
    setError('');
    try {
      const res = await shareReport(vesselId, what, to, message.trim() || undefined);
      onSent(res.sentTo);
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : 'The email could not be sent.');
    } finally {
      setBusy(false);
    }
  };

  const label = REPORT_LABEL[what];
  return (
    <Modal title={`Share the ${label} of ${vesselName}`} onClose={onClose}>
      <form onSubmit={send} style={{ display: 'grid', gap: 14 }}>
        <p className="small muted" style={{ margin: 0 }}>
          The client gets an email with the {label} as a table and the same figures attached as a spreadsheet (CSV). Replies come to you.
          {what === 'benchmark' ? ' Other vessels are not named.' : ''}
        </p>
        <fieldset className="af-group">
          <legend>Send to</legend>
          {list === null ? <p className="small muted">Loading contacts…</p>
            : !list.length ? <p className="small muted">This vessel and its company have no contacts with an email address. Add one in the register first.</p>
            : (
              <div style={{ display: 'grid', gap: 8 }}>
                {list.map((r) => (
                  <label key={r.email} className={`af-check${to.includes(r.email) ? ' on' : ''}`}>
                    <input type="checkbox" checked={to.includes(r.email)} onChange={() => setTo((t) => (t.includes(r.email) ? t.filter((x) => x !== r.email) : [...t, r.email]))} />
                    <span><b>{r.name}</b>{r.main ? <span className="pill" style={{ marginLeft: 6 }}>Main</span> : null}<br /><span className="small muted">{r.email} · {r.role}</span></span>
                  </label>
                ))}
              </div>
            )}
        </fieldset>
        <div className="field">
          <label htmlFor="share-msg">Message <span className="muted">(optional)</span></label>
          <textarea className="input" id="share-msg" rows={3} maxLength={2000} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Shown above the report" />
        </div>
        {error ? <div className="pill bad" role="alert" style={{ justifySelf: 'start' }}>{error}</div> : null}
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="submit" className="btn primary" disabled={busy || !to.length}>{busy ? 'Sending…' : !to.length ? 'Choose a recipient' : `Email to ${to.length} ${to.length === 1 ? 'person' : 'people'}`}</button>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </Modal>
  );
}
