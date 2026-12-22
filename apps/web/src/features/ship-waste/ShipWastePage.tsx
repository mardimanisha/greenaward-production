'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { ApiError } from '@gaf/auth';
import { WASTE_CRITERIA, WASTE_STEPS, wasteListed, wasteStep, type SchemeKey, type WasteCriterion, type WasteRecord, type WasteStep } from '@gaf/checklist-schema';
import { Kpi } from '@/components/charts';
import { Icon } from '@/components/Icon';
import { InfoTip } from '@/components/InfoTip';
import { FilterChip, ListToolbar, SearchField, Segments } from '@/components/ListToolbar';
import { StatusSteps } from '@/components/Stepper';
import { Loader } from '@/components/Loader';
import { PageHead } from '@/components/PageHead';
import { Pager } from '@/features/register/Pager';
import { loadShipWaste, sendWaste, startShipWaste } from '@/lib/api-data';
import { decide } from '@/lib/applications';
import { fmtDate, TODAY } from '@/lib/format';
import { certificates, daysFrom } from '@/lib/operations';
import { useWorkspace } from '@/lib/platform';
import { routes } from '@/lib/routes';
import { applyWaste, canDecideWaste, canTake, inProgress, isOpenWaste, newWaste, rotterdamRows, stakeholderRows, STEP_INFO, wasteRegister, wasteStepNo, wasteStepSince, type WasteAction } from '@/lib/ship-waste';
import { SAMPLE_WASTE } from '@/lib/ship-waste-sample';
import { downloadCsv } from '@/lib/vessel-report';
import { useOps } from '@/lib/ops-store';
import { Dots, shipName, StartDialog, stateOf, SOON_DAYS, ValidityBadge, WasteDrawer, type Validity } from './WasteDrawer';

interface WasteData { criteria: WasteCriterion[]; ships: WasteRecord[] }
const FILTERS: [Validity, string][] = [['valid', 'Valid'], ['expiring', `Expiring within ${SOON_DAYS} days`], ['expired', 'Expired']];
/** Days in the current step: red after 14 days (UX spec H3), amber after a week. */
const LATE_DAYS = 14;
const dayTone = (d: number) => (d > LATE_DAYS ? 'bad' : d > 7 ? 'warn' : 'neutral');
type Tab = 'progress' | 'register' | 'criteria';

/**
 * Ship Waste module (seagoing). A ship is checked on board against the ten criteria of Regulation (EU) 2022/91 (two
 * mandatory, eight optional). An accepted application, or a certified ship, goes through the steps under "In progress";
 * the issued reports make up the register, from which the lists for the ports and other stakeholders are made.
 */
export function ShipWastePage({ scheme }: { scheme: SchemeKey }) {
  const { S, sd, user, update, toast, remote, auditors } = useWorkspace(scheme);
  /* The lists go to the ports every month: when they were last sent, and whether this month's are still to go. */
  const { ops, save } = useOps();
  const lastSent = [...(ops.wasteListsSent ?? [])].sort((a, b) => b.on.localeCompare(a.on))[0];
  const sentThisMonth = !!lastSent && lastSent.on.slice(0, 7) === TODAY.slice(0, 7);
  const [sentTo, setSentTo] = useState('Port of Rotterdam and all stakeholders');
  const [loaded, setLoaded] = useState<WasteData | null | undefined>(undefined);
  // The real register needs a sign-in; the role preview works on sample ships kept in this browser.
  const data: WasteData | null | undefined = remote ? loaded : { criteria: WASTE_CRITERIA, ships: sd.waste ?? SAMPLE_WASTE };
  const records = data?.ships;
  const [tab, setTab] = useState<Tab | null>(null);
  const [step, setStep] = useState<'open' | WasteStep | 'closed'>('open');
  const [filter, setFilter] = useState<'all' | Validity>('all');
  const [q, setQ] = useState('');
  const [size, setSize] = useState(10);
  const [page, setPage] = useState(0);
  const [starting, setStarting] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  // Links from an email (?id=) and from other pages (?imo=) open a ship once.
  const params = useSearchParams();
  const link = params.get('id') ?? params.get('imo');
  const [linkSeen, setLinkSeen] = useState<string | null>(null);
  if (records && link && linkSeen !== link) {
    setLinkSeen(link);
    const hit = records.find((r) => r.id === link) ?? records.find((r) => r.imo === link && isOpenWaste(r)) ?? wasteRegister(records).find((r) => r.imo === link);
    if (hit) setOpenId(hit.id);
  }

  useEffect(() => {
    if (scheme !== 'sea' || !remote) return;
    let live = true;
    loadShipWaste().then((j) => { if (live) setLoaded(j); }).catch(() => { if (live) setLoaded(null); });
    return () => { live = false; };
  }, [scheme, remote]);

  const listKey = `${tab}|${filter}|${q}|${size}`;
  const [listSeen, setListSeen] = useState(listKey);
  if (listSeen !== listKey) { setListSeen(listKey); setPage(0); }

  const register = useMemo(() => wasteRegister(records ?? []).map((r) => ({ ...r, state: stateOf(r.validUntil) })), [records]);

  if (scheme !== 'sea') return <div className="card empty">The Ship Waste module is part of the seagoing scheme. <Link href={routes.shipWaste('sea')}>Open Seagoing</Link></div>;
  if (data === undefined || !records) return data === null
    ? <div className="card empty">The ship waste register could not be loaded. Reload the page to try again.</div>
    : <Loader label="Loading the ship waste register" />;

  const open = records.filter(inProgress);
  const tabNow: Tab = tab ?? (open.length ? 'progress' : 'register');
  const find = (r: WasteRecord) => `${shipName(r)} ${r.imo} ${r.company ?? ''}`.toLowerCase().includes(q.trim().toLowerCase());
  const count = (s: Validity) => register.filter((r) => r.state === s).length;
  const work = (step === 'closed' ? records.filter((r) => r.closedOn) : open.filter((r) => step === 'open' || wasteStep(r) === step)).filter(find)
    .sort((a, b) => WASTE_STEPS.indexOf(wasteStep(a) ?? 'verify') - WASTE_STEPS.indexOf(wasteStep(b) ?? 'verify') || (a.visitOn ?? '9').localeCompare(b.visitOn ?? '9') || shipName(a).localeCompare(shipName(b)));
  const shown = register.filter((r) => (filter === 'all' || r.state === filter) && find(r));
  const at = Math.min(page, Math.max(0, Math.ceil(shown.length / size) - 1));
  const current = records.find((r) => r.id === openId);
  const listed = wasteListed(records, TODAY);

  const put = (r: WasteRecord) => {
    const ships = records.some((x) => x.id === r.id) ? records.map((x) => (x.id === r.id ? r : x)) : [...records, r];
    if (remote) setLoaded({ ...data, ships });
    else update((d) => ({ ...d, waste: ships }));
  };

  const act = async (r: WasteRecord, a: WasteAction, done: string): Promise<string | null> => {
    try {
      const saved = remote ? await sendWaste(r.id, a) : applyWaste(r, a, user.name, TODAY);
      put(saved);
      // A closed verification ends its application too.
      if (a.kind === 'close' && r.applicationRef) update((d) => ({ ...d, applications: d.applications.map((x) => (x.ref === r.applicationRef ? decide(x, 'Rejected', user.name, a.note) : x)) }));
      toast(`${shipName(r)}: ${done}`);
      return null;
    } catch (e) {
      return e instanceof ApiError ? e.message : 'This step could not be saved. Try again.';
    }
  };

  const certified = certificates(S).filter((c) => c.vesselId && c.kind === 'Ship' && !c.revoked && (c.extendedTo ?? c.expires) >= TODAY).flatMap((c) => S.vessels.filter((v) => v.id === c.vesselId));
  const startable = [...new Map(certified.map((v) => [v.id, v])).values()].filter((v) => !records.some((r) => r.imo === v.ref && isOpenWaste(r))).sort((a, b) => a.name.localeCompare(b.name));
  const start = async (vesselId: string): Promise<string | null> => {
    const v = startable.find((x) => x.id === vesselId);
    if (!v) return 'Choose a ship.';
    try {
      const r = remote ? await startShipWaste(v.id) : newWaste({ id: `sw-${v.id}-${records.length}`, imo: v.ref, name: v.name, type: v.type, company: v.company, vesselId: v.id, certificate: 'valid' }, TODAY);
      put(r);
      setStarting(false);
      setTab('progress');
      setOpenId(r.id);
      toast(`${v.name}: verification started.`);
      return null;
    } catch (e) {
      return e instanceof ApiError ? e.message : 'The verification could not be started. Try again.';
    }
  };

  const company = (r: WasteRecord) => (r.company ? <div className="co-one" title={r.company}>{r.companyId ? <Link href={routes.companies(scheme, r.companyId)}>{r.company}</Link> : r.company}</div> : <span className="muted">–</span>);

  return (
    <>
      <PageHead icon="leaf" title="Ship waste module" sub="Ships verified on board against the ten ship waste criteria of Regulation (EU) 2022/91, from the accepted application to the published report.">
        {canDecideWaste(user) ? <button type="button" className="btn primary" onClick={() => setStarting(true)}>Start verification</button> : null}
      </PageHead>
      <div className="kpis">
        <Kpi label="In progress" icon="clipboard" value={open.length} />
        <Kpi label="Valid" icon="award" tone="good" value={count('valid')} of={`of ${register.length} in the register`} />
        <Kpi label={`Expiring within ${SOON_DAYS} days`} icon="clock" tone="warn" value={count('expiring')} />
        <Kpi label="Expired" icon="alert" tone="bad" value={count('expired')} />
      </div>

      <ListToolbar label="Ship waste"
        count={tabNow === 'progress' ? `${work.length} ship${work.length === 1 ? '' : 's'}` : tabNow === 'register' ? `${shown.length} of ${register.length} ships` : `${data.criteria.length} criteria`}
        onClear={tabNow !== 'criteria' && (q || (tabNow === 'progress' ? step !== 'open' : filter !== 'all')) ? () => { setQ(''); setStep('open'); setFilter('all'); } : undefined}>
        {tabNow !== 'criteria' ? <SearchField value={q} onChange={setQ} placeholder="Search ship, IMO or company" /> : null}
        <Segments<Tab> label="Show" value={tabNow} onChange={setTab} options={[{ id: 'progress', label: 'In progress', count: open.length }, { id: 'register', label: 'Register', count: register.length }, { id: 'criteria', label: 'Criteria' }]} />
        {tabNow === 'progress' ? (
          <FilterChip label="Step" value={step === 'open' ? '' : step} onChange={(v) => setStep((v || 'open') as typeof step)}
            options={[...WASTE_STEPS.map((s) => ({ value: s, label: `${STEP_INFO[s].label} (${open.filter((r) => wasteStep(r) === s).length})` })), { value: 'closed', label: 'Closed without report' }]} />
        ) : null}
        {tabNow === 'register' ? (
          <FilterChip label="Validity" value={filter === 'all' ? '' : filter} onChange={(v) => setFilter((v || 'all') as typeof filter)}
            options={FILTERS.map(([id, label]) => ({ value: id, label: `${label} (${count(id)})` }))} />
        ) : null}
      </ListToolbar>

      {tabNow === 'progress' ? (
        <div className="tablewrap">
          <table className="co-table ww-table ww-progress">
            <colgroup><col style={{ width: '17%' }} /><col style={{ width: '19%' }} /><col style={{ width: '24%' }} /><col style={{ width: '19%' }} /><col style={{ width: '13%' }} /><col style={{ width: 96 }} /></colgroup>
            <thead><tr><th>Ship</th><th>Company</th><th>Progress</th><th>Owner</th><th>In this step</th><th><span className="sr-only">Open</span></th></tr></thead>
            <tbody>
              {work.map((r) => {
                const s = wasteStep(r);
                const since = wasteStepSince(r);
                const days = since ? Math.max(0, -daysFrom(since)) : null;
                const person = s === 'verify' ? r.verifier : null;
                return (
                  <tr key={r.id}>
                    <td data-label="Ship"><div className="co-one co-name" title={shipName(r)}>{shipName(r)}</div><div className="mono small muted">IMO {r.imo}</div></td>
                    <td data-label="Company">{company(r)}</td>
                    <td data-label="Progress">{s ? <StatusSteps step={wasteStepNo(r)} total={WASTE_STEPS.length} label={STEP_INFO[s].label} /> : <span className="pill neutral">Closed</span>}{r.returnNote ? <div className="small muted">Sent back</div> : null}</td>
                    <td data-label="Owner" className="small">{!s ? '–' : person ? person : (
                      <span className="muted">{STEP_INFO[s].who}{s === 'verify' && canTake(user, r, s) ? <> · <button type="button" className="lt-clear" aria-label={`Assign a surveyor to ${shipName(r)}`} onClick={() => setOpenId(r.id)}>Assign</button></> : null}</span>
                    )}{s === 'verify' ? <div className="muted">{r.visitOn ? `Visit ${fmtDate(r.visitOn)}` : 'Visit not planned'}</div> : null}</td>
                    <td data-label="In this step" className="small">{days !== null ? <><span className={`pill ${dayTone(days)}`}>{days} day{days === 1 ? '' : 's'}</span><div className="muted">since {fmtDate(since!)}</div></> : <span className="muted">–</span>}</td>
                    <td className="act"><button className="btn sm" onClick={() => setOpenId(r.id)} aria-label={`Open ${shipName(r)}`}>Open <Icon n="caretR" s={14} /></button></td>
                  </tr>
                );
              })}
              {!work.length ? <tr><td colSpan={6} className="empty" style={{ height: 80, textAlign: 'center' }}>{step === 'open' && !q ? 'Nothing in progress. An accepted Ship Waste module application appears here.' : 'No ships match.'}</td></tr> : null}
            </tbody>
          </table>
        </div>
      ) : null}

      {tabNow === 'register' ? (
        <>
          <div className="tablewrap">
            <table className="co-table ww-table">
              <colgroup><col style={{ width: '15%' }} /><col style={{ width: '8%' }} /><col style={{ width: '16%' }} /><col style={{ width: 118 }} /><col style={{ width: 118 }} /><col style={{ width: 138 }} /><col style={{ width: 160 }} /><col style={{ width: '9%' }} /><col style={{ width: 112 }} /></colgroup>
              <thead><tr><th>Ship</th><th>IMO</th><th>Company</th><th>Issue date</th><th>Expiry date</th><th>Status</th><th>Criteria met</th><th>On the lists</th><th><span className="sr-only">Details</span></th></tr></thead>
              <tbody>
                {shown.slice(at * size, at * size + size).map((r) => (
                  <tr key={r.id}>
                    <td><div className="co-one co-name" title={shipName(r)}>{shipName(r)}</div></td>
                    <td className="mono small">{r.imo}</td>
                    <td>{company(r)}</td>
                    <td className="small">{fmtDate(r.issued)}</td>
                    <td className="small">{fmtDate(r.validUntil)}</td>
                    <td><ValidityBadge state={r.state} /></td>
                    <td><Dots ship={r} total={data.criteria} /></td>
                    <td className="small">{listed.some((x) => x.id === r.id) ? 'Yes' : r.clientAgrees === false ? 'No, client refused' : r.started && r.clientAgrees === null ? 'Waiting for client' : 'No'}</td>
                    <td className="act"><button className="btn sm" onClick={() => setOpenId(r.id)} aria-label={`Criteria of ${shipName(r)}`}>Details <Icon n="caretR" s={14} /></button></td>
                  </tr>
                ))}
                {!shown.length ? <tr><td colSpan={9} className="empty" style={{ height: 80, textAlign: 'center' }}>No ships match.</td></tr> : null}
              </tbody>
            </table>
          </div>
          <Pager total={shown.length} size={size} page={at} onSize={setSize} onPage={setPage} label="Ships per page" />
          <section className="card ww-lists">
            <div>
              <h3 className="ph-title">Monthly lists for ports and other stakeholders <InfoTip label="About the monthly lists">Every valid report, except where the client has not agreed yet or has refused. The system makes the lists from this register on the day you download them: open the file in Excel and email it to the ports.</InfoTip></h3>
              <p className="small" style={{ margin: '4px 0 0' }}>{listed.length} {listed.length === 1 ? 'ship' : 'ships'} on the lists.</p>
              <p className="small" style={{ margin: '6px 0 0' }}>{lastSent ? <>Last sent {fmtDate(lastSent.on)} by {lastSent.by} ({lastSent.to}).</> : 'Not sent yet.'} {sentThisMonth ? <span className="pill status good">Sent this month</span> : <span className="pill status warn">This month’s lists are still to be sent</span>}</p>
            </div>
            <div className="ww-actions">
              <button type="button" className="btn" disabled={!listed.length} onClick={() => downloadCsv(`ship-waste-rotterdam-${TODAY}.csv`, rotterdamRows(records, data.criteria, TODAY))}>Port of Rotterdam (Excel)</button>
              <button type="button" className="btn" disabled={!listed.length} onClick={() => downloadCsv(`ship-waste-stakeholders-${TODAY}.csv`, stakeholderRows(records, data.criteria, TODAY))}>All stakeholders (Excel)</button>
              <span style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                <input className="input" aria-label="Sent to" value={sentTo} onChange={(e) => setSentTo(e.target.value)} style={{ minWidth: 220 }} />
                <button type="button" className="btn primary" disabled={!listed.length || !sentTo.trim()} onClick={() => { save((o) => ({ ...o, wasteListsSent: [...(o.wasteListsSent ?? []), { on: TODAY, by: user.name, to: sentTo.trim() }] })); toast(`Recorded: the lists were sent to ${sentTo.trim()} on ${fmtDate(TODAY)}.`); }}>Mark as sent</button>
              </span>
            </div>
          </section>
        </>
      ) : null}

      {tabNow === 'criteria' ? <CriteriaTable criteria={data.criteria} ships={register.filter((r) => r.state !== 'expired')} /> : null}

      {current ? (
        <WasteDrawer key={`${current.id}|${wasteStep(current)}`} scheme={scheme} ship={current} earlier={records.filter((r) => r.imo === current.imo && r.id !== current.id && r.issued)} criteria={data.criteria} user={user} remote={remote}
          surveyors={remote ? auditors : S.people.map((name) => ({ userId: name, name }))} onAct={(a, done) => act(current, a, done)} onClose={() => setOpenId(null)} />
      ) : null}
      {starting ? <StartDialog ships={startable} onStart={start} onClose={() => setStarting(false)} /> : null}
    </>
  );
}

/** How many of the ships with a valid report meet each criterion. */
function CriteriaTable({ criteria, ships }: { criteria: WasteCriterion[]; ships: WasteRecord[] }) {
  return (
    <>
      <div className="tablewrap">
        <table className="ww-criteria">
          <thead><tr><th>No.</th><th>Criterion</th><th>Ships that meet it <InfoTip label="About this count" align="end">Of the {ships.length} ships with a valid report.</InfoTip></th></tr></thead>
          <tbody>
            {criteria.map((c) => {
              const n = ships.filter((r) => r.met.includes(c.n)).length;
              return (
                <tr key={c.n}>
                  <td className="mono small">{c.n}</td>
                  <td>{c.text}<div className="small muted">{c.mandatory ? 'Mandatory' : 'Optional'} · MARPOL {c.annex}{c.code ? ` · ${c.code}` : ''}</div></td>
                  <td><span className="ww-bar" aria-hidden="true"><i style={{ width: `${ships.length ? (n / ships.length) * 100 : 0}%` }} /></span><span className="small">{n} of {ships.length}</span></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
