'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import type { SchemeKey } from '@gaf/checklist-schema';
import { scoreAudit } from '@gaf/scoring-engine';
import { PageHead } from '@/components/PageHead';
import { Modal } from '@/components/Modal';
import { useWorkspace } from '@/lib/platform';
import { routes } from '@/lib/routes';
import { can } from '@/lib/access';
import { typeName } from '@/lib/schemes';
import { currentCerts } from '@/lib/operations';
import { useOps } from '@/lib/ops-store';
import { fmtDate } from '@/lib/format';
import { isActive, addVesselContact, createCompany, createVessel, getVessel, removeVesselContact, updateVessel, updateVesselContact, type ContactInfo, type ContactInput, type RegisterVessel } from '@/lib/api-data';
import { useLocalRegister } from '@/lib/register-local';
import { VesselContacts } from './VesselContacts';
import { Pager } from './Pager';
import { StatusBadge } from './CompanyForms';

interface ShipDraft { id?: string; name: string; ref: string; type: string; companyId: string; newCompany: string; flag: string; built: string; homePort: string }

const FILTERS = [['active', 'Active'], ['withdrawn', 'Withdrawn'], ['all', 'All']] as const;
type Filter = (typeof FILTERS)[number][0];

export function ShipsPage({ scheme }: { scheme: SchemeKey }) {
  const { S, sd, ix, user, remote, companies, setRegister, toast } = useWorkspace(scheme);
  const plan = can(user, 'audits.plan');
  const { ops } = useOps();
  const certOf = useMemo(() => currentCerts(S, ops, sd), [S, ops, sd]);
  /* Ships are saved in the API, so adding and changing them is offered only when the console is connected to it.
     Ship contacts also work in the preview, where they are kept in this browser. Companies have their own page. */
  const manage = can(user, 'register.manage');
  const manageShips = remote && manage;
  const local = useLocalRegister(scheme, S.vessels);
  const companyList = remote ? companies : local.companies;
  /** Contacts typed while registering a new ship; they are saved right after the ship. */
  const [draftContacts, setDraftContacts] = useState<ContactInfo[]>([]);
  const [ship, setShip] = useState<ShipDraft | null>(null);
  const [busy, setBusy] = useState(false);
  /* A search result in the top bar opens this page with the ship already found. */
  const find = useSearchParams().get('q') ?? '';
  const [q, setQ] = useState(find);
  const [size, setSize] = useState(20);
  const [page, setPage] = useState(0);
  const [found, setFound] = useState(find);
  if (found !== find) { setFound(find); setQ(find); setPage(0); }
  /* Ships that left the programme stay on record, but are listed only when asked for. */
  const [filter, setFilter] = useState<Filter>('active');

  const blank = (): ShipDraft => ({ name: '', ref: '', type: S.shipTypes[0]?.id ?? '', companyId: companies[0]?.id ?? '', newCompany: '', flag: '', built: '', homePort: '' });
  const fail = (e: unknown) => toast(e instanceof Error ? e.message : 'The change was not saved. Check the connection and try again.', 'error');

  const saveShip = async () => {
    if (!ship) return;
    setBusy(true);
    try {
      let companyId = ship.companyId;
      if (companyId === 'new') {
        const c = await createCompany(scheme, { name: ship.newCompany.trim() });
        setRegister((r) => ({ ...r, companies: [...r.companies, c] }));
        companyId = c.id;
      }
      const body = { name: ship.name.trim(), type: ship.type, companyId, flag: ship.flag.trim() || undefined, built: ship.built ? Number(ship.built) : undefined, homePort: ship.homePort.trim() || undefined };
      let v = ship.id ? await updateVessel(ship.id, body) : await createVessel(scheme, { ...body, ref: ship.ref.trim() });
      if (!ship.id && draftContacts.length) {
        for (const c of draftContacts) await addVesselContact(v.id, { name: c.name, role: c.role ?? undefined, email: c.email, phone: c.phone ?? undefined, main: c.main });
        v = await getVessel(v.id);
      }
      setRegister((r) => ({
        vessels: ship.id ? r.vessels.map((x) => (x.id === v.id ? v : x)) : [...r.vessels, v],
        companies: r.companies.map((c) => (c.id === companyId && !ship.id ? { ...c, vessels: c.vessels + 1 } : c)),
      }));
      toast(ship.id ? `${v.name} updated.` : `${v.name} registered.`);
      setShip(null);
      setDraftContacts([]);
    } catch (e) { fail(e); } finally { setBusy(false); }
  };

  const contactsOf = (v: RegisterVessel): ContactInfo[] => (remote ? v.contacts ?? [] : local.shipContacts(v));
  const mainOf = (companyName: string) => { const c = companyList.find((x) => x.name === companyName); return c?.contacts?.find((x) => x.main) ?? c?.contacts?.[0]; };

  /** Saves a change to a ship's contacts, then reloads that ship so the main-contact mark is what the API holds. */
  const changeContacts = async (v: RegisterVessel, run: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await run();
      const fresh = await getVessel(v.id);
      setRegister((r) => ({ ...r, vessels: r.vessels.map((x) => (x.id === fresh.id ? fresh : x)) }));
      toast(done);
    } catch (e) { fail(e); } finally { setBusy(false); }
  };
  const contactActions = (v: RegisterVessel) => remote
    ? {
        onAdd: (c: ContactInput) => void changeContacts(v, () => addVesselContact(v.id, c), 'Contact added.'),
        onUpdate: (id: string, c: Partial<ContactInput>) => void changeContacts(v, () => updateVesselContact(id, c), 'Contact updated.'),
        onRemove: (id: string) => void changeContacts(v, () => removeVesselContact(id), 'Contact removed.'),
      }
    : {
        onAdd: (c: ContactInput) => { local.addShipContact(v, c); toast('Contact added.'); },
        onUpdate: (id: string, c: Partial<ContactInput>) => { local.updateShipContact(v, id, c); toast('Contact updated.'); },
        onRemove: (id: string) => { local.removeShipContact(v, id); toast('Contact removed.'); },
      };

  /** Contacts of a ship that is not saved yet: kept in the form until the ship is registered. */
  const draftActions = {
    onAdd: (c: ContactInput) => setDraftContacts((l) => {
      const main = c.main ?? l.length === 0;
      return [...(main ? l.map((x) => ({ ...x, main: false })) : l), { id: `draft-${l.length}-${Date.now()}`, name: c.name, role: c.role ?? null, email: c.email.toLowerCase(), phone: c.phone ?? null, main }];
    }),
    onUpdate: (id: string, c: Partial<ContactInput>) => setDraftContacts((l) => l.map((x) => (x.id === id ? { ...x, ...c, role: c.role ?? x.role, phone: c.phone ?? x.phone, main: c.main ?? x.main } : c.main ? { ...x, main: false } : x))),
    onRemove: (id: string) => setDraftContacts((l) => { const n = l.filter((x) => x.id !== id); if (n.length && !n.some((x) => x.main)) n[0] = { ...n[0], main: true }; return n; }),
  };
  const editing = ship?.id ? (S.vessels.find((x) => x.id === ship.id) as RegisterVessel | undefined) : undefined;

  const f = (k: keyof ShipDraft, v: string) => setShip((s) => (s ? { ...s, [k]: v } : s));
  const matches = S.vessels.filter((v) => (filter === 'all' || isActive(v) === (filter === 'active')) && (!q || `${v.name} ${v.ref} ${v.company} ${v.owner ?? ''}`.toLowerCase().includes(q.toLowerCase())));
  const at = Math.min(page, Math.max(0, Math.ceil(matches.length / size) - 1));
  const shown = matches.slice(at * size, at * size + size);
  const withdrawn = S.vessels.some((v) => !isActive(v));
  const canSave = !!ship && ship.name.trim().length >= 2 && !!ship.type && (ship.id || ship.ref.trim().length >= 3) && (ship.companyId !== 'new' ? !!ship.companyId : ship.newCompany.trim().length >= 2);

  return (
    <>
      <PageHead icon="ship" title={S.units} sub={`The ${S.name.toLowerCase()} ${S.unit.toLowerCase()} register. The ${S.unit.toLowerCase()} type recorded here decides which checklist is used.`}
        admin={manageShips ? <button className="btn primary" onClick={() => { setDraftContacts([]); setShip(blank()); }}>Register {S.unit.toLowerCase()}</button> : null} />

      {ship ? (
        <Modal title={ship.id ? `Edit ${ship.name || S.unit.toLowerCase()}` : `Register a ${S.unit.toLowerCase()}`} onClose={() => { setShip(null); setDraftContacts([]); }}>
          {!remote && ship.id ? <p className="muted small" style={{ margin: 0 }}>{S.unit} details cannot be changed in the preview. Contacts below are saved in this browser.</p> : null}
          <fieldset disabled={!remote} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
          <div className="grid2">
            <div className="field"><label htmlFor="sh-name">Name (required)</label><input className="input" id="sh-name" required value={ship.name} onChange={(e) => f('name', e.target.value)} /></div>
            <div className="field"><label htmlFor="sh-ref">{S.idLabel}{ship.id ? '' : ' (required)'}</label><input className="input mono" id="sh-ref" required value={ship.ref} disabled={!!ship.id} onChange={(e) => f('ref', e.target.value)} />
              <span className="hint">{ship.id ? 'The number cannot be changed.' : scheme === 'sea' ? '7 digits.' : '8 digits (a terminal uses its reference).'}</span></div>
            <div className="field"><label htmlFor="sh-type">Type (required)</label>
              <select className="input" id="sh-type" value={ship.type} onChange={(e) => f('type', e.target.value)}>{S.shipTypes.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
              {ship.id ? <span className="hint">Changing the type changes which checklist new {S.audits.toLowerCase()} use. {S.audits} already planned keep theirs.</span> : null}</div>
            <div className="field"><label htmlFor="sh-co">Company (required)</label>
              <select className="input" id="sh-co" value={ship.companyId} onChange={(e) => f('companyId', e.target.value)}>
                {companyList.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}<option value="new">New company…</option>
              </select>
              {ship.companyId === 'new' ? <input className="input" aria-label="New company name" placeholder="Company name" style={{ marginTop: 6 }} value={ship.newCompany} onChange={(e) => f('newCompany', e.target.value)} /> : null}</div>
            <div className="field"><label htmlFor="sh-flag">Flag</label><input className="input" id="sh-flag" value={ship.flag} onChange={(e) => f('flag', e.target.value)} /></div>
            <div className="field"><label htmlFor="sh-built">Year built</label><input className="input" id="sh-built" inputMode="numeric" value={ship.built} onChange={(e) => f('built', e.target.value.replace(/\D/g, '').slice(0, 4))} /></div>
            {scheme === 'inland' ? <div className="field"><label htmlFor="sh-port">Home port</label><input className="input" id="sh-port" value={ship.homePort} onChange={(e) => f('homePort', e.target.value)} /></div> : null}
          </div>
          </fieldset>
          <VesselContacts embedded unit={S.unit} title={ship.name || S.unit.toLowerCase()} canEdit={manage} busy={busy}
            contacts={editing ? contactsOf(editing) : draftContacts}
            fallback={mainOf(companyList.find((c) => c.id === ship.companyId)?.name ?? editing?.company ?? '')}
            {...(editing ? contactActions(editing) : draftActions)} />
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn" onClick={() => { setShip(null); setDraftContacts([]); }}>{remote ? 'Cancel' : 'Close'}</button>
            {remote ? <button className="btn primary" disabled={!canSave || busy} onClick={() => void saveShip()}>{ship.id ? 'Save changes' : `Register ${S.unit.toLowerCase()}`}</button> : null}
            {remote && !canSave ? <span className="hint" style={{ alignSelf: 'center' }}>Enter the name, number, type and company to save.</span> : null}
          </div>
        </Modal>
      ) : null}

      <div className="toolbar">{withdrawn ? <div className="seg" role="group" aria-label="Status">{FILTERS.map(([id, label]) => <button key={id} className={filter === id ? 'on' : ''} onClick={() => { setFilter(id); setPage(0); }}>{label}</button>)}</div> : null}<input className="input" id="shq" aria-label={`Search ${S.units.toLowerCase()}`} placeholder={`Search ${S.units.toLowerCase()}, ${S.idLabel}, company`} value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} /></div>
      <div className="tablewrap">
        <table>
          <thead><tr><th>{S.unit}</th><th>Type</th><th>{S.idLabel}</th><th>Company</th><th>Contact</th><th>Flag</th><th>Number of {S.audits.toLowerCase()}</th><th>Last {S.audit.toLowerCase()} result</th><th>Certificate issued</th><th><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>
            {shown.map((v) => {
              const audits = sd.audits.filter((a) => a.vesselId === v.id);
              const last = audits.find((a) => a.status === 'Approved' || a.status === 'Submitted');
              const cl = last ? sd.checklists.find((c) => c.id === last.checklistId) : undefined;
              const r = last && cl ? scoreAudit(scheme, ix, cl, last, v) : null;
              const rv = v as RegisterVessel;
              return (
                <tr key={v.id}>
                  <td style={{ fontWeight: 600 }}>{v.name}{isActive(v) ? null : <> <StatusBadge state="withdrawn" /></>}</td>
                  <td>{typeName(S, v.type)}</td>
                  <td className="mono small">{v.ref}</td>
                  <td>{(() => { const co = companyList.find((x) => (rv.companyId ? x.id === rv.companyId : x.name === v.company)); return co ? <Link href={routes.companies(scheme, co.id)} title={`Open ${co.name} in Companies`}>{v.company}</Link> : v.company; })()}</td>
                  <td>{(() => { const own = contactsOf(rv).find((x) => x.main) ?? contactsOf(rv)[0]; const via = own ?? mainOf(v.company); return via ? <>{via.name}{own ? null : <span className="muted small"> · company</span>}</> : <span className="muted">–</span>; })()}</td>
                  <td>{v.flag}</td>
                  <td className="num">{audits.length}</td>
                  <td>{r ? <span className={`pill ${r.tone}`}>{r.result}</span> : <span className="muted">–</span>}</td>
                  <td className="num small">{certOf.get(v.id) ? <>{fmtDate(certOf.get(v.id)!.issued)}<div className="muted">until {fmtDate(certOf.get(v.id)!.extendedTo ?? certOf.get(v.id)!.expires)}</div></> : <span className="muted">–</span>}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    {manage ? <button className="btn sm" aria-label={`Edit ${v.name}`} onClick={() => { setShip({ id: v.id, name: v.name, ref: v.ref, type: v.type, companyId: rv.companyId ?? companyList.find((x) => x.name === v.company)?.id ?? '', newCompany: '', flag: v.flag, built: rv.built ? String(rv.built) : '', homePort: rv.homePort ?? '' }); }}>Edit</button> : null}{' '}
                    {plan && isActive(v) ? <Link className="btn sm" aria-label={`Plan ${S.audit.toLowerCase()} for ${v.name}`} href={routes.newAudit(scheme, v.id)}>Plan {S.audit.toLowerCase()}</Link> : null}
                  </td>
                </tr>
              );
            })}
            {!shown.length ? <tr><td colSpan={10} className="empty">{S.vessels.length ? `No ${S.units.toLowerCase()} match your search.` : `No ${S.units.toLowerCase()} registered yet.`}</td></tr> : null}
          </tbody>
        </table>
      </div>
      <Pager total={matches.length} size={size} page={at} onSize={(n) => { setSize(n); setPage(0); }} onPage={setPage} label={`${S.units} per page`} />
    </>
  );
}
