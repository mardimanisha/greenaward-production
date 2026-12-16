'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import type { SchemeKey } from '@gaf/checklist-schema';
import { Kpi } from '@/components/charts';
import { Drawer } from '@/components/Drawer';
import { Icon } from '@/components/Icon';
import { Loader } from '@/components/Loader';
import { PageHead } from '@/components/PageHead';
import { loadShipWaste, type WasteCriterion as Criterion, type WasteShip } from '@/lib/api-data';
import { fmtDate } from '@/lib/format';
import { useWorkspace } from '@/lib/platform';
import { routes } from '@/lib/routes';
import { Pager } from '@/features/register/Pager';

interface WasteData { criteria: Criterion[]; ships: WasteShip[] }

type State = 'valid' | 'expiring' | 'expired';
const SOON_DAYS = 180;
const LABEL: Record<State, string> = { valid: 'Valid', expiring: 'Expiring soon', expired: 'Expired' };
const FILTERS: ['all' | State, string][] = [['all', 'All ships'], ['valid', 'Valid'], ['expiring', `Expiring within ${SOON_DAYS} days`], ['expired', 'Expired']];

const stateOf = (s: WasteShip, today: number): State => {
  const days = (Date.parse(s.validUntil) - today) / 86_400_000;
  return days < 0 ? 'expired' : days <= SOON_DAYS ? 'expiring' : 'valid';
};
const metCount = (s: WasteShip) => s.met.length;
const shipName = (s: WasteShip) => s.name ?? `IMO ${s.imo}`;
const Badge = ({ state }: { state: State }) => <span className={`co-badge ww-${state}`}>{LABEL[state]}</span>;

/**
 * Ship waste verification (seagoing). A ship is checked against the ten criteria of Regulation (EU) 2022/91 on
 * ship waste (two mandatory, eight optional); the verification report lists which ones it meets and how long it is valid.
 */
export function ShipWastePage({ scheme }: { scheme: SchemeKey }) {
  const { remote } = useWorkspace(scheme);
  const [data, setData] = useState<WasteData | null | undefined>(undefined);
  const [filter, setFilter] = useState<'all' | State>('all');
  const [q, setQ] = useState('');
  const [size, setSize] = useState(10);
  const [page, setPage] = useState(0);
  const openImo = useSearchParams().get('imo');
  const [open, setOpen] = useState<string | null>(openImo);
  const [linkSeen, setLinkSeen] = useState(openImo);
  if (linkSeen !== openImo) { setLinkSeen(openImo); if (openImo) setOpen(openImo); }
  useEffect(() => {
    if (scheme !== 'sea' || !remote) return;
    let live = true;
    loadShipWaste().then((j) => { if (live) setData(j); }).catch(() => { if (live) setData(null); });
    return () => { live = false; };
  }, [scheme, remote]);
  const listKey = `${filter}|${q}|${size}`;
  const [listSeen, setListSeen] = useState(listKey);
  if (listSeen !== listKey) { setListSeen(listKey); setPage(0); }

  const [today] = useState(() => Date.now());
  const ships = useMemo(() => (data?.ships ?? []).map((s) => ({ ...s, state: stateOf(s, today) })), [data, today]);
  const counts = useMemo(() => ({ valid: ships.filter((s) => s.state === 'valid').length, expiring: ships.filter((s) => s.state === 'expiring').length, expired: ships.filter((s) => s.state === 'expired').length }), [ships]);
  const shown = useMemo(() => {
    const n = q.trim().toLowerCase();
    return ships.filter((s) => (filter === 'all' || s.state === filter) && (!n || `${shipName(s)} ${s.imo} ${s.company ?? ''}`.toLowerCase().includes(n)));
  }, [ships, filter, q]);
  const at = Math.min(page, Math.max(0, Math.ceil(shown.length / size) - 1));
  const rows = shown.slice(at * size, at * size + size);
  const current = ships.find((s) => s.imo === open);

  if (scheme !== 'sea') return <div className="card empty">Ship waste verification is part of the seagoing scheme. <Link href={routes.shipWaste('sea')}>Open Seagoing</Link></div>;
  if (!remote) return <div className="card empty">The ship waste register is kept in the Green Award database. Sign in to see it; the role preview shows sample records only.</div>;
  if (data === undefined) return <Loader label="Loading the ship waste register" />;
  if (data === null) return <div className="card empty">The ship waste register could not be loaded. Reload the page to try again.</div>;

  return (
    <>
      <PageHead icon="leaf" title="Ship waste module" sub="Ships verified against the ship waste criteria of Regulation (EU) 2022/91: which of the ten criteria each ship meets, and how long its verification is valid." />
      <div className="kpis">
        <Kpi label="Verified ships" icon="ship" value={ships.length} />
        <Kpi label="Valid" icon="award" tone="good" value={counts.valid} of={`of ${ships.length}`} />
        <Kpi label={`Expiring within ${SOON_DAYS} days`} icon="clock" tone="warn" value={counts.expiring} />
        <Kpi label="Expired" icon="alert" tone="bad" value={counts.expired} />
      </div>

      <div className="co-toolbar" style={{ marginTop: 18 }}>
        <div className="seg" role="group" aria-label="Validity">
          {FILTERS.map(([id, label]) => <button key={id} className={filter === id ? 'on' : ''} onClick={() => setFilter(id)}>{label}</button>)}
        </div>
        <div className="co-search">
          <Icon n="search" s={17} />
          <input className="input" aria-label="Search ships" placeholder="Search ship, IMO, company" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>
      <p className="co-note">Showing {shown.length} of {ships.length} ships{filter === 'all' ? '' : ` (${LABEL[filter].toLowerCase()} only)`}.</p>

      <div className="tablewrap">
        <table className="co-table ww-table">
          <colgroup><col style={{ width: '19%' }} /><col style={{ width: '10%' }} /><col style={{ width: '22%' }} /><col style={{ width: '10%' }} /><col style={{ width: '10%' }} /><col style={{ width: 130 }} /><col style={{ width: '14%' }} /><col style={{ width: 112 }} /></colgroup>
          <thead><tr><th>Ship</th><th>IMO</th><th>Company</th><th>Issue date</th><th>Expiry date</th><th>Status</th><th>Criteria met</th><th><span className="sr-only">Details</span></th></tr></thead>
          <tbody>
            {rows.map((s) => (
              <tr key={s.id}>
                <td><div className="co-one co-name" title={shipName(s)}>{shipName(s)}</div></td>
                <td className="mono small">{s.imo}</td>
                <td>{s.company ? <div className="co-one" title={s.company}>{s.companyId ? <Link href={routes.companies(scheme, s.companyId)}>{s.company}</Link> : s.company}</div> : <span className="muted">–</span>}</td>
                <td className="small">{fmtDate(s.issued)}</td>
                <td className="small">{fmtDate(s.validUntil)}</td>
                <td><Badge state={s.state} /></td>
                <td><Dots ship={s} total={data.criteria} /></td>
                <td className="act"><button className="btn sm" onClick={() => setOpen(s.imo)} aria-label={`Criteria of ${shipName(s)}`}>Details <Icon n="caretR" s={14} /></button></td>
              </tr>
            ))}
            {!shown.length ? <tr><td colSpan={8} className="empty" style={{ height: 80, textAlign: 'center' }}>No ships match.</td></tr> : null}
          </tbody>
        </table>
      </div>
      <Pager total={shown.length} size={size} page={at} onSize={setSize} onPage={setPage} label="Ships per page" />

      {current ? <WasteDrawer ship={current} state={current.state} criteria={data.criteria} onClose={() => setOpen(null)} scheme={scheme} /> : null}
    </>
  );
}

/** Ten small squares, one per criterion: filled when the ship meets it, with the count beside them. */
function Dots({ ship, total }: { ship: WasteShip; total: Criterion[] }) {
  return (
    <span className="ww-dots" title={`${metCount(ship)} of ${total.length} criteria met`}>
      <span className="ww-sq">{total.map((c) => <i key={c.n} className={ship.met.includes(c.n) ? 'on' : ''} />)}</span>
      <span className="small muted">{metCount(ship)}/{total.length}</span>
    </span>
  );
}

/** One ship in a side panel: validity and the ten criteria with the result for each. */
function WasteDrawer({ ship, state, criteria, onClose, scheme }: { ship: WasteShip; state: State; criteria: Criterion[]; onClose: () => void; scheme: SchemeKey }) {
  const mandatoryMet = criteria.filter((c) => c.mandatory).every((c) => ship.met.includes(c.n));
  return (
    <Drawer className="co-drawer" label={shipName(ship)} onClose={onClose}>
        <div className="co-head">
          <div style={{ minWidth: 0 }}>
            <div className="small muted">Ship waste verification</div>
            <h2>{shipName(ship)}</h2>
            <div className="meta"><Badge state={state} /><span className="pill neutral">{metCount(ship)} of {criteria.length} criteria met</span></div>
          </div>
          <button className="co-x" onClick={onClose} aria-label="Close" title="Close"><Icon n="close" s={20} /></button>
        </div>

        <section className="co-sec"><h3>Verification</h3>
          <dl className="card co-dl">
            <div><dt>IMO number</dt><dd>{ship.imo}</dd></div>
            <div><dt>Company</dt><dd>{ship.company ? (ship.companyId ? <Link href={routes.companies(scheme, ship.companyId)}>{ship.company}</Link> : ship.company) : '–'}</dd></div>
            <div><dt>Issue date</dt><dd>{fmtDate(ship.issued)}</dd></div>
            <div><dt>Expiry date</dt><dd>{fmtDate(ship.validUntil)}</dd></div>
          </dl>
          {!mandatoryMet ? <div className="notice">At least one of the two mandatory criteria is not met.</div> : null}
        </section>

        <section className="co-sec co-ships"><h3>Criteria</h3>
          <div className="tablewrap">
            <table>
              <thead><tr><th>No.</th><th>Criterion</th><th>Result</th></tr></thead>
              <tbody>
                {criteria.map((c) => {
                  const met = ship.met.includes(c.n);
                  return (
                    <tr key={c.n}>
                      <td className="mono small" style={{ whiteSpace: 'nowrap' }}>{c.n}</td>
                      <td>{c.text}<span className="sub">{c.mandatory ? 'Mandatory' : 'Optional'} · MARPOL {c.annex} · {c.code}</span></td>
                      <td><span className={`co-badge ${met ? 'ww-valid' : 'ww-none'}`}>{met ? 'Met' : 'Not met'}</span></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
    </Drawer>
  );
}
