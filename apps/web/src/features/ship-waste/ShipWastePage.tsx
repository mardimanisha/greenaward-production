'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useState, type MouseEvent } from 'react';
import { ApiError } from '@gaf/auth';
import { WASTE_CRITERIA, WASTE_STEPS, wasteListed, wasteStep, type SchemeKey, type WasteCriterion, type WasteRecord, type WasteStep } from '@gaf/checklist-schema';
import { useSort } from '@/components/useSort';
import { Kpi } from '@/components/charts';
import { InfoTip } from '@/components/InfoTip';
import { FilterChip, ListToolbar, SearchField, Segments } from '@/components/ListToolbar';
import { StatusSteps } from '@/components/Stepper';
import { Loader } from '@/components/Loader';
import { PageHead } from '@/components/PageHead';
import { Person } from '@/components/Person';
import { MoreRows, useMoreRows } from '@/features/register/Pager';
import { loadShipWaste, sendWaste } from '@/lib/api-data';
import { decide } from '@/lib/applications';
import { fmtDate, TODAY } from '@/lib/format';
import { daysFrom } from '@/lib/operations';
import { useWorkspace } from '@/lib/platform';
import { routes } from '@/lib/routes';
import { applyWaste, canTake, inProgress, isOpenWaste, rotterdamRows, stakeholderRows, STEP_INFO, wasteRegister, wasteStepNo, wasteStepSince, type WasteAction } from '@/lib/ship-waste';
import { SAMPLE_WASTE } from '@/lib/ship-waste-sample';
import { downloadCsv } from '@/lib/vessel-report';
import { useOps } from '@/lib/ops-store';
import { Dots, shipName, stateOf, SOON_DAYS, ValidityBadge, WasteDrawer, type Validity } from './WasteDrawer';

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
  /* Ships that meet one criterion: chosen in the register, or by a click in the list of criteria. */
  const [crit, setCrit] = useState('');
  const [q, setQ] = useState('');
  const rows = useMoreRows();
  const workSort = useSort<WasteRecord>();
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

  const listKey = `${tab}|${filter}|${crit}|${q}`;
  const [listSeen, setListSeen] = useState(listKey);
  if (listSeen !== listKey) { setListSeen(listKey); rows.reset(); }

  const register = useMemo(() => wasteRegister(records ?? []).map((r) => ({ ...r, state: stateOf(r.validUntil) })), [records]);
  const sort = useSort<(typeof register)[number]>();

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
  const shown = register.filter((r) => (filter === 'all' || r.state === filter) && (!crit || r.met.includes(Number(crit))) && find(r));
  const criteria = data.criteria.filter((c) => `${c.n} ${c.text} ${c.code ?? ''}`.toLowerCase().includes(q.trim().toLowerCase()));
  /* The search is for ships or for criteria, so it starts empty when the other one is shown. */
  const show = (t: Tab) => { if ((t === 'criteria') !== (tabNow === 'criteria')) setQ(''); setTab(t); };
  const current = records.find((r) => r.id === openId);
  const listed = wasteListed(records, TODAY);

  /** A tile at the top shows the ships it counts. */
  const tile = (t: Tab, v: 'all' | Validity) => ({ href: '#ship-waste-list', on: tabNow === t && (t === 'progress' ? step === 'open' : filter === v) && !q && !crit,
    hover: { onClick: (e: MouseEvent) => { e.preventDefault(); setTab(t); setFilter(v); setStep('open'); setCrit(''); setQ(''); } } });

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

  /** The whole row opens the ship; a link or button inside it keeps doing its own thing. */
  const openRow = (e: MouseEvent, r: WasteRecord) => { if (!(e.target as HTMLElement).closest('a,button')) setOpenId(r.id); };
  const shipLink = (r: WasteRecord) => <div className="co-one"><button type="button" className="ux-rowlink" title={shipName(r)} aria-label={`Open ${shipName(r)}`} onClick={() => setOpenId(r.id)}>{shipName(r)}</button></div>;
  const company = (r: WasteRecord) => (r.company ? <div className="co-one" title={r.company}>{r.companyId ? <Link href={routes.companies(scheme, r.companyId)}>{r.company}</Link> : r.company}</div> : <span className="muted">–</span>);

  return (
    <>
      <PageHead icon="leaf" title="Ship waste module" sub="Ships verified on board against the ten ship waste criteria of Regulation (EU) 2022/91, from the accepted application to the published report." />
      <div className="kpis">
        <Kpi label="In progress" icon="clipboard" value={open.length} {...tile('progress', 'all')} />
        <Kpi label="Valid" icon="award" tone="good" value={count('valid')} of={`of ${register.length} in the register`} {...tile('register', 'valid')} />
        <Kpi label={`Expiring within ${SOON_DAYS} days`} icon="clock" tone="warn" value={count('expiring')} {...tile('register', 'expiring')} />
        <Kpi label="Expired" icon="alert" tone="bad" value={count('expired')} {...tile('register', 'expired')} />
      </div>

      <ListToolbar label="Ship waste"
        count={tabNow === 'progress' ? `${work.length} ship${work.length === 1 ? '' : 's'}` : tabNow === 'register' ? `${shown.length} of ${register.length} ships` : `${criteria.length} of ${data.criteria.length} criteria`}
        onClear={q || (tabNow === 'progress' ? step !== 'open' : filter !== 'all' || (tabNow === 'register' && !!crit)) ? () => { setQ(''); setStep('open'); setFilter('all'); setCrit(''); } : undefined}>
        <SearchField value={q} onChange={setQ} label={tabNow === 'criteria' ? 'Search criteria' : 'Search ships'} placeholder={tabNow === 'criteria' ? 'Search criterion' : 'Search ship, IMO or company'} />
        <Segments<Tab> label="Show" value={tabNow} onChange={show} options={[{ id: 'progress', label: 'In progress', count: open.length }, { id: 'register', label: 'Register', count: register.length }, { id: 'criteria', label: 'Criteria', count: data.criteria.length }]} />
        {tabNow === 'progress' ? (
          <FilterChip label="Step" value={step === 'open' ? '' : step} onChange={(v) => setStep((v || 'open') as typeof step)}
            options={[...WASTE_STEPS.map((s) => ({ value: s, label: `${STEP_INFO[s].label} (${open.filter((r) => wasteStep(r) === s).length})` })), { value: 'closed', label: 'Closed without report' }]} />
        ) : null}
        {tabNow !== 'progress' ? (
          <FilterChip label="Validity" value={filter === 'all' ? '' : filter} onChange={(v) => setFilter((v || 'all') as typeof filter)}
            options={FILTERS.map(([id, label]) => ({ value: id, label: `${label} (${count(id)})` }))} />
        ) : null}
        {tabNow === 'register' ? (
          <FilterChip label="Criterion met" value={crit} onChange={setCrit} options={data.criteria.map((c) => ({ value: String(c.n), label: `${c.n}. ${c.text.length > 60 ? `${c.text.slice(0, 58)}…` : c.text}`, count: register.filter((r) => r.met.includes(c.n)).length }))} />
        ) : null}
      </ListToolbar>

      {tabNow === 'progress' ? (
        <div className="tablewrap">
          <table className="co-table ww-table ww-progress">
            <colgroup><col style={{ width: '17%' }} /><col style={{ width: '19%' }} /><col style={{ width: '24%' }} /><col style={{ width: '19%' }} /><col style={{ width: '13%' }} /></colgroup>
            <thead><tr>{workSort.th('Ship', (r) => r.imo, { steps: ['Lowest IMO number', 'Highest IMO number'] })}{workSort.th('Company', (r) => r.company)}{workSort.th('Progress', (r) => (wasteStep(r) ? wasteStepNo(r) : null))}{workSort.th('Owner', (r) => { const s = wasteStep(r); return s ? (s === 'verify' && r.verifier) || STEP_INFO[s].who : null; })}{workSort.th('In this step', (r) => { const since = wasteStepSince(r); return since ? Math.max(0, -daysFrom(since)) : null; })}</tr></thead>
            <tbody>
              {workSort.rows(work).map((r) => {
                const s = wasteStep(r);
                const since = wasteStepSince(r);
                const days = since ? Math.max(0, -daysFrom(since)) : null;
                const person = s === 'verify' ? r.verifier : null;
                return (
                  <tr key={r.id} className="ux-click" onClick={(e) => openRow(e, r)}>
                    <td data-label="Ship">{shipLink(r)}<div className="mono small muted">IMO {r.imo}</div></td>
                    <td data-label="Company">{company(r)}</td>
                    <td data-label="Progress">{s ? <StatusSteps step={wasteStepNo(r)} total={WASTE_STEPS.length} label={STEP_INFO[s].label} /> : <span className="pill neutral">Closed</span>}{r.returnNote ? <div className="small muted">Sent back</div> : null}</td>
                    <td data-label="Owner" className="small">{!s ? '–' : person ? <Person name={person} /> : (
                      <span className="muted">{STEP_INFO[s].who}{s === 'verify' && canTake(user, r, s) ? <> · <button type="button" className="lt-clear" aria-label={`Assign a surveyor to ${shipName(r)}`} onClick={() => setOpenId(r.id)}>Assign</button></> : null}</span>
                    )}{s === 'verify' ? <div className="muted">{r.visitOn ? `Visit ${fmtDate(r.visitOn)}` : 'Visit not planned'}</div> : null}</td>
                    <td data-label="In this step" className="small">{days !== null ? <><span className={`pill ${dayTone(days)}`}>{days} day{days === 1 ? '' : 's'}</span><div className="muted">since {fmtDate(since!)}</div></> : <span className="muted">–</span>}</td>
                  </tr>
                );
              })}
              {!work.length ? <tr><td colSpan={5} className="empty" style={{ height: 80, textAlign: 'center' }}>{step === 'open' && !q ? 'Nothing in progress. An accepted Ship Waste module application appears here.' : 'No ships match.'}</td></tr> : null}
            </tbody>
          </table>
        </div>
      ) : null}

      {tabNow === 'register' ? (
        <>
          <div className="tablewrap">
            <table className="co-table ww-table">
              <colgroup><col style={{ width: '15%' }} /><col style={{ width: '8%' }} /><col style={{ width: '16%' }} /><col style={{ width: 118 }} /><col style={{ width: 118 }} /><col style={{ width: 138 }} /><col style={{ width: 160 }} /><col style={{ width: '9%' }} /></colgroup>
              <thead><tr>{sort.th('Ship', shipName)}{sort.th('IMO', (r) => r.imo)}{sort.th('Company', (r) => r.company)}{sort.th('Issue date', (r) => r.issued)}{sort.th('Expiry date', (r) => r.validUntil)}{sort.th('Status', (r) => ['valid', 'expiring', 'expired'].indexOf(r.state), { steps: ['Valid', 'Expired'] })}{sort.th('Criteria met', (r) => r.met.length)}{sort.th('On the lists', (r) => (listed.some((x) => x.id === r.id) ? 0 : 1), { steps: ['Listed', 'Not listed'] })}</tr></thead>
              <tbody>
                {sort.rows(shown).slice(0, rows.shown).map((r) => (
                  <tr key={r.id} className="ux-click" onClick={(e) => openRow(e, r)}>
                    <td>{shipLink(r)}</td>
                    <td className="mono small">{r.imo}</td>
                    <td>{company(r)}</td>
                    <td className="small">{fmtDate(r.issued)}</td>
                    <td className="small">{fmtDate(r.validUntil)}</td>
                    <td><ValidityBadge state={r.state} /></td>
                    <td><Dots ship={r} total={data.criteria} /></td>
                    <td className="small">{listed.some((x) => x.id === r.id) ? 'Yes' : r.clientAgrees === false ? 'No, client refused' : r.started && r.clientAgrees === null ? 'Waiting for client' : 'No'}</td>
                  </tr>
                ))}
                {!shown.length ? <tr><td colSpan={8} className="empty" style={{ height: 80, textAlign: 'center' }}>No ships match.</td></tr> : null}
              </tbody>
            </table>
          </div>
          <MoreRows total={shown.length} shown={rows.shown} onMore={rows.more} label="ships" />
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

      {tabNow === 'criteria' ? <CriteriaTable criteria={criteria} ships={register.filter((r) => (filter === 'all' ? r.state !== 'expired' : r.state === filter))} onPick={(n) => { setCrit(String(n)); setQ(''); setTab('register'); }} /> : null}

      {current ? (
        <WasteDrawer key={`${current.id}|${wasteStep(current)}`} scheme={scheme} ship={current} earlier={records.filter((r) => r.imo === current.imo && r.id !== current.id && r.issued)} criteria={data.criteria} user={user} remote={remote}
          surveyors={remote ? auditors : S.people.map((name) => ({ userId: name, name }))} onAct={(a, done) => act(current, a, done)} onClose={() => setOpenId(null)} />
      ) : null}
    </>
  );
}

/** How many of the ships with a valid report meet each criterion. */
function CriteriaTable({ criteria, ships, onPick }: { criteria: WasteCriterion[]; ships: WasteRecord[]; /** Shows the ships that meet it. */ onPick: (n: number) => void }) {
  const sort = useSort<WasteCriterion>();
  return (
    <>
      <div className="tablewrap">
        <table className="ww-criteria">
          <thead><tr>{sort.th('No.', (c) => c.n)}{sort.th('Criterion', (c) => c.text)}{sort.th('Ships that meet it', (c) => ships.filter((r) => r.met.includes(c.n)).length, { extra: <InfoTip label="About this count" align="end">Of the {ships.length} ships counted. Expired reports only count when Validity is set to Expired.</InfoTip> })}</tr></thead>
          <tbody>
            {sort.rows(criteria).map((c) => {
              const n = ships.filter((r) => r.met.includes(c.n)).length;
              return (
                <tr key={c.n} className="ux-click" onClick={() => onPick(c.n)}>
                  <td className="mono small">{c.n}</td>
                  <td><button type="button" className="ux-rowlink" style={{ whiteSpace: 'normal', textAlign: 'left' }} onClick={(e) => { e.stopPropagation(); onPick(c.n); }}>{c.text}</button><div className="small muted">{c.mandatory ? 'Mandatory' : 'Optional'} · MARPOL {c.annex}{c.code ? ` · ${c.code}` : ''}</div></td>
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
