'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ShipDocuments } from './ShipDocuments';
import { useMemo, useState } from 'react';
import type { SchemeKey } from '@gaf/checklist-schema';
import { Icon } from '@/components/Icon';
import { FilterChip, ListToolbar, SearchField, Segments } from '@/components/ListToolbar';
import { PageHead } from '@/components/PageHead';
import { RowMenu } from '@/components/RowMenu';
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
import { realToday } from '@/lib/format';
import { VesselContacts } from './VesselContacts';
import { MoreRows } from './Pager';
import { StatusBadge } from './CompanyForms';
import type { Certified } from '@/lib/certified';
import { EMAIL, EmailList, emailsIn } from './Fields';

/** One pill for the certificate: "Valid · to 01 Nov 2028", or "Not certified" with the reason on hover. */
function CertPill({ is }: { is: Certified }) {
  const to = is.detail?.replace(/^until /, 'to ');
  const label = is.yes ? `${is.tone === 'warn' ? 'Interim' : 'Valid'}${to ? ` · ${to}` : ''}` : is.label;
  return <span className={`co-badge ${is.tone}`} title={is.yes ? undefined : is.detail}>{label}</span>;
}

interface ShipDraft { id?: string; name: string; ref: string; type: string; companyId: string; newCompany: string; flag: string; built: string; homePort: string; owner: string; active: boolean; invoiceEmails: string[]; billName: string; billAddress: string; billVat: string }

const FILTERS = [['all', 'All'], ['active', 'Active'], ['inactive', 'Inactive']] as const;
type Filter = (typeof FILTERS)[number][0];

export function ShipsPage({ scheme }: { scheme: SchemeKey }) {
  const { S, sd, user, remote, update, companies, setRegister, toast } = useWorkspace(scheme);
  const { ops, save } = useOps();
  /** More ship data (gross tonnage, dimensions …) being edited in the form. */
  const [details, setDetails] = useState<Record<string, string>>({});
  const keepDetails = (id: string) => {
    const clean = Object.fromEntries(Object.entries(details).map(([k, v]) => [k, v.trim()]).filter(([, v]) => v));
    save((o) => ({ ...o, shipDetails: { ...o.shipDetails, [id]: { ...clean, updatedBy: user.name, updatedOn: realToday() } } }));
  };
  /** Who pays for this ship: kept with the ship's invoice details, which every invoice for it uses first. */
  const keepBilling = (id: string, s: ShipDraft) => save((o) => {
    const had = o.shipBilling[id];
    const next = { name: s.billName.trim() || undefined, address: s.billAddress.trim() || undefined, vat: s.billVat.trim().toUpperCase() || undefined };
    if (!had && !next.name && !next.address && !next.vat) return o;
    return { ...o, shipBilling: { ...o.shipBilling, [id]: { ...had, ...next, emails: had?.emails?.length ? emailsIn(s.invoiceEmails) : had?.emails, updatedBy: user.name, updatedOn: realToday() } } };
  });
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

  const blank = (): ShipDraft => ({ name: '', ref: '', type: S.shipTypes[0]?.id ?? '', companyId: companyList[0]?.id ?? '', newCompany: '', flag: '', built: '', homePort: '', owner: '', active: true, invoiceEmails: [''], billName: '', billAddress: '', billVat: '' });
  const edit = (v: RegisterVessel) => { setTried(false); setDetails(ops.shipDetails?.[v.id] ?? {}); const bill = ops.shipBilling[v.id]; const mails = bill?.emails?.length ? bill.emails : v.invoiceEmails; setShip({ id: v.id, name: v.name, ref: v.ref, type: v.type, companyId: companyIdOf(v) ?? '', newCompany: '', flag: v.flag, built: v.built ? String(v.built) : '', homePort: v.homePort ?? '', owner: v.owner ?? '', active: isActive(v), invoiceEmails: mails?.length ? mails : [''], billName: bill?.name ?? '', billAddress: bill?.address ?? '', billVat: bill?.vat ?? '' }); };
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
    keepBilling(id, s);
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
      keepBilling(v.id, ship);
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
  /** Type, certificate and search: everything except the status, so each status option can show its count. */
  const passes = (v: RegisterVessel) => ofType(v) && (held === 'all' || !seesCerts || cert.ship(v).yes === (held === 'yes')) && (!q || `${v.name} ${v.ref} ${v.company} ${companyOf(v)?.name ?? ''} ${v.owner ?? ''}`.toLowerCase().includes(q.toLowerCase()));
  const matches = inState.filter(passes);
  const countOf = (f: Filter) => (S.vessels as RegisterVessel[]).filter((v) => (f === 'all' || isActive(v) === (f === 'active')) && passes(v)).length;
  const typeOptions = scheme === 'sea' ? S.shipTypes.map((t) => ({ value: t.id, label: t.name }))
    : [{ value: 'vessels', label: 'All vessels (no terminals)' }, { value: 'inland', label: `Inland vessels (${inState.length - cruise - terminals})` }, { value: 'cruise', label: `River cruise vessels (${cruise})` }, { value: 'terminal', label: `River cruise terminals (${terminals})` }];
  const reset = () => setCount(STEP);
  const shown = matches.slice(0, count);
  const canSave = !!ship && ship.name.trim().length >= 2 && !!ship.type && ship.ref.trim().length >= 3 && (ship.companyId !== 'new' ? !!ship.companyId : ship.newCompany.trim().length >= 2);

  return (
    <>
      <PageHead icon="ship" title={S.units} sub={`The ${S.name.toLowerCase()} ${S.unit.toLowerCase()} register. The ${S.unit.toLowerCase()} type recorded here decides which checklist is used. Click a row for the ${S.unit.toLowerCase()}'s data, ${S.audits.toLowerCase()}, documents, certificates and invoices.`}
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
          <fieldset style={{ border: '1px solid var(--line)', borderRadius: 8, padding: '10px 14px 14px', margin: '4px 0 12px' }}>
            <legend><b>Billing details</b></legend>
            {(() => {
              const c = companyList.find((x) => x.id === ship.companyId);
              return (<>
                <p className="hint" style={{ marginTop: 0 }}>Invoices for this {S.unit.toLowerCase()} use these first. A field left empty takes the company&apos;s invoice details, and without those the company&apos;s address.</p>
                <div className="rg-two">
                  <div className="field"><label htmlFor="sh-bn">Company name on the invoice</label><input className="input" id="sh-bn" value={ship.billName} placeholder={c?.name} onChange={(e) => f('billName', e.target.value)} /></div>
                  <div className="field"><label htmlFor="sh-bv">VAT number</label><input className="input" id="sh-bv" value={ship.billVat} placeholder={c?.vat ?? undefined} onChange={(e) => f('billVat', e.target.value)} /></div>
                </div>
                <div className="field"><label htmlFor="sh-ba">Invoice address</label><textarea className="input" id="sh-ba" rows={3} value={ship.billAddress} placeholder={c?.invoiceAddress || c?.address || undefined} onChange={(e) => f('billAddress', e.target.value)} /></div>
              </>);
            })()}
          </fieldset>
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

      <ListToolbar count={`${matches.length} ${matches.length === 1 ? S.unit.toLowerCase() : S.units.toLowerCase()}`}
        onClear={filter !== 'active' || type !== 'all' || held !== 'all' || q ? () => { setFilter('active'); setType('all'); setHeld('all'); setQ(''); reset(); } : undefined}>
        <SearchField value={q} onChange={(v) => { setQ(v); reset(); }} placeholder={`Search ${S.unit.toLowerCase()}, ${S.idLabel} or company`} label={`Search ${S.units.toLowerCase()}`} />
        <Segments label="Status" value={filter} onChange={(v) => { setFilter(v); reset(); }} options={FILTERS.map(([id, label]) => ({ id, label, count: countOf(id) }))} />
        <FilterChip label={scheme === 'sea' ? 'Ship type' : 'Kind'} value={type === 'all' ? '' : type} onChange={(v) => { setType(v || 'all'); reset(); }} options={typeOptions} />
        {seesCerts ? <FilterChip label="Certificate" value={held === 'all' ? '' : held} onChange={(v) => { setHeld((v || 'all') as typeof held); reset(); }} options={[{ value: 'yes', label: 'Certified' }, { value: 'no', label: 'Not certified' }]} /> : null}
      </ListToolbar>
      <div className="tablewrap rl">
        <table className="ux-ships">
          <thead><tr><th>{S.unit}</th><th>Company</th>{seesCerts ? <th>Certificate</th> : null}<th>Contacts</th><th className="pin"><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>
            {shown.map((v) => {
              const rv = v as RegisterVessel;
              const co = companyOf(rv);
              const own = contactsOf(rv);
              const via = own.find((x) => x.main) ?? own[0] ?? mainOf(co);
              return (
                <tr key={v.id} className="ux-click" onClick={() => setDocsOf(v)}>
                  <td data-label={S.unit}>
                    <div className="ux-one"><button type="button" className="ux-rowlink" title={`${S.unit} data, checklists, documents${seesCerts ? ', certificates' : ''} and invoices of ${v.name}`} onClick={(e) => { e.stopPropagation(); setDocsOf(v); }}>{v.name}</button>
                      {isActive(v) ? null : <> <StatusBadge state="inactive" /></>}{wasteOnly.has(v.id) ? <> <span className="pill neutral" title="Only in the Ship Waste module, not in Green Award certification">Ship Waste only</span></> : null}</div>
                    <div className="small muted ux-one">{typeName(S, v.type)} · {v.type === 'terminal' ? 'Site' : S.idLabel} <span className="mono">{v.ref}</span></div>
                  </td>
                  <td data-label="Company"><div className="ux-one">{co ? <Link href={routes.companies(scheme, co.id)} title={`Open ${co.name} in Companies`} onClick={(e) => e.stopPropagation()}>{co.name}</Link> : v.company}</div></td>
                  {seesCerts ? <td data-label="Certificate"><CertPill is={cert.ship(v)} /></td> : null}
                  <td data-label="Contacts">{via ? (
                    <span className={`ux-contact${own.length ? '' : ' muted'}`} title={`${via.name}${via.email ? ` · ${via.email}` : ''}${own.length ? '' : ' (company contact)'}`} aria-label={`Contact: ${via.name}${own.length ? '' : ', company contact'}`}>
                      <Icon n={own.length ? 'users' : 'building'} s={16} />{own.length > 1 ? <span className="small">{own.length}</span> : null}
                    </span>) : <span className="muted">–</span>}</td>
                  <td data-label="" className="pin actions">
                    {manage ? <button className="btn sm" aria-label={`Edit ${v.name}`} onClick={(e) => { e.stopPropagation(); edit(rv); }}>Edit</button> : null}
                    <RowMenu label={`More actions for ${v.name}`} items={[
                      { label: `Open ${S.unit.toLowerCase()} details`, onSelect: () => setDocsOf(v) },
                      co ? { label: 'Open company', href: routes.companies(scheme, co.id) } : null,
                    ]} />
                  </td>
                </tr>
              );
            })}
            {!shown.length ? <tr><td data-label="" colSpan={seesCerts ? 5 : 4} className="empty">{S.vessels.length ? `No ${S.units.toLowerCase()} match your search and filters.` : `No ${S.units.toLowerCase()} registered yet.`}</td></tr> : null}
          </tbody>
        </table>
      </div>
      {docsOf ? <ShipDocuments scheme={scheme} vessel={docsOf} onClose={() => setDocsOf(null)} /> : null}
      <MoreRows total={matches.length} shown={count} onMore={() => setCount((n) => n + STEP)} label={S.units.toLowerCase()} />
    </>
  );
}
