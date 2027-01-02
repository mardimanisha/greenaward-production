'use client';

import { Req } from '@/components/Req';
import { useMemo, useState, type ReactNode } from 'react';
import type { SchemeKey } from '@gaf/checklist-schema';
import { useSort } from '@/components/useSort';
import { Drawer } from '@/components/Drawer';
import { EmptyState } from '@/components/EmptyState';
import { Icon } from '@/components/Icon';
import { ListToolbar, SearchField, Segments } from '@/components/ListToolbar';
import { PageHead } from '@/components/PageHead';
import { can } from '@/lib/access';
import { fmtDate, TODAY } from '@/lib/format';
import { incentiveProviders } from '@/lib/incentive-sample';
import { useOps, type IncentiveProvider } from '@/lib/ops-store';
import { useWorkspace } from '@/lib/platform';
import { downloadCsv } from '@/lib/vessel-report';

const KINDS: IncentiveProvider['kind'][] = ['Port', 'Charterer', 'Terminal', 'Bank or insurer', 'Other'];
type Show = 'active' | 'website' | 'amendments' | 'inactive' | 'all';

const blank = (scheme: SchemeKey, by: string): IncentiveProvider => ({
  id: '', name: '', kind: 'Port', schemes: [scheme], incentive: '', amendments: true, onWebsite: true, active: true, updatedOn: TODAY, updatedBy: by,
});

/**
 * The ports, charterers and others that give Green Award ships and vessels an incentive, with the text of each incentive. The list
 * is kept here, in the system; the "On the website" ones can be exported for the website. Those marked "Gets the
 * amendment list" are the ones Business Support sends the monthly certificate changes to (Certificates > Monthly amendments).
 */
export function IncentivesPage({ scheme }: { scheme: SchemeKey }) {
  const { user, toast, remote } = useWorkspace(scheme);
  const { ops, save } = useOps();
  /* The same people who record the monthly amendment list as sent: certificate issuers, Business Support and Finance. */
  const edit = can(user, 'certificates.issue') || can(user, 'invoices.manage');
  const [show, setShow] = useState<Show>('active');
  const [q, setQ] = useState('');
  const [form, setForm] = useState<IncentiveProvider | null>(null);
  /** The provider whose details are open. Editing starts there, and comes back to it. */
  const [openId, setOpenId] = useState<string | null>(null);

  const mine = useMemo(() => incentiveProviders(ops, remote).filter((p) => p.schemes.includes(scheme)), [ops, remote, scheme]);
  const open = mine.find((p) => p.id === openId);
  const count = (s: Show) => mine.filter((p) => pass(p, s)).length;
  const rows = mine
    .filter((p) => pass(p, show))
    .filter((p) => !q || `${p.name} ${p.address ?? ''} ${p.country ?? ''} ${p.incentive} ${p.kind}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => a.name.localeCompare(b.name));

  const f = <K extends keyof IncentiveProvider>(k: K, v: IncentiveProvider[K]) => setForm((x) => (x ? { ...x, [k]: v } : x));
  const submit = () => {
    if (!form) return;
    if (!form.name.trim() || !form.incentive.trim()) { toast('Give the name and the incentive text.', 'error'); return; }
    if (!form.schemes.length) { toast('Choose at least one workspace.', 'error'); return; }
    const rec = { ...form, name: form.name.trim(), address: form.address?.trim() || undefined, id: form.id || `ip-${Date.now().toString(36)}`, updatedOn: TODAY, updatedBy: user.name };
    save((o) => ({ ...o, incentiveProviders: [...o.incentiveProviders.filter((p) => p.id !== rec.id), rec] }));
    toast(form.id ? `${rec.name} updated.` : `${rec.name} added.`);
    setForm(null);
  };
  const exportCsv = () => downloadCsv(`incentive-providers-${scheme}-${TODAY}`, [
    ['Name', 'Kind', 'Address', 'Country', 'Incentive', 'Levels', 'Website', 'Contact', 'Email', 'On the website', 'Gets the amendment list', 'Active', 'Valid until', 'Note', 'Updated', 'By'],
    ...rows.map((p) => [p.name, p.kind, p.address ?? '', p.country ?? '', p.incentive, p.levels ?? '', p.website ?? '', p.contact ?? '', p.email ?? '', p.onWebsite ? 'yes' : 'no', p.amendments ? 'yes' : 'no', p.active ? 'yes' : 'no', p.validUntil ?? '', p.note ?? '', p.updatedOn, p.updatedBy]),
  ]);

  const sort = useSort<IncentiveProvider>();
  const shows: [Show, string][] = [['all', 'All'], ['active', 'Active'], ['website', 'On the website'], ['amendments', 'Get the amendment list'], ['inactive', 'No longer active']];

  return (
    <>
      <PageHead icon="award" title="Incentive providers" sub="Ports, charterers and others that give Green Award ships and vessels an incentive, and the text of each incentive. Export the ones marked for the website. Providers marked “Gets the amendment list” are the ones the monthly certificate changes go to (Certificates, Monthly amendments).">
        <button className="btn" onClick={exportCsv} disabled={!rows.length}><Icon n="download" s={16} />Export to Excel (CSV)</button>
        {edit ? <button className="btn primary" onClick={() => setForm(blank(scheme, user.name))}><Icon n="plus" s={16} />Add provider</button> : null}
      </PageHead>
      <ListToolbar count={`${rows.length} ${rows.length === 1 ? 'provider' : 'providers'}`} onClear={show !== 'active' || q ? () => { setShow('active'); setQ(''); } : undefined}>
        <SearchField value={q} onChange={setQ} placeholder="Search name, country or incentive" label="Search incentive providers" />
        <Segments label="Show" value={show} onChange={setShow} options={shows.map(([k, l]) => ({ id: k, label: l, count: count(k) }))} />
      </ListToolbar>
      {!mine.length ? (
        <EmptyState brand title="No incentive providers yet" text={edit ? 'Add the first one.' : undefined}>
          {edit ? <button className="btn primary" onClick={() => setForm(blank(scheme, user.name))}>Add provider</button> : null}
        </EmptyState>
      ) : <div className="tablewrap rl">
        <table>
          <thead><tr>{sort.th('Provider', (p) => p.name)}{sort.th('Kind', (p) => p.kind)}{sort.th('Country', (p) => p.country)}{sort.th('Incentive', (p) => p.incentive)}<th><span className="sr-only">Details</span></th></tr></thead>
          <tbody>
            {sort.rows(rows).map((p) => (
              <tr key={p.id} className="ux-click" onClick={() => setOpenId(p.id)}>
                <td data-label="Provider"><button type="button" className="ux-rowlink inc-name" onClick={(e) => { e.stopPropagation(); setOpenId(p.id); }}>{p.name}</button>{!p.active ? <div><span className="pill status neutral">No longer active</span></div> : null}</td>
                <td data-label="Kind" className="small">{p.kind}</td>
                <td data-label="Country" className="small">{p.country || '–'}</td>
                <td data-label="Incentive" className="small"><span className="inc-text">{p.incentive}</span></td>
                <td data-label="" className="actions" onClick={(e) => e.stopPropagation()}><button type="button" className="btn sm inc-eye" aria-label={`Details of ${p.name}`} title={`Details of ${p.name}`} onClick={() => setOpenId(p.id)}><Icon n="eye" s={18} /></button></td>
              </tr>
            ))}
            {!rows.length ? <tr><td data-label="" colSpan={5} className="empty">No providers match.</td></tr> : null}
          </tbody>
        </table>
      </div>}

      {open && !form ? (
        <Drawer label={`Details of ${open.name}`} style={{ width: 'min(620px, 100vw)' }} onClose={() => setOpenId(null)}>
          <div className="drawer-head stay"><h2>{open.name}</h2><div style={{ display: 'flex', gap: 8 }}>{edit ? <button type="button" className="btn sm" aria-label={`Edit ${open.name}`} onClick={() => setForm(open)}>Edit</button> : null}<button type="button" className="btn sm" aria-label="Close panel" onClick={() => setOpenId(null)}>Close</button></div></div>
          <section className="co-sec"><h3>Incentive</h3>
            <div className="card inc-full">{open.incentive}</div>
          </section>
          <section className="co-sec"><h3>Details</h3>
            <dl className="card co-dl">{([
              ['Kind', open.kind], ['Status', open.active ? 'Active' : 'No longer active'],
              ['Applies to', open.levels], ['Valid until', open.validUntil ? fmtDate(open.validUntil) : undefined],
              ['Country', open.country], ['Address', open.address],
              ['Website', open.website ? <a key="w" href={open.website.startsWith('http') ? open.website : `https://${open.website}`} target="_blank" rel="noreferrer">{open.website}</a> : undefined], ['Contact person', open.contact],
              ['Workspaces', open.schemes.length > 1 ? 'Seagoing and Inland' : open.schemes[0] === 'sea' ? 'Seagoing' : 'Inland'], ['Updated', `${fmtDate(open.updatedOn)} · ${open.updatedBy}`],
            ] as [string, ReactNode][]).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v || '–'}</dd></div>)}</dl>
          </section>
          <section className="co-sec"><h3>Website and amendments</h3>
            <dl className="card co-dl">
              <div><dt>Green Award website</dt><dd><span className={`pill status ${open.onWebsite ? 'good' : 'neutral'}`}>{open.onWebsite ? 'On the website' : 'Not on the website'}</span></dd></div>
              <div><dt>Monthly amendments</dt><dd><span className={`pill status ${open.amendments ? 'brand' : 'neutral'}`}>{open.amendments ? 'Gets the amendment list' : 'No amendment list'}</span>{open.email ? <div className="small muted">{open.email}</div> : null}</dd></div>
            </dl>
          </section>
          {open.note ? <section className="co-sec"><h3>Internal note</h3><div className="card inc-full">{open.note}</div></section> : null}
        </Drawer>
      ) : null}

      {form ? (
        <Drawer label={form.id ? `Edit ${form.name}` : 'Add incentive provider'} style={{ width: 'min(620px, 100vw)' }} onClose={() => setForm(null)}>
          <div className="drawer-head stay"><h2>{form.id ? form.name : 'Add incentive provider'}</h2><button type="button" className="btn sm" aria-label="Close panel" onClick={() => setForm(null)}>Close</button></div>
          <div className="field"><label htmlFor="ip-name">Name<Req /></label><input className="input" id="ip-name" aria-required="true" value={form.name} onChange={(e) => f('name', e.target.value)} /></div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div className="field"><label htmlFor="ip-kind">Kind</label><select className="input" id="ip-kind" value={form.kind} onChange={(e) => f('kind', e.target.value as IncentiveProvider['kind'])}>{KINDS.map((k) => <option key={k}>{k}</option>)}</select></div>
            <div className="field"><label htmlFor="ip-country">Country</label><input className="input" id="ip-country" value={form.country ?? ''} onChange={(e) => f('country', e.target.value)} /></div>
          </div>
          <div className="field"><label htmlFor="ip-address">Address</label><textarea className="input" id="ip-address" rows={3} value={form.address ?? ''} onChange={(e) => f('address', e.target.value)} placeholder={'Street and number\nPostal code and city'} /></div>
          <div className="field"><label htmlFor="ip-text">Incentive (text for the website)<Req /></label><textarea className="input" id="ip-text" aria-required="true" rows={4} value={form.incentive} onChange={(e) => f('incentive', e.target.value)} placeholder="e.g. 6% reduction on port dues for Green Award certified ships and vessels" /></div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div className="field"><label htmlFor="ip-levels">Applies to</label><input className="input" id="ip-levels" value={form.levels ?? ''} onChange={(e) => f('levels', e.target.value)} placeholder="e.g. All certified, or Gold only" /></div>
            <div className="field"><label htmlFor="ip-until">Valid until (optional)</label><input className="input" type="date" id="ip-until" value={form.validUntil ?? ''} onChange={(e) => f('validUntil', e.target.value || undefined)} /></div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div className="field"><label htmlFor="ip-web">Website</label><input className="input" id="ip-web" value={form.website ?? ''} onChange={(e) => f('website', e.target.value)} /></div>
            <div className="field"><label htmlFor="ip-contact">Contact person</label><input className="input" id="ip-contact" value={form.contact ?? ''} onChange={(e) => f('contact', e.target.value)} /></div>
          </div>
          <div className="field"><label htmlFor="ip-email">Email for the amendment list</label><input className="input" type="email" id="ip-email" value={form.email ?? ''} onChange={(e) => f('email', e.target.value)} /></div>
          <fieldset className="field" style={{ border: 0, padding: 0 }}>
            <legend className="small">Workspaces<Req /></legend>
            {(['sea', 'inland'] as const).map((s) => (
              <label key={s} style={{ marginRight: 16 }}><input type="checkbox" checked={form.schemes.includes(s)} onChange={(e) => f('schemes', e.target.checked ? [...form.schemes, s] : form.schemes.filter((x) => x !== s))} /> {s === 'sea' ? 'Seagoing' : 'Inland'}</label>
            ))}
          </fieldset>
          <div style={{ display: 'grid', gap: 6, margin: '8px 0' }}>
            <label><input type="checkbox" checked={form.onWebsite} onChange={(e) => f('onWebsite', e.target.checked)} /> Show on the website</label>
            <label><input type="checkbox" checked={form.amendments} onChange={(e) => f('amendments', e.target.checked)} /> Gets the monthly amendment list</label>
            <label><input type="checkbox" checked={form.active} onChange={(e) => f('active', e.target.checked)} /> Active (still gives the incentive)</label>
          </div>
          <div className="field"><label htmlFor="ip-note">Internal note</label><textarea className="input" id="ip-note" rows={2} value={form.note ?? ''} onChange={(e) => f('note', e.target.value)} /></div>
          <div className="chips"><button className="btn primary" onClick={submit}>{form.id ? 'Save' : 'Add provider'}</button><button className="btn cancel" onClick={() => setForm(null)}>Cancel</button></div>
        </Drawer>
      ) : null}
    </>
  );
}

function pass(p: IncentiveProvider, s: Show) {
  if (s === 'all') return true;
  if (s === 'inactive') return !p.active;
  if (!p.active) return false;
  return s === 'active' || (s === 'website' ? p.onWebsite : p.amendments);
}
