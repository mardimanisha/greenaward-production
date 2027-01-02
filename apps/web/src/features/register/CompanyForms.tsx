'use client';
/* eslint-disable @next/next/no-img-element -- small static flag images */

import { Fragment, useState } from 'react';
import { useSort } from '@/components/useSort';
import { Drawer } from '@/components/Drawer';
import { Icon } from '@/components/Icon';
import { countryCode } from '@/lib/flags';
import { MoreRows } from './Pager';
import { companyState, type Company, type ContactInfo, type ContactInput } from '@/lib/api-data';
import { certRank, type Certified } from '@/lib/certified';
import { VesselContacts } from './VesselContacts';

/** Lets an administrator edit the contacts of each ship from the company panel. */
export interface ShipContactTools {
  busy: boolean;
  actionsFor: (v: { id: string }) => { onAdd: (c: ContactInput) => void; onUpdate: (id: string, c: Partial<ContactInput>) => void; onRemove: (id: string) => void };
}
type FleetVessel = { id: string; name: string; ref?: string; owner?: string; companyId?: string; company: string; contacts?: ContactInfo[]; active?: boolean; type: string; invoiceEmails?: string[] };
/** What the list and the panel say about certificates. Left out for someone who may not see certificates. */
export interface CertifiedTools { ship: (v: { id: string }) => Certified; /** Seagoing only: the company's office certificate. */ office?: (c: Company) => Certified }

const STATE_LABEL = { active: 'Active', inactive: 'Inactive' } as const;
const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });

/** The country's flag as a small image (emoji flags do not show on Windows). Nothing is shown for a name that is not a country. */
function Flag({ country }: { country: string }) {
  const code = countryCode(country)?.toLowerCase();
  const [failed, setFailed] = useState(false);
  if (!code || failed) return null;
  return <img src={`https://flagcdn.com/w40/${code}.png`} srcSet={`https://flagcdn.com/w80/${code}.png 2x`} width={20} height={15} alt="" className="co-flag" onError={() => setFailed(true)} />;
}

/** A company's or ship's standing as a solid badge: green active, red inactive. */
export function StatusBadge({ state }: { state: 'active' | 'inactive' }) {
  return <span className={`co-badge ${state}`}>{STATE_LABEL[state]}</span>;
}
/** Certified or not, with the date it ends or why not. */
export function CertifiedBadge({ is }: { is: Certified }) {
  return <div className="co-cert"><span className={`co-badge ${is.tone}`}>{is.label}</span>{is.detail ? <span className="small muted">{is.detail}</span> : null}</div>;
}
type Row = Company;

/** The company register: one fixed-height row per company, paged. Clicking a row opens the company in a side panel; "Edit" opens the form. */
export function CompaniesTable({ companies, lookup, unit, vessels = [], typesOf, typeName, certified, showInactive = true, openId, resetKey, empty, onEdit, onSetAccess, shipContacts, tagOf, onShip }: {
  /** Opens the data of a ship listed for a company. */
  onShip?: (vesselId: string) => void;
  /** A short tag after the company's name, such as "Ship Waste only". */
  tagOf?: (c: Company) => string | undefined;
  companies: Row[]; unit: string; vessels?: FleetVessel[];
  /** The ship types of a company, by id: the ones it is registered for and those of its ships. */
  typesOf: (c: Company) => string[]; typeName: (id: string) => string; certified?: CertifiedTools;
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
  /* Endless scrolling: the first rows, then more as the end of the list comes into view. A new search starts at the top. */
  const STEP = 40;
  const [count, setCount] = useState(STEP);
  const listKey = `${resetKey ?? ''}`;
  const [listSeen, setListSeen] = useState(listKey);
  if (listSeen !== listKey) { setListSeen(listKey); setCount(STEP); }
  // A company linked from elsewhere (a ship, the search) opens in the panel, and its page of the list is shown once the register has loaded.
  const [linkSeen, setLinkSeen] = useState(openId);
  if (linkSeen !== openId) { setLinkSeen(openId); if (openId) setOpen(openId); }
  const [linked, setLinked] = useState<string | null>(null);
  const linkedAt = openId && linked !== openId ? companies.findIndex((c) => c.id === openId) : -1;
  if (openId && linkedAt >= 0) { setLinked(openId); setCount((n) => Math.max(n, linkedAt + 1)); }

  const sort = useSort<Company>();
  const typesText = (c: Company) => typesOf(c).map(typeName).join(', ');
  const shownCompany = (lookup ?? companies).find((c) => c.id === open);
  const fleetOf = (c: Company) => vessels.filter((v) => (v.companyId ? v.companyId === c.id : v.company === c.name) && (showInactive || v.active !== false)).sort(byName);
  const ownersOf = (fleet: FleetVessel[]) => {
    const count = new Map<string, number>();
    for (const v of fleet) if (v.owner) count.set(v.owner, (count.get(v.owner) ?? 0) + 1);
    return [...count.entries()].sort((a, b) => b[1] - a[1]).map(([n]) => n);
  };

  return (
    <>
      <div className="tablewrap rl">
        <table className={`co-table co-list${certified ? '' : ' plain'}`}>
          <colgroup>
            <col style={{ width: '24%' }} /><col style={{ width: 112 }} />{certified ? <col style={{ width: 172 }} /> : null}
            <col style={{ width: '10%' }} /><col style={{ width: '18%' }} /><col style={{ width: '15%' }} /><col style={{ width: 84 }} /><col style={{ width: onEdit ? 112 : 56 }} />
          </colgroup>
          <thead><tr>{sort.th('Company', (c) => c.name)}{sort.th('Status', (c) => companyState(c))}{certified ? sort.th(certified.office ? 'Office certificate' : 'Certified', (c) => (certified.office ? certRank(certified.office(c)) : fleetOf(c).filter((v) => certified.ship(v).yes).length), certified.office ? { steps: ['Certified', 'Not certified'] } : {}) : null}{sort.th('Country', (c) => c.country)}{sort.th('Contact', (c) => (c.contacts?.find((x) => x.main) ?? c.contacts?.[0])?.name)}{sort.th('Owner', (c) => ownersOf(fleetOf(c))[0])}{sort.th(unit, (c) => fleetOf(c).length, { className: 'mid' })}<th className="act pin"><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>
            {sort.rows(companies).slice(0, count).map((c) => {
              const main = c.contacts?.find((x) => x.main) ?? c.contacts?.[0];
              const fleet = fleetOf(c);
              const owners = ownersOf(fleet);
              return (
                <tr key={c.id} id={`co-row-${c.id}`} className="ux-click" onClick={() => setOpen(c.id)}>
                  <td data-label="Company"><div className="co-cell" title={[c.name, typesText(c)].filter(Boolean).join(' · ')}><span className="p"><button type="button" className="ux-rowlink" aria-label={`Details of ${c.name}`} onClick={(e) => { e.stopPropagation(); setOpen(c.id); }}>{c.name}</button>{tagOf?.(c) ? <> <span className="pill neutral" title="Its ships only take part in the Ship Waste module, not in Green Award certification">{tagOf(c)}</span></> : null}</span><span className="s">{typesText(c) || 'No type recorded'}</span></div></td>
                  <td data-label="Status"><StatusBadge state={companyState(c)} /></td>
                  {certified ? <td data-label={certified.office ? 'Office certificate' : 'Certified'}>{certified.office ? <CertifiedBadge is={certified.office(c)} /> : <CertifiedCount fleet={fleet} of={certified.ship} />}</td> : null}
                  <td data-label="Country"><div className="co-one" title={c.country ?? ''}>{c.country ?? '–'}</div></td>
                  <td data-label="Contact">{main ? <div className="co-cell" title={`${main.name} ${main.email}`}><span>{main.name}</span><span className="s">{main.email || main.phone || ''}</span></div> : <span className="muted">–</span>}</td>
                  <td data-label="Owner">{owners.length ? (
                    <div className="co-owner"><span className="co-one" title={owners.join(', ')}>{owners[0]}</span>{owners.length > 1 ? <span className="tag" title={owners.join(', ')}>+{owners.length - 1}</span> : null}</div>
                  ) : <span className="muted">–</span>}</td>
                  <td data-label={unit} className="num mid">{fleet.length}</td>
                  <td data-label="" className="act pin actions">{onEdit ? <button className="btn sm" onClick={(e) => { e.stopPropagation(); onEdit(c); }} aria-label={`Edit ${c.name}`}>Edit</button> : null}<span className="ux-chev" aria-hidden="true"><Icon n="caretR" s={16} /></span></td>
                </tr>
              );
            })}
            {!companies.length && empty ? <tr><td data-label="" colSpan={certified ? 8 : 7} className="empty" style={{ height: 80, textAlign: 'center' }}>{empty}</td></tr> : null}
          </tbody>
        </table>
      </div>

      <MoreRows total={companies.length} shown={count} onMore={() => setCount((n) => n + STEP)} label="companies" />

      {shownCompany ? (
        <CompanyDrawer company={shownCompany} types={typesOf(shownCompany).map(typeName)} typeName={typeName} certified={certified} unit={unit} fleet={fleetOf(shownCompany)} onClose={() => setOpen(null)}
          onEdit={onEdit ? () => { setOpen(null); onEdit(shownCompany); } : undefined} onSetAccess={onSetAccess} shipContacts={shipContacts} onShip={onShip} />
      ) : null}
    </>
  );
}

/** How many of a company's ships are certified now. */
function CertifiedCount({ fleet, of }: { fleet: FleetVessel[]; of: CertifiedTools['ship'] }) {
  if (!fleet.length) return <span className="muted">–</span>;
  const n = fleet.filter((v) => of(v).yes).length;
  return <span className={`co-badge ${n === fleet.length ? 'good' : n ? 'warn' : 'neutral'}`}>{n} of {fleet.length} certified</span>;
}

/** One company in a panel from the right: overview, addresses, contacts and ships. */
function CompanyDrawer({ company: c, types, typeName, certified, unit, fleet, onClose, onEdit, onSetAccess, shipContacts, onShip }: {
  onShip?: (vesselId: string) => void;
  company: Row; types: string[]; typeName: (id: string) => string; certified?: CertifiedTools; unit: string; fleet: FleetVessel[]; onClose: () => void; onEdit?: () => void;
  onSetAccess?: (contact: ContactInfo, allVessels: boolean, vesselIds: string[]) => Promise<void>;
  shipContacts?: ShipContactTools;
}) {
  const [shipOpen, setShipOpen] = useState<string | null>(null);
  const sort = useSort<FleetVessel>();
  const dash = (v: string | null | undefined) => v || '–';
  const overview: [string, string | null | undefined][] = [[`${unit.replace(/s$/, '')} types`, types.join(', ')], ['Country', c.country], ['Email', [c.email, ...(c.moreEmails ?? [])].filter(Boolean).join('\n')], ['Phone', c.phone], ['Website', c.website], ['VAT number', c.vat], ['Registration number', c.registration], ['IMO company number', c.imoNumber]];
  const addresses: [string, string | null | undefined][] = [['Address', c.address], ['Postal address', c.postalAddress || (c.address ? 'Same as the address' : null)], ['Invoice address', c.invoiceAddress || (c.address ? 'Same as the address' : null)], ['Invoice email', [c.invoiceEmail, ...(c.moreInvoiceEmails ?? [])].filter(Boolean).join('\n')]];
  return (
    <Drawer className="co-drawer" label={c.name} onClose={onClose}>
        <div className="co-head">
          <div style={{ minWidth: 0 }}>
            <div className="small muted">Company</div>
            <h2>{c.name}</h2>
            <div className="meta">
              {c.country ? <span className="co-country"><Flag country={c.country} />{c.country}</span> : null}
              <StatusBadge state={companyState(c)} />
              <span className="pill neutral">{fleet.length} {fleet.length === 1 ? unit.replace(/s$/, '').toLowerCase() : unit.toLowerCase()}</span>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            {onEdit ? <button className="btn sm" onClick={onEdit}>Edit</button> : null}
            <button className="co-x" onClick={onClose} aria-label="Close" title="Close"><Icon n="close" s={20} /></button>
          </div>
        </div>

        {certified ? (
          <section className="co-sec"><h3>Certified</h3>
            <dl className="card co-dl">
              {certified.office ? <div><dt>Company (office certificate)</dt><dd><CertifiedBadge is={certified.office(c)} /></dd></div> : null}
              <div><dt>{unit}</dt><dd><CertifiedCount fleet={fleet} of={certified.ship} /></dd></div>
            </dl>
          </section>
        ) : null}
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
                <thead><tr>{sort.th(unit.replace(/s$/, ''), (v) => v.name)}{certified ? sort.th('Certified', (v) => certRank(certified.ship(v)), { steps: ['Certified', 'Not certified'] }) : null}{sort.th('Owner', (v) => v.owner)}{sort.th('Contact', (v) => (v.contacts?.find((x) => x.main) ?? v.contacts?.[0])?.name)}{shipContacts ? <th><span className="sr-only">Actions</span></th> : null}</tr></thead>
                <tbody>
                  {sort.rows(fleet).map((v) => {
                    const k = v.contacts?.find((x) => x.main) ?? v.contacts?.[0];
                    const mainContact = c.contacts?.find((x) => x.main) ?? c.contacts?.[0];
                    return (
                      <Fragment key={v.id}>
                        <tr>
                          <td>{onShip ? <button type="button" className="link-btn" style={{ fontWeight: 700 }} title={`Open the data of ${v.name}`} onClick={() => onShip(v.id)}>{v.name}</button> : <b>{v.name}</b>}<span className="sub">{typeName(v.type)}</span><span className="sub mono">{v.ref}{v.active === false ? ' · inactive' : ''}</span>{v.invoiceEmails?.length ? <span className="sub">Invoices to {v.invoiceEmails.join(', ')}</span> : null}</td>
                          {certified ? <td><CertifiedBadge is={certified.ship(v)} /></td> : null}
                          <td>{v.owner ?? '–'}</td>
                          <td>{k ? <>{k.name}<span className="sub">{[k.email, k.phone].filter(Boolean).join(' · ')}</span></> : <span className="muted">Company contact</span>}</td>
                          {shipContacts ? <td><button className="btn sm" aria-label={`${shipOpen === v.id ? 'Hide' : 'Edit'} contacts of ${v.name}`} aria-expanded={shipOpen === v.id} onClick={() => setShipOpen(shipOpen === v.id ? null : v.id)}>{shipOpen === v.id ? 'Hide contacts' : 'Edit contacts'}</button></td> : null}
                        </tr>
                        {shipContacts && shipOpen === v.id ? (
                          <tr><td colSpan={5}>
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
            <button className="btn sm primary" disabled={busy || (!edit.all && !edit.ids.length)} onClick={save}>Save</button>
            <button className="btn sm cancel" onClick={() => setEdit(null)}>Cancel</button>
          </div>
        </fieldset>
      ) : null}
    </div>
  );
}
