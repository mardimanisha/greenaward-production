'use client';
/* eslint-disable @next/next/no-img-element -- small static flag images */

import { Fragment, useState } from 'react';
import { Drawer } from '@/components/Drawer';
import { Icon } from '@/components/Icon';
import { countryCode } from '@/lib/flags';
import { Pager } from './Pager';
import type { Company, CompanyInput, ContactInfo, ContactInput } from '@/lib/api-data';
import { VesselContacts } from './VesselContacts';

/** Lets an administrator edit the contacts of each ship from the company panel. */
export interface ShipContactTools {
  busy: boolean;
  actionsFor: (v: { id: string }) => { onAdd: (c: ContactInput) => void; onUpdate: (id: string, c: Partial<ContactInput>) => void; onRemove: (id: string) => void };
}
type FleetVessel = { id: string; name: string; ref?: string; owner?: string; companyId?: string; company: string; contacts?: ContactInfo[]; active?: boolean };

const FIELDS: [keyof CompanyInput, string][] = [
  ['country', 'Country'], ['address', 'Address'], ['postalAddress', 'Postal address'], ['invoiceAddress', 'Invoice address'], ['invoiceEmail', 'Invoice email'],
  ['vat', 'VAT number'], ['registration', 'Registration number'], ['imoNumber', 'IMO company number'], ['website', 'Website'], ['phone', 'Phone'], ['email', 'Email'],
];

const DETAIL_FIELDS: [keyof Company, string][] = [
  ['address', 'Address'], ['postalAddress', 'Postal address'], ['invoiceAddress', 'Invoice address'], ['invoiceEmail', 'Invoice email'],
  ['registration', 'Registration number'], ['imoNumber', 'IMO company number'], ['website', 'Website'], ['phone', 'Phone'], ['email', 'Email'],
];

/** The fields to add or edit a company; shown in a dialog by the page. Empty fields are left out. */
export function CompanyForm({ company, busy, onSave, onCancel }: { company?: Company; busy: boolean; onSave: (c: CompanyInput & { name: string }) => void; onCancel: () => void }) {
  const [v, setV] = useState<Record<string, string>>(() => ({ name: company?.name ?? '', ...Object.fromEntries(FIELDS.map(([k]) => [k, (company?.[k] as string | null) ?? ''])) }));
  /* Checked here so a mistyped address is corrected before invoices or certificates go to it. Both fields stay optional. */
  const [tried, setTried] = useState(false);
  const bad: Record<string, string> = {};
  for (const k of ['email', 'invoiceEmail']) if (v[k].trim() && !/^\S+@\S+\.\S+$/.test(v[k].trim())) bad[k] = 'Enter an email address like name@company.com.';
  if (v.vat.trim() && !/^[A-Za-z0-9][A-Za-z0-9 .\-/]{3,19}$/.test(v.vat.trim())) bad.vat = 'Enter the VAT number with letters and digits only, like NL123456789B01.';
  const submit = () => {
    if (Object.keys(bad).length) { setTried(true); document.getElementById(`co-${Object.keys(bad)[0]}`)?.focus(); return; }
    onSave({ name: v.name.trim(), ...Object.fromEntries(FIELDS.map(([k]) => [k, v[k].trim()]).filter(([k, x]) => x || (company && company[k as keyof Company]))) } as CompanyInput & { name: string });
  };
  return (
    <>
      <div className="grid2">
        <div className="field"><label htmlFor="co-name">Name (required)</label><input className="input" id="co-name" required value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></div>
        {FIELDS.map(([k, label]) => (
          <div className="field" key={k}><label htmlFor={`co-${k}`}>{label}</label><input className="input" id={`co-${k}`} value={v[k]} aria-invalid={tried && !!bad[k]} aria-describedby={tried && bad[k] ? `co-${k}-error` : undefined} onChange={(e) => setV({ ...v, [k]: e.target.value })} />
            {tried && bad[k] ? <span className="pill bad" role="alert" id={`co-${k}-error`} style={{ justifySelf: 'start' }}>{bad[k]}</span> : null}</div>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 8 }}><button className="btn" onClick={onCancel}>Cancel</button><button className="btn primary" disabled={busy || v.name.trim().length < 2} onClick={submit}>{company ? 'Save changes' : 'Add company'}</button>{v.name.trim().length < 2 ? <span className="hint" style={{ alignSelf: 'center' }}>Enter the company name to save.</span> : null}</div>
    </>
  );
}

const STATE_LABEL = { active: 'Active', inactive: 'Inactive', withdrawn: 'Withdrawn' } as const;

/** The country's flag as a small image (emoji flags do not show on Windows). Nothing is shown for a name that is not a country. */
function Flag({ country }: { country: string }) {
  const code = countryCode(country)?.toLowerCase();
  const [failed, setFailed] = useState(false);
  if (!code || failed) return null;
  return <img src={`https://flagcdn.com/w40/${code}.png`} srcSet={`https://flagcdn.com/w80/${code}.png 2x`} width={20} height={15} alt="" className="co-flag" onError={() => setFailed(true)} />;
}

/** A company's standing as a solid badge: green active, red inactive, amber withdrawn. */
export function StatusBadge({ state }: { state: 'active' | 'inactive' | 'withdrawn' }) {
  return <span className={`co-badge ${state}`}>{STATE_LABEL[state]}</span>;
}
type Row = Company & { active?: boolean; state?: 'active' | 'inactive' | 'withdrawn' };

/** The company register: one fixed-height row per company, paged. "Details" opens the company in a side panel. */
export function CompaniesTable({ companies, lookup, unit, vessels = [], showInactive = true, openId, resetKey, empty, onEdit, onSetAccess, shipContacts }: {
  companies: Row[]; unit: string; vessels?: FleetVessel[];
  /** Every company that may be opened, including ones the current filter or search hides. Defaults to `companies`. */
  lookup?: Row[];
  /** When false, ships that are no longer certified are left out of each company's list. */
  showInactive?: boolean;
  /** A company to show opened, e.g. when linked from its ship. */
  openId?: string | null;
  /** Changing this (a new search or filter) returns to the first page. */
  resetKey?: string;
  /** Shown when there are no rows. */
  empty?: string;
  onEdit?: (c: Company) => void;
  /** Given when the console is connected and the user may manage the register. */
  onSetAccess?: (contact: ContactInfo, allVessels: boolean, vesselIds: string[]) => Promise<void>;
  /** Given when ship contacts can be edited here (the administrator, not the read-only register). */
  shipContacts?: ShipContactTools;
}) {
  const [open, setOpen] = useState<string | null>(openId ?? null);
  const [size, setSize] = useState(10);
  const [page, setPage] = useState(0);
  const listKey = `${resetKey ?? ''}|${size}`;
  const [listSeen, setListSeen] = useState(listKey);
  if (listSeen !== listKey) { setListSeen(listKey); setPage(0); }
  // A company linked from elsewhere (a ship, the search) opens in the panel, and its page of the list is shown once the register has loaded.
  const [linkSeen, setLinkSeen] = useState(openId);
  if (linkSeen !== openId) { setLinkSeen(openId); if (openId) setOpen(openId); }
  const [linked, setLinked] = useState<string | null>(null);
  const linkedAt = openId && linked !== openId ? companies.findIndex((c) => c.id === openId) : -1;
  if (openId && linkedAt >= 0) { setLinked(openId); setPage(Math.floor(linkedAt / size)); }

  const pages = Math.max(1, Math.ceil(companies.length / size));
  const at = Math.min(page, pages - 1);
  const rows = companies.slice(at * size, at * size + size);
  const showStatus = companies.some((c) => c.state);
  const shownCompany = (lookup ?? companies).find((c) => c.id === open);
  const fleetOf = (c: Company) => vessels.filter((v) => (v.companyId ? v.companyId === c.id : v.company === c.name) && (showInactive || v.active !== false));
  const ownersOf = (fleet: FleetVessel[]) => {
    const count = new Map<string, number>();
    for (const v of fleet) if (v.owner) count.set(v.owner, (count.get(v.owner) ?? 0) + 1);
    return [...count.entries()].sort((a, b) => b[1] - a[1]).map(([n]) => n);
  };

  return (
    <>
      <div className="tablewrap">
        <table className="co-table">
          <colgroup>
            <col style={{ width: showStatus ? '24%' : '27%' }} /><col style={{ width: '11%' }} /><col style={{ width: showStatus ? '21%' : '24%' }} /><col style={{ width: showStatus ? '20%' : '22%' }} />
            {showStatus ? <col style={{ width: 118 }} /> : null}<col style={{ width: '6%' }} /><col style={{ width: 112 }} />
          </colgroup>
          <thead><tr><th>Company</th><th>Country</th><th>Contact</th><th>Owner</th>{showStatus ? <th>Status</th> : null}<th className="num">{unit}</th><th className="act"><span className="sr-only">Details</span></th></tr></thead>
          <tbody>
            {rows.map((c) => {
              const main = c.contacts?.find((x) => x.main) ?? c.contacts?.[0];
              const fleet = fleetOf(c);
              const owners = ownersOf(fleet);
              return (
                <tr key={c.id} id={`co-row-${c.id}`}>
                  <td><div className="co-one co-name" title={c.name}>{c.name}</div></td>
                  <td><div className="co-one" title={c.country ?? ''}>{c.country ?? '–'}</div></td>
                  <td>{main ? <div className="co-cell" title={`${main.name} ${main.email}`}><span>{main.name}</span><span className="s">{main.email || main.phone || ''}</span></div> : <span className="muted">–</span>}</td>
                  <td>{owners.length ? (
                    <div className="co-owner"><span className="co-one" title={owners.join(', ')}>{owners[0]}</span>{owners.length > 1 ? <span className="tag" title={owners.join(', ')}>+{owners.length - 1}</span> : null}</div>
                  ) : <span className="muted">–</span>}</td>
                  {showStatus ? <td>{c.state ? <StatusBadge state={c.state} /> : null}</td> : null}
                  <td className="num">{fleet.length}</td>
                  <td className="act"><button className="btn sm" onClick={() => setOpen(c.id)} aria-label={`Details of ${c.name}`}>Details <Icon n="caretR" s={14} /></button></td>
                </tr>
              );
            })}
            {!companies.length && empty ? <tr><td colSpan={showStatus ? 7 : 6} className="empty" style={{ height: 80, textAlign: 'center' }}>{empty}</td></tr> : null}
          </tbody>
        </table>
      </div>

      <Pager total={companies.length} size={size} page={at} onSize={setSize} onPage={setPage} label="Companies per page" />

      {shownCompany ? (
        <CompanyDrawer company={shownCompany} unit={unit} fleet={fleetOf(shownCompany)} onClose={() => setOpen(null)}
          onEdit={onEdit ? () => { setOpen(null); onEdit(shownCompany); } : undefined} onSetAccess={onSetAccess} shipContacts={shipContacts} />
      ) : null}
    </>
  );
}

/** One company in a panel from the right: overview, addresses, contacts and ships. */
function CompanyDrawer({ company: c, unit, fleet, onClose, onEdit, onSetAccess, shipContacts }: {
  company: Row; unit: string; fleet: FleetVessel[]; onClose: () => void; onEdit?: () => void;
  onSetAccess?: (contact: ContactInfo, allVessels: boolean, vesselIds: string[]) => Promise<void>;
  shipContacts?: ShipContactTools;
}) {
  const [shipOpen, setShipOpen] = useState<string | null>(null);
  const dash = (v: string | null | undefined) => v || '–';
  const overview: [string, string | null | undefined][] = [['Email', c.email], ['Phone', c.phone], ['Website', c.website], ['VAT number', c.vat], ['Registration number', c.registration], ['IMO company number', c.imoNumber]];
  const addresses: [string, string | null | undefined][] = [['Address', c.address], ['Postal address', c.postalAddress], ['Invoice address', c.invoiceAddress], ['Invoice email', c.invoiceEmail]];
  return (
    <Drawer className="co-drawer" label={c.name} onClose={onClose}>
        <div className="co-head">
          <div style={{ minWidth: 0 }}>
            <div className="small muted">Company</div>
            <h2>{c.name}</h2>
            <div className="meta">
              {c.country ? <span className="co-country"><Flag country={c.country} />{c.country}</span> : null}
              {c.state ? <StatusBadge state={c.state} /> : null}
              <span className="pill neutral">{fleet.length} {fleet.length === 1 ? unit.replace(/s$/, '').toLowerCase() : unit.toLowerCase()}</span>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            {onEdit ? <button className="btn sm" onClick={onEdit}>Edit</button> : null}
            <button className="co-x" onClick={onClose} aria-label="Close" title="Close"><Icon n="close" s={20} /></button>
          </div>
        </div>

        <section className="co-sec"><h3>Overview</h3>
          <dl className="card co-dl">{overview.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{dash(v)}</dd></div>)}</dl>
        </section>
        <section className="co-sec"><h3>Addresses</h3>
          <dl className="card co-dl">{addresses.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{dash(v)}</dd></div>)}</dl>
        </section>

        <section className="co-sec"><h3>Contacts</h3>
          {c.contacts?.length ? (
            <div className="co-people">
              {c.contacts.map((x) => (
                <div key={x.id} className="card co-person">
                  <div className="n">{x.name}{x.main ? <span className="pill brand">Main</span> : null}</div>
                  <div className="d">{[x.role, x.email, x.phone].filter(Boolean).join(' · ')}</div>
                  <ContactVessels contact={x} unit={unit} fleet={fleet} onSave={onSetAccess} />
                </div>
              ))}
            </div>
          ) : <div className="muted small">No contacts recorded.</div>}
        </section>

        <section className="co-sec co-ships"><h3>{unit} ({fleet.length})</h3>
          {fleet.length ? (
            <div className="tablewrap">
              <table>
                <thead><tr><th>{unit.replace(/s$/, '')}</th><th>Owner</th><th>Contact</th>{shipContacts ? <th><span className="sr-only">Actions</span></th> : null}</tr></thead>
                <tbody>
                  {fleet.map((v) => {
                    const k = v.contacts?.find((x) => x.main) ?? v.contacts?.[0];
                    const mainContact = c.contacts?.find((x) => x.main) ?? c.contacts?.[0];
                    return (
                      <Fragment key={v.id}>
                        <tr>
                          <td><b>{v.name}</b><span className="sub mono">{v.ref}{v.active === false ? ' · withdrawn' : ''}</span></td>
                          <td>{v.owner ?? '–'}</td>
                          <td>{k ? <>{k.name}<span className="sub">{[k.email, k.phone].filter(Boolean).join(' · ')}</span></> : <span className="muted">Company contact</span>}</td>
                          {shipContacts ? <td><button className="btn sm" aria-label={`${shipOpen === v.id ? 'Hide' : 'Edit'} contacts of ${v.name}`} aria-expanded={shipOpen === v.id} onClick={() => setShipOpen(shipOpen === v.id ? null : v.id)}>{shipOpen === v.id ? 'Hide contacts' : 'Edit contacts'}</button></td> : null}
                        </tr>
                        {shipContacts && shipOpen === v.id ? (
                          <tr><td colSpan={4}>
                            <VesselContacts embedded unit={unit.replace(/s$/, '')} title={v.name} contacts={v.contacts ?? []} fallback={mainContact} canEdit busy={shipContacts.busy} {...shipContacts.actionsFor(v)} />
                          </td></tr>
                        ) : null}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : <div className="muted small">None registered.</div>}
        </section>
    </Drawer>
  );
}

/** Company-to-vessel access for one company contact: all the company's vessels, or the ones ticked. */
function ContactVessels({ contact, unit, fleet, onSave }: { contact: ContactInfo; unit: string; fleet: FleetVessel[]; onSave?: (c: ContactInfo, all: boolean, ids: string[]) => Promise<void> }) {
  const [edit, setEdit] = useState<{ all: boolean; ids: string[] } | null>(null);
  const [busy, setBusy] = useState(false);
  if (contact.allVessels === undefined) return null;
  const names = (contact.vesselIds ?? []).map((id) => fleet.find((v) => v.id === id)?.name ?? '?');
  const units = unit.toLowerCase();
  const save = async () => {
    if (!edit || !onSave) return;
    setBusy(true);
    try { await onSave(contact, edit.all, edit.ids); setEdit(null); } catch { /* the page shows why */ } finally { setBusy(false); }
  };
  return (
    <div className="small" style={{ margin: '2px 0 6px' }}>
      <span className="muted">Contact for: </span>{contact.allVessels ? `all ${units}` : names.join(', ')}
      {onSave && !contact.main && !edit ? <> <button className="btn sm" onClick={() => setEdit({ all: !!contact.allVessels, ids: contact.vesselIds ?? [] })} aria-label={`Choose ${units} for ${contact.name}`}>Choose {units}</button></> : null}
      {edit ? (
        <fieldset style={{ border: '1px solid var(--line, #DCE4EA)', borderRadius: 6, padding: '6px 10px', marginTop: 6 }}>
          <legend className="small">{`${contact.name} is the contact for`}</legend>
          <label style={{ display: 'block' }}><input type="radio" checked={edit.all} onChange={() => setEdit({ ...edit, all: true })} /> All {units}, including new ones</label>
          <label style={{ display: 'block' }}><input type="radio" checked={!edit.all} onChange={() => setEdit({ ...edit, all: false })} /> Only these:</label>
          <div style={{ paddingLeft: 20 }}>
            {fleet.map((v) => (
              <label key={v.id} style={{ display: 'block' }}>
                <input type="checkbox" disabled={edit.all} checked={!edit.all && edit.ids.includes(v.id)}
                  onChange={(e) => setEdit({ ...edit, ids: e.target.checked ? [...edit.ids, v.id] : edit.ids.filter((x) => x !== v.id) })} /> {v.name}
              </label>
            ))}
            {!fleet.length ? <span className="muted">This company has no {units} yet.</span> : null}
          </div>
          <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
            <button className="btn sm" onClick={() => setEdit(null)}>Cancel</button>
            <button className="btn sm primary" disabled={busy || (!edit.all && !edit.ids.length)} onClick={save}>Save</button>
          </div>
        </fieldset>
      ) : null}
    </div>
  );
}
