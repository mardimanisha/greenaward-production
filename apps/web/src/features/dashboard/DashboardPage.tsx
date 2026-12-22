'use client';

import Link from 'next/link';
import { useRouter } from '@/lib/nav-progress';
import { Fragment, useContext, useEffect, useMemo, useState, type MouseEvent, type ReactNode } from 'react';
import type { SchemeKey } from '@gaf/checklist-schema';
import { scoreAudit } from '@gaf/scoring-engine';
import { Icon } from '@/components/Icon';
import { PageHead } from '@/components/PageHead';
import { PeekContext } from '@/components/shell/peek';
import { BarChart, Kpi, Spark } from '@/components/charts';
import { attends, can, canOpen, seesAudit, visibleAudits } from '@/lib/access';
import { isActive } from '@/lib/api-data';
import { useWorkspace } from '@/lib/platform';
import { allFindings, countGaps } from '@/lib/findings';
import { isOpen } from '@/lib/applications';
import { fmtDate, relDays, statusHelp, statusLabel, statusTone, TODAY } from '@/lib/format';
import { routes, type PageId } from '@/lib/routes';
import { atName, typeName } from '@/lib/schemes';
import { amendments, certificates, certStatus, co2Registrations, dueList, invoices, money } from '@/lib/operations';
import { DUE_STATES, DUE_TONE, DUE_TYPES, DUE_WHEN, dueState, filterDue, horizonFor, type DueState, type DueWhen } from '@/lib/due';
import { useAuditDocuments } from '@/lib/audit-documents';
import { useOps } from '@/lib/ops-store';
import { TodoCard } from './TodoCard';
import { ghgStepOf } from '@/features/operations/GhgFollowUp';
import { DOC_KINDS, DOC_STATE_KEY, docName, docReady } from '@/features/operations/reportKinds';

const MONTHS = ['Dec', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov'];
/** Sample monthly history until the API provides real counts. */
const HISTORY: Record<SchemeKey, number[]> = { sea: [3, 2, 4, 1, 3, 0, 2, 4, 3, 1, 2, 1], inland: [1, 0, 2, 1, 1, 0, 1, 2, 1, 0, 1, 1] };
const DAY = 864e5;
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Approved audits per month for the 12 months ending with the current month, oldest first. */
function approvedPerMonth(audits: { status: string; date: string }[]): { hist: number[]; months: string[] } {
  const now = new Date(`${TODAY}T00:00:00Z`);
  const slots = Array.from({ length: 12 }, (_, i) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (11 - i), 1)));
  const hist = slots.map(() => 0);
  for (const a of audits) {
    if (a.status !== 'Approved') continue;
    const day = (a as { approvedAt?: string | null }).approvedAt ?? a.date;
    const k = slots.findIndex((m) => day.slice(0, 7) === m.toISOString().slice(0, 7));
    if (k >= 0) hist[k]++;
  }
  return { hist, months: slots.map((m) => MONTH_NAMES[m.getUTCMonth()]) };
}

/**
 * The dashboard shows only what the signed-in person's roles cover (see access.ts):
 * surveyors see their own work, certification staff see applications, planning and review, research sees results.
 */
export function DashboardPage({ scheme }: { scheme: SchemeKey }) {
  const { S, sd, ix, user, remote } = useWorkspace(scheme);
  const p = {
    apps: can(user, 'applications.view'),
    plan: can(user, 'audits.plan'),
    all: can(user, 'audits.viewAll'),
    own: can(user, 'audits.fillOwn') && !can(user, 'audits.viewAll'),
    review: can(user, 'audits.review'),
    findings: can(user, 'findings.view'),
    register: can(user, 'register.view'),
    results: can(user, 'results.view'),
    checklists: can(user, 'checklists.manage'),
    planOwn: can(user, 'planning.own'),
    write: can(user, 'reports.write'),
    certs: can(user, 'certificates.view'),
    issue: can(user, 'certificates.issue'),
    inv: can(user, 'invoices.view'),
    invManage: can(user, 'invoices.manage'),
  };
  const { ops } = useOps();
  const { stateOf } = useAuditDocuments(scheme);
  const router = useRouter();
  const { setPeek } = useContext(PeekContext);
  useEffect(() => () => setPeek(null), [setPeek]);
  /* Hovering or focusing a card lights up its menu item. Only pages the person's roles include are linked. */
  const hover = (page: PageId) => ({ onMouseEnter: () => setPeek(page), onMouseLeave: () => setPeek(null), onFocus: () => setPeek(page), onBlur: () => setPeek(null) });
  const kpiLink = (page: PageId, href: string) => (canOpen(user, page) ? { href, hover: hover(page) } : {});
  /* A click anywhere on a card opens its page; rows, buttons and filters inside keep their own action. */
  const card = (page: PageId, href: string) => (canOpen(user, page)
    ? { ...hover(page), className: 'card dcard', onClick: (e: MouseEvent) => { if (!(e.target as HTMLElement).closest('a, button, .card-filters')) router.push(href); } }
    : { className: 'card' });
  const open_ = (page: PageId, href: string, what: string) => (canOpen(user, page) ? <Link className="dcard-go" href={href} aria-label={`Open ${what}`}>Open <Icon n="chevR" s={14} /></Link> : null);
  const due = useMemo(() => dueList(S, sd, ops), [S, sd, ops]);
  const overdue = due.filter((d) => d.overdue);
  const [dueShow, setDueShow] = useState<'all' | DueState>('all');
  /* When it is due (this month, next month, the next few months) and which survey type: the same filters as the Due and overdue page. */
  const [dueWhen, setDueWhen] = useState<DueWhen>('all');
  const whens = useMemo(() => (dueWhen === 'all' ? [] : [dueWhen]), [dueWhen]);
  const [dueType, setDueType] = useState('all');
  const dueRange = useMemo(() => (horizonFor(whens, false) > 184 ? dueList(S, sd, ops, horizonFor(whens, false)) : due), [S, sd, ops, due, whens]);
  const dueShown = filterDue(dueRange, { when: whens, type: dueType, state: dueShow });
  const dueHref = routes.due(scheme, { when: dueWhen, type: dueType, state: dueShow });
  const certs = useMemo(() => certificates(S, ops, sd), [S, ops, sd]);
  const expiringCerts = certs.filter((c) => ['Expiring', 'Expired', 'Extended'].includes(certStatus(c))).sort((a, b) => (a.extendedTo ?? a.expires).localeCompare(b.extendedTo ?? b.expires));
  const invs = useMemo(() => invoices(S, sd, ops), [S, sd, ops]);
  const co2 = useMemo(() => co2Registrations(S, sd), [S, sd]);
  const amend = amendments(S, TODAY.slice(0, 7), ops);
  /* Documents still to prepare for the audits assigned to me (agenda, note, report). */
  const docsTodo = sd.audits.filter((a) => attends(a, user.name)).flatMap((a) => DOC_KINDS.filter((k) => k !== 'letter' && docReady(a, k).ok && !stateOf(a)[DOC_STATE_KEY[k]]).map((k) => ({ a, k })));

  const audits = visibleAudits(user, sd.audits);
  const mine = sd.audits.filter((a) => attends(a, user.name));
  const isOpenAudit = (s: string) => s === 'Planned' || s === 'In progress';
  const open = audits.filter((a) => isOpenAudit(a.status));
  const myOpen = mine.filter((a) => isOpenAudit(a.status)).sort((a, b) => a.date.localeCompare(b.date));
  const dueSoon = myOpen.filter((a) => (Date.parse(a.date) - Date.parse(TODAY)) / DAY <= 14);
  const review = sd.audits.filter((a) => a.status === 'Submitted');
  const findings = useMemo(() => allFindings(S, sd, ix).filter((f) => seesAudit(user, f.audit)).length, [S, sd, ix, user]);
  const gaps = countGaps(S, sd);
  const total = S.shipTypes.length * S.auditTypes.length;
  /* With the API on, the chart counts real approved audits per month; otherwise the sample history. */
  const { hist, months } = useMemo(() => (remote ? approvedPerMonth(sd.audits) : { hist: HISTORY[scheme], months: MONTHS }), [remote, sd.audits, scheme]);
  const waiting = sd.applications.filter(isOpen).sort((a, b) => b.received.localeCompare(a.received));
  const upcoming = open.filter((a) => a.status === 'Planned' && (Date.parse(a.date) - Date.parse(TODAY)) / DAY <= 30);
  const schedule = [...open].sort((a, b) => a.date.localeCompare(b.date));
  const scored = sd.audits.flatMap((a) => {
    const v = S.vessels.find((x) => x.id === a.vesselId);
    if (!v) return []; // an audit whose ship the person cannot see in the register
    const cl = sd.checklists.find((c) => c.id === a.checklistId);
    return [{ a, v, r: cl ? scoreAudit(scheme, ix, cl, a, v) : null }];
  });
  const results = scored.filter((x) => x.r && (x.a.status === 'Approved' || (p.all && x.a.status === 'Submitted'))).sort((x, y) => y.a.date.localeCompare(x.a.date));
  const progress = scored.filter((x) => x.r && x.a.status === 'In progress');
  const myProgress = scored.filter((x) => attends(x.a, user.name) && x.r && x.a.status !== 'Approved');
  /* Anyone who fills audits (also a manager who surveys) sees the ones assigned to them. */
  const showMine = can(user, 'audits.fillOwn') && (p.own || myProgress.length > 0);

  /* KPI tiles in priority order; the first four that apply to this person are shown. */
  const kpis: ReactNode[] = [];
  if (p.own) {
    kpis.push(<Kpi key="mine" {...kpiLink('audits', routes.audits(scheme))} label={`My open ${S.audits.toLowerCase()}`} icon="clipboard" value={myOpen.length} of={`of ${mine.length} assigned`} />);
    kpis.push(<Kpi key="due" {...kpiLink('audits', routes.audits(scheme))} label="Due in the next 14 days" icon="clock" tone={dueSoon.length ? 'warn' : ''} value={dueSoon.length} />);
    if (p.write) kpis.push(<Kpi key="docs" {...kpiLink('reports', routes.reports(scheme))} label="Documents to prepare" icon="file" tone={docsTodo.length ? 'warn' : ''} value={docsTodo.length} of="agendas, notes, reports" />);
    kpis.push(<Kpi key="sub" {...kpiLink('audits', routes.audits(scheme))} label="Submitted for review" icon="clock" value={mine.filter((a) => a.status === 'Submitted').length} />);
  }
  /* Research follows up the GHG label of every certified Seagoing ship (Certificates › GHG labels). */
  if (scheme === 'sea' && can(user, 'certificates.ghg') && !p.plan) {
    const toFollow = certs.filter((c) => c.kind === 'Ship' && !c.revoked && ['To assess', 'Eligible, in progress'].includes(ghgStepOf(c, ops))).length;
    kpis.push(<Kpi key="ghg" {...kpiLink('certificates', `${routes.certificates(scheme)}?tab=ghg`)} label="GHG labels to follow up" icon="leaf" tone={toFollow ? 'warn' : ''} value={toFollow} of="certified ships" />);
  }
  if (p.apps) kpis.push(<Kpi key="apps" {...kpiLink('applications', routes.applications(scheme))} label="Open applications" icon="inbox" tone={waiting.length ? 'warn' : ''} value={waiting.length} />);
  if (p.review) kpis.push(<Kpi key="rev" {...kpiLink('audits', routes.audits(scheme))} label="Submitted for review" icon="clock" tone={review.length ? 'warn' : ''} value={review.length} />);
  if (p.plan) kpis.push(<Kpi key="od" {...kpiLink('due', routes.due(scheme, { when: 'overdue' }))} label={`${S.units} overdue for ${scheme === 'sea' ? 'a survey' : 'an inspection'}`} icon="calendar" tone={overdue.length ? 'bad' : ''} value={overdue.length} of={`${due.length} due in 6 months`} />);
  if (p.certs && !p.own) kpis.push(<Kpi key="cert" {...kpiLink('certificates', routes.certificates(scheme))} label="Certificates expiring or expired" icon="award" tone={expiringCerts.length ? 'warn' : ''} value={expiringCerts.length} of={`of ${certs.length}`} />);
  if (p.invManage) kpis.push(<Kpi key="inv" {...kpiLink('invoices', routes.invoices(scheme))} label="Invoices to raise" icon="coin" tone={invs.some((i) => i.status === 'To raise') ? 'warn' : ''} value={invs.filter((i) => i.status === 'To raise').length} of={money(invs.filter((i) => i.status === 'To raise').reduce((a, i) => a + i.net + i.vat, 0))} />);
  if (p.plan) kpis.push(<Kpi key="up" {...kpiLink('audits', routes.audits(scheme))} label="Planned in the next 30 days" icon="clipboard" value={upcoming.length} />);
  if (p.all) kpis.push(<Kpi key="open" {...kpiLink('audits', routes.audits(scheme))} label={`Open ${S.audits.toLowerCase()}`} icon="clipboard" value={open.length} of={`of ${sd.audits.length}`}><Spark data={hist.slice(4)} /></Kpi>);
  if (p.findings) kpis.push(<Kpi key="f" {...kpiLink('findings', routes.findings(scheme))} label={p.own ? `Findings on my ${S.audits.toLowerCase()}` : 'Open findings'} icon="alert" tone={findings ? 'bad' : ''} value={findings} />);
  if (p.checklists) kpis.push(<Kpi key="cov" {...kpiLink('matrix', routes.matrix(scheme))} label="Checklist coverage" icon="table" tone={gaps ? 'warn' : ''} value={total - gaps} of={`of ${total} combinations`} />);
  if (p.results) kpis.push(<Kpi key="done" {...kpiLink('statistics', routes.statistics(scheme))} label={`${S.audits} completed, 12 months`} icon="grid" value={hist.reduce((a, b) => a + b, 0)} />);
  if (p.register) kpis.push(<Kpi key="reg" {...kpiLink('ships', routes.ships(scheme))} label={`${S.units} in the register`} icon="ship" value={S.vessels.filter(isActive).length} />);

  const opensAudits = canOpen(user, 'audits');
  const sub = !opensAudits && p.invManage ? 'Invoices to raise, export and mark paid'
    : p.own ? `Your ${S.audits.toLowerCase()} and what is due next`
    : p.plan ? `Applications, planning${p.review ? ' and review' : ''}`
    : p.results ? 'Results and trends' : 'Overview';

  /* The cards. Which column each one goes in, and in what order, is decided below. */
  const co2Off = remote && scheme === 'inland' && (p.results || p.certs) && !p.own ? (
    <div className="card">
      <div className="card-h"><div><h2>CO₂ registrations</h2><p className="small muted">CO₂ registrations are not available here yet.</p></div></div>
    </div>
  ) : null;
  const mineCard = showMine ? (
    <div {...card('audits', routes.audits(scheme))}>
      <div className="card-h">
        <div><h2>Assigned to me</h2><p className="small muted">{myOpen.length ? `${myOpen.length} open, soonest first` : `Nothing open. New ${S.audits.toLowerCase()} appear here when they are planned for you.`}</p></div>
        {open_('audits', routes.audits(scheme), `my ${S.audits.toLowerCase()}`)}
      </div>
      <div className="list">
        {myProgress.length ? myProgress.sort((a, b) => a.a.date.localeCompare(b.a.date)).map(({ a, v, r }) => {
          const pc = r!.total ? Math.round((r!.answered / r!.total) * 100) : 0;
          return (
            <Link key={a.id} className="sched" href={routes.auditSheet(scheme, a.id)}>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontWeight: 600 }}>{v.name} <span className="tag">{typeName(S, v.type)}</span></div>
                <div className="small muted">{a.ref} · {atName(S, a.auditType)} · {fmtDate(a.date)} ({relDays(a.date)})</div>
                <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 6 }}><div className="bar" style={{ flex: 1 }}><i style={{ width: `${pc}%` }} /></div><span className="small muted num">{pc}%</span></div>
              </div>
              <span className={`pill status ${statusTone(a.status)}`} title={statusHelp(a.status)}>{statusLabel(a.status)}</span>
            </Link>
          );
        }) : <div className="muted">Nothing assigned to you.</div>}
      </div>
    </div>
  ) : null;
  const docsCard = p.own && p.write ? (
    <div {...card('reports', routes.reports(scheme))}>
      <div className="card-h"><div><h2>Documents to prepare</h2><p className="small muted">Agenda before, note at the end, report after approval</p></div>{open_('reports', routes.reports(scheme), 'reports')}</div>
      <div className="list">
        {docsTodo.slice(0, 5).map(({ a, k }) => {
          const v = S.vessels.find((x) => x.id === a.vesselId);
          return (
            <Link key={`${a.id}-${k}`} className="sched" href={routes.reportDoc(scheme, a.id, k)}>
              <div style={{ minWidth: 0 }}><div style={{ fontWeight: 600 }}>{docName(S, a, k)}</div><div className="small muted">{v?.name} · {a.ref} · {fmtDate(a.date)}</div></div>
              <span className="pill status warn">To do</span>
            </Link>
          );
        })}
        {!docsTodo.length ? <div className="muted">All documents are done.</div> : null}
      </div>
    </div>
  ) : null;
  const dueCard = p.plan ? (
    <div {...card('due', dueHref)}>
      <div className="card-h"><div><h2>Due and overdue</h2><p className="small muted">{overdue.length} overdue · {S.units.toLowerCase()} due for {scheme === 'sea' ? 'an audit or survey' : 'an inspection'} in the next six months</p></div>{open_('due', dueHref, 'the due and overdue list')}</div>
      <div className="toolbar card-filters">
        <select className="input" style={{ width: 'auto', padding: '4px 8px' }} aria-label="When it is due" value={dueWhen} onChange={(e) => setDueWhen(e.target.value as DueWhen)}>
          {DUE_WHEN.map((w) => <option key={w.id} value={w.id}>{w.id === 'all' ? 'Overdue and next 6 months' : w.label}</option>)}
        </select>
        <select className="input" style={{ width: 'auto', padding: '4px 8px' }} aria-label={`${scheme === 'sea' ? 'Survey' : 'Inspection'} type`} value={dueType} onChange={(e) => setDueType(e.target.value)}>
          <option value="all">All {scheme === 'sea' ? 'survey' : 'inspection'} types</option>
          {DUE_TYPES[scheme].map((t) => <option key={t.code} value={t.code}>{t.label} ({t.code})</option>)}
        </select>
        <div className="seg" role="group" aria-label="Due status">
          {(['all', ...DUE_STATES[scheme]] as const).map((s) => <button key={s} className={dueShow === s ? 'on' : ''} aria-pressed={dueShow === s} onClick={() => setDueShow(s)}>{s === 'all' ? 'All' : s}</button>)}
        </div>
        <span className="small muted">{dueShown.length > 5 ? `5 of ${dueShown.length}` : dueShown.length} {(dueShown.length === 1 ? S.unit : S.units).toLowerCase()}</span>
      </div>
      <div className="list">
        {dueShown.slice(0, 5).map((r) => (
          <Link key={r.vessel.id} className="sched" href={r.planned ? routes.auditSheet(scheme, r.planned.id) : routes.newAudit(scheme, r.vessel.id)} title={r.planned ? `Open the planned ${S.audit.toLowerCase()}` : `Plan the ${S.audit.toLowerCase()}`}>
            <div style={{ minWidth: 0 }}><div style={{ fontWeight: 600 }}>{r.vessel.name} <span className="tag mono">{r.code}</span></div><div className="small muted">{r.port} · due {fmtDate(r.due)} ({relDays(r.due)})</div></div>
            <span className={`pill status ${DUE_TONE[dueState(r)]}`}>{dueState(r)}</span>
          </Link>
        ))}
        {!dueShown.length ? <div className="muted">{dueRange.length ? 'Nothing matches these filters.' : 'Nothing due in the next six months.'}</div> : null}
        {dueShown.length > 5 && canOpen(user, 'due') ? <Link className="small" href={dueHref}>See all {dueShown.length} on the Due and overdue page</Link> : null}
      </div>
    </div>
  ) : null;
  const invoiceCard = p.inv ? (
    <div {...card('invoices', routes.invoices(scheme))}>
      <div className="card-h"><div><h2>Invoices</h2><p className="small muted">{p.invManage ? 'Raise, export to finance, mark paid' : 'Read only'}</p></div>{open_('invoices', routes.invoices(scheme), 'invoices')}</div>
      <div className="list">
        {(['To raise', 'Raised', 'Exported to finance', 'Paid'] as const).map((st) => {
          const list = invs.filter((i) => i.status === st);
          return <Link key={st} className="sched" href={routes.invoices(scheme)}><div><b>{st}</b><div className="small muted">{list.length} invoice{list.length === 1 ? '' : 's'}</div></div><span className="num">{money(list.reduce((a, i) => a + i.net + i.vat, 0))}</span></Link>;
        })}
      </div>
    </div>
  ) : null;
  const amendCard = p.invManage && !p.issue ? (
    <div {...card('certificates', routes.certificates(scheme))}>
      <div className="card-h"><div><h2>Amendments this month</h2><p className="small muted">Certificate changes for incentive providers</p></div>{open_('certificates', routes.certificates(scheme), 'certificates')}</div>
      <div className="list">
        <div className="sched"><div><b>{amend.length} change{amend.length === 1 ? '' : 's'}</b><div className="small muted">{amend.slice(0, 3).map((x) => x.change).join(', ') || 'Nothing changed yet'}</div></div>{(S.amendmentsSent ?? ops.amendments)[TODAY.slice(0, 7)] ? <span className="pill status good">Sent</span> : <span className="pill status warn">Not sent</span>}</div>
      </div>
    </div>
  ) : null;
  const co2Card = scheme === 'inland' && (p.results || p.certs) && !p.own && !remote ? (
    <div {...card('co2', routes.co2(scheme))}>
      <div className="card-h"><div><h2>CO₂ registrations</h2><p className="small muted">From engine data on inspections (indicative)</p></div>{open_('co2', routes.co2(scheme), 'CO₂ registrations')}</div>
      <div className="list">
        {co2.map((r) => <div key={r.audit.id} className="sched"><div><b>{r.vessel.name}</b><div className="small muted">{r.fuels.join(', ')}</div></div><span className="num">{r.tonnes} t / yr</span></div>)}
        {!co2.length ? <div className="muted">No engine data yet.</div> : null}
      </div>
    </div>
  ) : null;
  const chartCard = p.results ? (
    <div {...card('statistics', routes.statistics(scheme))}>
      <div className="card-h"><div><h2>{S.audits} completed</h2><p className="small muted">Trailing 12 months · {hist.reduce((a, b) => a + b, 0)} total</p></div>{open_('statistics', routes.statistics(scheme), 'statistics')}</div>
      <div className="chart"><BarChart data={hist} labels={months} label={`${S.audits} completed per month, trailing 12 months`} /></div>
    </div>
  ) : null;
  const resultsCard = p.results ? (
    <div {...card('audits', routes.audits(scheme))}>
      <div className="card-h"><div><h2>Latest results</h2><p className="small muted">{p.all ? `Submitted and approved ${S.audits.toLowerCase()}` : `Approved ${S.audits.toLowerCase()}`}</p></div>{open_('audits', routes.audits(scheme), S.audits.toLowerCase())}</div>
      <div className="list">
        {results.length ? results.slice(0, 5).map(({ a, v, r }) => {
          const row = (
            <>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 600 }}>{v.name}</div>
                <div className="small muted">{atName(S, a.auditType)} · {scheme === 'sea' ? `${r!.score} / ${r!.max} pts` : `List A ${r!.engine?.score ?? 0} · List B ${r!.score}`}</div>
              </div>
              <span className={`pill ${r!.tone}`}>{r!.result}</span>
            </>
          );
          return seesAudit(user, a)
            ? <Link key={a.id} className="sched" href={routes.auditSheet(scheme, a.id)}>{row}</Link>
            : <div key={a.id} className="sched">{row}</div>;
        }) : <div className="muted">No results yet.</div>}
      </div>
    </div>
  ) : null;
  const scheduleCard = p.all ? (
    <div {...card('audits', routes.audits(scheme))}>
      <div className="card-h">
        <div><h2>{S.audit} schedule</h2><p className="small muted">Next planned {S.audits.toLowerCase()}</p></div>
        {open_('audits', routes.audits(scheme), S.audits.toLowerCase())}
      </div>
      <div className="list">
        {schedule.length ? schedule.slice(0, 5).map((a) => {
          const v = S.vessels.find((x) => x.id === a.vesselId);
          if (!v) return null;
          return (
            <Link key={a.id} className="sched" href={routes.auditSheet(scheme, a.id)}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 600 }}>{v.name} <span className="tag mono">{scheme === 'sea' ? 'SEA' : 'INL'}</span></div>
                <div className="small muted">{a.ref} · {atName(S, a.auditType)} · {a.person}</div>
              </div>
              <div style={{ textAlign: 'right', flex: 'none' }}><div className="num">{fmtDate(a.date)}</div><div className="small muted">{relDays(a.date)}</div></div>
            </Link>
          );
        }) : <div className="muted">Nothing planned.</div>}
      </div>
    </div>
  ) : null;
  const progressCard = p.all ? (
    <div {...card('audits', routes.audits(scheme))}>
      <div className="card-h"><h2>In progress <span className="small muted num">{progress.length}</span></h2>{open_('audits', routes.audits(scheme), `${S.audits.toLowerCase()} in progress`)}</div>
      <div className="list">
        {progress.length ? progress.slice(0, 5).map(({ a, v, r }) => {
          const pc = r!.total ? Math.round((r!.answered / r!.total) * 100) : 0;
          return (
            <Link key={a.id} className="prog" href={routes.auditSheet(scheme, a.id)}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
                <b>{v.name}</b><span className={`pill status ${statusTone(a.status)}`} title={statusHelp(a.status)}>{statusLabel(a.status)}</span>
              </div>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                <div className="bar" style={{ flex: 1 }}><i style={{ width: `${pc}%` }} /></div><span className="small muted num">{pc}%</span>
              </div>
            </Link>
          );
        }) : <div className="muted">Nothing in progress.</div>}
      </div>
    </div>
  ) : null;

  /*
   * Two columns that fill up on their own, so a short card never leaves a gap next to a long one.
   * Wide: the work itself, most urgent first. Narrow: what is coming up, then the money and the figures.
   */
  const todo = p.issue && p.apps;
  const resultsRight = todo && p.plan; // keeps the columns about as long when the due list is on the left too
  const wide = [todo ? <TodoCard key="todo" scheme={scheme} /> : null, mineCard, dueCard, todo ? null : invoiceCard, resultsRight ? null : resultsCard, chartCard].filter(Boolean);
  const narrow = [docsCard, scheduleCard, progressCard, todo ? invoiceCard : null, resultsRight ? resultsCard : null, amendCard, co2Card, co2Off].filter(Boolean);
  const column = (cards: ReactNode[]) => <div className="dash-col">{cards.map((c, i) => <Fragment key={i}>{c}</Fragment>)}</div>;

  return (
    <>
      <PageHead icon="grid" title={p.own ? `My ${S.audits.toLowerCase()}` : opensAudits ? `${S.audit} overview` : 'Overview'} sub={`${fmtDate(TODAY)} · ${scheme === 'sea' ? 'Seagoing' : 'Inland'} scheme · ${user.role} · ${sub}`}>
        {p.checklists ? <Link className="btn" href={routes.types(scheme)}><Icon n="compass" s={16} />See {S.unit.toLowerCase()} and {S.audit.toLowerCase()} types</Link> : null}
        {p.plan ? <Link className="btn primary" href={routes.newAudit(scheme)}><Icon n="plus" s={16} />Plan {S.audit.toLowerCase()}</Link> : null}
      </PageHead>

      {kpis.length ? <div className="kpis four">{kpis.slice(0, 4)}</div> : null}

      {wide.length && narrow.length ? <div className="dash">{column(wide)}{column(narrow)}</div> : column([...wide, ...narrow])}
    </>
  );
}
