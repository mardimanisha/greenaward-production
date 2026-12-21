'use client';

import { useState } from 'react';
import { Modal } from '@/components/Modal';
import { realToday } from '@/lib/format';
import { rescheduleAudit, type ApiAudit } from '@/lib/api-data';
import { personFor, type SchemeConfig } from '@/lib/schemes';
import { PlaceField, type PlaceValue } from '@/components/PlaceField';
import { formatPlace, parsePlace } from '@/lib/ports';

/**
 * Change date: moves a planned audit to another date, place or length. The API emails the client's main contacts
 * (unless unticked) and the auditor, and the console's message says who was emailed.
 */
export function RescheduleDialog({ S, audit, onClose, onSaved, remote = true, people }: {
  S: SchemeConfig; audit: ApiAudit & { place?: string | null; days?: number }; onClose: () => void; onSaved: (a: ApiAudit) => void;
  /** Off in the role preview: the change is saved in this browser only, and nobody is emailed. */
  remote?: boolean;
  /** Who the audit can be moved to, with whether they are free on the chosen date. Left out: the person stays. */
  people?: (date: string) => { name: string; userId?: string; available: boolean; reason?: string }[];
}) {
  const [date, setDate] = useState(audit.date);
  const [where, setWhere] = useState<PlaceValue>(() => parsePlace(audit.place));
  const place = formatPlace(where.port, where.cc);
  const placeOk = !where.cc || /^[A-Z]{2}$/.test(where.cc);
  const [days, setDays] = useState(audit.days ?? 1);
  const [person, setPerson] = useState(audit.person);
  const options = people ? people(date) : [];
  const newPerson = person !== audit.person ? options.find((o) => o.name === person) : undefined;
  const [notify, setNotify] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  /* An audit whose date has passed keeps it until it is moved; it cannot be moved to a past date. */
  const past = date !== audit.date && date < realToday();
  const changed = date !== audit.date || place !== (audit.place ?? '') || days !== (audit.days ?? 1) || person !== audit.person;
  /* Moving it to today is allowed: on the day itself the inspection can still be replanned. */
  const onTheDay = audit.date === realToday();

  const save = async () => {
    setBusy(true);
    setError('');
    try {
      if (!remote) { onSaved({ ...audit, date, place, days, person } as ApiAudit); return; }
      onSaved(await rescheduleAudit(audit.id, {
        ...(date !== audit.date ? { plannedDate: date } : {}), ...(place !== (audit.place ?? '') ? { place } : {}),
        ...(days !== (audit.days ?? 1) ? { days } : {}), ...(newPerson?.userId ? { auditorUserId: newPerson.userId } : {}), notifyClient: notify,
      }));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The change could not be saved.');
      setBusy(false);
    }
  };

  return (
    <Modal title="Change date, place or length" onClose={onClose}>
      <div style={{ display: 'grid', gap: 12 }}>
        {onTheDay ? <p className="small muted" style={{ margin: 0 }}>This {S.audit.toLowerCase()} is planned for today. It can still be moved to another day, place or {personFor(S, audit.auditType).toLowerCase()}.</p> : null}
        <div className="field"><label htmlFor="rs-date">Date</label><input id="rs-date" type="date" min={realToday()} value={date} onChange={(e) => setDate(e.target.value)} />
          {date && past ? <span className="hint" role="alert" style={{ color: 'var(--warn)' }}>This date is in the past. Choose today or a later date.</span> : null}</div>
        {people ? (
          <div className="field"><label htmlFor="rs-person">{personFor(S, audit.auditType)}</label>
            <select id="rs-person" className="input" value={person} onChange={(e) => setPerson(e.target.value)}>
              {[{ name: audit.person, available: true, reason: undefined as string | undefined }, ...options.filter((o) => o.name !== audit.person)].map((o) => (
                <option key={o.name} value={o.name} disabled={!o.available && o.name !== audit.person}>{o.name}{o.name === audit.person ? ' (now)' : o.available ? '' : ` (${o.reason})`}</option>
              ))}
            </select>
          </div>
        ) : null}
        <PlaceField id="rs-place" value={where} onChange={setWhere} />
        <div className="field"><label htmlFor="rs-days">Length in days</label><input id="rs-days" type="number" min={1} max={30} value={days} onChange={(e) => setDays(Math.max(1, Math.min(30, Number(e.target.value) || 1)))} /></div>
        {remote ? <label className={`af-check${notify ? ' on' : ''}`}>
          <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} />
          <span><b>Email the change to the client</b><br /><span className="small muted">To the main contacts of the {S.unit.toLowerCase()} and its company. The {personFor(S, audit.auditType).toLowerCase()} is told either way.</span></span>
        </label> : <p className="small muted" style={{ margin: 0 }}>In the role preview the change is saved in this browser and nobody is emailed.</p>}
        {error ? <p className="status-banner warn" role="alert">{error}</p> : null}
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn primary" disabled={busy || !date || past || !changed || !placeOk} onClick={() => void save()}>{remote && notify ? 'Save and email client' : 'Save change'}</button>
        </div>
      </div>
    </Modal>
  );
}
