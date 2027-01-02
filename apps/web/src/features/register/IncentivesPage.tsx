'use client';

import Link from 'next/link';
import { Req } from '@/components/Req';
import { Fragment, useMemo, useState, type ReactNode } from 'react';
import { INCENTIVE_KINDS, INCENTIVE_SHIP_TYPES, type IncentiveKind, type IncentiveProvider, type SchemeKey } from '@gaf/checklist-schema';
import { useSort } from '@/components/useSort';
import { Drawer } from '@/components/Drawer';
import { EmptyState } from '@/components/EmptyState';
import { Icon } from '@/components/Icon';
import { InfoTip } from '@/components/InfoTip';
import { ListToolbar, SearchField, Segments } from '@/components/ListToolbar';
import { PageHead } from '@/components/PageHead';
import { RowMenu } from '@/components/RowMenu';
import { MoreRows, useMoreRows } from './Pager';
import { can } from '@/lib/access';
import { fmtDate, TODAY } from '@/lib/format';
import { addIncentive, saveIncentive } from '@/lib/api-data';
import { incentiveProviders } from '@/lib/incentive-sample';
import { useOps } from '@/lib/ops-store';
import { useWorkspace } from '@/lib/platform';
import { routes } from '@/lib/routes';
import { downloadCsv } from '@/lib/vessel-report';

type Show = 'active' | 'amendments' | 'inactive' | 'all';
/* `note` is the internal note: kept with the provider, not shown for now. */
type Text = 'address' | 'country' | 'phone' | 'website' | 'contact' | 'info' | 'email' | 'note';
const TEXTS: Text[] = ['address', 'country', 'phone', 'website', 'contact', 'info', 'email', 'note'];

const blank = (scheme: SchemeKey, by: string): IncentiveProvider => ({
  id: '', scheme, name: '', kind: 'Port', incentive: '', shipTypes: scheme === 'sea' ? INCENTIVE_SHIP_TYPES.slice(0, 8) : [], amendments: true, active: true, updatedOn: TODAY, updatedBy: by, version: 1,
});

/**
 * The ports and service providers that give certified ships an incentive, with the text of each incentive: the fields of Green Award's
 * list on greenaward.org. Signed in, the list is in the database; in the role preview it is sample data. Those with `amendments` on
 * are the ones Business Support emails the monthly certificate changes to (Certificates > Monthly list).
 */
export function IncentivesPage({ scheme }: { scheme: SchemeKey }) {
  const { S, user, toast, remote, setIncentive } = useWorkspace(scheme);
  const { ops, save } = useOps();
  /** Saved in the database; otherwise in this browser (the role preview, or an API that has no list yet). */
  const inApi = remote && !S.missing?.incentives;
  /* The same people who record the monthly amendment list as sent: certificate issuers, Business Support and Finance. */
  const edit = (can(user, 'certificates.issue') || can(user, 'invoices.manage')) && (!inApi || !!S.incentives);
  const seesList = can(user, 'certificates.view');
  const [show, setShow] = useState<Show>('active');
  const [kind, setKind] = useState<IncentiveKind | 'all'>('all');
  const [q, setQ] = useState('');
  const [form, setForm] = useState<IncentiveProvider | null>(null);
  const [busy, setBusy] = useState(false);
  /** The provider whose details are open. Editing starts there, and comes back to it. */
  const [openId, setOpenId] = useState<string | null>(null);
  const { shown, more, reset } = useMoreRows();

  const mine = useMemo(() => incentiveProviders(S, ops, scheme, remote), [S, ops, scheme, remote]);
  const open = mine.find((p) => p.id === openId);
  const count = (s: Show) => mine.filter((p) => pass(p, s)).length;
  const inView = mine.filter((p) => pass(p, show));
  const rows = inView
    .filter((p) => kind === 'all' || p.kind === kind)
    .filter((p) => !q || `${p.name} ${p.address ?? ''} ${p.country ?? ''} ${p.incentive} ${p.kind} ${p.shipTypes.join(' ')}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => a.name.localeCompare(b.name));

  const f = <K extends keyof IncentiveProvider>(k: K, v: IncentiveProvider[K]) => setForm((x) => (x ? { ...x, [k]: v } : x));
  const submit = async () => {
    if (!form) return;
    if (!form.name.trim() || !form.incentive.trim()) { toast('Give the name and the incentive text.', 'error'); return; }
    const texts = Object.fromEntries(TEXTS.map((k) => [k, form[k]?.trim() || undefined])) as Partial<Record<Text, string>>;
    const body = { name: form.name.trim(), kind: form.kind, incentive: form.incentive.trim(), shipTypes: form.shipTypes, amendments: form.amendments, active: form.active, ...texts };
    if (inApi) {
      setBusy(true);
      try { setIncentive(form.id ? await saveIncentive(form.id, form.version, body) : await addIncentive(scheme, body)); } catch (e) { toast(e instanceof Error ? e.message : 'It was not saved. Try again.', 'error'); return; } finally { setBusy(false); }
    } else {
      if (mine.some((p) => p.id !== form.id && p.name === body.name)) { toast(`${body.name} is already on the list.`, 'error'); return; }
      const rec: IncentiveProvider = { ...form, ...body, id: form.id || `ip-${Date.now().toString(36)}`, updatedOn: TODAY, updatedBy: user.name, version: form.id ? form.version + 1 : 1 };
      save((o) => ({ ...o, incentiveProviders: [...o.incentiveProviders.filter((p) => p.id !== rec.id), rec] }));
    }
    toast(form.id ? `${body.name} updated.` : `${body.name} added.`);
    setForm(null);
  };
  const exportCsv = () => downloadCsv(`incentive-providers-${scheme}-${TODAY}`, [
    ['Name', 'Kind', 'Incentive', ...(scheme === 'sea' ? ['Ship types'] : []), 'Address', 'Country', 'Phone', 'Website', 'Contact', 'More information', 'Email for the monthly list', 'Gets the monthly list', 'Active', 'Updated', 'By'],
    ...rows.map((p) => [p.name, p.kind, p.incentive, ...(scheme === 'sea' ? [p.shipTypes.join(', ')] : []), p.address ?? '', p.country ?? '', p.phone ?? '', p.website ?? '', p.contact ?? '', p.info ?? '', p.email ?? '', p.amendments ? 'yes' : 'no', p.active ? 'yes' : 'no', p.updatedOn, p.updatedBy]),
  ]);

  const sort = useSort<IncentiveProvider>();
  const shows: [Show, string][] = [['all', 'All'], ['active', 'Active'], ['amendments', 'Get the monthly list'], ['inactive', 'No longer active']];

  return (
    <>
      <PageHead icon="award" title="Incentive providers" sub="Ports and service providers that give Green Award certified ships and vessels an incentive, and the text of each incentive. Some also get the monthly list by email (Certificates, Monthly list).">
        <button className="btn" onClick={exportCsv} disabled={!rows.length}><Icon n="download" s={16} />Export to Excel (CSV)</button>
        {seesList ? <Link className="btn" href={routes.monthlyList(scheme)}><Icon n="mail" s={16} />View the monthly list</Link> : null}
        {edit ? <button className="btn primary" onClick={() => setForm(blank(scheme, user.name))}><Icon n="plus" s={16} />Add provider</button> : null}
      </PageHead>
      <ListToolbar count={`${rows.length} ${rows.length === 1 ? 'provider' : 'providers'}`} onClear={show !== 'active' || kind !== 'all' || q ? () => { setShow('active'); setKind('all'); setQ(''); reset(); } : undefined}>
        <SearchField value={q} onChange={setQ} placeholder="Search name, country or incentive" label="Search incentive providers" />
        <Segments label="Show" value={show} onChange={setShow} options={shows.map(([k, l]) => ({ id: k, label: l, count: count(k) }))} />
        <Segments label="Kind" value={kind} onChange={setKind} options={[{ id: 'all', label: 'All', count: inView.length }, ...INCENTIVE_KINDS.map((k) => ({ id: k, label: k, count: inView.filter((p) => p.kind === k).length }))]} />
      </ListToolbar>
      {!mine.length ? (
        <EmptyState brand title={inApi && !S.incentives ? 'The incentive providers could not be loaded' : 'No incentive providers yet'} text={edit ? 'Add the first one.' : undefined}>
          {edit ? <button className="btn primary" onClick={() => setForm(blank(scheme, user.name))}>Add provider</button> : null}
        </EmptyState>
      ) : <><div className="tablewrap rl">
        <table>
          <thead><tr>{sort.th('Provider', (p) => p.name)}{sort.th('Kind', (p) => p.kind)}{sort.th('Country', (p) => p.country)}{sort.th('Incentive', (p) => p.incentive)}<th><span className="sr-only">Details</span></th></tr></thead>
          <tbody>
            {sort.rows(rows).slice(0, shown).map((p) => (
              <tr key={p.id} className="ux-click" onClick={() => setOpenId(p.id)}>
                <td data-label="Provider"><button type="button" className="ux-rowlink inc-name" onClick={(e) => { e.stopPropagation(); setOpenId(p.id); }}>{p.name}</button>{!p.active ? <div><span className="pill status neutral">No longer active</span></div> : null}</td>
                <td data-label="Kind" className="small">{p.kind}</td>
                <td data-label="Country" className="small">{p.country || '–'}</td>
                <td data-label="Incentive" className="small"><span className="inc-text">{p.incentive}</span></td>
                <td data-label="" className="actions" onClick={(e) => e.stopPropagation()}><RowMenu label={`More actions for ${p.name}`} items={[
                  { label: 'Details', onSelect: () => setOpenId(p.id) },
                  edit && { label: 'Edit', onSelect: () => { setOpenId(p.id); setForm(p); } },
                  seesList && p.active && p.amendments && { label: 'View the monthly list', href: routes.monthlyList(scheme) },
                ]} /></td>
              </tr>
            ))}
            {!rows.length ? <tr><td data-label="" colSpan={5} className="empty">No providers match.</td></tr> : null}
          </tbody>
        </table>
      </div><MoreRows total={rows.length} shown={shown} onMore={more} label="providers" /></>}

      {open && !form ? (
        <Drawer label={`Details of ${open.name}`} style={{ width: 'min(620px, 100vw)' }} onClose={() => setOpenId(null)}>
          <div className="drawer-head stay"><h2>{open.name}</h2><div style={{ display: 'flex', gap: 8 }}>{edit ? <button type="button" className="btn sm" aria-label={`Edit ${open.name}`} onClick={() => setForm(open)}>Edit</button> : null}<button type="button" className="btn sm" aria-label="Close panel" onClick={() => setOpenId(null)}>Close</button></div></div>
          <section className="co-sec"><h3>Incentive</h3>
            <div className="card inc-full"><Lines text={open.incentive} />{open.shipTypes.length ? <div className="small muted inc-for">{open.shipTypes.map((x, n) => <Fragment key={x}>{n ? ' · ' : null}<span>{x}</span></Fragment>)}</div> : null}</div>
          </section>
          <section className="co-sec"><h3>Details</h3>
            <dl className="card co-dl">{([
              ['Kind', open.kind], ['Status', open.active ? 'Active' : 'No longer active'],
              ['Country', open.country], ['Address', open.address ? <Lines key="a" text={open.address} /> : undefined],
              ['Phone', open.phone], ['Website', open.website ? <a key="w" href={/^https?:\/\//.test(open.website) ? open.website : `https://${open.website}`} target="_blank" rel="noreferrer">{open.website.replace(/^https?:\/\//, '').replace(/\/$/, '')}</a> : undefined],
              ['Contact person', open.contact], ['Updated', `${fmtDate(open.updatedOn)} · ${open.updatedBy}`],
            ] as [string, ReactNode][]).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v || '–'}</dd></div>)}</dl>
          </section>
          <section className="co-sec"><h3>{scheme === 'sea' ? 'Monthly list of certified ships' : 'Monthly list of certified vessels'} <InfoTip label="About the monthly list">New, renewed, extended, expired and withdrawn certificates, sent once a month.</InfoTip></h3>
            <div className={`card inc-mail${open.amendments ? '' : ' off'}`}>
              <span className="inc-mail-ic"><Icon n="mail" s={20} /></span>
              {open.amendments ? <div><strong>{open.email ? 'Sent every month to' : 'Sent every month'}</strong><div>{open.email ? <a href={`mailto:${open.email}`}>{open.email}</a> : <span className="muted">No email address yet</span>}</div></div> : <div>This provider does not get the list</div>}
              {open.amendments && seesList ? <Link className="btn sm inc-list" href={routes.monthlyList(scheme)}>View the monthly list</Link> : null}
            </div>
          </section>
          {open.info ? <section className="co-sec"><h3>More information</h3><div className="card inc-full"><Lines text={open.info} /></div></section> : null}
        </Drawer>
      ) : null}

      {form ? (
        <Drawer label={form.id ? `Edit ${form.name}` : 'Add incentive provider'} style={{ width: 'min(620px, 100vw)' }} onClose={() => setForm(null)}>
          <div className="drawer-head stay"><h2>{form.id ? form.name : 'Add incentive provider'}</h2><button type="button" className="btn sm" aria-label="Close panel" onClick={() => setForm(null)}>Close</button></div>
          <div className="field"><label htmlFor="ip-name">Name<Req /></label><input className="input" id="ip-name" aria-required="true" value={form.name} onChange={(e) => f('name', e.target.value)} /></div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div className="field"><label htmlFor="ip-kind">Kind</label><select className="input" id="ip-kind" value={form.kind} onChange={(e) => f('kind', e.target.value as IncentiveKind)}>{INCENTIVE_KINDS.map((k) => <option key={k}>{k}</option>)}</select></div>
            <div className="field"><label htmlFor="ip-country">Country</label><input className="input" id="ip-country" value={form.country ?? ''} onChange={(e) => f('country', e.target.value)} /></div>
          </div>
          <div className="field"><label htmlFor="ip-address">Address</label><textarea className="input" id="ip-address" rows={3} value={form.address ?? ''} onChange={(e) => f('address', e.target.value)} placeholder={'Street and number\nPostal code and city'} /></div>
          <div className="field"><label htmlFor="ip-text">Incentive<Req /></label><textarea className="input" id="ip-text" aria-required="true" rows={4} value={form.incentive} onChange={(e) => f('incentive', e.target.value)} placeholder="e.g. 6% reduction on port dues for Green Award certified ships and vessels" /></div>
          {scheme === 'sea' ? <fieldset className="field inc-types"><legend className="small">Ship types</legend>
            {INCENTIVE_SHIP_TYPES.map((x) => <label key={x}><input type="checkbox" checked={form.shipTypes.includes(x)} onChange={(e) => f('shipTypes', INCENTIVE_SHIP_TYPES.filter((y) => (y === x ? e.target.checked : form.shipTypes.includes(y))))} /> {x}</label>)}
          </fieldset> : null}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div className="field"><label htmlFor="ip-phone">Phone</label><input className="input" id="ip-phone" value={form.phone ?? ''} onChange={(e) => f('phone', e.target.value)} /></div>
            <div className="field"><label htmlFor="ip-web">Website</label><input className="input" id="ip-web" value={form.website ?? ''} onChange={(e) => f('website', e.target.value)} /></div>
          </div>
          <div className="field"><label htmlFor="ip-contact">Contact person</label><input className="input" id="ip-contact" value={form.contact ?? ''} onChange={(e) => f('contact', e.target.value)} /></div>
          <div className="field"><label htmlFor="ip-info">More information</label><textarea className="input" id="ip-info" rows={2} value={form.info ?? ''} onChange={(e) => f('info', e.target.value)} /></div>
          <div className="field"><label htmlFor="ip-email">Email for the monthly list</label><input className="input" type="email" id="ip-email" value={form.email ?? ''} onChange={(e) => f('email', e.target.value)} />
            <label className="inc-check"><input type="checkbox" checked={form.amendments} onChange={(e) => f('amendments', e.target.checked)} /> Send the list every month</label></div>
          <div style={{ display: 'grid', gap: 6, margin: '8px 0' }}>
            <label><input type="checkbox" checked={form.active} onChange={(e) => f('active', e.target.checked)} /> Active (still gives the incentive)</label>
          </div>
          <div className="chips"><button className="btn primary" disabled={busy} onClick={submit}>{form.id ? 'Save' : 'Add provider'}</button><button className="btn cancel" onClick={() => setForm(null)}>Cancel</button></div>
        </Drawer>
      ) : null}
    </>
  );
}

/** Text with line breaks, one element per line, so the breaks also stay when the console is translated. */
function Lines({ text }: { text: string }) {
  return <>{text.split('\n').map((l, n) => <div key={n}>{l}</div>)}</>;
}

function pass(p: IncentiveProvider, s: Show) {
  if (s === 'all') return true;
  if (s === 'inactive') return !p.active;
  if (!p.active) return false;
  return s === 'active' || p.amendments;
}
