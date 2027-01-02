'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useSort } from '@/components/useSort';
import { ShipDocuments } from './ShipDocuments';
import { useMemo, useState } from 'react';
import type { SchemeKey } from '@gaf/checklist-schema';
import { Icon } from '@/components/Icon';
import { FilterChip, ListToolbar, SearchField, Segments } from '@/components/ListToolbar';
import { PageHead } from '@/components/PageHead';
import { RowMenu } from '@/components/RowMenu';
import { useWorkspace } from '@/lib/platform';
import { routes } from '@/lib/routes';
import { can } from '@/lib/access';
import { typeName } from '@/lib/schemes';
import { certification, certRank } from '@/lib/certified';
import { useOps } from '@/lib/ops-store';
import { ghgLabels } from '@/lib/ghg';
import { certificates } from '@/lib/operations';
import { GhgChip } from '@/features/operations/GhgChip';
import { isActive, addVesselContact, createCompany, createVessel, getVessel, registerTools, removeVesselContact, updateVessel, updateVesselContact, type CompanyInput, type ContactInfo, type ContactInput, type RegisterVessel, type VesselInput } from '@/lib/api-data';
import { useLocalRegister } from '@/lib/register-local';
import { fromCompany, INVOICE_TO } from '@/lib/ship-form';
import { formatAddress, parseAddress } from '@/lib/address';
import { countryName } from '@/lib/countries';
import { wasteOnlyShips } from '@/lib/ship-waste';
import { SAMPLE_WASTE } from '@/lib/ship-waste-sample';
import { realToday } from '@/lib/format';
import { VesselContacts } from './VesselContacts';
import { MoreRows } from './Pager';
import { StatusBadge } from './CompanyForms';
import type { Certified } from '@/lib/certified';
import { emailsIn } from './Fields';
import { ShipForm, type ShipDraft } from './ShipForm';

/** One pill for the certificate: "Valid · to 01 Nov 2028", or "Not certified" with the reason on hover. */
function CertPill({ is }: { is: Certified }) {
  const to = is.detail?.replace(/^until /, 'to ');
  const label = is.yes ? `${is.tone === 'warn' ? 'Interim' : 'Valid'}${to ? ` · ${to}` : ''}` : is.label;
  return <span className={`co-badge ${is.tone}`} title={is.yes ? undefined : is.detail}>{label}</span>;
}

const FILTERS = [['all', 'All'], ['active', 'Active'], ['inactive', 'Inactive']] as const;
type Filter = (typeof FILTERS)[number][0];

const newShipId = () => `reg-${Date.now().toString(36)}`;

/** An address of the form as one text, the way companies and invoices keep it. The country goes on the last line. */
const addressIn = (d: Record<string, string>, p: string, country = true) => {
  const text = formatAddress({ line1: [d[`${p}Street`], d[`${p}Number`]].filter(Boolean).join(' '), line2: d[`${p}Line2`] ?? '', line3: d[`${p}State`] ?? '', postcode: d[`${p}Postcode`] ?? '', city: d[`${p}City`] ?? '' }, d[`${p}Country`]);
  return text && country && d[`${p}Country`] ? `${text}\n${countryName(d[`${p}Country`])}` : text;
};

/** A company that is new to the register gets the applicant's details from the form. */
const companyFrom = (s: ShipDraft, d: Record<string, string>): CompanyInput & { name: string } => {
  const t = (k: string) => d[k]?.trim() || undefined;
  return {
    name: s.newCompany.trim(), address: addressIn(d, 'co', false) || undefined, postalAddress: addressIn(d, 'post') || undefined, country: d.coCountry ? countryName(d.coCountry) : undefined,
    phone: t('coPhone') ?? t('appPhone'), email: t('coEmail') ?? t('appEmail'), website: t('coWebsite'), vat: t('coVat'), registration: t('coReg'),
  };
};

/** The people of the form who can be emailed: the applicant, who becomes the main contact, and the one on board. */
const contactsFrom = (d: Record<string, string>): ContactInput[] => {
  const name = (a: string, b: string) => [d[a]?.trim(), d[b]?.trim()].filter(Boolean).join(' ');
  return [
    { name: name('appFirst', 'appLast'), role: d.appTitle?.trim() || undefined, email: (d.appEmail ?? d.coEmail)?.trim(), phone: (d.appPhone ?? d.coPhone)?.trim() || undefined, main: true },
    { name: name('boardFirst', 'boardLast'), role: 'On board', email: d.shipEmail?.trim(), phone: d.boardPhone?.trim() || undefined, main: false },
  ].filter((c) => c.name.length >= 2 && !!c.email);
};

export function ShipsPage({ scheme }: { scheme: SchemeKey }) {
  const { S, sd, user, remote, update, companies, setRegister, toast } = useWorkspace(scheme);
  const { ops, save } = useOps();
  /** More ship data (gross tonnage, dimensions …) being edited in the form. */
  const [details, setDetails] = useState<Record<string, string>>({});
  /** The form's own fields as they are kept, with what the invoices and the owner already say. */
  const detailsOf = (v: RegisterVessel): Record<string, string> => {
    const kept = ops.shipDetails?.[v.id] ?? {}, bill = ops.shipBilling[v.id];
    const own = !!(bill?.name || bill?.address || bill?.vat);
    const a = parseAddress(bill?.address);
    const billed = own && !kept.invoiceTo && !kept.invStreet ? { invCompany: bill?.name ?? '', invStreet: a.line1, invLine2: a.line2, invState: a.line3, invCity: a.city, invPostcode: a.postcode, invVat: bill?.vat ?? '', invoiceTo: scheme === 'inland' ? INVOICE_TO[2] : '' } : {};
    return { ...(scheme === 'inland' && v.owner ? { ownSame: 'No' } : {}), ...Object.fromEntries(Object.entries(billed).filter(([, x]) => x)), ...kept };
  };
  const keepDetails = (id: string, s: ShipDraft, d: Record<string, string>) => {
    const clean = Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v.trim()]).filter(([, v]) => v));
    /* Who the invoices go to is also used by the Invoices page: written there only when it was changed here. */
    const before = s.id ? detailsOf({ id, owner: S.vessels.find((v) => v.id === id)?.owner } as RegisterVessel) : {};
    const touched = Object.keys({ ...before, ...clean }).some((k) => /^(inv(?!Remark|Contact)|own)/.test(k) && (before[k] ?? '') !== (clean[k] ?? '')) || (!!s.id && clean.invoiceTo === INVOICE_TO[1] && s.owner.trim() !== (S.vessels.find((v) => v.id === id)?.owner ?? ''));
    const bill = clean.invoiceTo === INVOICE_TO[0] ? {}
      : clean.invoiceTo === INVOICE_TO[1] ? (clean.ownSame === 'Yes' ? {} : { name: s.owner.trim() || undefined, address: addressIn(clean, 'own') || undefined, vat: clean.ownVat })
        : { name: clean.invCompany, address: addressIn(clean, 'inv') || undefined, vat: clean.invVat?.toUpperCase() };
    save((o) => ({
      ...o, shipDetails: { ...o.shipDetails, [id]: { ...clean, updatedBy: user.name, updatedOn: realToday() } },
      ...(touched || o.shipBilling[id]?.emails?.length ? { shipBilling: { ...o.shipBilling, [id]: { ...o.shipBilling[id], ...(touched ? { name: undefined, address: undefined, vat: undefined, ...bill } : {}), emails: o.shipBilling[id]?.emails?.length ? emailsIn(s.invoiceEmails) : undefined, updatedBy: user.name, updatedOn: realToday() } } } : {}),
    }));
  };
  const cert = useMemo(() => certification(S, sd, ops), [S, sd, ops]);
  /** Flags are kept the way the register has them: as country codes, or as names. */
  const codes = !S.vessels.some((v) => (v as RegisterVessel).flag?.length > 3);
  const seesCerts = can(user, 'certificates.view');
  /** Seagoing: the GHG label is not printed on the certificate, so it is shown here. */
  const seesGhgLabel = seesCerts && scheme === 'sea';
  const ghg = useMemo(() => (seesGhgLabel ? ghgLabels(certificates(S, ops, sd)) : new Map<string, string>()), [seesGhgLabel, S, ops, sd]);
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
  const [ship, setShip] = useState<ShipDraft | null>(null);
  const [busy, setBusy] = useState(false);
  /* A search result in the top bar opens this page with the ship already found. */
  const params = useSearchParams();
  const find = params.get('q') ?? '';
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
  const [type, setType] = useState(params.get('type') ?? 'all');
  /** The ship whose documents overview is open. */
  const [docsOf, setDocsOf] = useState<RegisterVessel | null>(null);

  const blank = (): ShipDraft => ({ name: '', ref: '', type: '', companyId: '', newCompany: '', flag: '', built: '', homePort: '', owner: '', active: true, invoiceEmails: [''] });
  const edit = (v: RegisterVessel) => { const billed = ops.shipBilling[v.id]?.emails, mails = billed?.length ? billed : v.invoiceEmails; setDetails(detailsOf(v)); setShip({ id: v.id, name: v.name, ref: v.ref, type: v.type, companyId: companyIdOf(v) ?? '', newCompany: '', flag: v.flag, built: v.built ? String(v.built) : '', homePort: v.homePort ?? '', owner: v.owner ?? '', active: isActive(v), invoiceEmails: mails?.length ? mails : [''] }); };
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
  const saveLocal = (s: ShipDraft, d: Record<string, string>) => {
    const co = s.companyId === 'new' ? local.saveCompany(null, companyFrom(s, d)) : companyList.find((c) => c.id === s.companyId)!;
    const id = s.id ?? newShipId();
    const v = {
      id, name: s.name.trim(), ref: s.ref.trim().toUpperCase(), type: s.type, companyId: co.id, company: co.aka || co.name, owner: s.owner.trim() || undefined, flag: s.flag.trim(),
      built: s.built ? Number(s.built) : null, homePort: s.homePort.trim() || null, active: s.active, invoiceEmails: emailsIn(s.invoiceEmails),
    };
    update((d) => (s.id ? { ...d, shipEdits: { ...d.shipEdits, [id]: v } } : { ...d, registered: [...d.registered, v] }));
    keepDetails(id, s, d);
    if (!s.id) for (const c of contactsFrom(withCompany(s, d))) local.addShipContact(v, c);
    toast(s.id ? `${v.name} updated.` : `${v.name} registered.`);
    setShip(null);
  };

  /** With the company's own phone number and email address, where the form shows those. */
  const withCompany = (s: ShipDraft, d: Record<string, string>) => ({ ...fromCompany(companyList.find((c) => c.id === s.companyId)), ...d });

  const saveShip = async (d: Record<string, string>) => {
    if (!ship) return;
    /* Seagoing asks for the delivery date, not for the year; an Inland owner that is the manager is not written twice. */
    const s: ShipDraft = { ...ship, built: scheme === 'sea' && d.delivered ? d.delivered.slice(0, 4) : ship.built, owner: scheme === 'inland' && d.ownSame === 'Yes' ? '' : ship.owner };
    if (!remote) { saveLocal(s, d); return; }
    setBusy(true);
    try {
      let companyId = s.companyId;
      if (companyId === 'new') {
        const c = await createCompany(scheme, companyFrom(s, d));
        setRegister((r) => ({ ...r, companies: [...r.companies, c] }));
        companyId = c.id;
        setShip({ ...ship, companyId: c.id });
      }
      // An emptied field is removed from an existing ship, and left out for a new one.
      const none = s.id ? null : undefined;
      const body: Omit<VesselInput, 'ref'> = {
        name: s.name.trim(), type: s.type, companyId, flag: s.flag.trim() || none, built: s.built ? Number(s.built) : none, homePort: s.homePort.trim() || none,
        ...(tools ? { owner: s.owner.trim() || none, invoiceEmails: emailsIn(s.invoiceEmails), ...(s.id ? { active: s.active } : {}) } : {}),
      };
      const ref = s.ref.trim().toUpperCase();
      const newRef = s.id && tools && ref !== S.vessels.find((x) => x.id === s.id)?.ref ? { ref } : {};
      let v = s.id ? await updateVessel(s.id, { ...body, ...newRef }) : await createVessel(scheme, { ...body, ref });
      const people = s.id ? [] : contactsFrom(withCompany(s, d));
      if (people.length) {
        for (const c of people) await addVesselContact(v.id, c);
        v = await getVessel(v.id);
      }
      setRegister((r) => ({
        vessels: s.id ? r.vessels.map((x) => (x.id === v.id ? v : x)) : [...r.vessels, v],
        companies: r.companies.map((c) => (c.id === companyId && !s.id ? { ...c, vessels: c.vessels + 1 } : c)),
      }));
      keepDetails(v.id, s, d);
      toast(s.id ? `${v.name} updated.` : `${v.name} registered.`);
      setShip(null);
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

  const editing = ship?.id ? (S.vessels.find((x) => x.id === ship.id) as RegisterVessel | undefined) : undefined;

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
  const sort = useSort<(typeof matches)[number]>();

  return (
    <>
      <PageHead icon="ship" title={S.units} sub={`The ${S.name.toLowerCase()} ${S.unit.toLowerCase()} register. The ${S.unit.toLowerCase()} type recorded here decides which checklist is used. Click a row for the ${S.unit.toLowerCase()}'s data, ${S.audits.toLowerCase()}, documents, certificates and invoices.`}
        admin={manage ? <button className="btn primary" onClick={() => { setDetails({}); setShip(blank()); }}>Register {S.unit.toLowerCase()}</button> : null} />

      {ship ? (
        <ShipForm scheme={scheme} unit={S.unit} audits={S.audits} shipTypes={S.shipTypes} companies={companyList} companyLabel={companyLabel}
          ship={ship} details={details} tools={tools} codes={codes} busy={busy} refProblem={refProblem(ship)} onShip={setShip} onDetails={setDetails}
          onSave={(d) => void saveShip(d)} onClose={() => setShip(null)}>
          {editing ? (
            <VesselContacts embedded unit={S.unit} title={ship.name || S.unit.toLowerCase()} canEdit={manage} busy={busy} contacts={contactsOf(editing)}
              fallback={mainOf(companyList.find((c) => c.id === ship.companyId))} note="Changes to contacts are saved right away." {...contactActions(editing)} />
          ) : null}
        </ShipForm>
      ) : null}

      <ListToolbar count={`${matches.length} ${matches.length === 1 ? S.unit.toLowerCase() : S.units.toLowerCase()}`}
        onClear={filter !== 'active' || type !== 'all' || held !== 'all' || q ? () => { setFilter('active'); setType('all'); setHeld('all'); setQ(''); reset(); } : undefined}>
        <SearchField value={q} onChange={(v) => { setQ(v); reset(); }} placeholder={`Search ${S.unit.toLowerCase()}, ${S.idLabel} or company`} label={`Search ${S.units.toLowerCase()}`} />
        <Segments label="Status" value={filter} onChange={(v) => { setFilter(v); reset(); }} options={FILTERS.map(([id, label]) => ({ id, label, count: countOf(id) }))} />
        <FilterChip label={scheme === 'sea' ? 'Ship type' : 'Kind'} value={type === 'all' ? '' : type} onChange={(v) => { setType(v || 'all'); reset(); }} options={typeOptions} />
        {seesCerts ? <FilterChip label="Certificate" value={held === 'all' ? '' : held} onChange={(v) => { setHeld((v || 'all') as typeof held); reset(); }} options={[{ value: 'yes', label: 'Certified' }, { value: 'no', label: 'Not certified' }]} /> : null}
      </ListToolbar>
      <div className="tablewrap rl">
        <table className={`ux-ships${seesGhgLabel ? ' ghg' : ''}`}>
          <thead><tr>{sort.th(S.unit, (v) => v.ref, { steps: [`Lowest ${S.idLabel} number`, `Highest ${S.idLabel} number`] })}{sort.th('Company', (v) => companyOf(v)?.name ?? v.company)}{seesCerts ? sort.th('Certificate', (v) => certRank(cert.ship(v)), { steps: ['Certified', 'Not certified'] }) : null}{seesGhgLabel ? sort.th('GHG label', (v) => ghg.get(v.id), { className: 'ux-ghg' }) : null}{sort.th('Contacts', (v) => contactsOf(v).length, { className: 'ux-people' })}<th className="pin"><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>
            {sort.rows(matches).slice(0, count).map((v) => {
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
                  {seesGhgLabel ? <td data-label="GHG label">{ghg.has(v.id) ? <GhgChip label={ghg.get(v.id)!} /> : <span className="muted">–</span>}</td> : null}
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
            {!matches.length ? <tr><td data-label="" colSpan={4 + Number(seesCerts) + Number(seesGhgLabel)} className="empty">{S.vessels.length ? `No ${S.units.toLowerCase()} match your search and filters.` : `No ${S.units.toLowerCase()} registered yet.`}</td></tr> : null}
          </tbody>
        </table>
      </div>
      {docsOf ? <ShipDocuments scheme={scheme} vessel={docsOf} onClose={() => setDocsOf(null)} /> : null}
      <MoreRows total={matches.length} shown={count} onMore={() => setCount((n) => n + STEP)} label={S.units.toLowerCase()} />
    </>
  );
}
