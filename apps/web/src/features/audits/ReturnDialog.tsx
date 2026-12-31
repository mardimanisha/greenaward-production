'use client';

import { Req } from '@/components/Req';
import { useState } from 'react';
import { FieldTip } from '@/components/InfoTip';
import { Modal } from '@/components/Modal';

/** Sends a submitted audit back. The reason is required, because it is what the auditor sees on the sheet. */
export function ReturnDialog({ person, who, audit, onClose, onReturn }: {
  person: string; /** Auditor, surveyor or inspector. */ who: string; /** "audit" or "inspection". */ audit: string; onClose: () => void; onReturn: (note: string) => void | Promise<unknown>;
}) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const send = async () => {
    setBusy(true);
    try { await onReturn(note.trim()); } finally { setBusy(false); onClose(); }
  };
  return (
    <Modal title={`Return to ${who.toLowerCase()}`} onClose={onClose}>
      <div className="field">
        <label htmlFor="return-note">What has to be corrected?<Req /></label>
        <textarea className="input" id="return-note" aria-required="true" rows={4} maxLength={2000} aria-describedby="return-help" value={note} onChange={(e) => setNote(e.target.value)} />
        <FieldTip id="return-help">{person || `The ${who.toLowerCase()}`} sees this on the {audit} sheet. No email is sent, and the client is not told.</FieldTip>
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        <button className="btn primary" disabled={busy || note.trim().length < 3} onClick={() => void send()}>Return {audit}</button>
        <button className="btn cancel" onClick={onClose}>Cancel</button>
      </div>
    </Modal>
  );
}
