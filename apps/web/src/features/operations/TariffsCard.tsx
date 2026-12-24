'use client';

import { useEffect, useState } from 'react';
import { ApiError } from '@gaf/auth';
import type { SchemeKey } from '@gaf/checklist-schema';
import { Modal } from '@/components/Modal';
import { can } from '@/lib/access';
import { loadInvoices, loadTariffs, saveTariffs } from '@/lib/api-data';
import { money, tariffsOf, type Tariff } from '@/lib/operations';
import { useOps, type TariffRule } from '@/lib/ops-store';
import { useWorkspace } from '@/lib/platform';

/** The workspace's fee schedule. Finance and administrators can change it; a new invoice takes its amount from here. */
export function TariffsCard({ scheme }: { scheme: SchemeKey }) {
  const { S, user, toast, remote, setInvoices } = useWorkspace(scheme);
  const [rule, setRule] = useState<TariffRule | null>(null);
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
  const rules = ops.tariffRules[scheme] ?? [];
  const manageT = can(user, 'tariffs.manage');
  const saveRule = (r: TariffRule) => {
    save((o) => { const list = o.tariffRules[scheme] ?? []; return { ...o, tariffRules: { ...o.tariffRules, [scheme]: list.some((x) => x.key === r.key) ? list.map((x) => (x.key === r.key ? r : x)) : [...list, r] } }; });
    setRule(null);
    toast(`Tariff "${r.name}" saved.${r.applies === 'extra' ? ' Add it to an invoice from the invoice\'s lines.' : ' Invoices still to be raised that fit its rule use it.'}`);
  };
  const removeRule = (key: string) => save((o) => ({ ...o, tariffRules: { ...o.tariffRules, [scheme]: (o.tariffRules[scheme] ?? []).filter((x) => x.key !== key) } }));
  const typeName = (id: string) => S.shipTypes.find((t) => t.id === id)?.name ?? id;
  const ruleText = (r: TariffRule) => [APPLIES[r.applies], r.shipTypes?.length ? r.shipTypes.map(typeName).join(', ') : '', r.gtFrom !== undefined || r.gtTo !== undefined ? `GT ${r.gtFrom ?? 0}${r.gtTo !== undefined ? `–${r.gtTo}` : '+'}` : ''].filter(Boolean).join(' · ');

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
        <div className="chips">
          {manageT && tariffs ? <button className="btn sm" onClick={() => setEditing(true)}>Edit tariffs</button> : null}
          {manageT ? <button className="btn sm" onClick={() => setRule({ key: '', name: '', amount: 0, applies: 'survey' })}>Add tariff</button> : null}
        </div>
      </div>
      {tariffs
        ? <div className="list">{tariffs.map((t) => <div key={t.key} className="sched" style={{ cursor: 'default' }}><div><b>{t.name}</b>{t.note ? <div className="small muted">{t.note}</div> : null}</div><span className="num nowrap">{t.amount ? money(t.amount) : '–'}</span></div>)}</div>
        : <p className="empty" role="status">{failed ? 'The tariffs could not be loaded. Reload the page to try again.' : 'Loading tariffs…'}</p>}
      {rules.length ? (
        <>
          <h3 style={{ margin: '14px 0 4px' }}>Added tariffs and rules</h3>
          <p className="small muted" style={{ marginTop: 0 }}>An invoice uses the rule that fits it best (fee type, ship type, gross tonnage). {remote ? 'Kept in this browser; invoices from the database use the fixed lines above until the API has these rules.' : 'Kept in this browser for now.'}</p>
          <div className="list">{rules.map((r) => (
            <div key={r.key} className="sched" style={{ cursor: 'default' }}>
              <div><b>{r.name}</b><div className="small muted">{ruleText(r)}{r.note ? ` · ${r.note}` : ''}</div></div>
              <span className="num nowrap">{money(r.amount)}{manageT ? <> <button className="btn sm ghost" onClick={() => setRule(r)}>Edit</button><button className="btn sm ghost" aria-label={`Remove ${r.name}`} onClick={() => removeRule(r.key)}>Remove</button></> : null}</span>
            </div>
          ))}</div>
        </>
      ) : null}
      {rule ? <RuleForm scheme={scheme} rule={rule} types={S.shipTypes.map((t) => ({ id: t.id, name: t.name }))} onSave={saveRule} onClose={() => setRule(null)} /> : null}
      {editing && tariffs ? <TariffsForm tariffs={tariffs} onSave={apply} onClose={() => setEditing(false)} /> : null}
    </div>
  );
}

const APPLIES: Record<TariffRule['applies'], string> = {
  survey: 'Survey or inspection fee', office: 'Office audit fee', application: 'Application fee', shipwaste: 'Ship Waste module fee', extra: 'Extra line, added to an invoice by hand',
};

/** A tariff Finance adds, and when it applies: the kind of fee, ship types and gross tonnage. */
function RuleForm({ scheme, rule, types, onSave, onClose }: { scheme: SchemeKey; rule: TariffRule; types: { id: string; name: string }[]; onSave: (r: TariffRule) => void; onClose: () => void }) {
  const [r, setR] = useState(rule);
  const [raw, setRaw] = useState(rule.amount ? String(rule.amount) : '');
  const [gtFrom, setGtFrom] = useState(rule.gtFrom?.toString() ?? '');
  const [gtTo, setGtTo] = useState(rule.gtTo?.toString() ?? '');
  const [error, setError] = useState<string | null>(null);
  const kinds = (Object.keys(APPLIES) as TariffRule['applies'][]).filter((k) => scheme === 'sea' || (k !== 'office' && k !== 'shipwaste' && k !== 'application'));
  /** "Office audit · LNG carrier": offered as the name until another one is typed. */
  const suggested = r.applies !== 'extra' && r.shipTypes?.length ? `${r.applies === 'office' ? 'Office audit' : APPLIES[r.applies].replace(/ fee$/, '')} · ${r.shipTypes.map((id) => types.find((t) => t.id === id)?.name ?? id).join(', ')}` : '';
  const submit = () => {
    const name = r.name.trim() || suggested;
    const amount = parseAmount(raw.trim().replace(',', '.'));
    const from = gtFrom.trim() ? Number(gtFrom) : undefined, to = gtTo.trim() ? Number(gtTo) : undefined;
    if (!name) { setError('Give the tariff a name.'); return; }
    if (amount === null) { setError('Enter an amount above 0, like 1850 or 1850.50.'); return; }
    if ((from !== undefined && !(from >= 0)) || (to !== undefined && !(to > 0)) || (from !== undefined && to !== undefined && to <= from)) { setError('Gross tonnage: "up to" must be more than "from".'); return; }
    onSave({ ...r, name, note: r.note?.trim() || undefined, amount, gtFrom: from, gtTo: to, key: r.key || `rule-${Date.now().toString(36)}`, shipTypes: r.shipTypes?.length ? r.shipTypes : undefined });
  };
  return (
    <Modal title={rule.key ? `Edit ${rule.name}` : 'Add tariff'} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); submit(); }} style={{ display: 'grid', gap: 12 }}>
        <div className="field"><label htmlFor="tr-name">Name</label><input className="input" id="tr-name" value={r.name} onChange={(e) => setR({ ...r, name: e.target.value })} placeholder={suggested || (scheme === 'sea' ? 'e.g. Office audit · LNG carrier' : 'e.g. Tanker vessel')} />{!r.name.trim() && suggested ? <span className="hint">Left empty, it is called “{suggested}”.</span> : null}</div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 140px', gap: 12 }}>
          <div className="field"><label htmlFor="tr-kind">Fee for</label><select className="input" id="tr-kind" value={r.applies} onChange={(e) => setR({ ...r, applies: e.target.value as TariffRule['applies'] })}>{kinds.map((k) => <option key={k} value={k}>{APPLIES[k]}</option>)}</select></div>
          <div className="field"><label htmlFor="tr-amt">Amount (€)</label><input className="input num" id="tr-amt" inputMode="decimal" value={raw} onChange={(e) => setRaw(e.target.value)} /></div>
        </div>
        {r.applies !== 'extra' ? <>
          <fieldset className="field" style={{ border: 0, padding: 0 }}>
            {r.applies === 'office' ? <p className="hint" style={{ marginTop: 0 }}>An office audit is planned for one ship type of the company. Its invoice takes the tariff of that ship type, for example “Office audit · LNG carrier”.</p> : null}
            <legend className="small">Only for these {scheme === 'sea' ? 'ship' : 'vessel'} types (none ticked: all)</legend>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 4, maxHeight: 160, overflow: 'auto' }}>
              {types.map((t) => <label key={t.id} className="small"><input type="checkbox" checked={!!r.shipTypes?.includes(t.id)} onChange={(e) => setR({ ...r, shipTypes: e.target.checked ? [...(r.shipTypes ?? []), t.id] : (r.shipTypes ?? []).filter((x) => x !== t.id) })} /> {t.name}</label>)}
            </div>
          </fieldset>
          {scheme === 'sea' ? <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div className="field"><label htmlFor="tr-gtf">Gross tonnage from</label><input className="input num" id="tr-gtf" inputMode="numeric" value={gtFrom} onChange={(e) => setGtFrom(e.target.value.replace(/\D/g, ''))} /></div>
            <div className="field"><label htmlFor="tr-gtt">Gross tonnage up to (not included)</label><input className="input num" id="tr-gtt" inputMode="numeric" value={gtTo} onChange={(e) => setGtTo(e.target.value.replace(/\D/g, ''))} /></div>
          </div> : null}
        </> : null}
        <div className="field"><label htmlFor="tr-note">Note (optional)</label><input className="input" id="tr-note" value={r.note ?? ''} onChange={(e) => setR({ ...r, note: e.target.value })} /></div>
        {error ? <div className="notice" role="alert">{error}</div> : null}
        <div className="chips"><button type="submit" className="btn primary">Save tariff</button><button type="button" className="btn" onClick={onClose}>Cancel</button></div>
      </form>
    </Modal>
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
