'use client';

import { useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import type { SchemeKey } from '@gaf/checklist-schema';
import { PageHead } from '@/components/PageHead';
import { Icon } from '@/components/Icon';
import { Modal } from '@/components/Modal';
import { useWorkspace } from '@/lib/platform';
import { can } from '@/lib/access';
import { addVesselContact, createCompany, getVessel, removeVesselContact, setContactVessels, updateCompany, updateVesselContact, type Company, type CompanyInput, type CompanyState, type ContactInput, type RegisterVessel } from '@/lib/api-data';
import { useLocalRegister } from '@/lib/register-local';
import { CompaniesTable, CompanyForm, type ShipContactTools } from './CompanyForms';

const FILTERS: ['all' | CompanyState, string][] = [['all', 'All companies'], ['active', 'Active'], ['inactive', 'Inactive'], ['withdrawn', 'Withdrawn']];

/**
 * The company register: addresses, invoicing details and contacts of the companies whose ships Green Award certifies.
 * Saved in the API when the console is connected to it; in the preview, changes are kept in this browser.
 */
export function CompaniesPage({ scheme }: { scheme: SchemeKey }) {
  const { S, user, remote, companies, setRegister, toast } = useWorkspace(scheme);
  const manage = can(user, 'register.manage');
  const local = useLocalRegister(scheme, S.vessels);
  const [filter, setFilter] = useState<'all' | CompanyState>('active');
  const list = remote ? companies.filter((c) => filter === 'all' || (c.state ?? 'active') === filter) : local.companies;
  const fleetAll = useMemo<RegisterVessel[]>(() => (remote ? (S.vessels as RegisterVessel[]) : (S.vessels as RegisterVessel[]).map((v) => ({ ...v, contacts: local.shipContacts(v) }))),
    [remote, S.vessels, local]);
  const openId = useSearchParams().get('id');
  const [company, setCompany] = useState<Company | 'new' | null>(null);
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState('');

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

  const saveCompany = async (input: CompanyInput & { name: string }) => {
    if (!remote) {
      const c = local.saveCompany(company && company !== 'new' ? company.id : null, input);
      toast(company === 'new' ? `${c.name} added.` : `${input.name} updated.`);
      setCompany(null);
      return;
    }
    setBusy(true);
    try {
      if (company === 'new') {
        const c = await createCompany(scheme, input);
        setRegister((r) => ({ ...r, companies: [...r.companies, c] }));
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
  const shown = list.filter((c) => !needle || [c.name, c.country, ...fleetAll.filter((v) => v.companyId === c.id || v.company === c.name).map((v) => `${v.name} ${v.ref} ${v.owner ?? ''}`), c.vat, c.email, ...(c.contacts ?? []).map((x) => `${x.name} ${x.email}`)].join(' ').toLowerCase().includes(needle));

  return (
    <>
      <PageHead icon="building" title="Companies" sub={`The companies whose ${S.units.toLowerCase()} Green Award certifies in the ${S.name.toLowerCase()} scheme: addresses, invoicing details and contacts.`}
        admin={manage ? <button className="btn primary" onClick={() => setCompany('new')}>Add company</button> : null} />

      {company ? (
        <Modal title={company === 'new' ? 'Add a company' : `Edit ${company.name}`} onClose={() => setCompany(null)}>
          <CompanyForm company={company === 'new' ? undefined : company} busy={busy} onSave={(c) => void saveCompany(c)} onCancel={() => setCompany(null)} />
        </Modal>
      ) : null}

      <div className="co-toolbar">
        {remote ? (
          <div className="seg" role="group" aria-label="Company status">
            {FILTERS.map(([id, label]) => <button key={id} className={filter === id ? 'on' : ''} onClick={() => setFilter(id)}>{label}</button>)}
          </div>
        ) : null}
        <div className="co-search">
          <Icon n="search" s={17} />
          <input className="input" id="coq" aria-label="Search companies" placeholder={`Search company, owner, ${S.unit.toLowerCase()}, country, contact`} value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>
      {remote ? <p className="co-note">Showing {shown.length} of {companies.length} companies{filter === 'all' ? '' : ` (${filter} only)`}.</p>
        : <p className="co-note">Preview: company changes are kept in this browser.</p>}

      <CompaniesTable companies={shown} lookup={remote ? companies : list} unit={S.units} vessels={fleetAll} showInactive={filter !== 'active'} resetKey={`${q}|${filter}`} openId={openId}
        empty={list.length ? 'No companies match your search.' : 'No companies registered yet.'}
        onEdit={manage ? (c) => setCompany(c) : undefined}
        shipContacts={shipContacts}
        onSetAccess={remote && manage ? async (contact, all, ids) => {
          try {
            const saved = await setContactVessels(contact.id, all, ids);
            setRegister((r) => ({ ...r, companies: r.companies.map((co) => ({ ...co, contacts: co.contacts?.map((x) => (x.id === saved.id ? { ...x, ...saved } : x)) })) }));
            toast(all ? `${contact.name} is now the contact for all ${S.units.toLowerCase()}.` : `${contact.name} is now the contact for ${ids.length} ${ids.length === 1 ? S.unit.toLowerCase() : S.units.toLowerCase()}.`);
          } catch (e) { fail(e); throw e; }
        } : undefined} />
    </>
  );
}
