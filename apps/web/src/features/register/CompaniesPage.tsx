'use client';

import { useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import type { SchemeKey } from '@gaf/checklist-schema';
import { PageHead } from '@/components/PageHead';
import { FilterChip, ListToolbar, SearchField, Segments } from '@/components/ListToolbar';
import { Modal } from '@/components/Modal';
import { useWorkspace } from '@/lib/platform';
import { can } from '@/lib/access';
import { addCompanyContact, addVesselContact, companyState, createCompany, getVessel, registerTools, removeCompanyContact, removeVesselContact, setContactVessels, updateCompany, updateCompanyContact, updateVesselContact, type Company, type CompanyInput, type ContactInfo, type ContactInput, type RegisterVessel } from '@/lib/api-data';
import { useLocalRegister } from '@/lib/register-local';
import { useOps } from '@/lib/ops-store';
import { certification } from '@/lib/certified';
import { wasteOnlyShips } from '@/lib/ship-waste';
import { SAMPLE_WASTE } from '@/lib/ship-waste-sample';
import { addContact, changeContact, removeContact } from '@/lib/contacts';
import { typeName } from '@/lib/schemes';
import { CompaniesTable, type ShipContactTools } from './CompanyForms';
import { CompanyForm } from './CompanyForm';
import { ShipDocuments } from './ShipDocuments';
import { VesselContacts } from './VesselContacts';

type Filter = 'active' | 'inactive' | 'all';
const FILTERS: [Filter, string][] = [['all', 'All'], ['active', 'Active'], ['inactive', 'Inactive']];

/**
 * The company register: addresses, invoicing details and contacts of the companies whose ships Green Award certifies.
 * Saved in the API when the console is connected to it; in the preview, changes are kept in this browser.
 */
export function CompaniesPage({ scheme }: { scheme: SchemeKey }) {
  const { S, sd, user, remote, companies, setRegister, toast } = useWorkspace(scheme);
  const manage = can(user, 'register.manage');
  const local = useLocalRegister(scheme, S.vessels);
  const { ops } = useOps();
  /** A ship opened from its company: its data shows on top of the company's panel. */
  const [shipId, setShipId] = useState<string | null>(null);
  const openShip = S.vessels.find((v) => v.id === shipId);
  const [filter, setFilter] = useState<Filter>('active');
  /** Seagoing: a ship type. Inland: river cruise terminals apart from the companies with vessels. */
  const [type, setType] = useState('all');
  const every = remote ? companies : local.companies;
  const tools = !remote || registerTools(companies);
  const fleetAll = useMemo<RegisterVessel[]>(() => (remote ? (S.vessels as RegisterVessel[]) : (S.vessels as RegisterVessel[]).map((v) => ({ ...v, contacts: local.shipContacts(v), companyId: local.companyIdOf(v) }))),
    [remote, S.vessels, local]);
  /** The types a company is registered for, and those of its ships. */
  const typesByCompany = useMemo(() => {
    const m = new Map<string, Set<string>>(every.map((c) => [c.id, new Set(c.shipTypes ?? [])]));
    for (const v of fleetAll) if (v.active !== false && v.companyId) m.get(v.companyId)?.add(v.type);
    return m;
  }, [every, fleetAll]);
  const typesOf = (c: Pick<Company, 'id'>) => S.shipTypes.map((t) => t.id).filter((t) => typesByCompany.get(c.id)?.has(t));
  const cert = useMemo(() => certification(S, sd, ops), [S, sd, ops]);
  /* A company whose ships only take part in the Ship Waste module is tagged "Ship Waste only". */
  const wasteOnly = useMemo(() => wasteOnlyShips(S.vessels, { ...sd, waste: sd.waste ?? (remote ? [] : SAMPLE_WASTE) }, (v) => cert.ship(v).yes), [S.vessels, sd, remote, cert]);
  const tagOf = (c: Company) => {
    const fleet = fleetAll.filter((v) => v.active !== false && (v.companyId ? v.companyId === c.id : v.company === c.name));
    return scheme === 'sea' && fleet.length && fleet.every((v) => wasteOnly.has(v.id)) && !cert.office(c).yes ? 'Ship Waste only' : undefined;
  };
  const inState = every.filter((c) => filter === 'all' || companyState(c) === filter);
  const terminals = inState.filter((c) => typesOf(c).includes('terminal')).length;
  const ofType = (c: Company) => type === 'all' || (type === 'vessels' ? !typesOf(c).length || typesOf(c).some((t) => t !== 'terminal') : typesOf(c).includes(type));
  const list = inState.filter(ofType);
  const openId = useSearchParams().get('id');
  const [company, setCompany] = useState<Company | 'new' | null>(null);
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState('');
  /** Contacts typed while adding a company; they are saved right after it. */
  const [drafts, setDrafts] = useState<ContactInfo[]>([]);
  const openForm = (c: Company | 'new') => { setDrafts([]); setCompany(c); };

  const fail = (e: unknown) => toast(e instanceof Error ? e.message : 'The change was not saved. Check the connection and try again.', 'error');

  /* Company and ship contacts are edited from this one menu: the company's own, and each ship's from the company panel. */
  const changeShipContacts = async (id: string, run: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await run();
      const fresh = await getVessel(id);
      setRegister((r) => ({ ...r, vessels: r.vessels.map((x) => (x.id === fresh.id ? fresh : x)) }));
      toast(done);
    } catch (e) { fail(e); } finally { setBusy(false); }
  };
  const shipContacts: ShipContactTools | undefined = manage ? {
    busy,
    actionsFor: (fv) => {
      const v = (S.vessels as RegisterVessel[]).find((x) => x.id === fv.id)!;
      return remote
        ? {
            onAdd: (c: ContactInput) => void changeShipContacts(v.id, () => addVesselContact(v.id, c), 'Contact added.'),
            onUpdate: (id: string, c: Partial<ContactInput>) => void changeShipContacts(v.id, () => updateVesselContact(id, c), 'Contact updated.'),
            onRemove: (id: string) => void changeShipContacts(v.id, () => removeVesselContact(id), 'Contact removed.'),
          }
        : {
            onAdd: (c: ContactInput) => { local.addShipContact(v, c); toast('Contact added.'); },
            onUpdate: (id: string, c: Partial<ContactInput>) => { local.updateShipContact(v, id, c); toast('Contact updated.'); },
            onRemove: (id: string) => { local.removeShipContact(v, id); toast('Contact removed.'); },
          };
    },
  } : undefined;

  /** Changes to a company's contacts are saved at once. The API's answer goes into the list that is on screen. */
  const changePeople = async (id: string, run: (list: ContactInfo[]) => Promise<ContactInfo[]>, done: string) => {
    setBusy(true);
    try {
      const next = await run(companies.find((c) => c.id === id)?.contacts ?? []);
      setRegister((r) => ({ ...r, companies: r.companies.map((c) => (c.id === id ? { ...c, contacts: next } : c)) }));
      toast(done);
    } catch (e) { fail(e); } finally { setBusy(false); }
  };
  const put = (l: ContactInfo[], c: ContactInfo) => [...l.map((x) => (c.main ? { ...x, main: false } : x)), c];
  const peopleActions = (id: string | null) => (id === null
    ? {
        onAdd: (c: ContactInput) => setDrafts((l) => addContact(l, `draft-${Date.now()}`, c)),
        onUpdate: (x: string, c: Partial<ContactInput>) => setDrafts((l) => changeContact(l, x, c)),
        onRemove: (x: string) => setDrafts((l) => removeContact(l, x)),
      }
    : remote
      ? {
          onAdd: (c: ContactInput) => void changePeople(id, async (l) => put(l, await addCompanyContact(id, c)), 'Contact added.'),
          onUpdate: (x: string, c: Partial<ContactInput>) => void changePeople(id, async (l) => { const saved = await updateCompanyContact(x, c); return l.map((y) => (y.id === x ? saved : saved.main ? { ...y, main: false } : y)); }, 'Contact updated.'),
          onRemove: (x: string) => void changePeople(id, async (l) => { await removeCompanyContact(x); return removeContact(l, x); }, 'Contact removed.'),
        }
      : {
          onAdd: (c: ContactInput) => { local.addCompanyContact(id, c); toast('Contact added.'); },
          onUpdate: (x: string, c: Partial<ContactInput>) => { local.updateCompanyContact(id, x, c); toast('Contact updated.'); },
          onRemove: (x: string) => { local.removeCompanyContact(id, x); toast('Contact removed.'); },
        });
  const inputOf = (c: ContactInfo): ContactInput => ({ name: c.name, role: c.role ?? undefined, email: c.email || undefined, phone: c.phone ?? undefined, main: c.main });

  const saveCompany = async (input: CompanyInput & { name: string }) => {
    if (!remote) {
      /* The same name twice only makes sense when the ship types tell the two apart. The API checks this for real companies. */
      const same = every.filter((c) => c.name.toLowerCase() === input.name.toLowerCase() && !(company && company !== 'new' && c.id === company.id));
      if (same.length && (company === 'new' || input.name !== company?.name)) {
        const mine = input.shipTypes ?? [];
        if (!mine.length) return toast(`${input.name} is already registered. If this is another company, choose its ${S.unit.toLowerCase()} types to tell them apart.`, 'error');
        if (same.some((c) => typesOf(c).some((t) => mine.includes(t)))) return toast(`${input.name} is already registered for one of these ${S.unit.toLowerCase()} types.`, 'error');
      }
      const c = local.saveCompany(company && company !== 'new' ? company.id : null, input);
      if (company === 'new') for (const d of drafts) local.addCompanyContact(c.id, inputOf(d));
      toast(company === 'new' ? `${c.name} added.` : `${input.name} updated.`);
      setCompany(null);
      return;
    }
    setBusy(true);
    try {
      if (company === 'new') {
        const c = await createCompany(scheme, input);
        let contacts = c.contacts ?? [];
        try { for (const d of drafts) contacts = put(contacts, await addCompanyContact(c.id, inputOf(d))); }
        finally { setRegister((r) => ({ ...r, companies: [...r.companies, { ...c, contacts }] })); }
        toast(`${c.name} added.`);
      } else if (company) {
        const c = await updateCompany(company.id, input);
        setRegister((r) => ({ companies: r.companies.map((x) => (x.id === c.id ? c : x)), vessels: r.vessels.map((v) => (v.companyId === c.id ? { ...v, company: c.name } : v)) }));
        toast(`${c.name} updated.`);
      }
      setCompany(null);
    } catch (e) { fail(e); } finally { setBusy(false); }
  };

  const needle = q.trim().toLowerCase();
  const matches = (c: Company) => !needle || [c.name, c.country, ...fleetAll.filter((v) => v.companyId === c.id || v.company === c.name).map((v) => `${v.name} ${v.ref} ${v.owner ?? ''}`), c.vat, c.email, ...(c.moreEmails ?? []), ...typesOf(c).map((t) => typeName(S, t)), ...(c.contacts ?? []).map((x) => `${x.name} ${x.email}`)].join(' ').toLowerCase().includes(needle);
  const shown = list.filter(matches);
  /** Each status option counts the companies the other filters leave. */
  const countOf = (f: Filter) => every.filter((c) => (f === 'all' || companyState(c) === f) && ofType(c) && matches(c)).length;
  const typeOptions = scheme === 'sea' ? S.shipTypes.map((t) => ({ value: t.id, label: t.name }))
    : [{ value: 'vessels', label: 'Companies with vessels' }, { value: 'terminal', label: `River cruise terminals (${terminals})` }];

  return (
    <>
      <PageHead icon="building" title="Companies" sub={`The companies whose ${S.units.toLowerCase()} Green Award certifies in the ${S.name.toLowerCase()} scheme: addresses, invoicing details and contacts. Click a row to see the company.${remote ? '' : ' Preview: company changes are kept in this browser.'}`}
        admin={manage ? <button className="btn primary" onClick={() => openForm('new')}>Add company</button> : null} />

      {company ? (
        <Modal title={company === 'new' ? 'Add a company' : `Edit ${company.name}`} onClose={() => setCompany(null)}>
          <CompanyForm company={company === 'new' ? undefined : company} shipTypes={S.shipTypes} unit={S.unit} units={S.units} sea={scheme === 'sea'} full={tools} busy={busy}
            fleetTypes={company === 'new' ? [] : [...new Set(fleetAll.filter((v) => v.companyId === company.id && v.active !== false).map((v) => v.type))]}
            onSave={(c) => void saveCompany(c)} onCancel={() => setCompany(null)}>
            {tools ? <VesselContacts embedded emailOptional unit="Company" title={company === 'new' ? 'the new company' : company.name} canEdit busy={busy}
              contacts={company === 'new' ? drafts : every.find((c) => c.id === company.id)?.contacts ?? []}
              note={company === 'new' ? undefined : 'Changes to contacts are saved right away.'}
              {...peopleActions(company === 'new' ? null : company.id)} /> : null}
          </CompanyForm>
        </Modal>
      ) : null}

      <ListToolbar count={`${shown.length} ${shown.length === 1 ? 'company' : 'companies'}`} onClear={filter !== 'active' || type !== 'all' || needle ? () => { setFilter('active'); setType('all'); setQ(''); } : undefined}>
        <SearchField value={q} onChange={setQ} placeholder={`Search company, ${S.unit.toLowerCase()} or contact`} label="Search companies" />
        <Segments label="Company status" value={filter} onChange={setFilter} options={FILTERS.map(([id, label]) => ({ id, label, count: countOf(id) }))} />
        <FilterChip label={scheme === 'sea' ? 'Ship type' : 'Kind'} value={type === 'all' ? '' : type} onChange={(v) => setType(v || 'all')} options={typeOptions} />
      </ListToolbar>

      <CompaniesTable companies={shown} lookup={every} typesOf={typesOf} typeName={(t) => typeName(S, t)} unit={S.units}
        certified={can(user, 'certificates.view') ? { ship: cert.ship, office: scheme === 'sea' ? cert.office : undefined } : undefined} vessels={fleetAll} showInactive={filter !== 'active'} resetKey={`${q}|${filter}|${type}`} openId={openId}
        empty={every.length ? 'No companies match your search and filters.' : 'No companies registered yet.'}
        onEdit={manage ? openForm : undefined}
        shipContacts={shipContacts} tagOf={tagOf} onShip={setShipId}
        onSetAccess={remote && manage ? async (contact, all, ids) => {
          try {
            const saved = await setContactVessels(contact.id, all, ids);
            setRegister((r) => ({ ...r, companies: r.companies.map((co) => ({ ...co, contacts: co.contacts?.map((x) => (x.id === saved.id ? { ...x, ...saved } : x)) })) }));
            toast(all ? `${contact.name} is now the contact for all ${S.units.toLowerCase()}.` : `${contact.name} is now the contact for ${ids.length} ${ids.length === 1 ? S.unit.toLowerCase() : S.units.toLowerCase()}.`);
          } catch (e) { fail(e); throw e; }
        } : undefined} />
      {openShip ? <ShipDocuments scheme={scheme} vessel={openShip} onClose={() => setShipId(null)} /> : null}
    </>
  );
}
