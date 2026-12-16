'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { ApiError } from '@gaf/auth';
import type { SchemeKey } from '@gaf/checklist-schema';
import { decideApplication } from '@/lib/api-data';
import { PageHead } from '@/components/PageHead';
import { can } from '@/lib/access';
import { useWorkspace } from '@/lib/platform';
import {
  APPLICATION_STATUSES, applicationStatusLabel, applicationTitle, applicationTone, decide, isOpen, vesselFrom,
  type ApplicationKind, type ApplicationStatus,
} from '@/lib/applications';
import { fmtDate } from '@/lib/format';
import { routes } from '@/lib/routes';
import { typeName } from '@/lib/schemes';
import { ApplicationDrawer } from './ApplicationDrawer';

/** Ships waiting to be registered, and companies waiting to be approved. */
export function ApplicationsPage({ scheme }: { scheme: SchemeKey }) {
  const { S, sd, user, update, toast, remote } = useWorkspace(scheme);
  const router = useRouter();
  // The open application lives in the address, so the dashboard, search and notifications can link to it.
  const openId = useSearchParams().get('id');
  const selected = sd.applications.find((a) => a.id === openId);
  const [tab, setTab] = useState<ApplicationKind>(selected?.kind ?? 'ship');
  const [status, setStatus] = useState<'open' | 'all' | ApplicationStatus>('open');
  const [q, setQ] = useState('');

  const openCount = (kind: ApplicationKind) => sd.applications.filter((a) => a.kind === kind && isOpen(a)).length;
  const rows = sd.applications
    .filter((a) => a.kind === tab)
    .filter((a) => status === 'all' || (status === 'open' ? isOpen(a) : a.status === status))
    .filter((a) => !q || `${applicationTitle(a)} ${a.company} ${a.ref} ${a.ship?.number ?? ''}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => b.received.localeCompare(a.received));

  const show = (id?: string) => router.replace(routes.applications(scheme, id), { scroll: false });

  const onDecide = async (next: ApplicationStatus, note?: string): Promise<string | null> => {
    if (!selected) return null;
    if (remote) {
      // The ship is already in the register (it was added with the application), so a decision only moves the application on.
      if (next === 'New') return null;
      try {
        const saved = await decideApplication(selected.id, next, note);
        update((d) => ({ ...d, applications: d.applications.map((a) => (a.id === saved.id ? saved : a)) }));
        toast(`${applicationTitle(selected)}: ${saved.status === 'Accepted' ? 'accepted, ready for its ' + (saved.shipWaste ? 'onboard verification' : 'first ' + S.audit.toLowerCase()) : applicationStatusLabel(saved.status).toLowerCase()}.`);
        return null;
      } catch (e) {
        return e instanceof ApiError ? e.message : 'The decision could not be saved. Try again.';
      }
    }
    const vessel = next === 'Accepted' ? vesselFrom(selected) : null;
    const duplicate = vessel ? S.vessels.find((v) => v.ref === vessel.ref) : undefined;
    if (duplicate) return `${S.idLabel} ${duplicate.ref} is already on the register as ${duplicate.name}.`;
    update((d) => ({
      ...d,
      applications: d.applications.map((a) => (a.id === selected.id ? decide(a, next, user.name, note) : a)),
      registered: vessel ? [...d.registered, vessel] : d.registered,
    }));
    toast(vessel ? `${vessel.name} is now on the ${S.unit.toLowerCase()} register.` : `${applicationTitle(selected)}: ${applicationStatusLabel(next).toLowerCase()}.`);
    return null;
  };

  // In the API a company is registered together with its ship, so there is no separate company inbox.
  const ship = remote || tab === 'ship';

  return (
    <>
      <PageHead icon="inbox" title="Applications" sub={remote ? `${S.units} that asked to join Green Award. Each starts with the initial review.` : `${S.units} and companies that asked to join Green Award. Each starts with the initial review.`} />
      <div className="toolbar">
        {remote ? null : (
          <div className="seg" role="group" aria-label="Application type">
            <button className={ship ? 'on' : ''} onClick={() => setTab('ship')}>{S.unit} applications ({openCount('ship')})</button>
            <button className={!ship ? 'on' : ''} onClick={() => setTab('company')}>Company registrations ({openCount('company')})</button>
          </div>
        )}
        <input className="input" id="apq" aria-label="Search applications" placeholder={ship ? `Search ${S.unit.toLowerCase()}, company, ${S.idLabel}` : 'Search company or reference'} value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="input" id="aps" aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value as 'open' | 'all' | ApplicationStatus)}>
          <option value="open">Open applications</option>
          <option value="all">All statuses</option>
          {APPLICATION_STATUSES.map((s) => <option key={s} value={s}>{applicationStatusLabel(s)}</option>)}
        </select>
      </div>
      <div className="tablewrap">
        <table>
          <thead>
            <tr>
              <th>Reference</th>
              {ship ? <><th>{S.unit}</th><th>{S.idLabel}</th><th>Company</th></> : <><th>Company</th><th>Organisation type</th><th>Country</th></>}
              <th>Received</th><th>Source</th><th>Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((a) => (
              <tr key={a.id} className="click" onClick={() => show(a.id)}>
                <td className="mono small">
                  <button type="button" className="btn ghost sm mono" style={{ padding: 0 }} onClick={(e) => { e.stopPropagation(); show(a.id); }}>{a.ref}</button>
                </td>
                {a.ship ? (
                  <>
                    <td><div style={{ fontWeight: 600 }}>{a.ship.name}</div><div className="small muted">{typeName(S, a.ship.type)}{a.ship.flag ? ` · ${a.ship.flag}` : ''}</div>{a.shipWaste ? <span className="pill neutral">Ship Waste module</span> : null}</td>
                    <td className="mono small">{a.ship.number}</td>
                    <td>{a.company}</td>
                  </>
                ) : (
                  <>
                    <td style={{ fontWeight: 600 }}>{a.company}</td>
                    <td>{a.organisation?.type}</td>
                    <td>{a.organisation?.country}</td>
                  </>
                )}
                <td className="num small">{fmtDate(a.received)}</td>
                <td className="small">{a.source}</td>
                <td><span className={`pill status ${applicationTone(a.status)}`}>{applicationStatusLabel(a.status)}</span></td>
              </tr>
            ))}
            {!rows.length ? <tr><td colSpan={7} className="empty">{!sd.applications.some((a) => a.kind === tab) ? 'No applications yet.' : q || status !== 'open' ? 'No applications match these filters.' : 'No open applications. Choose “All statuses” to see the earlier ones.'}</td></tr> : null}
          </tbody>
        </table>
      </div>
      <p className="hint">{ship
        ? (remote
          ? `The ${S.unit.toLowerCase()} is on the ${S.units} register as soon as the client applies. Accepting completes the initial review, so its first ${S.audit.toLowerCase()} can be planned.`
          : `Accepting an application adds the ${S.unit.toLowerCase()} to the ${S.units} register, ready for its first ${S.audit.toLowerCase()}.`)
        : 'Approving a company confirms that Green Award has checked the organisation. It does not register any ships.'}</p>

      {selected ? <ApplicationDrawer key={selected.id} S={S} app={selected} canDecide={can(user, 'applications.decide')} canPlan={can(user, 'audits.plan')} onClose={() => show()} onDecide={onDecide} /> : null}
    </>
  );
}
