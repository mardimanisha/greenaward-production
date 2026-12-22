'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ShipDocuments } from './ShipDocuments';
import { useMemo, useState } from 'react';
import type { SchemeKey } from '@gaf/checklist-schema';
import { scoreAudit } from '@gaf/scoring-engine';
import { PageHead } from '@/components/PageHead';
import { Modal } from '@/components/Modal';
import { useWorkspace } from '@/lib/platform';
import { routes } from '@/lib/routes';
import { can } from '@/lib/access';
import { typeName } from '@/lib/schemes';
import { certification } from '@/lib/certified';
import { addContact, changeContact, removeContact } from '@/lib/contacts';
import { useOps } from '@/lib/ops-store';
import { isActive, addVesselContact, createCompany, createVessel, getVessel, registerTools, removeVesselContact, updateVessel, updateVesselContact, type ContactInfo, type ContactInput, type RegisterVessel, type VesselInput } from '@/lib/api-data';
import { useLocalRegister } from '@/lib/register-local';
import { SHIP_GROUPS } from '@/lib/ship-details';
import { wasteOnlyShips } from '@/lib/ship-waste';
import { SAMPLE_WASTE } from '@/lib/ship-waste-sample';
import { fmtDate, realToday } from '@/lib/format';
import { VesselContacts } from './VesselContacts';
import { MoreRows } from './Pager';
import { CertifiedBadge, StatusBadge } from './CompanyForms';
import { EMAIL, EmailList, emailsIn } from './Fields';

interface ShipDraft { id?: string; name: string; ref: string; type: string; companyId: string; newCompany: string; flag: string; built: string; homePort: string; owner: string; active: boolean; invoiceEmails: string[] }

const FILTERS = [['active', 'Active'], ['inactive', 'Inactive'], ['all', 'All']] as const;
type Filter = (typeof FILTERS)[number][0];

export function ShipsPage({ scheme }: { scheme: SchemeKey }) {
  const { S, sd, ix, user, remote, update, companies, setRegister, toast } = useWorkspace(scheme);
  const { ops, save } = useOps();
  /** More ship data (gross tonnage, dimensions …) being edited in the form. */
  const [details, setDetails] = useState<Record<string, string>>({});
  const keepDetails = (id: string) => {
    const clean = Object.fromEntries(Object.entries(details).map(([k, v]) => [k, v.trim()]).filter(([, v]) => v));
    save((o) => ({ ...o, shipDetails: { ...o.shipDetails, [id]: { ...clean, updatedBy: user.name, updatedOn: realToday() } } }));
  };
  const cert = useMemo(() => certification(S, sd, ops), [S, sd, ops]);
  const seesCerts = can(user, 'certificates.view');
  /* Ships only in the Ship Waste module (not Green Award certification) are tagged. */
  const wasteOnly = useMemo(() => wasteOnlyShips(S.vessels, { ...sd, waste: sd.waste ?? (remote ? [] : SAMPLE_WASTE) }, (v) => cert.ship(v).yes), [S.vessels, sd, remote, cert]);
  /* With the API on, ships are saved there; in the preview, changes are kept in this browser. Companies have their own page. */
  const manage = can(user, 'register.manage');
  /** False while the API does not take the newer fields yet: number, owner, status and invoice email of a ship. */
  const tools = !remote || registerTools(companies);
  const local = useLocalRegister(scheme, S.vessels);
  const companyList = remote ? companies : local.companies;
  const companyIdOf = (v: RegisterVessel) => (remote ? v.companyId ?? companyList.find((c) => c.name === v.company)?.id : local.companyIdOf(v));
  const companyOf = (v: RegisterVessel) => { const id = companyIdOf(v); return companyList.find((c) => c.id === id); };
  /** Two companies can share a name; then the ship types say which is which. */
  const companyLabel = (c: (typeof companyList)[number]) => {
    if (companyList.filter((x) => x.name === c.name).length < 2) return c.name;
    const types = [...new Set([...(c.shipTypes ?? []), ...(S.vessels as RegisterVessel[]).filter((v) => isActive(v) && companyIdOf(v) === c.id).map((v) => v.type)])].map((t) => typeName(S, t));
    return `${c.name} (${types.join(', ') || c.country || 'no ship type'})`;
  };
  /** Contacts typed while registering a new ship; they are saved right after the ship. */
  const [draftContacts, setDraftContacts] = useState<ContactInfo[]>([]);
  const [ship, setShip] = useState<ShipDraft | null>(null);
  const [busy, setBusy] = useState(false);
  /* A search result in the top bar opens this page with the ship already found. */
  const find = useSearchParams().get('q') ?? '';
  const [q, setQ] = useState(find);
  /* Endless scrolling: the first rows, then more as the end of the list comes into view. */
  const STEP = 40;
  const [count, setCount] = useState(STEP);
  const [found, setFound] = useState(find);
  if (found !== find) { setFound(find); setQ(find); setCount(STEP); }
  /* Ships that left the programme stay on record, but are listed only when asked for. */
  const [filter, setFilter] = useState<Filter>('active');
  const [held, setHeld] = useState<'all' | 'yes' | 'no'>('all');
  /** Seagoing: a ship type. Inland: 'vessels', or 'terminal' for the river cruise terminals. */
  const [type, setType] = useState('all');
  const [tried, setTried] = useState(false);
  /** The ship whose documents overview is open. */
  const [docsOf, setDocsOf] = useState<RegisterVessel | null>(null);

  const blank = (): ShipDraft => ({ name: '', ref: '', type: S.shipTypes[0]?.id ?? '', companyId: companyList[0]?.id ?? '', newCompany: '', flag: '', built: '', homePort: '', owner: '', active: true, invoiceEmails: [''] });
  const edit = (v: RegisterVessel) => { setTried(false); setDetails(ops.shipDetails?.[v.id] ?? {}); setShip({ id: v.id, name: v.name, ref: v.ref, type: v.type, companyId: companyIdOf(v) ?? '', newCompany: '', flag: v.flag, built: v.built ? String(v.built) : '', homePort: v.homePort ?? '', owner: v.owner ?? '', active: isActive(v), invoiceEmails: v.invoiceEmails?.length ? v.invoiceEmails : [''] }); };
  const fail = (e: unknown) => toast(e instanceof Error ? e.message : 'The change was not saved. Check the connection and try again.', 'error');

  /** The number is checked as the API does: well formed, and not in use by another ship. */
  const refProblem = (s: ShipDraft) => {
    const ref = s.ref.trim().toUpperCase();
    if (s.id && S.vessels.find((v) => v.id === s.id)?.ref === ref) return undefined;
    if (s.type === 'terminal' ? !/^[A-Z0-9][A-Z0-9-]{2,19}$/.test(ref) : scheme === 'sea' ? !/^\d{7}$/.test(ref) : !/^\d{8}$/.test(ref)) return s.type === 'terminal' ? 'Enter the site ID: 3 to 20 letters, digits or hyphens.' : `The ${S.idLabel} number has ${scheme === 'sea' ? 7 : 8} digits.`;
    const other = S.vessels.find((v) => v.id !== s.id && v.ref === ref);
    return other ? `${other.name} already has this number.` : undefined;
  };

  /** Role preview: the ship is kept in this browser, like the other sample data. */
  const saveLocal = (s: ShipDraft) => {
    const co = s.companyId === 'new' ? local.saveCompany(null, { name: s.newCompany.trim() }) : companyList.find((c) => c.id === s.companyId)!;
    const id = s.id ?? `reg-${Date.now().toString(36)}`;
    const v = {
      id, name: s.name.trim(), ref: s.ref.trim().toUpperCase(), type: s.type, companyId: co.id, company: co.aka || co.name, owner: s.owner.trim() || undefined, flag: s.flag.trim(),
      built: s.built ? Number(s.built) : null, homePort: s.homePort.trim() || null, active: s.active, invoiceEmails: emailsIn(s.invoiceEmails),
    };
    update((d) => (s.id ? { ...d, shipEdits: { ...d.shipEdits, [id]: v } } : { ...d, registered: [...d.registered, v] }));
    keepDetails(id);
    if (!s.id) for (const c of draftContacts) local.addShipContact(v, { name: c.name, role: c.role ?? undefined, email: c.email, phone: c.phone ?? undefined, main: c.main });
    toast(s.id ? `${v.name} updated.` : `${v.name} registered.`);
    setShip(null);
    setDraftContacts([]);
  };

  const saveShip = async () => {
    if (!ship) return;
    const badMail = ship.invoiceEmails.findIndex((e) => e.trim() && !EMAIL.test(e.trim()));
    if (refProblem(ship) || badMail >= 0) { setTried(true); document.getElementById(refProblem(ship) ? 'sh-ref' : `sh-inv-${badMail}`)?.focus(); return; }
    if (!remote) { saveLocal(ship); return; }
    setBusy(true);
    try {
      let companyId = ship.companyId;
      if (companyId === 'new') {
        const c = await createCompany(scheme, { name: ship.newCompany.trim() });
        setRegister((r) => ({ ...r, companies: [...r.companies, c] }));
        companyId = c.id;
      }
      // An emptied field is removed from an existing ship, and left out for a new one.
      const none = ship.id ? null : undefined;
      const body: Omit<VesselInput, 'ref'> = {
        name: ship.name.trim(), type: ship.type, companyId, flag: ship.flag.trim() || none, built: ship.built ? Number(ship.built) : none, homePort: ship.homePort.trim() || none,
        ...(tools ? { owner: ship.owner.trim() || none, invoiceEmails: emailsIn(ship.invoiceEmails), ...(ship.id ? { active: ship.active } : {}) } : {}),
      };
      const ref = ship.ref.trim().toUpperCase();
      const newRef = ship.id && tools && ref !== S.vessels.find((x) => x.id === ship.id)?.ref ? { ref } : {};
      let v = ship.id ? await updateVessel(ship.id, { ...body, ...newRef }) : await createVessel(scheme, { ...body, ref });
      if (!ship.id && draftContacts.length) {
        for (const c of draftContacts) await addVesselContact(v.id, { name: c.name, role: c.role ?? undefined, email: c.email, phone: c.phone ?? undefined, main: c.main });
        v = await getVessel(v.id);
      }
      setRegister((r) => ({
        vessels: ship.id ? r.vessels.map((x) => (x.id === v.id ? v : x)) : [...r.vessels, v],
        companies: r.companies.map((c) => (c.id === companyId && !ship.id ? { ...c, vessels: c.vessels + 1 } : c)),
      }));
      keepDetails(v.id);
      toast(ship.id ? `${v.name} updated.` : `${v.name} registered.`);
      setShip(null);
      setDraftContacts([]);
    } catch (e) { fail(e); } finally { setBusy(false); }
  };

  const contactsOf = (v: RegisterVessel): ContactInfo[] => (remote ? v.contacts ?? [] : local.shipContacts(v));
  const mainOf = (c: (typeof companyList)[number] | undefined) => c?.contacts?.find((x) => x.main && x.email) ?? c?.contacts?.find((x) => x.email) ?? c?.contacts?.[0];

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
    onAdd: (c: ContactInput) => setDraftContacts((l) => addContact(l, `draft-${Date.now()}`, c)),
    onUpdate: (id: string, c: Partial<ContactInput>) => setDraftContacts((l) => changeContact(l, id, c)),
    onRemove: (id: string) => setDraftContacts((l) => removeContact(l, id)),
  };
  const editing = ship?.id ? (S.vessels.find((x) => x.id === ship.id) as RegisterVessel | undefined) : undefined;

  const f = (k: Exclude<keyof ShipDraft, 'active' | 'invoiceEmails'>, v: string) => setShip((s) => (s ? { ...s, [k]: v } : s));
  const inState = S.vessels.filter((v) => filter === 'all' || isActive(v) === (filter === 'active'));
  const terminals = inState.filter((v) => v.type === 'terminal').length;
  const ofType = (v: RegisterVessel) => type === 'all' || (type === 'vessels' ? v.type !== 'terminal' : type === 'inland' ? v.type !== 'terminal' && v.type !== 'cruise' : v.type === type);
  const cruise = inState.filter((v) => v.type === 'cruise').length;
  const matches = inState.filter((v) => ofType(v) && (held === 'all' || !seesCerts || cert.ship(v).yes === (held === 'yes')) && (!q || `${v.name} ${v.ref} ${v.company} ${companyOf(v)?.name ?? ''} ${v.owner ?? ''}`.toLowerCase().includes(q.toLowerCase())));
  const shown = matches.slice(0, count);
  const canSave = !!ship && ship.name.trim().length >= 2 && !!ship.type && ship.ref.trim().length >= 3 && (ship.companyId !== 'new' ? !!ship.companyId : ship.newCompany.trim().length >= 2);

  return (
    <>
      <PageHead icon="ship" title={S.units} sub={`The ${S.name.toLowerCase()} ${S.unit.toLowerCase()} register. The ${S.unit.toLowerCase()} type recorded here decides which checklist is used.`}
        admin={manage ? <button className="btn primary" onClick={() => { setTried(false); setDraftContacts([]); setDetails({}); setShip(blank()); }}>Register {S.unit.toLowerCase()}</button> : null} />

      {ship ? (
        <Modal title={ship.id ? `Edit ${ship.name || S.unit.toLowerCase()}` : `Register a ${S.unit.toLowerCase()}`} onClose={() => { setShip(null); setDraftContacts([]); }}>
          <div className="rg-two">
            <div className="field"><label htmlFor="sh-name">Name (required)</label><input className="input" id="sh-name" required value={ship.name} onChange={(e) => f('name', e.target.value)} /></div>
            <div className="field"><label htmlFor="sh-ref">{ship.type === 'terminal' ? 'Site ID' : S.idLabel} (required)</label><input className="input mono" id="sh-ref" required value={ship.ref} disabled={!!ship.id && !tools} aria-invalid={tried && !!refProblem(ship)} onChange={(e) => f('ref', e.target.value)} />
              {tried && refProblem(ship) ? <span className="pill bad" role="alert" style={{ justifySelf: 'start' }}>{refProblem(ship)}</span>
                : <span className="hint">{ship.type === 'terminal' ? 'A terminal has no ENI number: use its Green Award reference, like TRM-0003.' : `${scheme === 'sea' ? 7 : 8} digits.${ship.id ? ' Change it only to correct a mistake.' : ''}`}</span>}</div>
            <div className="field"><label htmlFor="sh-type">Type (required)</label>
              <select className="input" id="sh-type" value={ship.type} onChange={(e) => f('type', e.target.value)}>{S.shipTypes.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
              {ship.id ? <span className="hint">Changing the type changes which checklist new {S.audits.toLowerCase()} use. {S.audits} already planned keep theirs.</span> : null}</div>
            <div className="field"><label htmlFor="sh-co">Company (required)</label>
              <select className="input" id="sh-co" value={ship.companyId} onChange={(e) => f('companyId', e.target.value)}>
                {companyList.map((c) => <option key={c.id} value={c.id}>{companyLabel(c)}</option>)}<option value="new">New company…</option>
              </select>
              {ship.companyId === 'new' ? <input className="input" aria-label="New company name" placeholder="Company name" style={{ marginTop: 6 }} value={ship.newCompany} onChange={(e) => f('newCompany', e.target.value)} /> : null}</div>
            {tools ? <div className="field"><label htmlFor="sh-owner">Owner</label><input className="input" id="sh-owner" value={ship.owner} onChange={(e) => f('owner', e.target.value)} /><span className="hint">The registered owner, when it is not the company.</span></div> : null}
            {tools && ship.id ? <div className="field"><label htmlFor="sh-state">Status</label>
              <select className="input" id="sh-state" value={ship.active ? 'active' : 'inactive'} onChange={(e) => setShip({ ...ship, active: e.target.value === 'active' })}><option value="active">Active</option><option value="inactive">Inactive</option></select>
              <span className="hint">Inactive: no longer takes part. No {S.audits.toLowerCase()} can be planned.</span></div> : null}
            <div className="field"><label htmlFor="sh-flag">Flag</label><input className="input" id="sh-flag" value={ship.flag} onChange={(e) => f('flag', e.target.value)} /></div>
            <div className="field"><label htmlFor="sh-built">Year built</label><input className="input" id="sh-built" inputMode="numeric" value={ship.built} onChange={(e) => f('built', e.target.value.replace(/\D/g, '').slice(0, 4))} /></div>
            {scheme === 'inland' ? <div className="field"><label htmlFor="sh-port">Home port</label><input className="input" id="sh-port" value={ship.homePort} onChange={(e) => f('homePort', e.target.value)} /></div> : null}
            {tools ? <EmailList id="sh-inv" label="Invoice email" values={ship.invoiceEmails} onChange={(l) => setShip({ ...ship, invoiceEmails: l })} tried={tried}
              hint={(() => { const c = companyList.find((x) => x.id === ship.companyId); const own = [c?.invoiceEmail, ...(c?.moreInvoiceEmails ?? [])].filter(Boolean); return `Only when invoices for this ${S.unit.toLowerCase()} go to another address than the company's${own.length ? ` (${own.join(', ')})` : ''}.`; })()} />
              : <span className="hint">Number, owner, status and invoice email can be changed here after the next update of the Green Award service.</span>}
          </div>
          <details open={!!ship.id} style={{ margin: '4px 0 12px' }}>
            <summary><b>More {S.unit.toLowerCase()} data</b> <span className="small muted">as in the Access database</span></summary>
            {SHIP_GROUPS[scheme].map((g) => <section key={g.title} style={{ marginTop: 12 }}><h3 className="small">{g.title}</h3>
            <div className="rg-two" style={{ marginTop: 6 }}>
              {g.fields.map((fd) => (
                <div className="field" key={fd.key}><label htmlFor={`sd-${fd.key}`}>{fd.label}</label>
                  {fd.type === 'long' ? <textarea className="input" id={`sd-${fd.key}`} rows={2} value={details[fd.key] ?? ''} onChange={(e) => { const val = e.target.value; setDetails((d) => ({ ...d, [fd.key]: val })); }} />
                    : <input className="input" id={`sd-${fd.key}`} type={fd.type === 'date' ? 'date' : 'text'} inputMode={fd.numeric ? 'decimal' : undefined} value={details[fd.key] ?? ''}
                      onChange={(e) => { const val = fd.numeric ? e.target.value.replace(/[^\d.,]/g, '') : e.target.value; setDetails((d) => ({ ...d, [fd.key]: val })); }} />}
                  {fd.hint ? <span className="hint">{fd.hint}</span> : null}</div>
              ))}
            </div></section>)}
            {remote ? <p className="hint">These fields are kept in this browser for now; colleagues see them once the Green Award service stores them.</p> : null}
          </details>
          <VesselContacts embedded unit={S.unit} title={ship.name || S.unit.toLowerCase()} canEdit={manage} busy={busy}
            contacts={editing ? contactsOf(editing) : draftContacts}
            fallback={mainOf(companyList.find((c) => c.id === ship.companyId))} note={editing ? 'Changes to contacts are saved right away.' : undefined}
            {...(editing ? contactActions(editing) : draftActions)} />
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn" onClick={() => { setShip(null); setDraftContacts([]); }}>Cancel</button>
            <button className="btn primary" disabled={!canSave || busy} onClick={() => void saveShip()}>{ship.id ? 'Save changes' : `Register ${S.unit.toLowerCase()}`}</button>
            {!canSave ? <span className="hint" style={{ alignSelf: 'center' }}>Enter the name, number, type and company to save.</span> : null}
          </div>
        </Modal>
      ) : null}

      <div className="toolbar"><div className="seg" role="group" aria-label="Status">{FILTERS.map(([id, label]) => <button key={id} aria-pressed={filter === id} className={filter === id ? 'on' : ''} onClick={() => { setFilter(id); setCount(STEP); }}>{label}</button>)}</div>
        <select className="input co-type" id="shtype" aria-label={scheme === 'sea' ? 'Ship type' : 'Vessels or terminals'} value={type} onChange={(e) => { setType(e.target.value); setCount(STEP); }}>
          {scheme === 'sea' ? <><option value="all">All ship types</option>{S.shipTypes.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</>
            : <><option value="all">Vessels and terminals</option><option value="vessels">All vessels (no terminals)</option><option value="inland">Inland vessels ({inState.length - cruise - terminals})</option><option value="cruise">River cruise vessels ({cruise})</option><option value="terminal">River cruise terminals ({terminals})</option></>}
        </select>
        {seesCerts ? <select className="input co-type" id="shcert" aria-label="Certified" value={held} onChange={(e) => { setHeld(e.target.value as typeof held); setCount(STEP); }}>
          <option value="all">Certified or not</option><option value="yes">Certified</option><option value="no">Not certified</option>
        </select> : null}
        <input className="input" id="shq" aria-label={`Search ${S.units.toLowerCase()}`} placeholder={`Search ${S.units.toLowerCase()}, ${S.idLabel}, company`} value={q} onChange={(e) => { setQ(e.target.value); setCount(STEP); }} /></div>
      <div className="tablewrap">
        <table>
          <thead><tr><th>{S.unit}</th>{seesCerts ? <th>Certified</th> : null}<th>Type</th><th>{S.idLabel}</th><th>Company</th><th>Contact</th><th>Number of {S.audits.toLowerCase()}</th><th>Last {S.audit.toLowerCase()} result</th><th className="pin"><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>
            {shown.map((v) => {
              const audits = sd.audits.filter((a) => a.vesselId === v.id);
              const last = audits.find((a) => a.status === 'Approved' || a.status === 'Submitted');
              const cl = last ? sd.checklists.find((c) => c.id === last.checklistId) : undefined;
              const r = last && cl ? scoreAudit(scheme, ix, cl, last, v) : null;
              const rv = v as RegisterVessel;
              return (
                <tr key={v.id}>
                  <td style={{ fontWeight: 600 }}><button type="button" className="linkish" style={{ background: 'none', border: 0, padding: 0, font: 'inherit', fontWeight: 600, color: 'var(--brand)', cursor: 'pointer', textAlign: 'left' }} title={`${S.unit} data, checklists, documents${seesCerts ? ', certificates' : ''} and invoices of ${v.name}`} onClick={() => setDocsOf(v)}>{v.name}</button>{isActive(v) ? null : <> <StatusBadge state="inactive" /></>}{wasteOnly.has(v.id) ? <> <span className="pill neutral" title="Only in the Ship Waste module, not in Green Award certification">Ship Waste only</span></> : null}</td>
                  {seesCerts ? <td><CertifiedBadge is={cert.ship(v)} />{cert.ship(v).issued ? <div className="small muted">issued {fmtDate(cert.ship(v).issued!)}</div> : null}</td> : null}
                  <td>{typeName(S, v.type)}</td>
                  <td className="mono small">{v.ref}</td>
                  <td>{(() => { const co = companyOf(rv); return co ? <Link href={routes.companies(scheme, co.id)} title={`Open ${co.name} in Companies`}>{co.name}</Link> : v.company; })()}</td>
                  <td>{(() => { const own = contactsOf(rv).find((x) => x.main) ?? contactsOf(rv)[0]; const via = own ?? mainOf(companyOf(rv)); return via ? <>{via.name}{own ? null : <span className="muted small"> · company</span>}</> : <span className="muted">–</span>; })()}</td>
                  <td className="num">{audits.length}</td>
                  <td>{r ? <span className={`pill ${r.tone}`}>{r.result}</span> : <span className="muted">–</span>}</td>
                  <td className="pin" style={{ whiteSpace: 'nowrap' }}>
                    {manage ? <button className="btn sm" aria-label={`Edit ${v.name}`} onClick={() => edit(rv)}>Edit</button> : null}
                  </td>
                </tr>
              );
            })}
            {!shown.length ? <tr><td colSpan={9} className="empty">{S.vessels.length ? `No ${S.units.toLowerCase()} match your search and filters.` : `No ${S.units.toLowerCase()} registered yet.`}</td></tr> : null}
          </tbody>
        </table>
      </div>
      {docsOf ? <ShipDocuments scheme={scheme} vessel={docsOf} onClose={() => setDocsOf(null)} /> : null}
      <MoreRows total={matches.length} shown={count} onMore={() => setCount((n) => n + STEP)} label={S.units.toLowerCase()} />
    </>
  );
}
