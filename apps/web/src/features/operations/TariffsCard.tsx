'use client';

import { useEffect, useState } from 'react';
import { ApiError } from '@gaf/auth';
import type { SchemeKey } from '@gaf/checklist-schema';
import { Modal } from '@/components/Modal';
import { can } from '@/lib/access';
import { loadInvoices, loadTariffs, saveTariffs } from '@/lib/api-data';
import { money, tariffsOf, type Tariff } from '@/lib/operations';
import { useOps } from '@/lib/ops-store';
import { useWorkspace } from '@/lib/platform';

/** The workspace's fee schedule. Finance and administrators can change it; a new invoice takes its amount from here. */
export function TariffsCard({ scheme }: { scheme: SchemeKey }) {
  const { user, toast, remote, setInvoices } = useWorkspace(scheme);
  const { ops, save } = useOps();
  const [loaded, setLoaded] = useState<Tariff[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [editing, setEditing] = useState(false);
  useEffect(() => {
    if (!remote) return;
    let live = true;
    loadTariffs(scheme).then((t) => { if (live) { setLoaded(t); setFailed(false); } }, () => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [remote, scheme]);
  const tariffs = remote ? loaded : tariffsOf(scheme, ops);

  /** Saves the changed lines; resolves with a message when it did not work. */
  const apply = async (changed: Tariff[]): Promise<string | null> => {
    if (remote) {
      try { setLoaded(await saveTariffs(scheme, changed)); }
      catch (e) { return e instanceof ApiError ? e.message : 'The tariffs were not saved. Check the connection and try again.'; }
      // The invoices waiting to be raised follow the new amounts.
      try { setInvoices(await loadInvoices(scheme)); }
      catch { setEditing(false); toast('Tariffs saved. The invoice list could not be refreshed: reload the page to see the new amounts.', 'error'); return null; }
    } else {
      save((o) => ({ ...o, tariffs: { ...o.tariffs, [scheme]: tariffsOf(scheme, o).map((t) => changed.find((c) => c.key === t.key) ?? t) } }));
    }
    setEditing(false);
    toast('Tariffs saved. Invoices still to be raised use the new amounts.');
    return null;
  };

  return (
    <div className="card" style={{ alignSelf: 'start' }}>
      <div className="card-h">
        <div><h2>Tariffs</h2><p className="small muted">{scheme === 'sea' ? 'Seagoing fee schedule, without VAT' : 'Inland fee schedule, without VAT. Dutch clients pay 21 % VAT'}</p></div>
        {can(user, 'tariffs.manage') && tariffs ? <button className="btn sm" onClick={() => setEditing(true)}>Edit tariffs</button> : null}
      </div>
      {tariffs
        ? <div className="list">{tariffs.map((t) => <div key={t.key} className="sched" style={{ cursor: 'default' }}><div><b>{t.name}</b>{t.note ? <div className="small muted">{t.note}</div> : null}</div><span className="num nowrap">{t.amount ? money(t.amount) : '–'}</span></div>)}</div>
        : <p className="empty" role="status">{failed ? 'The tariffs could not be loaded. Reload the page to try again.' : 'Loading tariffs…'}</p>}
      {editing && tariffs ? <TariffsForm tariffs={tariffs} onSave={apply} onClose={() => setEditing(false)} /> : null}
    </div>
  );
}

/** Euros with at most two decimals, or null when it is not an amount the API accepts. */
const parseAmount = (raw: string) => { const n = Number(raw); return /^\d+(\.\d{1,2})?$/.test(raw) && n > 0 && n <= 1_000_000 ? n : null; };

function TariffsForm({ tariffs, onSave, onClose }: { tariffs: Tariff[]; onSave: (changed: Tariff[]) => Promise<string | null>; onClose: () => void }) {
  // The lines as they were when the form opened: only what the person changed is sent.
  const [start] = useState(tariffs);
  const [rows, setRows] = useState(() => tariffs.map((t) => ({ ...t, raw: t.amount === null ? '' : String(t.amount), note: t.note ?? '' })));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (key: string, patch: { raw?: string; note?: string }) => { setError(null); setRows((r) => r.map((x) => (x.key === key ? { ...x, ...patch } : x))); };

  const submit = async () => {
    const next: Tariff[] = [];
    for (const r of rows) {
      // A comma is a decimal sign here ("1850,50").
      const raw = r.raw.trim().replace(',', '.');
      const amount = raw === '' ? null : parseAmount(raw);
      if (raw !== '' && amount === null) { setError(`${r.name}: enter an amount above 0 and up to 1000000, with at most two decimals and no thousands separator, like 1850 or 1850.50.`); return; }
      if (amount === null && r.invoiced) { setError(`${r.name} needs an amount: invoices use it.`); return; }
      next.push({ key: r.key, name: r.name, invoiced: r.invoiced, amount, note: r.note.trim() || null });
    }
    const changed = next.filter((n, i) => n.amount !== start[i].amount || n.note !== start[i].note);
    if (!changed.length) { onClose(); return; }
    setBusy(true);
    const problem = await onSave(changed);
    if (problem) { setError(problem); setBusy(false); }
  };

  return (
    <Modal title="Edit tariffs" onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); void submit(); }} style={{ display: 'grid', gap: 14 }}>
        <p className="small muted">Amounts in euros, without VAT. Invoices that are still to be raised use the new amounts; invoices already raised do not change.</p>
        {rows.map((r) => (
          <div key={r.key} role="group" aria-label={r.name} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 130px', gap: '6px 12px', alignItems: 'end' }}>
            <div style={{ gridColumn: '1 / -1' }}><b>{r.name}</b>{r.invoiced ? null : <span className="small muted"> · for reference, not used to calculate invoices</span>}</div>
            <div className="field"><label htmlFor={`tn-${r.key}`}>Note (optional)</label><input className="input" id={`tn-${r.key}`} maxLength={200} value={r.note} onChange={(e) => set(r.key, { note: e.target.value })} /></div>
            <div className="field"><label htmlFor={`ta-${r.key}`}>Amount (€)</label><input className="input num" style={{ textAlign: 'right' }} id={`ta-${r.key}`} inputMode="decimal" autoComplete="off" placeholder={r.invoiced ? undefined : 'None'} value={r.raw} onChange={(e) => set(r.key, { raw: e.target.value })} /></div>
          </div>
        ))}
        {error ? <div className="notice" role="alert">{error}</div> : null}
        <div className="chips"><button type="submit" className="btn primary" disabled={busy}>{busy ? 'Saving…' : 'Save tariffs'}</button><button type="button" className="btn" disabled={busy} onClick={onClose}>Cancel</button></div>
      </form>
    </Modal>
  );
}
