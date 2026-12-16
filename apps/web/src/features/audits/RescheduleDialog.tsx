'use client';

import { useState } from 'react';
import { Modal } from '@/components/Modal';
import { rescheduleAudit, type ApiAudit } from '@/lib/api-data';
import { personFor, type SchemeConfig } from '@/lib/schemes';

/**
 * Change date: moves a planned audit to another date, place or length. The API emails the client's main contacts
 * (unless unticked) and the auditor, and the console's message says who was emailed.
 */
export function RescheduleDialog({ S, audit, onClose, onSaved }: {
  S: SchemeConfig; audit: ApiAudit & { place?: string | null; days?: number }; onClose: () => void; onSaved: (a: ApiAudit) => void;
}) {
  const [date, setDate] = useState(audit.date);
  const [place, setPlace] = useState(audit.place ?? '');
  const [days, setDays] = useState(audit.days ?? 1);
  const [notify, setNotify] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const changed = date !== audit.date || place.trim() !== (audit.place ?? '') || days !== (audit.days ?? 1);

  const save = async () => {
    setBusy(true);
    setError('');
    try {
      onSaved(await rescheduleAudit(audit.id, {
        ...(date !== audit.date ? { plannedDate: date } : {}), ...(place.trim() !== (audit.place ?? '') ? { place: place.trim() } : {}),
        ...(days !== (audit.days ?? 1) ? { days } : {}), notifyClient: notify,
      }));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The change could not be saved.');
      setBusy(false);
    }
  };

  return (
    <Modal title="Change date, place or length" onClose={onClose}>
      <div style={{ display: 'grid', gap: 12 }}>
        <div className="field"><label htmlFor="rs-date">Date</label><input id="rs-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
        <div className="field"><label htmlFor="rs-place">Place</label><input id="rs-place" value={place} maxLength={200} onChange={(e) => setPlace(e.target.value)} placeholder="Port, berth or office" /></div>
        <div className="field"><label htmlFor="rs-days">Length in days</label><input id="rs-days" type="number" min={1} max={30} value={days} onChange={(e) => setDays(Math.max(1, Math.min(30, Number(e.target.value) || 1)))} /></div>
        <label className={`af-check${notify ? ' on' : ''}`}>
          <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} />
          <span><b>Email the change to the client</b><br /><span className="small muted">To the main contacts of the {S.unit.toLowerCase()} and its company. The {personFor(S, audit.auditType).toLowerCase()} is told either way.</span></span>
        </label>
        {error ? <p className="status-banner warn" role="alert">{error}</p> : null}
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn primary" disabled={busy || !date || !changed} onClick={() => void save()}>{notify ? 'Save and email client' : 'Save change'}</button>
        </div>
      </div>
    </Modal>
  );
}
