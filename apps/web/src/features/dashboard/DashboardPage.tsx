'use client';

import Link from 'next/link';
import { useRouter } from '@/lib/nav-progress';
import { useContext, useEffect, useMemo, useState, type MouseEvent, type ReactNode } from 'react';
import { ApiError } from '@gaf/auth';
import type { SchemeKey } from '@gaf/checklist-schema';
import { scoreAudit } from '@gaf/scoring-engine';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { EmptyState } from '@/components/EmptyState';
import { Icon } from '@/components/Icon';
import { FilterChip, ListToolbar, Segments } from '@/components/ListToolbar';
import { PageHead } from '@/components/PageHead';
import { PeekContext } from '@/components/shell/peek';
import { BarChart, Kpi, type BarSeries } from '@/components/charts';
import { attends, can, canOpen, seesAudit, visibleAudits } from '@/lib/access';
import { isActive, markAmendmentsSent } from '@/lib/api-data';
import { useWorkspace } from '@/lib/platform';
import { allFindings, countGaps } from '@/lib/findings';
import { applicationTitle, isOpen } from '@/lib/applications';
import { fmtDate, plural, relDays, statusHelp, statusLabel, statusTone, TODAY } from '@/lib/format';
import { routes, type PageId } from '@/lib/routes';
import { atName, atScope, typeName } from '@/lib/schemes';
import { addDays, amendments, certificates, certStatus, co2Registrations, dueList, invoices, money } from '@/lib/operations';
import { DUE_STATES, DUE_TYPES, DUE_WHEN, dueState, dueStatus, filterDue, horizonFor, type DueState, type DueWhen } from '@/lib/due';
import { useAuditDocuments } from '@/lib/audit-documents';
import { useOps } from '@/lib/ops-store';
import { ghgStepOf } from '@/features/operations/GhgFollowUp';
import { TodoCard } from './TodoCard';
import { DOC_KINDS, DOC_STATE_KEY, docName, docReady, type DocKind } from '@/features/operations/reportKinds';
import { ActionsCard, ageDays, daysText, ListGroup, longToday, type Task } from './DashCards';

/** Sample monthly history (ship surveys or inspections, and office audits) until the API provides real counts. */
const HISTORY: Record<SchemeKey, { ship: number[]; office: number[] }> = {
  sea: { ship: [2, 2, 3, 1, 2, 0, 1, 3, 2, 1, 1, 1], office: [1, 0, 1, 0, 1, 0, 1, 1, 1, 0, 1, 0] },
  inland: { ship: [1, 0, 2, 1, 1, 0, 1, 2, 1, 0, 1, 1], office: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
};
const DAY = 864e5;

/** The 12 months ending with the current month, oldest first: key "2026-07", short "Jul", long "July 2026". */
function monthSlots() {
  const now = new Date(`${TODAY}T00:00:00Z`);
  return Array.from({ length: 12 }, (_, i) => {
    const m = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (11 - i), 1));
    return { key: m.toISOString().slice(0, 7), short: m.toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' }).slice(0, 3), long: m.toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }) };
  });
}

/**
 * The dashboard shows only what the signed-in person's roles cover (see access.ts):
 * surveyors see their own work first, certification staff what waits for them, finance the invoices, research results.
 */
export function DashboardPage({ scheme }: { scheme: SchemeKey }) {
  const { S, sd, ix, user, remote, toast, setCertificates } = useWorkspace(scheme);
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
    write: can(user, 'reports.write'),
    certs: can(user, 'certificates.view'),
    issue: can(user, 'certificates.issue'),
    inv: can(user, 'invoices.view'),
    invManage: can(user, 'invoices.manage'),
  };
  const { ops, save } = useOps();
  const { stateOf } = useAuditDocuments(scheme);
  const router = useRouter();
  const { setPeek } = useContext(PeekContext);
  useEffect(() => () => setPeek(null), [setPeek]);
  /* Hovering or focusing a card lights up its menu item. Only pages the person's roles include are linked. */
  const hover = (page: PageId) => ({ onMouseEnter: () => setPeek(page), onMouseLeave: () => setPeek(null), onFocus: () => setPeek(page), onBlur: () => setPeek(null) });
  const kpiLink = (page: PageId, href: string) => (canOpen(user, page) ? { href, hover: hover(page) } : {});
  /* A click anywhere on a card opens its page; rows, buttons and filters inside keep their own action. */
  const card = (page: PageId, href: string) => (canOpen(user, page)
    ? { ...hover(page), className: 'card dcard', onClick: (e: MouseEvent) => { if (!(e.target as HTMLElement).closest('a, button, .card-filters, [data-row]')) router.push(href); } }
    : { className: 'card' });
  const open_ = (page: PageId, href: string, what: string) => (canOpen(user, page) ? <Link className="dcard-go" href={href} aria-label={`Open ${what}`}>Open <Icon n="chevR" s={14} /></Link> : null);
  const audit_ = S.audit.toLowerCase(), audits_ = S.audits.toLowerCase();

  /* Due and overdue: the same rows, filters and status rules as the Due and overdue page. */
  const due = useMemo(() => dueList(S, sd, ops), [S, sd, ops]);
  const overdue = due.filter((d) => d.overdue);
  const closing = due.filter((d) => !d.planned && !d.overdue && d.windowTo >= TODAY && d.windowTo <= addDays(TODAY, 30));
  const nextClose = due.filter((d) => !d.planned && !d.overdue && d.windowTo >= TODAY).sort((a, b) => a.windowTo.localeCompare(b.windowTo))[0];
  const [dueShow, setDueShow] = useState<'all' | DueState>('all');
  const [dueWhen, setDueWhen] = useState<DueWhen>('all');
  const [dueType, setDueType] = useState('all');
  const whens = useMemo(() => (dueWhen === 'all' ? [] : [dueWhen]), [dueWhen]);
  const dueRange = useMemo(() => (horizonFor(whens, false) > 184 ? dueList(S, sd, ops, horizonFor(whens, false)) : due), [S, sd, ops, due, whens]);
  const dueFilter = { when: whens, type: dueType, state: dueShow };
  const dueBase = filterDue(dueRange, { ...dueFilter, state: 'all' });
  const dueShown = filterDue(dueRange, dueFilter).sort((a, b) => a.windowTo.localeCompare(b.windowTo));
  const dueHref = routes.due(scheme, { when: dueWhen, type: dueType, state: dueShow });

  const certs = useMemo(() => certificates(S, ops, sd), [S, ops, sd]);
  const expiringCerts = certs.filter((c) => ['Expiring', 'Expired', 'Extended'].includes(certStatus(c))).sort((a, b) => (a.extendedTo ?? a.expires).localeCompare(b.extendedTo ?? b.expires));
  const nextExpiry = expiringCerts.map((c) => c.extendedTo ?? c.expires).find((d) => d >= TODAY);
  const invs = useMemo(() => invoices(S, sd, ops), [S, sd, ops]);
  const toRaise = invs.filter((i) => i.status === 'To raise').sort((a, b) => a.date.localeCompare(b.date));
  const raised = invs.filter((i) => i.status === 'Raised');
  const sum = (l: typeof invs) => l.reduce((a, i) => a + i.net + i.vat, 0);
  const co2 = useMemo(() => co2Registrations(S, sd), [S, sd]);
  const month = TODAY.slice(0, 7);
  const amend = amendments(S, month, ops);
  const amendSent = (S.amendmentsSent ?? ops.amendments)[month];
  const [confirmSend, setConfirmSend] = useState(false);
  /* The same action as "Record as sent" on Certificates › Monthly amendments. */
  const markSent = async () => {
    if (!remote) { save((o) => ({ ...o, amendments: { ...o.amendments, [month]: TODAY } })); toast('Recorded: the amendment list of this month was sent to the incentive providers.'); return; }
    try {
      const r = await markAmendmentsSent(scheme, month);
      setCertificates((c) => ({ ...c, amendmentsSent: { ...c.amendmentsSent, [r.month]: r.sentOn } }));
      toast('Recorded: the amendment list of this month was sent to the incentive providers.');
    } catch (e) { toast(e instanceof ApiError ? e.message : 'It was not recorded that the list was sent. Check the connection and try again.', 'error'); }
  };

  /* The documents of an audit (agenda, note, report): which are still to prepare, and the next one. */
  const todoDocs = (a: (typeof sd.audits)[number]) => DOC_KINDS.filter((k) => k !== 'letter' && !stateOf(a)[DOC_STATE_KEY[k]]);
  const docsTodo = sd.audits.filter((a) => attends(a, user.name)).flatMap((a) => todoDocs(a).filter((k) => docReady(a, k).ok).map((k) => ({ a, k })));
  const nextDoc = (a: (typeof sd.audits)[number]): DocKind | undefined => todoDocs(a)[0];

  const audits = visibleAudits(user, sd.audits);
  const mine = sd.audits.filter((a) => attends(a, user.name));
  const isOpenAudit = (s: string) => s === 'Planned' || s === 'In progress';
  const open = audits.filter((a) => isOpenAudit(a.status));
  const myOpen = mine.filter((a) => isOpenAudit(a.status)).sort((a, b) => a.date.localeCompare(b.date));
  const dueSoon = myOpen.filter((a) => (Date.parse(a.date) - Date.parse(TODAY)) / DAY <= 14);
  const review = sd.audits.filter((a) => a.status === 'Submitted').sort((a, b) => a.date.localeCompare(b.date));
  const findings = useMemo(() => allFindings(S, sd, ix).filter((f) => seesAudit(user, f.audit)).length, [S, sd, ix, user]);
  const gaps = countGaps(S, sd);
  const total = S.shipTypes.length * S.auditTypes.length;
  const waiting = sd.applications.filter(isOpen).sort((a, b) => a.received.localeCompare(b.received));
  const upcoming = open.filter((a) => a.status === 'Planned' && a.date >= TODAY && (Date.parse(a.date) - Date.parse(TODAY)) / DAY <= 30);
  const vesselOf = (id: string) => S.vessels.find((x) => x.id === id);
  const scored = sd.audits.flatMap((a) => {
    const v = vesselOf(a.vesselId);
    if (!v) return []; // an audit whose ship the person cannot see in the register
    const cl = sd.checklists.find((c) => c.id === a.checklistId);
    return [{ a, v, r: cl ? scoreAudit(scheme, ix, cl, a, v) : null }];
  });
  const results = scored.filter((x) => x.r && (x.a.status === 'Approved' || (p.all && x.a.status === 'Submitted'))).sort((x, y) => y.a.date.localeCompare(x.a.date));
  const pctOf = (r: { answered: number; total: number } | null) => (r?.total ? Math.round((r.answered / r.total) * 100) : 0);
  const myProgress = scored.filter((x) => attends(x.a, user.name) && x.r && x.a.status !== 'Approved').sort((a, b) => a.a.date.localeCompare(b.a.date));
  /* Anyone who fills audits (also a manager who surveys) sees the ones assigned to them. */
  const showMine = can(user, 'audits.fillOwn') && (p.own || myProgress.length > 0);
  /* Finance: the invoices are the main job (UX spec C6). */
  const finance = p.invManage && !p.plan && !p.own && !p.all && !p.review;
  const opensAudits = canOpen(user, 'audits');
  /** "survey", "audit" or "inspection" for one audit. */
  const kindWord = (auditType: string) => (atScope(S, auditType) === 'office' ? 'audit' : scheme === 'sea' ? 'survey' : 'inspection');

  /* Audits completed: per month, split into ship surveys (or inspections) and office audits (UX spec C3). */
  const slots = useMemo(() => monthSlots(), []);
  const chart = useMemo(() => {
    if (!remote) return { ...HISTORY[scheme], names: slots.map(() => [] as string[]) };
    const ship = slots.map(() => 0), office = slots.map(() => 0), names = slots.map(() => [] as string[]);
    for (const a of sd.audits) {
      if (a.status !== 'Approved') continue;
      const day = (a as { approvedAt?: string | null }).approvedAt ?? a.date;
      const k = slots.findIndex((m) => day.startsWith(m.key));
      if (k < 0) continue;
      if (atScope(S, a.auditType) === 'office') office[k]++; else ship[k]++;
      names[k].push(vesselOf(a.vesselId)?.name ?? a.ref);
    }
    return { ship, office, names };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remote, sd.audits, scheme, slots, S]);
  const hist = chart.ship.map((n, i) => n + chart.office[i]);
  const histTotal = hist.reduce((a, b) => a + b, 0);
  const shipWord = scheme === 'sea' ? 'Ship surveys' : 'Inspections';
  const series: BarSeries[] = chart.office.some(Boolean) ? [{ name: 'Office audits', data: chart.office, light: true }, { name: shipWord, data: chart.ship }] : [{ name: shipWord, data: chart.ship }];
  const monthHref = (i: number) => (canOpen(user, 'audits') && hist[i] ? `${routes.audits(scheme)}?status=Approved&month=${slots[i].key}` : undefined);
  const monthTip = (i: number) => (
    <>
      <b>{slots[i].long} · {plural(hist[i], audit_)}</b>
      {series.length > 1 ? <div>{plural(chart.ship[i], shipWord.toLowerCase().replace(/s$/, ''))} · {plural(chart.office[i], 'office audit')}</div> : null}
      {chart.names[i].length ? <div>{chart.names[i].slice(0, 4).join(', ')}{chart.names[i].length > 4 ? ` and ${chart.names[i].length - 4} more` : ''}</div> : null}
      {monthHref(i) ? <div className="bc-tip-go">Click to see them →</div> : null}
    </>
  );

  /* KPI tiles in priority order; the first four that apply to this person are shown (UX spec C1). */
  const kpis: ReactNode[] = [];
  const nextMine = dueSoon[0];
  if (finance) {
    kpis.push(<Kpi key="inv" {...kpiLink('invoices', routes.invoices(scheme))} label="Invoices to raise" tone={toRaise.length ? 'warn' : 'good'} value={money(sum(toRaise))}
      context={toRaise.length ? `${plural(toRaise.length, 'invoice')} · oldest waiting ${daysText(ageDays(toRaise[0].date))}` : 'Nothing to raise'} />);
    kpis.push(<Kpi key="raised" {...kpiLink('invoices', routes.invoices(scheme, 'Raised'))} label="Raised, not exported" tone={raised.length ? 'brand' : ''} value={money(sum(raised))} context={plural(raised.length, 'invoice')} />);
  }
  if (p.own) {
    kpis.push(<Kpi key="mine" {...kpiLink('audits', routes.audits(scheme))} label={`My open ${audits_}`} tone="brand" value={myOpen.length} of={`of ${mine.length} assigned`} context="" />);
    kpis.push(<Kpi key="due" {...kpiLink('audits', routes.audits(scheme))} label="Due in the next 14 days" tone={dueSoon.length ? 'warn' : ''} value={dueSoon.length}
      context={nextMine ? `${vesselOf(nextMine.vesselId)?.name ?? nextMine.ref} · ${relDays(nextMine.date)}` : ''} />);
    if (p.write) kpis.push(<Kpi key="docs" {...kpiLink('reports', routes.reports(scheme))} label="Documents to prepare" tone={docsTodo.length ? 'warn' : 'good'} value={docsTodo.length} context={docsTodo.length ? 'agendas, notes, reports' : 'All done'} />);
    kpis.push(<Kpi key="sub" {...kpiLink('audits', routes.audits(scheme))} label="Submitted for review" value={mine.filter((a) => a.status === 'Submitted').length} context="" />);
  }
  /* Research follows up the GHG label of every certified Seagoing ship (Certificates › GHG labels). */
  if (scheme === 'sea' && can(user, 'certificates.ghg') && !p.plan && !p.review) {
    const toFollow = certs.filter((c) => c.kind === 'Ship' && !c.revoked && ['To assess', 'Eligible, in progress'].includes(ghgStepOf(c, ops))).length;
    kpis.push(<Kpi key="ghg" {...kpiLink('certificates', `${routes.certificates(scheme)}?tab=ghg`)} label="GHG labels to follow up" tone={toFollow ? 'warn' : 'good'} value={toFollow} context="certified ships" />);
  }
  if (p.apps && !finance) {
    const fresh = waiting.filter((a) => ageDays(a.received) <= 7).length;
    kpis.push(<Kpi key="apps" {...kpiLink('applications', routes.applications(scheme))} label="Open applications" tone={waiting.length ? 'brand' : ''} value={waiting.length}
      context={waiting.length ? `oldest ${daysText(ageDays(waiting[0].received))} · ${fresh} new this week` : 'None waiting'} />);
  }
  if (p.review) {
    const first = review[0];
    kpis.push(<Kpi key="rev" {...kpiLink('audits', routes.audits(scheme))} label="Waiting for your review" tone={review.length ? 'warn' : 'good'} value={review.length}
      context={first ? `${vesselOf(first.vesselId)?.name ?? first.ref} · ${first.person}` : 'Nothing to review'} />);
  }
  if (p.plan) {
    kpis.push(<Kpi key="od" {...kpiLink('due', routes.due(scheme, { when: 'overdue' }))} label={`${S.units} overdue for ${scheme === 'sea' ? 'a survey' : 'an inspection'}`} tone={overdue.length ? 'bad' : 'good'} value={overdue.length} of={`${due.length} due in 6 months`}
      context={nextClose ? `next window closes ${relDays(nextClose.windowTo)}` : 'No window closing soon'} />);
  }
  if (p.certs && !p.own) kpis.push(<Kpi key="cert" {...kpiLink('certificates', routes.certificates(scheme))} label={finance ? 'Certificates expiring' : 'Certificates expiring or expired'} tone={expiringCerts.length ? 'warn' : 'good'} value={expiringCerts.length}
    context={`of ${certs.length}${nextExpiry ? ` · next expiry ${fmtDate(nextExpiry)}` : ''}`} />);
  if (p.apps && finance) kpis.push(<Kpi key="apps" {...kpiLink('applications', routes.applications(scheme))} label="Open applications" tone={waiting.length ? 'brand' : ''} value={waiting.length} context={waiting.length ? `oldest waiting ${daysText(ageDays(waiting[0].received))}` : 'None waiting'} />);
  if (p.invManage && !finance) kpis.push(<Kpi key="inv" {...kpiLink('invoices', routes.invoices(scheme))} label="Invoices to raise" tone={toRaise.length ? 'warn' : 'good'} value={toRaise.length} context={money(sum(toRaise))} />);
  if (p.plan) kpis.push(<Kpi key="up" {...kpiLink('audits', routes.audits(scheme))} label="Planned in the next 30 days" tone="brand" value={upcoming.length} context={upcoming[0] ? `next ${fmtDate(upcoming[0].date)}` : ''} />);
  if (p.all) kpis.push(<Kpi key="open" {...kpiLink('audits', routes.audits(scheme))} label={`Open ${audits_}`} tone="brand" value={open.length} of={`of ${sd.audits.length}`} context="" />);
  if (p.findings) kpis.push(<Kpi key="f" {...kpiLink('findings', routes.findings(scheme))} label={p.own ? `Findings on my ${audits_}` : 'Open findings'} tone={findings ? 'bad' : 'good'} value={findings} context="" />);
  if (p.checklists) kpis.push(<Kpi key="cov" {...kpiLink('matrix', routes.matrix(scheme))} label="Checklist coverage" tone={gaps ? 'warn' : 'good'} value={total - gaps} of={`of ${total}`} context={gaps ? `${gaps} combinations without a checklist` : 'All combinations covered'} />);
  if (p.results) kpis.push(<Kpi key="done" {...kpiLink('statistics', routes.statistics(scheme))} label={`${S.audits} completed, 12 months`} value={histTotal} context={`avg ${Math.round((histTotal / 12) * 10) / 10} a month`} />);
  if (p.register) kpis.push(<Kpi key="reg" {...kpiLink('ships', routes.ships(scheme))} label={`${S.units} in the register`} value={S.vessels.filter(isActive).length} context="" />);

  /* One status line under the title: today and what needs attention (UX spec A4). */
  const attention: ReactNode[] = [];
  const attn = (key: string, text: string, tone: string, page: PageId, href: string) => attention.push(
    canOpen(user, page) ? <Link key={key} className={`ph-attn ${tone}`} href={href}>{text}</Link> : <span key={key} className={`ph-attn ${tone}`}>{text}</span>);
  if (p.review && review.length) attn('rev', `${plural(review.length, audit_)} waiting for your review`, 'warn', 'audits', routes.audits(scheme));
  if (p.plan && overdue.length) attn('od', `${overdue.length} ${(overdue.length === 1 ? S.unit : S.units).toLowerCase()} overdue`, 'bad', 'due', routes.due(scheme, { when: 'overdue' }));
  if (p.invManage && toRaise.length) attn('inv', `${plural(toRaise.length, 'invoice')} to raise`, 'warn', 'invoices', routes.invoices(scheme));
  if (p.own && myOpen.length) attn('mine', `${myOpen.length} open ${myOpen.length === 1 ? audit_ : audits_}`, '', 'audits', routes.audits(scheme));
  if (p.own && p.write && docsTodo.length) attn('docs', `${plural(docsTodo.length, 'document')} to prepare`, 'warn', 'reports', routes.reports(scheme));
  if (p.apps && !p.own) attn('apps', `${plural(waiting.length, 'open application')}`, '', 'applications', routes.applications(scheme));
  if (p.certs && !p.own && expiringCerts.length) attn('cert', `${plural(expiringCerts.length, 'certificate')} expiring`, '', 'certificates', routes.certificates(scheme));
  const status = <>{longToday(fmtDate)}{attention.slice(0, 4).map((x, i) => <span key={i}> · {x}</span>)}</>;

  /* "Needs your action" for the people who review, screen, plan or keep the checklists (UX spec C4). */
  const tasks: Task[] = [];
  if (p.review && canOpen(user, 'audits')) {
    for (const a of review.filter((x) => seesAudit(user, x))) {
      const age = ageDays(a.date);
      tasks.push({ key: `rev-${a.id}`, title: `Review ${vesselOf(a.vesselId)?.name ?? a.ref} · ${atName(S, a.auditType)}`, age,
        sub: <>{a.ref} · {a.person} · <span className={age > 7 ? 'late' : ''}>waiting {daysText(age)}</span></>, action: { label: 'Review', href: routes.auditSheet(scheme, a.id), primary: true } });
    }
  }
  if (p.apps && canOpen(user, 'applications')) {
    for (const a of waiting.filter((x) => x.status === 'More information needed')) {
      const since = a.history[a.history.length - 1]?.date ?? a.received;
      tasks.push({ key: `info-${a.id}`, title: `${applicationTitle(a)}: more information needed`, age: ageDays(since), sub: `Waiting for the client · ${daysText(ageDays(since))}`, action: { label: 'Open', href: routes.applications(scheme, a.id) } });
    }
    for (const st of ['New', 'Under review'] as const) {
      const list = waiting.filter((x) => x.status === st);
      if (!list.length) continue;
      const age = ageDays(list[0].received);
      tasks.push({ key: `apps-${st}`, title: st === 'New' ? `Review ${plural(list.length, 'new application')}` : `Finish reviewing ${plural(list.length, 'application')}`, age,
        sub: `Oldest: ${applicationTitle(list[0])} · ${daysText(age)}`, action: { label: 'Open', href: routes.applications(scheme, list.length === 1 ? list[0].id : undefined) } });
    }
  }
  if (p.plan && overdue.length && canOpen(user, 'due')) {
    tasks.push({ key: 'overdue', title: `Plan ${overdue.length} overdue ${(overdue.length === 1 ? S.unit : S.units).toLowerCase()}`, age: ageDays(overdue[0].windowTo),
      sub: overdue.slice(0, 3).map((r) => r.vessel.name).join(', ') + (overdue.length > 3 ? '…' : ''), action: { label: 'Plan', href: routes.due(scheme, { when: 'overdue' }) } });
  }
  if (p.invManage && toRaise.length && canOpen(user, 'invoices')) {
    tasks.push({ key: 'inv', title: `Raise ${plural(toRaise.length, 'invoice')}`, age: ageDays(toRaise[0].date), sub: `${money(sum(toRaise))} · oldest ${daysText(ageDays(toRaise[0].date))}`, action: { label: 'Raise', href: routes.invoices(scheme) } });
  }
  if (p.checklists && gaps && canOpen(user, 'matrix')) {
    tasks.push({ key: 'gaps', title: `${gaps} ${S.unit.toLowerCase()}/${audit_} types have no checklist`, sub: `These ${audits_} cannot be planned`, action: { label: 'Assign', href: routes.matrix(scheme) } });
  }
  const showActions = !finance && !p.own && (p.review || p.apps || p.plan || p.checklists);
  /* The certification team works from its own to-do list (TodoCard), which covers these tasks. */
  const todo = p.issue && p.apps;

  /* Audit schedule: in progress, the next two weeks, later (UX spec C5). Planned audits whose date passed are shown apart. */
  const inProgress = scored.filter((x) => x.a.status === 'In progress' && seesAudit(user, x.a));
  const planned = open.filter((a) => a.status === 'Planned').sort((a, b) => a.date.localeCompare(b.date));
  const groups: [string, typeof planned][] = [
    ['Date passed, not started', planned.filter((a) => a.date < TODAY)],
    ['Next 2 weeks', planned.filter((a) => a.date >= TODAY && a.date <= addDays(TODAY, 14))],
    ['Later', planned.filter((a) => a.date > addDays(TODAY, 14))],
  ];
  const plannedRow = (a: (typeof planned)[number]) => {
    const v = vesselOf(a.vesselId);
    if (!v) return null;
    return (
      <Link key={a.id} className="sched" href={routes.auditSheet(scheme, a.id)}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 600 }}>{v.name} <span className="tag">{atName(S, a.auditType)}</span></div>
          <div className="small muted">{a.ref} · {a.person}</div>
        </div>
        <div style={{ textAlign: 'right', flex: 'none' }}><div className="num">{fmtDate(a.date)}</div><div className={`small ${a.date < TODAY ? 'late' : 'muted'}`}>{relDays(a.date)}</div></div>
      </Link>
    );
  };

  /* Cards in the main (left) and side (right) column. */
  const left: ReactNode[] = [];
  const right: ReactNode[] = [];

  if (showActions && !todo) right.push(<ActionsCard key="actions" tasks={tasks} />);

  if (remote && scheme === 'inland' && (p.results || p.certs) && !p.own) {
    left.push(<div key="co2-api" className="card"><EmptyState icon="leaf" title="CO₂ registrations are not available here yet" /></div>);
  }

  if (p.plan) {
    const counts = Object.fromEntries(DUE_STATES[scheme].map((s) => [s, dueBase.filter((r) => dueState(r) === s).length]));
    left.push(
      <div key="due" {...card('due', dueHref)}>
        <div className="card-h">
          <div><h2>Due and overdue</h2><p className="small muted"><span className={overdue.length ? 'ph-attn bad' : ''}>{overdue.length} overdue</span>{closing.length ? <> · <span className="ph-attn warn">{plural(closing.length, 'window')} close within 30 days</span></> : null} · next six months</p></div>
          {open_('due', dueHref, 'the due and overdue list')}
        </div>
        <div className="card-filters">
          <ListToolbar count={`${dueShown.length > 5 ? `5 of ${dueShown.length}` : dueShown.length} ${(dueShown.length === 1 ? S.unit : S.units).toLowerCase()}`}
            onClear={dueWhen !== 'all' || dueType !== 'all' || dueShow !== 'all' ? () => { setDueWhen('all'); setDueType('all'); setDueShow('all'); } : undefined}>
            <Segments label="Due status" value={dueShow} onChange={setDueShow} options={[{ id: 'all', label: 'All', count: dueBase.length }, ...DUE_STATES[scheme].map((s) => ({ id: s, label: s, count: counts[s] }))]} />
            <FilterChip label="When" allLabel="Overdue and next 6 months" value={dueWhen === 'all' ? '' : dueWhen} onChange={(v) => setDueWhen((v || 'all') as DueWhen)}
              options={DUE_WHEN.filter((w) => w.id !== 'all').map((w) => ({ value: w.id, label: w.label }))} />
            <FilterChip label={scheme === 'sea' ? 'Survey type' : 'Inspection type'} value={dueType === 'all' ? '' : dueType} onChange={(v) => setDueType(v || 'all')}
              options={DUE_TYPES[scheme].map((t) => ({ value: t.code, label: t.label }))} />
          </ListToolbar>
        </div>
        <div className="list">
          {dueShown.slice(0, 5).map((r) => {
            const st = dueStatus(r);
            const type = DUE_TYPES[scheme].find((t) => t.code === r.code)?.label ?? r.kind;
            return (
              <div key={r.vessel.id} className="sched due-row">
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600 }}>{r.vessel.name} <span className="tag" title={`${r.code} · ${r.kind}`}>{type}</span></div>
                  <div className="small muted">{r.port && r.port !== '–' ? `${r.port} · ` : ''}due {fmtDate(r.due)} · window to {fmtDate(r.windowTo)}</div>
                </div>
                <div className="due-act">
                  {r.planned ? <Link className="btn sm" href={routes.auditSheet(scheme, r.planned.id)}>Open</Link>
                    : <Link className="btn sm primary" href={routes.newAudit(scheme, r.vessel.id)}>Plan</Link>}
                  <span className={`pill status ${st.tone}`}>{st.label}</span>
                </div>
              </div>
            );
          })}
          {!dueShown.length ? <EmptyState icon="calendar" title={dueRange.length ? 'Nothing matches these filters' : 'Nothing due in the next six months'} /> : null}
          {dueShown.length > 5 && canOpen(user, 'due') ? <Link className="small" href={dueHref}>See all {dueShown.length} on the Due and overdue page</Link> : null}
        </div>
      </div>,
    );
  }

  if (p.inv) {
    left.push(
      <div key="inv" {...card('invoices', routes.invoices(scheme))}>
        <div className="card-h"><div><h2>Invoices</h2><p className="small muted">{p.invManage ? 'Raise, export to finance, mark paid' : 'Read only'}</p></div>{open_('invoices', routes.invoices(scheme), 'invoices')}</div>
        <div className="list">
          {(['To raise', 'Raised', 'Exported to finance', 'Paid'] as const).map((st) => {
            const list = invs.filter((i) => i.status === st);
            return <Link key={st} className="sched" href={routes.invoices(scheme, st === 'Raised' ? 'Raised' : undefined)}><div><b>{st}</b><div className="small muted">{plural(list.length, 'invoice')}</div></div><span className="num">{money(sum(list))}</span></Link>;
          })}
        </div>
      </div>,
    );
  }

  if (p.results) {
    left.push(
      <div key="chart" {...card('statistics', routes.statistics(scheme))}>
        <div className="card-h"><div><h2>{S.audits} completed</h2><p className="small muted">Trailing 12 months · {histTotal} total</p></div>{open_('statistics', routes.statistics(scheme), 'reporting')}</div>
        <div className="chart" data-row><BarChart data={hist} labels={slots.map((m) => m.short)} label={`${S.audits} completed per month, trailing 12 months`} series={series} average tip={monthTip} href={monthHref} /></div>
      </div>,
    );
  }

  if (scheme === 'inland' && (p.results || p.certs) && !p.own && !remote) {
    left.push(
      <div key="co2" {...card('co2', routes.co2(scheme))}>
        <div className="card-h"><div><h2>CO₂ registrations</h2><p className="small muted">From engine data on inspections (indicative)</p></div>{open_('co2', routes.co2(scheme), 'CO₂ registrations')}</div>
        <div className="list">
          {co2.map((r) => <div key={r.audit.id} className="sched"><div><b>{r.vessel.name}</b><div className="small muted">{r.fuels.join(', ')}</div></div><span className="num">{r.tonnes} t / yr</span></div>)}
          {!co2.length ? <EmptyState icon="engine" title="No engine data yet" /> : null}
        </div>
      </div>,
    );
  }

  if (p.all) {
    const coming = groups[1][1].length + groups[2][1].length;
    right.push(
      <div key="sched" {...card('audits', routes.audits(scheme))}>
        <div className="card-h">
          <div><h2>{S.audit} schedule</h2><p className="small muted">{inProgress.length} in progress · {coming} coming up</p></div>
          {open_('audits', routes.audits(scheme), audits_)}
        </div>
        {inProgress.length || planned.length ? (
          <div className="list">
            {inProgress.length ? <ListGroup>In progress</ListGroup> : null}
            {inProgress.map(({ a, v, r }) => (
              <Link key={a.id} className="prog" href={routes.auditSheet(scheme, a.id)}>
                <div><div style={{ fontWeight: 600 }}>{v.name} <span className="tag">{atName(S, a.auditType)}</span></div><div className="small muted">{a.ref} · {a.person} · {fmtDate(a.date)}</div></div>
                <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}><div className="bar" style={{ flex: 1 }}><i style={{ width: `${pctOf(r)}%` }} /></div><span className="small muted num">{pctOf(r)} %</span></div>
              </Link>
            ))}
            {groups.map(([name, list]) => (list.length ? [<ListGroup key={`g-${name}`}>{name}</ListGroup>, ...list.slice(0, 5).map(plannedRow)] : null))}
          </div>
        ) : <EmptyState icon="calendar" title={`Nothing planned or in progress`} />}
      </div>,
    );
  }

  if (p.results) {
    right.push(
      <div key="results" {...card('audits', routes.audits(scheme))}>
        <div className="card-h"><div><h2>Latest results</h2><p className="small muted">{p.all ? `Submitted and approved ${audits_}` : `Approved ${audits_}`}</p></div>{open_('audits', routes.audits(scheme), audits_)}</div>
        {results.length ? (
          <div className="list">
            {results.map(({ a, v, r }) => {
              const failing = r!.below.length + r!.basic.failed;
              const row = (
                <>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600 }}>{v.name}</div>
                    <div className="small muted">{atName(S, a.auditType)} · {scheme === 'sea' ? `${r!.score} / ${r!.max} pts` : `List A ${r!.engine?.score ?? 0} · List B ${r!.score}`}{failing ? <> · <span className="late">{failing} failing</span></> : null}</div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 'none' }}>
                    <b className="num">{Math.round(r!.pct)} %</b>
                    <span className={`pill ${r!.tone}`} title={r!.result}>{r!.tone === 'good' ? 'Meets' : r!.tone === 'bad' ? 'Not met' : r!.result}</span>
                  </div>
                </>
              );
              return seesAudit(user, a)
                ? <Link key={a.id} className="sched" href={routes.auditSheet(scheme, a.id)} title={r!.result}>{row}</Link>
                : <div key={a.id} className="sched" title={r!.result}>{row}</div>;
            })}
          </div>
        ) : <EmptyState icon="chart" title="No results yet" />}
      </div>,
    );
  }

  if (p.own && p.write) {
    right.push(
      <div key="docs" {...card('reports', routes.reports(scheme))}>
        <div className="card-h"><div><h2>Documents to prepare</h2><p className="small muted">Agenda before, note at the end, report after approval</p></div>{open_('reports', routes.reports(scheme), `${audit_} reports`)}</div>
        {docsTodo.length ? (
          <div className="list">
            {docsTodo.slice(0, 5).map(({ a, k }) => (
              <Link key={`${a.id}-${k}`} className="sched" href={routes.reportDoc(scheme, a.id, k)}>
                <div style={{ minWidth: 0 }}><div style={{ fontWeight: 600 }}>{docName(S, a, k)}</div><div className="small muted">{vesselOf(a.vesselId)?.name} · {a.ref} · {fmtDate(a.date)}</div></div>
                <span className="pill status warn">To do</span>
              </Link>
            ))}
          </div>
        ) : <EmptyState icon="check" title="All documents are done" />}
      </div>,
    );
  }

  if (p.invManage && !p.issue) {
    right.push(
      <div key="amend" {...card('certificates', routes.certificates(scheme))}>
        <div className="card-h"><div><h2>Amendments this month</h2><p className="small muted">Certificate changes for incentive providers</p></div>{open_('certificates', routes.certificates(scheme), 'certificates')}</div>
        <div className="list">
          <div className="sched">
            <div><b>{plural(amend.length, 'change')}</b><div className="small muted">{amend.slice(0, 3).map((x) => x.change).join(', ') || 'Nothing changed yet'}</div></div>
            <div className="due-act">
              {amendSent ? <span className="pill status good">Sent {fmtDate(amendSent)}</span> : <span className="pill status warn">Not sent</span>}
              {!amendSent && amend.length ? <button className="btn sm primary" onClick={() => setConfirmSend(true)}>Send</button> : null}
            </div>
          </div>
        </div>
      </div>,
    );
  }

  /* The page's actions: "Plan audit" for planners (UX spec A4); finance gets the invoice actions (C6). */
  const actions = p.plan
    ? <Link className="btn primary" href={routes.newAudit(scheme)}><Icon n="plus" s={16} />Plan {audit_}</Link>
    : finance && canOpen(user, 'invoices') ? (
      <>
        <Link className="btn" href={routes.invoices(scheme, 'Raised')}><Icon n="download" s={16} />Export to finance</Link>
        {toRaise.length ? <Link className="btn primary" href={`${routes.invoices(scheme)}?select=to-raise`}>Create {plural(toRaise.length, 'draft invoice')}</Link> : null}
      </>
    ) : null;
  const sub = finance ? 'Invoices to raise, export and mark paid'
    : p.own ? `Your ${audits_} and what is due next`
    : p.plan ? `Applications, planning${p.review ? ' and review' : ''}`
    : p.results ? 'Results and trends' : 'Overview';

  const mineCard = showMine ? (
        <div key="mine" {...card('audits', routes.audits(scheme))}>
          <div className="card-h">
            <div><h2>Assigned to me</h2><p className="small muted">{myOpen.length ? `${myOpen.length} open, soonest first` : `Nothing open`}</p></div>
            {open_('audits', routes.audits(scheme), `my ${audits_}`)}
          </div>
          {myProgress.length ? (
            <div className="list">
              {myProgress.map(({ a, v, r }) => {
                const pc = pctOf(r);
                const left_ = r!.total - r!.answered;
                const nd = nextDoc(a);
                const sheet = routes.auditSheet(scheme, a.id);
                const action = a.status === 'In progress' ? { label: `Continue ${kindWord(a.auditType)}`, href: sheet, primary: true }
                  : a.status === 'Planned' && nd === 'agenda' && p.write ? { label: 'Prepare agenda', href: routes.reportDoc(scheme, a.id, 'agenda'), primary: false }
                  : { label: 'Open', href: sheet, primary: false };
                return (
                  <div key={a.id} className="mine-row" data-row onClick={(e) => { if (!(e.target as HTMLElement).closest('a, button')) router.push(sheet); }}>
                    <div className="mine-main">
                      <div className="mine-title"><Link href={sheet}>{v.name}</Link> <span className="tag">{typeName(S, v.type)}</span> <span className={`pill status ${statusTone(a.status)}`} title={statusHelp(a.status)}>{statusLabel(a.status)}</span></div>
                      <div className="small muted">{a.ref} · {atName(S, a.auditType)} · {a.status === 'In progress' ? `planned ${fmtDate(a.date)}` : `${fmtDate(a.date)} (${relDays(a.date)})`}{a.status !== 'In progress' && nd ? ` · next document: ${docName(S, a, nd)}` : ''}</div>
                      {a.status === 'In progress' ? (
                        <div className="mine-prog"><div className="bar"><i style={{ width: `${pc}%` }} /></div><span className="small muted num">{pc} % · {left_} left{nd ? ` · next document: ${docName(S, a, nd)}` : ''}</span></div>
                      ) : null}
                    </div>
                    <Link className={`btn${action.primary ? ' primary' : ''}`} href={action.href}>{action.label}{action.primary ? <Icon n="chevR" s={16} /> : null}</Link>
                  </div>
                );
              })}
            </div>
          ) : <EmptyState icon="clipboard" title="Nothing assigned to you" text={`New ${audits_} appear here when they are planned for you.`} />}
        </div>
      ) : null;

  const wide = [todo ? <TodoCard key="todo" scheme={scheme} /> : null, mineCard, ...left].filter(Boolean);

  return (
    <>
      <PageHead icon="grid" title={p.own ? `My ${audits_}` : opensAudits ? `${S.audit} overview` : 'Overview'}
        sub={`${scheme === 'sea' ? 'Seagoing' : 'Inland'} scheme · ${user.role} · ${sub}`} status={status}>
        {actions}
      </PageHead>

      {kpis.length ? <div className="kpis four dash-kpis">{kpis.slice(0, 4)}</div> : null}


      {/* To do and the work at three quarters of the width, the summaries beside it: the same for every role. */}
      {wide.length || right.length ? (
        <div className={`dash${!wide.length || !right.length ? ' one' : ''}`}>
          {wide.length ? <div className="dash-col">{wide}</div> : null}
          {right.length ? <div className="dash-col">{right}</div> : null}
        </div>
      ) : null}

      {confirmSend ? (
        <ConfirmDialog title="Record the amendments as sent" confirm="Record as sent" onConfirm={markSent} onClose={() => setConfirmSend(false)}>
          <p>{plural(amend.length, 'certificate change')} this month for the incentive providers.</p>
          <p className="small muted">Recording it as sent does not send the list. Export it on <Link href={routes.certificates(scheme)}>Certificates › Monthly amendments</Link> and email it yourself first.</p>
        </ConfirmDialog>
      ) : null}
    </>
  );
}
