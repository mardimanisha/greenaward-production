'use client';

import { useState, type ReactNode } from 'react';
import { Modal } from './Modal';

/**
 * Asks before something that emails a client, cannot be undone, or removes a person or their access.
 * `confirm` names the action ("Approve and email client"), never just "OK".
 */
export function ConfirmDialog({ title, children, confirm, danger, onConfirm, onClose }: {
  title: string; children: ReactNode; confirm: string; danger?: boolean; onConfirm: () => void | Promise<unknown>; onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try { await onConfirm(); } finally { setBusy(false); onClose(); }
  };
  return (
    <Modal title={title} onClose={onClose}>
      <div style={{ display: 'grid', gap: 8 }}>{children}</div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button className="btn" onClick={onClose} disabled={busy}>Cancel</button>
        <button className={danger ? 'btn' : 'btn primary'} style={danger ? { color: 'var(--bad)', borderColor: 'var(--bad)' } : undefined} onClick={() => void run()} disabled={busy}>{confirm}</button>
      </div>
    </Modal>
  );
}
