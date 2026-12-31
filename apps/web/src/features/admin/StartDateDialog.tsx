'use client';

import { Req } from '@/components/Req';
import { useState } from 'react';
import { Modal } from '@/components/Modal';
import { fmtDate, TODAY } from '@/lib/format';

/** Changes the date a published version starts, or calls the start off. */
export function StartDateDialog({ name, from, pairs, onSave, onClose }: {
  name: string; from: string; pairs: string[]; onSave: (from: string | null) => Promise<string | void>; onClose: () => void;
}) {
  const [date, setDate] = useState(from);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async (to: string | null) => {
    if (to !== null && (!to || to < TODAY)) return setError('Choose today or a later date.');
    setBusy(true);
    const problem = await onSave(to);
    setBusy(false);
    if (problem) setError(problem); else onClose();
  };
  return (
    <Modal title={`When does ${name} start?`} tip={<>Do not replace: the version stays published but is not used, and the current version stays in the matrix.</>} onClose={onClose}>
      <p>It starts on {fmtDate(from)} for {pairs.join(', ')}. Until then the current version stays in use.</p>
      <div className="field"><label htmlFor="sd-date">New version starts on<Req /></label><input className="input" type="date" id="sd-date" aria-required="true" min={TODAY} value={date} onChange={(e) => { setDate(e.target.value); setError(''); }} /></div>
      {error ? <div className="pill bad" role="alert" style={{ justifySelf: 'start', whiteSpace: 'normal' }}>{error}</div> : null}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button className="btn primary" disabled={busy || date === from} onClick={() => void save(date)}>Save date</button>
        <button className="btn" disabled={busy} onClick={() => void save(null)}>Do not replace</button>
        <button className="btn cancel" disabled={busy} onClick={onClose}>Cancel</button>
      </div>
    </Modal>
  );
}
