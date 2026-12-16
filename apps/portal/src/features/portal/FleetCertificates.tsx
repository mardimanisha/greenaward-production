'use client';
/* eslint-disable @next/next/no-img-element -- static export, small SVG logo */

import Link from 'next/link';
import { useState } from 'react';
import { usePortal } from '@/components/PortalShell';
import { Icon } from '@/components/Icon';
import { Empty, Modal, PageHead, Pill } from '@/components/ui';
import { certState, daysUntil, fmtDate, vesselName, type Certificate, type Vessel } from '@/lib/data';
import { openWaste } from '@/lib/ship-waste';
import { programmeName, typeName } from '@/lib/workspaces';

export function Fleet() {
  const { W, d } = usePortal();
  const [q, setQ] = useState('');
  const [show, setShow] = useState<'all' | Vessel['status']>('all');
  const list = d.vessels.filter((v) => (show === 'all' || v.status === show) && `${v.name} ${v.ref}`.toLowerCase().includes(q.toLowerCase()));
  const counts = { all: d.vessels.length, certified: 0, applied: 0, 'not-enrolled': 0, expired: 0 } as Record<string, number>;
  d.vessels.forEach((v) => { counts[v.status] += 1; });

  return (
    <>
      <PageHead title={W.key === 'sea' ? 'Fleet' : 'Vessels'} sub={`${W.units} your organisation manages in ${W.name.toLowerCase()}, and where each stands with Green Award.`}
        actions={<Link className="btn primary" href={`/${W.key}/applications/new/`}><Icon n="plus" s={16} />{W.applyLabel}</Link>} />
      <div className="pp-toolbar">
        <div className="seg" role="group" aria-label="Show">
          {([['all', 'All'], ['certified', 'Certified'], ['applied', 'In application'], ['not-enrolled', 'Not enrolled']] as const).map(([k, l]) => (
            <button key={k} className={show === k ? 'on' : ''} aria-pressed={show === k} onClick={() => setShow(k)}>{l} <span className="num muted">{counts[k]}</span></button>
          ))}
        </div>
        <input className="input pp-search" type="search" placeholder={`Search name or ${W.idLabel.split(' ')[0]}`} aria-label="Search" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="card tablewrap">
        <table className="pp-table">
          <thead><tr><th>{W.unit}</th><th>{W.idLabel.split(' ')[0]}</th><th>Type</th>{W.key === 'inland' ? <th>Programme</th> : <th>Flag</th>}<th>Status</th><th>Next {W.audit.split(' ')[0].toLowerCase()}</th><th><span className="sr-only">Action</span></th></tr></thead>
          <tbody>
            {list.map((v) => {
              const c = d.certificates.find((x) => x.vesselId === v.id);
              const nx = d.audits.filter((a) => a.vesselId === v.id && a.status !== 'completed').sort((a, b) => a.date.localeCompare(b.date))[0];
              return (
                <tr key={v.id}>
                  <td><b>{v.name}</b>{v.built ? <span className="small muted"> · {v.built}</span> : null}</td>
                  <td className="mono">{v.ref}</td>
                  <td>{typeName(W, v.type)}</td>
                  <td>{W.key === 'inland' ? programmeName(W, v.programme).replace('Green Award for ', '') : v.flag}</td>
                  <td>{v.status === 'certified' && c ? <Pill tone={certState(c) === 'valid' ? 'good' : 'warn'}>Certified to {fmtDate(c.expires)}</Pill> : v.status === 'applied' ? <Pill tone="brand">In application</Pill> : v.status === 'expired' ? <Pill tone="bad">Expired</Pill> : <Pill tone="neutral">Not enrolled</Pill>}{openWaste(d, v.id) ? <div className="small muted">Ship Waste module: <Link href="/sea/applications/">in application</Link></div> : null}</td>
                  <td>{nx ? <>{fmtDate(nx.date)}<span className="small muted"> · {nx.kind}</span></> : <span className="muted">—</span>}</td>
                  <td className="pp-td-act">{v.status === 'not-enrolled' ? <Link className="btn sm" href={`/${W.key}/applications/new/`}>Apply</Link> : v.status === 'applied' ? <Link className="btn sm" href={`/${W.key}/applications/`}>Track</Link> : <Link className="btn sm" href={`/${W.key}/certificates/`}>Certificate</Link>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {list.length ? null : <Empty icon="ship" title={`No ${W.units.toLowerCase()} match`} text="Change the filter or search." />}
      </div>
    </>
  );
}

export function Certificates() {
  const { W, d, all } = usePortal();
  const [open, setOpen] = useState<Certificate | null>(null);
  const sorted = [...d.certificates].sort((a, b) => a.expires.localeCompare(b.expires));

  return (
    <>
      <PageHead title="Certificates" sub={W.validity} />
      {sorted.length ? (
        <div className="pp-certs">
          {sorted.map((c) => {
            const st = certState(c);
            const n = daysUntil(c.expires);
            const v = c.vesselId ? d.vessels.find((x) => x.id === c.vesselId) : null;
            return (
              <article key={c.id} className={`card pp-cert ${st}`}>
                <div className="pp-cert-top"><span className="pp-stat-ico"><Icon n="award" /></span>{st === 'valid' ? <Pill tone="good">Valid</Pill> : st === 'expiring' ? <Pill tone="warn">Expires in {n} days</Pill> : <Pill tone="bad">Expired</Pill>}</div>
                <h2>{vesselName(d, c.vesselId, all.organisation.name)}</h2>
                <span className="small muted">{c.kind}{v ? ` · ${typeName(W, v.type)} · ${v.ref}` : ''}</span>
                <div className="pp-kvs tight">
                  <div><span>Number</span><b className="mono">{c.number}</b></div>
                  <div><span>Issue date</span><b>{fmtDate(c.issued)}</b></div>
                  <div><span>Expiry date</span><b>{fmtDate(c.expires)}</b></div>
                  {c.nextSurvey ? <div><span>Next survey</span><b>{fmtDate(c.nextSurvey)}</b></div> : null}
                </div>
                <div className="pp-cert-act"><button className="btn sm" onClick={() => setOpen(c)}><Icon n="file" s={15} />View and print</button></div>
              </article>
            );
          })}
        </div>
      ) : <Empty icon="award" title="No certificates yet" text="Your certificates appear here once Green Award issues them." />}

      {open ? (
        <Modal title={`Certificate ${open.number}`} wide onClose={() => setOpen(null)} footer={<><button className="btn" onClick={() => setOpen(null)}>Close</button><button className="btn primary" onClick={() => window.print()}><Icon n="file" s={15} />Print or save as PDF</button></>}>
          <div className="pp-certdoc" id="print-area">
            <img src="/brand/green-award-logo.svg" alt="Green Award" width={90} height={64} />
            <span className="pp-certdoc-kicker">Green Award Foundation · {W.name}</span>
            <h2>{open.kind}</h2>
            <p>This certifies that</p>
            <b className="pp-certdoc-name">{vesselName(d, open.vesselId, all.organisation.name)}</b>
            {open.vesselId ? <p className="small">{W.idLabel} {d.vessels.find((v) => v.id === open.vesselId)?.ref} · managed by {all.organisation.name}</p> : <p className="small">{all.organisation.doc}</p>}
            <p>meets the Green Award requirements for quality, safety and the environment.</p>
            <div className="pp-kvs tight center">
              <div><span>Certificate number</span><b className="mono">{open.number}</b></div>
              <div><span>Issue date</span><b>{fmtDate(open.issued)}</b></div>
              <div><span>Expiry date</span><b>{fmtDate(open.expires)}</b></div>
            </div>
            <p className="small muted">Check that this certificate is genuine on greenaward.org under the list of certified {W.key === 'sea' ? 'ships and companies' : 'vessels'}.</p>
          </div>
        </Modal>
      ) : null}
    </>
  );
}
