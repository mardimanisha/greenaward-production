'use client';

import { useState } from 'react';
import { fmtDate, TODAY } from '@/lib/format';
import { money } from '@/lib/operations';
import { useOps } from '@/lib/ops-store';

/**
 * Travel costs of the surveyor or inspector for one audit. They are not a fixed tariff, so they are entered here; Finance
 * and the certification team are notified, and the costs go on the audit's invoice as a line of their own.
 */
export function TravelCosts({ auditId, by, editable }: { auditId: string; by: string; editable: boolean }) {
  const { ops, save } = useOps();
  const t = ops.travelCosts[auditId];
  const onInvoice = Object.values(ops.invoiceExtras).some((x) => x.lines?.some((l) => l.id === `travel-${auditId}`));
  const [amount, setAmount] = useState(t ? String(t.amount) : '');
  const [note, setNote] = useState(t?.note ?? '');
  const [msg, setMsg] = useState<string | null>(null);
  const n = Number(amount.trim().replace(',', '.'));
  const valid = /^\d+([.,]\d{1,2})?$/.test(amount.trim()) && n > 0 && n <= 100_000;
  const submit = () => {
    if (!valid) { setMsg('Enter the amount in euros, like 240 or 240.50.'); return; }
    save((o) => ({ ...o, travelCosts: { ...o.travelCosts, [auditId]: { amount: n, note: note.trim() || undefined, by, on: TODAY } } }));
    setMsg('Saved. Finance is notified and the costs go on the invoice of this audit.');
  };
  return (
    <section className="card" id="travel-costs" aria-label="Travel costs" style={{ padding: 14, margin: '16px 0' }}>
      <h3 style={{ marginTop: 0 }}>Travel costs</h3>
      <p className="small muted" style={{ marginTop: 0 }}>What travelling to the ship cost (tickets, hotel, taxi), without VAT. It is added to the invoice for this audit.</p>
      {t ? <p className="small">Entered: <b>{money(t.amount)}</b>{t.note ? ` · ${t.note}` : ''} · {fmtDate(t.on)} by {t.by}{onInvoice ? ' · on the invoice draft' : ''}</p> : null}
      {editable && !onInvoice ? (
        <div style={{ display: 'grid', gridTemplateColumns: '140px minmax(0, 1fr) auto', gap: 8, alignItems: 'end' }}>
          <div className="field"><label htmlFor="tc-amt">Amount (€)</label><input className="input num" id="tc-amt" inputMode="decimal" value={amount} onChange={(e) => { setAmount(e.target.value); setMsg(null); }} /></div>
          <div className="field"><label htmlFor="tc-note">What for (optional)</label><input className="input" id="tc-note" placeholder="e.g. Flight Rotterdam–Gdansk and hotel" value={note} onChange={(e) => setNote(e.target.value)} /></div>
          <button className="btn primary" onClick={submit}>{t ? 'Update' : 'Save travel costs'}</button>
        </div>
      ) : onInvoice ? <p className="small muted">Already on the invoice draft: ask Finance to change it there.</p> : !t ? <p className="small muted">No travel costs entered.</p> : null}
      {msg ? <p className="small" role="status">{msg}</p> : null}
      <p className="small muted" style={{ marginBottom: 0 }}>Kept in this browser for now.</p>
    </section>
  );
}
