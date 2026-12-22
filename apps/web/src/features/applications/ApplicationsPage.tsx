'use client';

import { useSearchParams } from 'next/navigation';
import { useRouter } from '@/lib/nav-progress';
import { useMemo, useState } from 'react';
import { ApiError } from '@gaf/auth';
import type { SchemeKey, WasteRecord } from '@gaf/checklist-schema';
import { decideApplication, loadInvoices } from '@/lib/api-data';
import { applicationFee, currentCerts, daysFrom, invoices, money } from '@/lib/operations';
import { useOps } from '@/lib/ops-store';
import { useLocalRegister } from '@/lib/register-local';
import { PageHead } from '@/components/PageHead';
import { ListToolbar, SearchField, Segments } from '@/components/ListToolbar';
import { can } from '@/lib/access';
import { useWorkspace } from '@/lib/platform';
import {
  applicationStatusLabel, applicationTitle, applicationTone, decide, isOpen, sameCompany, sameShip, vesselFrom,
  type Application, type ApplicationKind, type ApplicationStatus,
} from '@/lib/applications';
import { fmtDate, TODAY } from '@/lib/format';
import { routes } from '@/lib/routes';
import { typeName } from '@/lib/schemes';
import { isOpenWaste, newWaste } from '@/lib/ship-waste';
import { SAMPLE_WASTE } from '@/lib/ship-waste-sample';
import { ApplicationDrawer } from './ApplicationDrawer';
import type { RegisterCheck } from './RegisterNotice';

/** Role preview: an accepted Ship Waste module application goes on to its onboard verification, as the API does it. */
function withWasteFrom(records: WasteRecord[], a: Application): WasteRecord[] {
  const ship = a.ship!;
  const open = records.find((r) => r.imo === ship.number && isOpenWaste(r));
  if (open) return records.map((r) => (r === open ? { ...r, applicationRef: a.ref } : r));
  return [...records, newWaste({ id: `sw-${a.id}`, imo: ship.number, name: ship.name, type: ship.type, company: a.company, applicationRef: a.ref, certificate: 'none' }, TODAY)];
}

type StatusFilter = 'open' | 'all' | 'closed' | ApplicationStatus;
/** "All open" first (the inbox), then each open status, the closed ones, and every application. */
const STATUS_FILTERS: [StatusFilter, string][] = [['open', 'All open'], ['New', 'New'], ['Under review', 'Under review'], ['More information needed', 'More info'], ['closed', 'Closed'], ['all', 'All']];
const byStatus = (s: StatusFilter) => (a: Application) => s === 'all' || (s === 'open' ? isOpen(a) : s === 'closed' ? !isOpen(a) : a.status === s);

/** Days the application has waited: since it arrived, or since the client last replied (their latest entry in the history). */
const waitingDays = (a: Application) => {
  const last = [...a.history].reverse().find((h) => h.by === a.contact)?.date ?? a.received;
  return Math.max(0, -daysFrom(last));
};

/** The one visible verb on a row: what the reviewer does next from this status. */
const rowVerb = (a: Application, canDecide: boolean) =>
  !canDecide || !isOpen(a) ? 'View' : a.status === 'New' ? 'Screen' : a.status === 'Under review' ? 'Continue' : 'Open';

/** Ships waiting to be registered, and companies waiting to be approved. */
export function ApplicationsPage({ scheme }: { scheme: SchemeKey }) {
  const { S, sd, user, update, toast, remote, setInvoices } = useWorkspace(scheme);
  const { ops, save: saveOps } = useOps();
  const local = useLocalRegister(scheme, S.vessels);
  const router = useRouter();
  // The open application lives in the address, so the dashboard, search and notifications can link to it.
  const openId = useSearchParams().get('id');
  const selected = sd.applications.find((a) => a.id === openId);
  const [tab, setTab] = useState<ApplicationKind>(selected?.kind ?? 'ship');
  const [status, setStatus] = useState<StatusFilter>('open');
  // Seagoing ships apply for certification or for the Ship Waste module; both arrive in this list.
  const [programme, setProgramme] = useState<'all' | 'certification' | 'waste'>('all');
  const [q, setQ] = useState('');

  const openCount = (kind: ApplicationKind) => sd.applications.filter((a) => a.kind === kind && isOpen(a)).length;
  const canDecide = can(user, 'applications.decide');
  const matches = (a: Application) => !q || `${applicationTitle(a)} ${a.company} ${a.ref} ${a.ship?.number ?? ''}`.toLowerCase().includes(q.toLowerCase());
  const rows = sd.applications
    .filter((a) => remote || a.kind === tab)
    .filter((a) => a.kind !== 'ship' || scheme !== 'sea' || programme === 'all' || !!a.shipWaste === (programme === 'waste'))
    .filter(byStatus(status))
    .filter(matches)
    .sort((a, b) => b.received.localeCompare(a.received));

  /**
   * Compares an application with what is in the system. With the API on, the ship was put on the register with the application
   * (the API refuses a number that belongs to another company), so there only a second application is worth telling.
   * Inland vessels apply again every 3 years: a vessel that is already there is a renewal, not a double application.
   */
  const certs = useMemo(() => currentCerts(S, ops, sd), [S, ops, sd]);
  const check = (a: Application): RegisterCheck => {
    const known = a.ship && !a.shipWaste ? S.vessels.find((v) => sameShip(v.ref, a.ship!.number)) : undefined;
    const last = known && scheme === 'inland' ? certs.get(known.id) : undefined;
    const vessel = !remote || (last && last.issued < a.received) ? known : undefined;
    const company = remote ? undefined : S.vessels.find((v) => sameCompany(v.company, a.company))?.company ?? local.companies.find((c) => sameCompany(c.name, a.company))?.name;
    const otherCompany = !!vessel && !sameCompany(vessel.company, a.company);
    return {
      vessel, company, otherCompany, renewal: scheme === 'inland' && !!vessel && !otherCompany, lastCertificate: last,
      others: a.ship ? sd.applications.filter((x) => x.id !== a.id && isOpen(x) && x.ship && !!x.shipWaste === !!a.shipWaste && sameShip(x.ship.number, a.ship!.number)) : [],
    };
  };
  /** What the list says about an open application at a glance. */
  const flag = (a: Application) => {
    if (!isOpen(a)) return null;
    const c = check(a);
    return c.otherCompany ? 'On the register under another company' : c.renewal ? 'Renewal' : c.vessel ? 'Already on the register' : c.others.length ? `Also applied in ${c.others.map((x) => x.ref).join(', ')}` : null;
  };

  const show = (id?: string) => router.replace(routes.applications(scheme, id), { scroll: false });

  const onDecide = async (next: ApplicationStatus, note?: string): Promise<string | null> => {
    if (!selected) return null;
    if (remote) {
      // The ship is already in the register (it was added with the application), so a decision only moves the application on.
      if (next === 'New') return null;
      try {
        const saved = await decideApplication(selected.id, next, note);
        update((d) => ({ ...d, applications: d.applications.map((a) => (a.id === saved.id ? saved : a)) }));
        if (saved.feeInvoice && can(user, 'invoices.view')) await loadInvoices(scheme).then(setInvoices).catch(() => undefined);
        toast(`${applicationTitle(selected)}: ${saved.status === 'Accepted' ? 'accepted, ready for its ' + (saved.shipWaste ? 'onboard verification' : (check(selected).renewal ? 'next ' : 'first ') + S.audit.toLowerCase()) : applicationStatusLabel(saved.status).toLowerCase()}.${saved.feeInvoice ? ` Application fee invoice ${saved.feeInvoice.number} was created${saved.feeInvoice.financeNotified ? ' and Finance was emailed' : ''}.` : ''}`);
        return null;
      } catch (e) {
        return e instanceof ApiError ? e.message : 'The decision could not be saved. Try again.';
      }
    }
    // The Ship Waste module is not certification: accepting it plans no survey. A ship that is new to Green Award is still
    // put on the register (as the client portal does when the client applies), where it is tagged "Ship Waste only".
    const accepting = next === 'Accepted' && !!selected.ship && !selected.shipWaste;
    const found = check(selected);
    if (accepting && found.otherCompany) return `${S.idLabel} ${found.vessel!.ref} is on the register as ${found.vessel!.name} of ${found.vessel!.company}. Check who owns it before you accept.`;
    // One number is one ship: an application for a ship that is already there uses that record. A known company is not added twice either.
    const wasteNew = next === 'Accepted' && !!selected.shipWaste && !!selected.ship && !found.vessel;
    const fresh = (accepting || wasteNew) && !found.vessel ? vesselFrom(selected) : null;
    const vessel = fresh ? { ...fresh, ref: fresh.ref.trim(), company: found.company ?? fresh.company } : null;
    const fee = accepting && scheme === 'sea' ? applicationFee(scheme, ops) : 0;
    if (fee) saveOps((o) => ({ ...o, invoices: { ...o.invoices, [`inv-${selected.id}`]: 'Raised' }, invoiceNets: { ...o.invoiceNets, [`inv-${selected.id}`]: fee } }));
    const billed = fee ? ` The application fee invoice (${money(fee)}) was created and is on Finance’s to-do list.` : '';
    update((d) => ({
      ...d,
      applications: d.applications.map((a) => (a.id === selected.id ? decide(a, next, user.name, note) : a)),
      registered: vessel ? [...d.registered, vessel] : d.registered,
      waste: next === 'Accepted' && selected.shipWaste ? withWasteFrom(d.waste ?? SAMPLE_WASTE, selected) : d.waste,
    }));
    toast(vessel && wasteNew ? `${applicationTitle(selected)}: accepted, ready for its onboard verification. ${vessel.name} is on the ${S.unit.toLowerCase()} register, tagged Ship Waste only.` : vessel ? `${vessel.name} is now on the ${S.unit.toLowerCase()} register.${billed}` : accepting && found.renewal ? `Renewal accepted. ${found.vessel!.name} is ready for its next ${S.audit.toLowerCase()}.` : accepting ? `Accepted. ${found.vessel!.name} was already on the register, so no second record was made.${billed}` : next === 'Accepted' && selected.shipWaste ? `${applicationTitle(selected)}: accepted, ready for its onboard verification.` : `${applicationTitle(selected)}: ${applicationStatusLabel(next).toLowerCase()}.`);
    return null;
  };

  // In the API a company is registered together with its ship, so there is no separate company inbox.
  const ship = remote || tab === 'ship';
  const programmes = ship && scheme === 'sea';
  const help = ship
    ? (remote
      ? `The ${S.unit.toLowerCase()} is on the ${S.units} register as soon as the client applies. Accepting completes the initial review, so its first ${S.audit.toLowerCase()} can be planned.`
      : `Accepting an application adds the ${S.unit.toLowerCase()} to the ${S.units} register, ready for its first ${S.audit.toLowerCase()}. ${scheme === 'inland' ? 'Vessels apply again every 3 years: such a renewal uses the vessel’s own record and leads to its next inspection.' : `If the ${S.idLabel} number is already there, the application uses that record: nothing is added twice.`}`) + (programmes ? ' A Ship Waste module application leads to an onboard verification instead.' : '')
    : 'Approving a company confirms that Green Award has checked the organisation. It does not register any ships.';

  /* Each filter's counts follow the search, the tab and the other filter. */
  const inTab = sd.applications.filter((a) => remote || a.kind === tab).filter(matches);
  const byProgramme = (a: Application) => !programmes || programme === 'all' || !!a.shipWaste === (programme === 'waste');
  const statusPool = inTab.filter(byProgramme);
  const programmePool = inTab.filter(byStatus(status));
  const filtered = !!q || status !== 'open' || programme !== 'all';
  const noun = ship ? 'application' : 'registration';

  return (
    <>
      <PageHead icon="inbox" title="Applications" sub={`${remote ? `${S.units} that asked to join Green Award.` : `${S.units} and companies that asked to join Green Award.`} Each starts with the initial review. ${help}`} />
      {remote ? null : (
        <div className="ux-tabs" role="tablist" aria-label="Application type">
          <button type="button" role="tab" aria-selected={ship} className={ship ? 'on' : ''} onClick={() => setTab('ship')}>{S.units}<span className="lt-n">{openCount('ship')}</span></button>
          <button type="button" role="tab" aria-selected={!ship} className={!ship ? 'on' : ''} onClick={() => setTab('company')}>Companies<span className="lt-n">{openCount('company')}</span></button>
        </div>
      )}
      <ListToolbar count={`${rows.length} ${noun}${rows.length === 1 ? '' : 's'}`} onClear={filtered ? () => { setQ(''); setStatus('open'); setProgramme('all'); } : undefined}>
        <SearchField value={q} onChange={setQ} label="Search applications" placeholder={ship ? `Search ${S.unit.toLowerCase()}, company or ${S.idLabel}` : 'Search company or reference'} />
        {programmes ? (
          <Segments label="Programme" value={programme} onChange={setProgramme} options={[
            { id: 'all', label: 'All', count: programmePool.length },
            { id: 'certification', label: 'Certification', count: programmePool.filter((a) => !a.shipWaste).length },
            { id: 'waste', label: 'Ship Waste', count: programmePool.filter((a) => a.shipWaste).length },
          ]} />
        ) : null}
        <Segments label="Status" value={status} onChange={setStatus} options={STATUS_FILTERS.map(([id, label]) => ({ id, label, count: statusPool.filter(byStatus(id)).length }))} />
      </ListToolbar>
      <div className="tablewrap">
        <table>
          <thead>
            <tr>
              <th>Reference</th>
              {ship ? <><th>{S.unit}</th><th>Company</th>{programmes ? <th>Programme</th> : null}</> : <><th>Company</th><th>Organisation type</th><th>Country</th></>}
              <th>Received</th><th>Waiting</th><th>Status</th><th aria-label="Actions" />
            </tr>
          </thead>
          <tbody>
            {rows.map((a) => {
              const days = isOpen(a) ? waitingDays(a) : null;
              const fl = flag(a);
              return (
                <tr key={a.id} className="click" onClick={() => show(a.id)}>
                  <td className="mono small nowrap">{a.ref}</td>
                  {a.ship ? (
                    <>
                      <td>
                        <div style={{ fontWeight: 600 }}>{a.ship.name}</div>
                        <div className="small muted">{[typeName(S, a.ship.type), a.ship.flag, a.ship.number.toUpperCase().startsWith(S.idLabel.toUpperCase()) ? a.ship.number : `${S.idLabel} ${a.ship.number}`].filter(Boolean).join(' · ')}</div>
                        {fl ? <span className={`pill ${fl === 'Renewal' ? 'brand' : 'warn'}`}>{fl}</span> : null}
                      </td>
                      <td>{a.company}</td>
                      {programmes ? <td>{a.shipWaste ? <span className="tag">Ship Waste</span> : 'Certification'}</td> : null}
                    </>
                  ) : (
                    <>
                      <td style={{ fontWeight: 600 }}>{a.company}</td>
                      <td>{a.organisation?.type}</td>
                      <td>{a.organisation?.country}</td>
                    </>
                  )}
                  <td className="small"><div className="nowrap">{fmtDate(a.received)}</div><div className="muted">{a.source}</div></td>
                  <td>{days === null ? <span className="muted">–</span> : <span className={`ux-wait${days > 14 ? ' bad' : days >= 7 ? ' warn' : ''}`} title="Days since the application arrived or the client last replied">{days === 0 ? 'today' : `${days} day${days === 1 ? '' : 's'}`}</span>}</td>
                  <td><span className={`pill status ${applicationTone(a.status)} nowrap`}>{applicationStatusLabel(a.status)}</span></td>
                  <td className="actions">
                    <button type="button" className={`btn sm${a.status === 'New' && canDecide ? ' primary' : ''}`} onClick={(e) => { e.stopPropagation(); show(a.id); }}>{rowVerb(a, canDecide)}</button>
                  </td>
                </tr>
              );
            })}
            {!rows.length ? <tr><td colSpan={programmes ? 8 : 7} className="empty">{!sd.applications.some((a) => remote || a.kind === tab) ? 'No applications yet.' : filtered ? 'No applications match these filters.' : 'No open applications. Choose “All” to see the earlier ones.'}</td></tr> : null}
          </tbody>
        </table>
      </div>

      {selected ? <ApplicationDrawer key={selected.id} S={S} app={selected} check={check(selected)} fee={!remote && scheme === 'sea' && selected.ship && !selected.shipWaste ? applicationFee(scheme, ops) : 0}
        invoice={can(user, 'invoices.view') ? invoices(S, sd, ops).find((i) => i.what === `${selected.ref} · application fee`) : undefined} canDecide={canDecide} canPlan={can(user, 'audits.plan')} onClose={() => show()} onDecide={onDecide} /> : null}
    </>
  );
}
