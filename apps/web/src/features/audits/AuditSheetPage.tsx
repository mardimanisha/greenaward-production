'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { severityLabel, elKey, secKey, type Answer, type AuditStatus, type Engine, type Question, type SchemeKey } from '@gaf/checklist-schema';
import { inlandPoints, scoreAudit, type ElementScore } from '@gaf/scoring-engine';
import { useWorkspace } from '@/lib/platform';
import { approveAudit, returnAudit, saveAnswer, loadFindings, saveEngines, setFinding, startAudit, submitAudit, outbox, setSimulatedOffline, type ApiAudit } from '@/lib/api-data';
import { fmtDate, NEGATIVE, statusHelp, statusLabel, statusTone } from '@/lib/format';
import { routes } from '@/lib/routes';
import { attends, can, canFill, seesAudit } from '@/lib/access';
import { FindingNotes } from '@/features/findings/FindingNotes';
import { TravelCosts } from './TravelCosts';
import { AuditWaste } from './AuditWaste';
import { atName, personFor, typeName, type Part } from '@/lib/schemes';
import { rolesOf } from '@/features/admin/bank';
import { ItemCard } from './ItemCard';
import { Interviewees } from './Interviewees';
import { ElementHead } from './ElementHead';
import { PartCards, PartNav, type NavPart, type PartCard, type SectionItem } from './SheetParts';
import { RescheduleDialog } from './RescheduleDialog';
import { useOps } from '@/lib/ops-store';
import { availabilityOn } from '@/lib/availability';
import { EngineTable } from './EngineTable';
import { auditPrintJob, placeOf, usePrintJob } from './ChecklistPrint';
import { ScorePanel, ScoringHelp } from './ScorePanel';
import { useT } from '@/lib/i18n';
import { RowMenu } from '@/components/RowMenu';
import { Icon } from '@/components/Icon';
import { useAuditDocuments } from '@/lib/audit-documents';
import { AuditTabs, DocumentRows, MenuButton, SHEET_TABS, type AuditTab } from './AuditTabs';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { usePageTitle } from '@/components/use-page-title';
import { ReturnDialog } from './ReturnDialog';
import { DocRefList } from '@/components/DocRefList';
import { readersGuide, workInstruction } from '@/lib/documents';

type PartId = Part['id'];

const subscribeOnline = (cb: () => void) => {
  window.addEventListener('online', cb);
  window.addEventListener('offline', cb);
  return () => { window.removeEventListener('online', cb); window.removeEventListener('offline', cb); };
};

/** The audit sheet: fill requirements on a laptop or in the field-app view, online or offline. */
export function AuditSheetPage({ scheme }: { scheme: SchemeKey }) {
  /* Remount when the audit or the focused requirement in the URL changes, so the sheet opens on the new target. */
  return <AuditSheet key={useSearchParams().toString()} scheme={scheme} />;
}

function AuditSheet({ scheme }: { scheme: SchemeKey }) {
  const { S, sd, ix, user, update, toast, remote, auditors } = useWorkspace(scheme);
  const { ops } = useOps();
  const params = useSearchParams();
  const auditId = params.get('id') ?? '';
  const audit = sd.audits.find((a) => a.id === auditId);
  const groupKey = (q: Question) => (scheme === 'sea' ? secKey(q) : elKey(q));
  /* Opened from Findings: ?q=<requirement> or ?el=<element below minimum> opens the part and section that hold it. */
  const focusQ = params.get('q');
  const focusEl = params.get('el');
  const target = (focusQ ? ix.q.get(focusQ) : undefined) ?? (focusEl ? sd.questions.find((q) => elKey(q) === focusEl) : undefined);
  const [focus, setFocus] = useState<{ q: string | null; el: string | null } | null>(target ? { q: focusQ && ix.q.has(focusQ) ? focusQ : null, el: focusEl } : null);
  const [mode, setMode] = useState<'laptop' | 'app'>('laptop');
  const [simOnline, setOnline] = useState(true);
  const t = useT();
  const pdf = usePrintJob();
  /* The browser's own view of the connection, so the badge is right even when the page was opened with no connection. */
  const netOnline = useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);
  const online = simOnline && netOnline;
  const [queue, setQueue] = useState(0);
  const [conflicts, setConflicts] = useState<{ message: string }[]>([]);
  /* Live service: show what the device's outbox holds, and send it as soon as the connection is back (and every 15 s while something waits). */
  useEffect(() => {
    if (!remote) return;
    const box = outbox();
    const show = () => { const s = box.state(); setQueue(box.pendingOps(auditId).length); setConflicts(s.conflicts.filter((c) => c.op.group === auditId)); };
    show();
    const off = box.subscribe(show);
    const goOnline = () => { setSimulatedOffline(false); setOnline(true); void box.flush(); };
    const goOffline = () => setOnline(false);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    const timer = window.setInterval(() => { if (box.state().pending && navigator.onLine) void box.flush(); }, 15000);
    if (box.state().pending && navigator.onLine) void box.flush();
    return () => { off(); window.removeEventListener('online', goOnline); window.removeEventListener('offline', goOffline); window.clearInterval(timer); };
  }, [remote, auditId]);
  const [part, setPart] = useState<PartId>(target ? (target.type as PartId) : scheme === 'sea' ? 'basic' : 'engine');
  const [sec, setSec] = useState<string | null>(target ? groupKey(target) : null);
  /* Which requirements are listed: all (by part and section), or across all parts those that are open or need attention. */
  const [view, setView] = useState<'all' | 'attention' | 'open'>('all');
  const attention = view !== 'all';
  const setAttention = (on: boolean) => setView(on ? 'attention' : 'all');
  const [confirm, setConfirm] = useState(false);
  const [moving, setMoving] = useState(false);
  const [approving, setApproving] = useState(false);
  const [returning, setReturning] = useState(false);
  /* Checklist, Documents, Findings or History (UX spec E2); the Overview tab is the assignment page. */
  const [tab, setTab] = useState<AuditTab>(() => { const v = params.get('tab') as AuditTab | null; return v && SHEET_TABS.includes(v) ? v : 'checklist'; });
  /* Complete elements fold to one line, except those opened by hand or answered in this visit (UX spec E3). */
  const [openEls, setOpenEls] = useState<Record<string, boolean>>({});
  const [touchedEls, setTouchedEls] = useState<Set<string>>(() => new Set());
  /* When this person last changed an answer, for "Saved 10:42" in the toolbar. */
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const docs = useAuditDocuments(scheme);
  const contentRef = useRef<HTMLDivElement>(null);
  const scoreRef = useRef<HTMLDivElement>(null);
  /* Hooks stay above the early returns below, so every render calls them in the same order. */
  const confirmRef = useRef<HTMLDivElement>(null);
  /* The compact header stays at the top while scrolling; the section list, the score and scroll targets sit below it. */
  const topRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = topRef.current;
    if (!el) return;
    const root = document.documentElement.style;
    const measure = () => {
      const tb = document.querySelector<HTMLElement>('.topbar');
      const tbh = tb && getComputedStyle(tb).position === 'sticky' ? tb.offsetHeight : 0;
      const own = getComputedStyle(el).position === 'sticky' ? el.offsetHeight : 0;
      root.setProperty('--sheet-tb', `${tbh}px`);
      root.setProperty('--sheet-top', `${tbh + own}px`);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener('resize', measure);
    return () => { ro.disconnect(); window.removeEventListener('resize', measure); root.removeProperty('--sheet-top'); root.removeProperty('--sheet-tb'); };
  }, []);
  useEffect(() => { if (confirm) confirmRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, [confirm]);
  usePageTitle(audit ? `${audit.ref} ${S.vessels.find((v) => v.id === audit.vesselId)?.name ?? ''}`.trim() : S.audit);
  const focusId = focus?.q ? `q-${focus.q}` : focus?.el ? `el-${focus.el}` : null;
  const toFocus = () => { if (focusId) document.getElementById(focusId)?.scrollIntoView({ block: 'start', behavior: 'smooth' }); };
  /* Scroll to the highlighted requirement once it has rendered. It stays in its place: the checklist order never changes.
   * A finding opened from the Findings page lands on its details form first; "Go to it" then moves to the requirement. */
  useEffect(() => {
    if (!focusId) return;
    const t = window.setTimeout(() => (document.getElementById('finding-notes') ?? document.getElementById(focusId))?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 80);
    return () => window.clearTimeout(t);
  }, [focusId, mode]);

  if (!audit) {
    return <div className="empty card">This {S.audit.toLowerCase()} does not exist. <Link className="btn sm" href={routes.audits(scheme)}>Back to {S.audits.toLowerCase()}</Link></div>;
  }
  if (!seesAudit(user, audit)) {
    return <div className="empty card">This {S.audit.toLowerCase()} is not assigned to you. <Link className="btn sm" href={routes.audits(scheme)}>Back to my {S.audits.toLowerCase()}</Link></div>;
  }
  const vessel = S.vessels.find((v) => v.id === audit.vesselId)!;
  const cl = sd.checklists.find((c) => c.id === audit.checklistId);
  const who = personFor(S, audit.auditType);
  const r = scoreAudit(scheme, ix, cl, audit, vessel);
  const printSheet = (blank: boolean) => pdf.print(auditPrintJob(S, ix, cl, audit, vessel, blank));
  const place = placeOf(audit);
  const locked = audit.status === 'Submitted' || audit.status === 'Approved';
  /* Only the assigned surveyor (or an administrator) changes answers; everyone else who can open it reads it. */
  const filler = canFill(user, audit);
  /* Planning comes first: the audit is planned, then the person doing it starts it. Answers open once it has started. */
  const notStarted = audit.status === 'Planned';
  const readOnly = locked || !filler || notStarted;
  /* The live score, with the total and the minimums, is the same for reviewers and for the surveyor or auditor filling the sheet. */
  const showScore = can(user, 'audits.review') || filler;
  const touched = (s: AuditStatus): AuditStatus => (s === 'Planned' ? 'In progress' : s);

  const setStatus = (status: AuditStatus) => update((d) => ({ ...d, audits: d.audits.map((a) => (a.id === audit.id ? { ...a, status } : a)) }));
  const fail = (e: unknown) => toast(e instanceof Error ? e.message : 'The change could not be saved.', 'error');
  /* In API mode the server answers with the audit as it now stands (status, official score); take that over. */
  const replace = (res: ApiAudit) => update((d) => ({ ...d, audits: d.audits.map((a) => (a.id === res.id ? res : a)) }));
  /* Local change only: used to undo a finding the server refused. */
  const setAnswerLocal = (qid: string, patch: Partial<Answer>) =>
    update((d) => ({ ...d, audits: d.audits.map((a) => (a.id !== audit.id ? a : { ...a, answers: { ...a.answers, [qid]: { ...(a.answers[qid] ?? {}), ...patch } } })) }));
  /* A reviewer can raise findings on a submitted sheet (answers stay locked). */
  const findingOpen = audit.status === 'Submitted' && can(user, 'audits.review');
  /* Everyone the surveyor can pick as interviewed: all crew roles on a ship, all departments in an office. */
  const shipPeople = scheme === 'sea' ? { ship: rolesOf(sd, 'ship'), office: rolesOf(sd, 'office') } : { ship: [], office: [] };
  const setAnswer = (qid: string, patch: Partial<Answer>) => {
    if (readOnly && !(findingOpen && Object.keys(patch).every((k) => k === 'finding'))) return;
    if (remote && !sd.checklistTools && (patch.asked || patch.finding === 'ImprovementNote')) {
      toast(`${patch.asked ? 'Who was asked' : 'An improvement note'} cannot be saved for signed-in staff yet: it needs the next update of the Green Award service.`, 'error');
      return;
    }
    setSavedAt(new Date());
    const tq = ix.q.get(qid);
    if (tq && !touchedEls.has(elKey(tq))) setTouchedEls((x) => new Set(x).add(elKey(tq)));
    const next = { ...(audit.answers[qid] ?? {}), ...patch };
    update((d) => ({ ...d, audits: d.audits.map((a) => (a.id !== audit.id ? a : { ...a, status: touched(a.status), answers: { ...a.answers, [qid]: next } })) }));
    if (remote) {
      // A finding is its own record on the server; the answer carries only the value, remark and photos.
      if ('finding' in patch) setFinding(audit.id, qid, patch.finding ?? null).then(() => loadFindings(audit.id)).then((findings) => update((d) => ({ ...d, audits: d.audits.map((a) => (a.id === audit.id ? { ...a, findings } as typeof a : a)) }))).catch((e) => { fail(e); setAnswerLocal(qid, { finding: audit.answers[qid]?.finding ?? null }); });
      if ('v' in patch || 'remark' in patch || 'photos' in patch || 'asked' in patch) saveAnswer(audit.id, qid, next).then((res) => { if (res) setStatus(res.status); }).catch(fail);
    } else if (!online) setQueue((n) => n + 1);
  };
  const setEngines = (engines: Engine[]) => {
    if (readOnly) return;
    update((d) => ({ ...d, audits: d.audits.map((a) => (a.id !== audit.id ? a : { ...a, status: touched(a.status), engines })) }));
    if (remote) saveEngines(audit.id, engines).catch(fail);
    else if (!online) setQueue((n) => n + 1);
  };
  const setEngineNotes = (engineNotes: string) => {
    if (readOnly) return;
    update((d) => ({ ...d, audits: d.audits.map((a) => (a.id !== audit.id ? a : { ...a, status: touched(a.status), engineNotes })) }));
  };
  /* The vessel's most recent earlier inspection that has an engine table, as a reference. */
  const previousEngines = (() => {
    const p = sd.audits.filter((a) => a.id !== audit.id && a.vesselId === audit.vesselId && a.engines.length && a.date <= audit.date).sort((x, y) => y.date.localeCompare(x.date))[0];
    return p ? { ref: p.ref, date: fmtDate(p.date), engines: p.engines } : null;
  })();
  const toggleOnline = () => {
    if (remote) {
      if (online) { setSimulatedOffline(true); setOnline(false); toast('Offline (simulated). Answers are kept on this device and sent when you reconnect.'); return; }
      setSimulatedOffline(false); setOnline(true);
      outbox().flush().then((s) => toast(s.conflicts.length ? 'Reconnected. Some changes could not be applied; see the notice.' : s.pending ? `Reconnected. ${s.pending} change${s.pending > 1 ? 's' : ''} still waiting.` : 'Back online. All changes sent and scored on the server.'));
      return;
    }
    if (!online) { toast(queue ? `Back online. Synced ${queue} saved change${queue > 1 ? 's' : ''} and rescored on the server.` : 'Back online. Nothing to sync.'); setQueue(0); }
    setOnline(!online);
  };
  const start = () => {
    if (!remote) { setStatus('In progress'); toast(`${S.audit} started. You can answer the requirements now.`); return; }
    startAudit(audit.id).then((res) => { replace(res); toast(`${S.audit} started. You can answer the requirements now.`); }).catch(fail);
  };
  const submit = () => {
    setConfirm(false);
    if (!remote) { setStatus('Submitted'); toast(`${S.audit} submitted. The sheet is locked for review.`); return; }
    submitAudit(audit.id).then((res) => { replace(res); toast(`${S.audit} submitted. The sheet is locked for review.`); }).catch(fail);
  };
  const returnToAuditor = (note: string) => {
    const done = `Returned to the ${who.toLowerCase()} for changes.`;
    if (!remote) { update((d) => ({ ...d, audits: d.audits.map((a) => (a.id === audit.id ? { ...a, status: 'In progress', returnNote: note } as typeof a : a)) })); toast(done); return; }
    return returnAudit(audit.id, note).then((res) => { replace(res); toast(done); }).catch(fail);
  };
  const approve = () => {
    if (!remote) { setStatus('Approved'); toast(`Approved: ${r.result}.`); return; }
    return approveAudit(audit.id).then((res) => { replace(res); toast(`Approved: ${r.result}.`); }).catch(fail);
  };
  /* Why the reviewer sent it back, shown while the corrections are being made. */
  const returnNote = audit.status === 'In progress' ? (audit as { returnNote?: string | null }).returnNote : null;
  const unanswered = r.total - r.answered;
  /* Submit for review is enabled only once every requirement is answered (the API refuses anything less). Until then the button
     is greyed, the count of open requirements sits beside it, and "Go to next open" leads to the first one. */
  const complete = unanswered === 0;
  const firstOpen = r.qs.find((q) => !audit.answers[q.id]?.v);
  const openByPart = S.parts
    .map((p) => [p.name, p.id === 'engine' ? (cl?.engine && !audit.engines.length ? 1 : 0) : r.qs.filter((q) => q.type === p.id && !audit.answers[q.id]?.v).length] as const)
    .filter(([, n]) => n > 0);
  const submitHint = complete ? 'Everything is answered. Ready to submit.' : `Answer every requirement to submit. ${unanswered} left: ${openByPart.map(([n, c]) => `${n} ${c}`).join(' · ')}.`;
  const goNextOpen = () => {
    setAttention(false); setFocus(null);
    if (!firstOpen) { if (cl?.engine && !audit.engines.length) choosePart('engine'); return; }
    setPart(firstOpen.type as PartId); setSec(groupKey(firstOpen));
    window.setTimeout(() => document.getElementById(`q-${firstOpen.id}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 80);
  };
  const requestSubmit = () => { if (complete) setConfirm(true); else goNextOpen(); };
  /* Shown at the top of the page in the laptop view and inside the phone frame in the field-app view, so it is always on screen. */
  const confirmBar = (
    <div className="confirm" ref={confirmRef}>
      <span>
        <b>Submit {audit.ref} for review?</b> All {r.total} requirements are answered. Submitting locks the sheet; only a reviewer can return it to you.
        {r.below.length ? <><br /><span className="pill bad">{r.below.length} element{r.below.length > 1 ? 's' : ''} below minimum</span> A finding will be issued for {r.below.map((e) => e.code).join(', ')}.</> : null}
      </span>
      <span style={{ display: 'flex', gap: 8 }}><button className="btn" onClick={() => setConfirm(false)}>Keep working</button><button className="btn primary" onClick={submit}>Submit for review</button></span>
    </div>
  );

  /* parts, sections and elements present in this checklist */
  const parts = S.parts.filter((p) => (p.id === 'engine' ? !!cl?.engine : r.qs.some((q) => q.type === p.id)));
  const partQs = r.qs.filter((q) => q.type === part);
  /* Code and name of a section. Some visual requirements carry no section in the checklist: those are named after their
     elements' range and the section the codes fall in (8101–8105 → "8100 Machinery · 8101–8105"). */
  const secLabel = (q: Question, k: string, qs: Question[]) => {
    if (q.section) { const meta = scheme === 'sea' ? ix.sec.get(k) : ix.el.get(k); return { code: q.section, name: meta?.name ?? q.section }; }
    const codes = [...new Set(qs.filter((x) => groupKey(x) === k).map((x) => elKey(x).split('|')[2]))].sort();
    const hundred = codes[0] ? `${codes[0].slice(0, -2)}00` : '';
    const near = r.qs.find((x) => x.type === q.type && x.section === hundred);
    const name = near ? ix.sec.get(groupKey(near))?.name : undefined;
    return { code: hundred || '–', name: `${name ? `${name} · ` : ''}${codes[0] ?? ''}${codes.length > 1 ? `–${codes[codes.length - 1]}` : ''}` };
  };
  const seaRanking = scheme === 'sea' && part === 'ranking' && showScore;
  const sections: SectionItem[] = [];
  for (const q of partQs) {
    const k = groupKey(q);
    if (sections.some((s) => s.key === k)) continue;
    const qs = partQs.filter((x) => groupKey(x) === k);
    const done = qs.filter((x) => audit.answers[x.id]?.v).length;
    const failed = part === 'basic' ? qs.filter((x) => audit.answers[x.id]?.v === 'no').length : 0;
    let dot: SectionItem['dot'] = done === 0 ? 'open' : failed ? 'bad' : done === qs.length ? 'good' : 'partial';
    let pts: SectionItem['pts'];
    if (seaRanking) {
      /* A section is met when every one of its elements reaches its own minimum. */
      const els = r.els.filter((e) => e.status !== 'na' && `${e.key.split('|').slice(0, 2).join('|')}|${e.section}` === k);
      const below = els.filter((e) => e.status === 'below').length;
      pts = els.reduce((t, e) => ({ ...t, score: t.score + e.score, max: t.max + e.max, min: t.min + e.min }), { score: 0, max: 0, min: 0, below });
      dot = done === 0 ? 'open' : below ? 'bad' : els.length && els.every((e) => e.status === 'pass') ? 'good' : 'partial';
    }
    sections.push({ key: k, ...secLabel(q, k, partQs), n: qs.length, done, dot, pts, failed });
  }
  const curSec = sections.some((s) => s.key === sec) ? sec : sections[0]?.key;
  const secQs = partQs.filter((q) => groupKey(q) === curSec);
  const elementKeys = [...new Set(secQs.map(elKey))];
  const elScore = new Map(r.els.map((e) => [e.key, e]));
  /* Seagoing: an element's requirements and answers, so its header can say why it is short of the minimum. */
  const elItems = (k: string) => (scheme === 'sea' ? r.qs.filter((q) => q.type === 'ranking' && elKey(q) === k).map((q) => ({ q, a: audit.answers[q.id] })) : undefined);
  const choosePart = (p: PartId) => { setPart(p); setSec(null); };
  /* Left bar: every part with its sections (names only), so any section of any part is one click away. */
  const navParts: NavPart[] = parts.filter((p) => p.id !== 'engine').map((p) => {
    const qs = r.qs.filter((q) => q.type === p.id);
    const secs: NavPart['sections'] = [];
    for (const q of qs) {
      const k = groupKey(q);
      if (secs.some((x) => x.key === k)) continue;
      secs.push({ key: k, ...secLabel(q, k, qs) });
    }
    const done = qs.filter((q) => audit.answers[q.id]?.v).length;
    return { id: p.id, name: p.name, count: `${done} / ${qs.length}`, sections: secs };
  });
  const pickFromNav = (p: string, k: string) => { if (p !== part) setPart(p as PartId); setSec(k); contentRef.current?.scrollIntoView({ block: 'start' }); };
  const secIndex = sections.findIndex((s) => s.key === curSec);
  /* Phone: the open section's score and minimum sit beside its name (there is no room for the panel). */
  const curPts = sections[secIndex]?.pts;
  const prevSec = sections[secIndex - 1];
  const nextSec = sections[secIndex + 1];
  const jump = (e: ElementScore) => { setPart('ranking'); setSec(scheme === 'sea' ? `${e.key.split('|').slice(0, 2).join('|')}|${e.section}` : e.key); };
  /* Requirements that need attention: a finding is raised, or the answer is negative. */
  const needs = r.qs.filter((q) => { const a = audit.answers[q.id]; return !!a?.finding || (!!a?.v && NEGATIVE.has(a.v)); });
  const openQs = r.qs.filter((q) => !audit.answers[q.id]?.v);
  /* Requirements that lost points: not complied or (seagoing) N/A on a ranking item; inland, fewer points than the maximum. */
  const lostQs = r.qs.filter((q) => {
    const a = audit.answers[q.id];
    if (q.type !== 'ranking' || !a?.v || !(q.points ?? 0)) return false;
    if (scheme === 'inland') { const p = inlandPoints(q, a); return p != null && p < (q.points ?? 0); }
    return a.v === 'no' || a.v === 'na';
  });
  /* Needs attention: a finding, a negative answer, or a ranking requirement that lost its points. */
  const attentionQs = r.qs.filter((q) => needs.includes(q) || lostQs.includes(q));
  const listed = view === 'open' ? openQs : attentionQs;
  const needEls = [...new Set(listed.map(elKey))];
  const locate = (q: Question) => { setAttention(false); setPart(q.type as PartId); setSec(groupKey(q)); setFocus({ q: q.id, el: null }); };
  const focusQuestion = focus?.q ? ix.q.get(focus.q) : undefined;
  const focusAnswer = focus?.q ? audit.answers[focus.q] : undefined;
  const focusElement = focus?.el ? ix.el.get(focus.el) : undefined;
  const focusScore = focus?.el ? r.els.find((e) => e.key === focus.el) : undefined;
  const partProgress = (p: PartId) => {
    if (p === 'engine') return [audit.engines.length ? 1 : 0, 1];
    const qs = r.qs.filter((q) => q.type === p);
    return [qs.filter((q) => audit.answers[q.id]?.v).length, qs.length];
  };

  const partCards: PartCard[] = parts.map((p) => {
    const [done, n] = partProgress(p.id);
    const base = { id: p.id, name: p.name, hint: p.hint };
    const pc = (x: number, of: number) => (of ? (x / of) * 100 : 0);
    if (p.id === 'basic') {
      const f = r.basic.failed;
      return { ...base, pill: f ? { text: `${f} not met`, tone: 'bad' } : done === n ? { text: '✓ All met', tone: 'good' } : { text: `${n - done} open`, tone: 'neutral' },
        sub: 'Statutory, every one must be met', right: { text: `${r.basic.met} / ${n}` }, bar: { pct: pc(r.basic.met, n), tone: f ? 'bad' : 'good' } };
    }
    if (p.id === 'ranking' && scheme === 'sea' && showScore) {
      const short = Math.max(0, r.min - r.score);
      return { ...base, pill: r.below.length ? { text: `${r.below.length} below minimum`, tone: 'bad' } : !short && done === n ? { text: '✓ Minimum met', tone: 'good' } : { text: `${n - done} open`, tone: 'neutral' },
        sub: `${r.score} / ${r.max} pts · min ${r.min}`, right: short ? { text: `${short} short`, tone: 'bad' } : { text: '✓ min met', tone: 'good' },
        bar: { pct: pc(r.score, r.max), tone: r.below.length ? 'bad' : short ? 'brand' : 'good', min: pc(r.min, r.max) } };
    }
    if (p.id === 'visual') {
      return { ...base, pill: r.visual.nok ? { text: `${r.visual.nok} not satisfactory`, tone: 'warn' } : { text: 'Not scored', tone: 'neutral' },
        sub: 'Inspection guidance', right: { text: `${done} / ${n} answered` }, bar: { pct: pc(done, n), tone: 'brand' } };
    }
    return { ...base, sub: p.id === 'engine' ? (audit.engines.length ? `${audit.engines.length} engine${audit.engines.length === 1 ? '' : 's'} entered` : 'No engine entered yet') : `${n - done} open`,
      right: { text: `${done} / ${n}` }, bar: { pct: pc(done, n), tone: done === n ? 'good' : 'brand' } };
  });
  const listEmpty = view === 'open' ? 'Nothing is open: every requirement has an answer.' : 'Nothing needs attention: no findings raised, no negative answers and no points lost yet.';
  const listBanner = view === 'open' ? <><b>Open:</b> {openQs.length} requirement{openQs.length === 1 ? '' : 's'} without an answer, across all parts.</>
    : <><b>Needs attention:</b> {attentionQs.length} requirement{attentionQs.length === 1 ? '' : 's'} with a finding, a negative answer or lost points, across all parts.</>;
  const reviewMode = locked || !filler;
  const backLabel = (can(user, 'audits.viewAll') ? S.audits : `my ${S.audits}`).toLowerCase();
  const printIcon = <svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16"><path d="M4 6V2h8v4M4 12H2.5V6.5h11V12H12M4.5 9.5h7V14h-7z" fill="none" stroke="currentColor" strokeWidth="1.3" /></svg>;
  const blankIcon = <svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16"><path d="M4 1.5h5.5L12.5 4.5V14.5h-8.5zM9.5 1.5v3h3M6 8h4.5M6 10.5h4.5" fill="none" stroke="currentColor" strokeWidth="1.3" /></svg>;

  /* Who the element was asked to, once per element (UX spec E3): the people every one of its questions was asked to. One
     click marks a person as asked on every question in it, or takes them off again. */
  const asked = (q: Question) => audit.answers[q.id]?.asked ?? [];
  const elementAsked = (qs: Question[]) => (qs.length ? asked(qs[0]).filter((p) => qs.every((q) => asked(q).includes(p))) : []);
  const elementPeople = (k: string, qs: Question[]) => (
    <Interviewees all name={ix.el.get(k)?.code ?? k} options={shipPeople[qs[0].scope]} suggested={ix.el.get(k)?.roles ?? []} locked={readOnly}
      chosen={elementAsked(qs)}
      onChange={(p, on) => qs.filter((q) => asked(q).includes(p) !== on).forEach((q) => setAnswer(q.id, { asked: on ? [...asked(q), p] : asked(q).filter((x) => x !== p) }))} />
  );
  /* Every section of every part in checklist order, so the bottom bar moves on from the last section of Basic to Ranking. */
  const allSecs = navParts.flatMap((p) => p.sections.map((x) => ({ part: p.id, ...x })));
  const secAt = allSecs.findIndex((x) => x.part === part && x.key === curSec);
  const prevAny = secAt > 0 ? allSecs[secAt - 1] : undefined;
  const nextAny = secAt >= 0 ? allSecs[secAt + 1] : undefined;
  const curSecItem = sections[secIndex];
  const pct = r.total ? Math.round((r.answered / r.total) * 100) : 0;

  const canMove = can(user, 'audits.plan') && (can(user, 'audits.viewAll') || attends(audit, user.name)) && (audit.status === 'Planned' || audit.status === 'In progress');
  const seesReports = can(user, 'reports.write') || can(user, 'audits.plan');
  const tabLabel = (k: AuditTab) => t(k === 'checklist' ? 'sheet.tabChecklist' : k === 'documents' ? 'sheet.tabDocuments' : k === 'findings' ? 'sheet.tabFindings' : 'sheet.tabHistory');
  /* Findings on this audit: requirements with a finding, and (seagoing) ranking elements below their minimum. */
  const findingQs = r.qs.filter((q) => audit.answers[q.id]?.finding);
  const findingCount = findingQs.length + r.below.length;
  const saved = filler ? (
    <span role="status" className={`sheet-saved${online ? '' : ' bad'}`}>
      {online ? <><Icon n="check" s={14} />{savedAt ? t('sheet.savedAt', { time: savedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) }) : t(remote ? 'sheet.saved' : 'sheet.savedOffline')}</> : t('sheet.offlineQueued', { n: queue })}
    </span>
  ) : null;

  const attentionList = (compact: boolean) => (
    <div className="qlist">
      {listed.length ? needEls.map((k) => {
        const el = ix.el.get(k) ?? { code: k.split('|')[2], name: '' };
        const qs = listed.filter((q) => elKey(q) === k);
        return (
          <div key={k} className="el">
            <ElementHead el={el} score={showScore && qs[0].type === 'ranking' ? elScore.get(k) : undefined} compact={compact} items={elItems(k)} />
            {qs.map((q) => <ItemCard key={q.id} S={S} q={q} a={audit.answers[q.id]} locked={readOnly} findingOpen={findingOpen} compact={compact} onChange={(patch) => setAnswer(q.id, patch)} onLocate={() => locate(q)} roles={ix.el.get(k)?.roles} people={shipPeople[q.scope]} />)}
          </div>
        );
      }) : <div className="empty card">{listEmpty}</div>}
    </div>
  );

  const body = (compact: boolean) => attention ? attentionList(compact) : part === 'engine'
    ? <EngineTable engines={audit.engines} onChange={setEngines} locked={readOnly} compact={compact} notes={audit.engineNotes} onNotes={setEngineNotes} previous={previousEngines} />
    : (
      <div className="qlist">
        {elementKeys.map((k) => {
          const el = ix.el.get(k) ?? { code: k.split('|')[2], name: '' };
          const qs = secQs.filter((q) => elKey(q) === k);
          const done = qs.filter((q) => audit.answers[q.id]?.v).length;
          /* Complete and nothing to look at: no finding, no negative answer, not opened from Findings. */
          const quiet = qs.length > 1 && done === qs.length && !qs.some((q) => needs.includes(q) || focus?.q === q.id) && focus?.el !== k;
          const folded = quiet && !openEls[k] && !touchedEls.has(k);
          const common = scheme === 'sea' ? elementAsked(qs) : undefined;
          return (
            <div key={k} id={`el-${k}`} className={`el el-card${focus?.el === k ? ' focus' : ''}${folded ? ' folded' : ''}`}>
              <ElementHead el={el} score={showScore && part === 'ranking' ? elScore.get(k) : undefined} compact={compact} items={elItems(k)}
                progress={{ done, n: qs.length }} collapsed={folded} onToggle={quiet ? () => setOpenEls((o) => ({ ...o, [k]: folded })) : undefined} />
              {folded ? null : <>
                {scheme === 'sea' ? elementPeople(k, qs) : null}
                {qs.map((q) => (
                  <ItemCard key={q.id} S={S} q={q} a={audit.answers[q.id]} locked={readOnly} findingOpen={findingOpen} focused={focus?.q === q.id} compact={compact} onChange={(patch) => setAnswer(q.id, patch)} roles={ix.el.get(k)?.roles} people={shipPeople[q.scope]} elementAsked={common} />
                ))}
              </>}
            </div>
          );
        })}
        {!readOnly && !compact && scheme === 'sea' ? <p className="sheet-keys small muted">{t('sheet.keys')}</p> : null}
      </div>
    );

  const filterSeg = (
    <div className="seg attention-seg" role="group" aria-label={t('sheet.filterLabel')}>
      <button className={view === 'all' ? 'on' : ''} aria-pressed={view === 'all'} onClick={() => setView('all')}>{t('sheet.filterAll')} <span className="count">{r.total}</span></button>
      <button className={`seg-open${view === 'open' ? ' on' : ''}`} aria-pressed={view === 'open'} onClick={() => setView('open')}>{t('sheet.filterOpen')} <span className="count">{openQs.length}</span></button>
      <button className={view === 'attention' ? 'on' : ''} aria-pressed={view === 'attention'} onClick={() => setView('attention')}>{t('sheet.filterAttention')} <span className={`count${attentionQs.length ? ' hot' : ''}`}>{attentionQs.length}</span></button>
    </div>
  );

  const earlierAudits = sd.audits.filter((a) => a.vesselId === audit.vesselId && a.id !== audit.id).sort((a, b) => b.date.localeCompare(a.date));
  const goTo = (fn: () => void) => { setTab('checklist'); fn(); };
  /* The reader's guide for whoever fills the sheet; the work instruction for the certification team that reviews it. */
  const refDocs = [readersGuide(scheme, vessel.type), can(user, 'audits.review') ? workInstruction(scheme, audit) : undefined].filter((d) => !!d);
  const tabPanel = tab === 'documents' ? (
    <section className="card sheet-panel" aria-label={t('sheet.tabDocuments')}>
      <div className="card-h"><h2>{t('sheet.tabDocuments')}</h2>{seesReports ? <Link className="btn sm" href={routes.reports(scheme)}>{t('sheet.allReports')}</Link> : null}</div>
      <DocumentRows S={S} scheme={scheme} audit={audit} st={docs.stateOf(audit)} />
      {refDocs.length ? <><h3 className="docref-h">Green Award references</h3><DocRefList label="Green Award references" docs={refDocs} /></> : null}
    </section>
  ) : tab === 'findings' ? (
    <section className="card sheet-panel" aria-label={t('sheet.tabFindings')}>
      <div className="card-h"><h2>{t('sheet.tabFindings')} <span className="muted">{findingCount}</span></h2><Link className="btn sm" href={routes.findings(scheme)}>{t('sheet.allFindings')}</Link></div>
      <div className="doc-rows">
        {findingQs.map((q) => {
          const sev = audit.answers[q.id]!.finding!;
          return (
            <div key={q.id} className="doc-row">
              <div className="doc-row-t"><span><span className="mono muted">{q.code}</span> {q.text}</span></div>
              <span className={`pill ${sev === 'Major' ? 'bad' : sev === 'Minor' ? 'warn' : 'neutral'}`}>{t(`sev.${sev}`)}</span>
              <button className="btn sm" onClick={() => goTo(() => locate(q))}>{t('sheet.goToIt')}</button>
            </div>
          );
        })}
        {r.below.map((e) => (
          <div key={e.key} className="doc-row">
            <div className="doc-row-t"><span><span className="mono muted">{e.code}</span> {ix.el.get(e.key)?.name ?? ''}</span><span className="small muted">{showScore ? `${e.score} / ${e.min} min` : ''}</span></div>
            <span className="pill bad">{t('sheet.belowMin')}</span>
            <button className="btn sm" onClick={() => goTo(() => { setAttention(false); jump(e); })}>{t('sheet.goToIt')}</button>
          </div>
        ))}
        {!findingCount ? <p className="muted small" style={{ padding: '12px 16px', margin: 0 }}>{t('sheet.noFindings')}</p> : null}
      </div>
    </section>
  ) : (
    <section className="card sheet-panel" aria-label={t('sheet.tabHistory')}>
      <div className="card-h"><h2>{t('sheet.tabHistory')}</h2></div>
      <div className="doc-rows">
        <div className="doc-row"><div className="doc-row-t"><b>{t('sheet.thisAudit')} · {audit.ref}</b><span className="small muted">{atName(S, audit.auditType)} · {fmtDate(audit.date)} · {audit.person}</span></div><span className={`pill status ${statusTone(audit.status)}`}>{statusLabel(audit.status)}</span><span className="doc-row-gap" /></div>
        <h3 className="sheet-panel-h small muted">{t('sheet.earlier')}</h3>
        {earlierAudits.map((a) => (
          <div key={a.id} className="doc-row">
            <div className="doc-row-t"><b>{a.ref}</b><span className="small muted">{atName(S, a.auditType)} · {fmtDate(a.date)} · {a.person}</span></div>
            <span className={`pill status ${statusTone(a.status)}`}>{statusLabel(a.status)}</span>
            {seesAudit(user, a) ? <Link className="btn sm" href={routes.auditSheet(scheme, a.id)}>{t('doc.view')}</Link> : <span className="doc-row-gap" />}
          </div>
        ))}
        {!earlierAudits.length ? <p className="muted small" style={{ padding: '4px 16px 12px', margin: 0 }}>{t('sheet.noHistory')}</p> : null}
      </div>
    </section>
  );

  return (
    <>
      {pdf.node(S, ix)}
      <div className="sheet-top" ref={topRef}>
          <div className="sheet-title">
            <Link className="btn icon sheet-back" href={routes.audits(scheme)} aria-label={t('sheet.back', { list: backLabel })} title={t('sheet.back', { list: backLabel })}>‹</Link>
            <div className="sheet-id">
              <Link className="sheet-back-text small" href={routes.audits(scheme)}>‹ {backLabel.charAt(0).toUpperCase() + backLabel.slice(1)}</Link>
              <h1><span className="sheet-ship">{vessel.name}</span><span className="sheet-type"> · {atName(S, audit.auditType)}</span> <span className="mono small muted sheet-ref">{audit.ref}</span></h1>
              <div className="sheet-sub small muted">{atName(S, audit.auditType)} · <span className="mono">{audit.ref}</span></div>
              <div className="audit-meta small" title={cl ? `Checklist ${cl.name} v${cl.version}, fixed for this ${S.audit.toLowerCase()}` : undefined}>
                <span className="am-detail">{typeName(S, vessel.type)}</span><span className="am-detail">{vessel.company}</span><span className="am-detail">{who} <b>{audit.person}</b>{audit.team?.length ? <> with <b>{audit.team.join(', ')}</b></> : null}</span><span className="am-detail">{fmtDate(audit.date)}</span>{scheme === 'inland' ? <span className="am-detail">Location <b>{place || 'not set'}</b></span> : null}
                {audit.status !== 'In progress' ? <span className="meta-state" title={statusHelp(audit.status)}><span className={`tone-dot ${statusTone(audit.status)}`} aria-hidden="true" />{statusLabel(audit.status)}</span> : null}
                {filler ? <span role="status" className={`am-detail${online ? '' : ' bad'}`}>{online ? `Saved${savedAt ? ` ${savedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''}` : t('sheet.offlineQueued', { n: queue })}</span> : null}
              </div>
            </div>
            <div className="sheet-actions">
              {!readOnly ? (
                <div className="sheet-fill">
                  <span className="submit-left small" role="status">{complete ? <b className="ok">✓ {t('sheet.allAnswered', { n: r.total })}</b> : t('sheet.progress', { done: r.answered, n: r.total, left: unanswered })}</span>
                  {!complete ? <button className="btn" onClick={goNextOpen}>{unanswered <= 5 && firstOpen ? t('sheet.goTo', { code: firstOpen.code }) : t('sheet.nextOpen')} →</button> : null}
                  <span className="submit-wrap">
                    <button className={`btn ${complete ? 'primary' : 'submit-locked'}`} aria-disabled={!complete} title={submitHint} aria-describedby={complete ? undefined : 'submit-why'}
                      onClick={() => { if (complete) setConfirm(true); }}>
                      {!complete ? <Icon n="lock" s={14} /> : null}
                      {t('sheet.submit')}
                    </button>
                    {!complete ? <span id="submit-why" className="submit-why small">{t('sheet.submitWhen', { n: r.total })}</span> : null}
                  </span>
                </div>
              ) : null}
              {audit.status === 'Submitted' && can(user, 'audits.review') ? (
                <>
                  <button className="btn" onClick={() => setReturning(true)}>Return to {who.toLowerCase()}</button>
                  <button className="btn primary" onClick={() => setApproving(true)}>Approve and email client</button>
                </>
              ) : null}
            </div>
            {/* Phone: everything secondary in one menu (UX spec M3). */}
            <div className="sheet-more">
              <RowMenu label={t('sheet.more')} items={[
                { label: `${t('sheet.tabOverview')}${scheme === 'inland' ? '' : audit.auditType === 'office' ? ' (OAA)' : ' (SSA)'}`, href: routes.brief(scheme, audit.id) },
                ...SHEET_TABS.filter((k) => k !== tab).map((k) => ({ label: tabLabel(k), onSelect: () => setTab(k) })),
                { label: t('sheet.printFilled'), onSelect: () => printSheet(false) },
                { label: t('sheet.printBlank'), onSelect: () => printSheet(true) },
                canMove ? { label: t('sheet.changeDate'), onSelect: () => setMoving(true) } : null,
                seesReports ? { label: t('sheet.allReports'), href: routes.reports(scheme) } : null,
              ]} />
            </div>
          </div>
          <AuditTabs S={S} scheme={scheme} audit={audit} current={tab} onPick={setTab} counts={{ documents: 3, findings: findingCount }} />
          {tab === 'checklist' ? (
            <div className="sheet-tools">
              <div className="st-group">{filterSeg}<ScoringHelp sea={scheme === 'sea'} label={t('sheet.scoringHelp')} /></div>
              <div className="st-group st-right">
                {saved}
                {canMove ? <button className="btn" onClick={() => setMoving(true)}>{t('sheet.changeDate')}</button> : null}
                <MenuButton label={t('sheet.print')} icon="printer" items={[{ label: t('sheet.printFilled'), onSelect: () => printSheet(false) }, { label: t('sheet.printBlank'), onSelect: () => printSheet(true) }]} />
              </div>
            </div>
          ) : null}
      </div>
      <div className="audit-head">
        {!online ? (
          <div className="status-banner warn offline-banner" role="alert">
            <span className="sb-ico" aria-hidden="true"><i>!</i></span>
            <span className="sb-msg"><b>You are offline.</b> {queue ? `${queue} change${queue === 1 ? ' is' : 's are'} kept on this device and sent when you are back online.` : 'Answers are kept on this device and sent when you are back online.'}</span>
            <button className="btn sm" onClick={toggleOnline}>Reconnect and sync</button>
          </div>
        ) : null}
        {remote && conflicts.length ? (
          <div className="status-banner warn" role="alert">
            <span className="sb-ico" aria-hidden="true"><i>!</i></span>
            <span className="sb-msg"><b>{conflicts.length} change{conflicts.length === 1 ? ' was' : 's were'} not applied.</b> {conflicts[0].message} Someone else changed {conflicts.length === 1 ? 'this answer' : 'these answers'} while you were offline. Reload to see the current answers, then enter yours again if needed.</span>
            <button className="btn sm" onClick={() => { outbox().dismissConflicts(); window.location.reload(); }}>Reload</button>
          </div>
        ) : null}
        {notStarted ? (
          <div className="status-banner brand" role="status">
            <span className="sb-ico" aria-hidden="true"><i>i</i></span>
            <span className="sb-msg"><b>Planned for {fmtDate(audit.date)}.</b> {filler ? `Start the ${S.audit.toLowerCase()} when work begins; the requirements can be answered after that.` : `Waiting for ${audit.person} to start the ${S.audit.toLowerCase()}.`}</span>
            {filler ? <button className="btn sm primary" onClick={start}>Start {S.audit.toLowerCase()}</button> : null}
          </div>
        ) : null}
        {returnNote ? (
          <div className="status-banner warn" role="status">
            <span className="sb-ico" aria-hidden="true"><i>!</i></span>
            <span className="sb-msg"><b>Returned for changes.</b> {returnNote}</span>
          </div>
        ) : null}
        {!locked && !filler && !notStarted ? (
          <div className="status-banner brand" role="status">
            <span className="sb-ico" aria-hidden="true"><i>i</i></span>
            <span className="sb-msg"><b>View only.</b> This {S.audit.toLowerCase()} is assigned to {audit.person}. Your role ({user.role}) can read it but not change answers.</span>
          </div>
        ) : null}
        {locked ? (
          <div className={`status-banner ${audit.status === 'Submitted' ? 'warn' : 'good'}`} role="status">
            <span className="sb-ico" aria-hidden="true"><i>{audit.status === 'Submitted' ? '!' : '✓'}</i></span>
            <span className="sb-msg">{audit.status === 'Submitted' ? <><b>Submitted for review.</b> The sheet is locked while it is being reviewed.</> : <><b>Approved.</b> Answers can no longer change.</>}</span>
          </div>
        ) : null}
        {focus && (focusQuestion || focusElement) ? (
          <div className="status-banner bad" role="status">
            <span className="sb-ico" aria-hidden="true"><i>!</i></span>
            <span className="sb-msg">
              <b>Finding{focusAnswer?.finding ? ` · ${severityLabel(focusAnswer.finding)}` : focusScore ? ' · Major' : ''}:</b>{' '}
              {focusQuestion ? <><span className="mono">{focusQuestion.code}</span> {focusQuestion.text}</> : <><span className="mono">{focusElement?.code}</span> {focusElement?.name}{showScore && focusScore ? `: ${focusScore.score} of ${focusScore.min} minimum points` : ''}</>}
            </span>
            <span style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button className="btn sm" onClick={toFocus}>Go to it</button>
              <Link className="btn sm" href={routes.findings(scheme)}>Back to findings</Link>
              <button className="btn sm ghost" onClick={() => setFocus(null)}>Clear</button>
            </span>
          </div>
        ) : null}
        {/* Notes on the finding, filled before it is accepted (only when there is a finding here). */}
        {focus && ((focusQuestion && focusAnswer?.finding) || focusElement) ? (
          <FindingNotes key={`${audit.id}|${focus.q ?? focus.el}`} auditId={audit.id} q={focus.q} el={focus.el} by={user.name} editable={filler || can(user, 'audits.review')} />
        ) : null}
        {attention ? (
          <div className="status-banner brand" role="status">
            <span className="sb-ico" aria-hidden="true"><i>{listed.length}</i></span>
            <span className="sb-msg">{listBanner}</span>
            <button className="btn sm" onClick={() => setAttention(false)}>Show all requirements</button>
          </div>
        ) : null}
        {confirm && mode === 'laptop' && tab === 'checklist' ? confirmBar : null}
        {mode === 'laptop' && !attention && tab === 'checklist' ? (
          <PartCards cards={partCards} current={part} onPick={(id) => choosePart(id as PartId)} />
        ) : null}
      </div>

      {mode === 'laptop' && tab !== 'checklist' ? tabPanel : mode === 'laptop' ? (
        <div className={`audit-grid${part === 'engine' || attention ? ' noside' : ''}${showScore ? '' : ' noscore'}`}>
          {part === 'engine' || attention ? null : (
            <PartNav parts={navParts} part={part} current={curSec ?? undefined} onPick={pickFromNav} />
          )}
          <div ref={contentRef} className="sheet-content" id="part-panel" role={attention ? undefined : 'tabpanel'} aria-labelledby={attention ? undefined : `part-${part}`}>
            {body(false)}
            {/* Tablets and phones: the section list is hidden, so this bar stays at the bottom of the screen to move between sections and show the score. */}
            <div className="sheet-bar" role="navigation" aria-label="Sections and score">
              {!attention && part !== 'engine' && curSecItem ? (
                <div className="sheet-bar-nav">
                  <button className="btn icon" aria-label={t('sheet.prevSection')} disabled={!prevAny} onClick={() => prevAny && pickFromNav(prevAny.part, prevAny.key)}>‹</button>
                  {/* The section and the progress; tapping it opens the list of every section of every part. */}
                  <label className="sb-pick">
                    <span className="sb-sec"><b>{curSecItem.code} {curSecItem.name}</b> · {curSecItem.done}/{curSecItem.n}</span>
                    <span className="sb-prog" aria-hidden="true"><i style={{ width: `${pct}%` }} /></span>
                    <span className="sb-pct small muted">{t('sheet.pctAnswered', { pct })}</span>
                    <select aria-label={t('sheet.section')} value={secAt} onChange={(e) => { const x = allSecs[Number(e.target.value)]; if (x) pickFromNav(x.part, x.key); }}>
                      {navParts.map((p) => (
                        <optgroup key={p.id} label={`${p.name} · ${p.count ?? ''}`}>
                          {allSecs.map((x, i) => (x.part === p.id ? <option key={i} value={i}>{x.code} {x.name}</option> : null))}
                        </optgroup>
                      ))}
                    </select>
                  </label>
                  {complete && !readOnly ? <button className="btn primary sb-submit" onClick={requestSubmit}>{t('sheet.submit')}</button> : null}
                  <button className="btn icon sb-next" aria-label={t('sheet.nextSection')} disabled={!nextAny} onClick={() => nextAny && pickFromNav(nextAny.part, nextAny.key)}>›</button>
                </div>
              ) : complete && !readOnly ? <button className="btn primary sb-submit" onClick={requestSubmit}>{t('sheet.submit')}</button> : null}
              {showScore ? (
                <button className="sheet-bar-score" onClick={() => scoreRef.current?.scrollIntoView({ block: 'start' })} aria-label="Show the full score" title={r.result}>
                  <span className={`tone-dot ${r.tone}`} aria-hidden="true" /><span className={`pill ${r.tone}`}>{r.result}</span><span className="num muted">{r.answered}/{r.total}</span>
                </button>
              ) : <span className="sheet-bar-score num muted" aria-label="Answered">{r.answered}/{r.total} answered</span>}
            </div>
          </div>
          {showScore ? <div ref={scoreRef} className="score-wrap"><ScorePanel S={S} r={r} ix={ix} onJump={jump} answers={audit.answers} mode={reviewMode ? 'review' : 'fill'} onNextOpen={!readOnly && !complete ? goNextOpen : undefined} onLocate={locate} current={!attention && part === 'ranking' ? curSec ?? undefined : undefined} /></div> : null}
        </div>
      ) : (
        <div className="phone-stage">
          <div className="phone"><div className="phone-screen">
            <div className="phone-status"><span>09:41</span><span>{online ? '● Online' : <span className="ps-off">● Offline · {queue} queued</span>}</span></div>
            {!online ? (
              <div className="app-offline" role="status">
                <span className="ao-msg"><b>You are offline.</b> {queue} change{queue === 1 ? '' : 's'} saved on this phone.</span>
                <button className="btn sm" onClick={toggleOnline}>Reconnect and sync</button>
              </div>
            ) : null}
            <div className="app-head">
              <div className="app-head-row"><span className="t">{vessel.name}</span>
                <span className="app-ico"><button aria-label="Print or save as PDF" title="Print or save as PDF" onClick={() => printSheet(false)}>{printIcon}</button><button aria-label="Print a blank copy" title="Print a blank copy" onClick={() => printSheet(true)}>{blankIcon}</button></span></div>
              <span className="s">{atName(S, audit.auditType)} · <b>{r.answered}</b> / {r.total} · <b>{unanswered} left</b>{showScore && scheme === 'sea' ? <> · total {r.score} / {r.max} · min {r.min}</> : null}</span>
            </div>
            <div className="app-cats">
              {parts.map((p) => <button key={p.id} className={`chip${!attention && part === p.id ? ' on' : ''}`} onClick={() => { setAttention(false); choosePart(p.id); }}>{p.name}</button>)}
              <button className={`chip${attention ? ' on' : ''}`} onClick={() => setAttention(!attention)}>Needs attention ({needs.length})</button>
            </div>
            {!attention && part !== 'engine' ? (
              <div className="app-sec">
                <button className="btn icon" aria-label="Previous section" disabled={!prevSec} onClick={() => prevSec && setSec(prevSec.key)}>‹</button>
                <select className="input" id="phone-sec" aria-label="Section" value={curSec ?? ''} onChange={(e) => setSec(e.target.value)}>
                  {sections.map((s) => <option key={s.key} value={s.key}>{s.code} {s.name}</option>)}
                </select>
                {curPts ? <span className={`app-sec-min num${curPts.below ? ' bad' : curPts.min && curPts.score >= curPts.min ? ' good' : ''}`} title={`${curPts.below} element${curPts.below === 1 ? '' : 's'} below minimum`}><b>{curPts.score}</b> / {curPts.max}<br /><span className="muted">{curPts.min ? `min ${curPts.min}` : 'no min'}</span></span> : null}
                <button className="btn icon" aria-label="Next section" disabled={!nextSec} onClick={() => nextSec && setSec(nextSec.key)}>›</button>
              </div>
            ) : null}
            <div className="app-body">{body(true)}</div>
            {confirm ? <div className="app-confirm">{confirmBar}</div> : null}
            <div className="app-foot"><button className="btn" onClick={toggleOnline}>{online ? 'Go offline' : 'Reconnect and sync'}</button>{!readOnly ? (complete
              ? <button className="btn primary" onClick={requestSubmit}>Submit for review</button>
              : <button className="btn" onClick={goNextOpen} title={submitHint}>Next open{firstOpen ? `: ${firstOpen.code}` : ''} · {unanswered} left</button>) : null}</div>
          </div></div>
          <div className="phone-note">
            <h2>Same {S.audit.toLowerCase()}, same checklist, on the phone</h2>
            <p className="muted">This is the field app view of {audit.ref}. It loads the same pinned checklist and the same answers as the laptop view, and scores them with the same code.</p>
            {showScore ? <ScorePanel S={S} r={r} ix={ix} onJump={jump} answers={audit.answers} mode={reviewMode ? 'review' : 'fill'} onNextOpen={!readOnly && !complete ? goNextOpen : undefined} onLocate={locate} /> : null}
          </div>
        </div>
      )}
      {/* Seagoing ship surveys: the ship waste criteria, apart from the checklist and its score. */}
      {scheme === 'sea' && audit.auditType !== 'office' ? <AuditWaste audit={audit} vessel={vessel} /> : null}
      {/* Travel costs: the surveyor or inspector enters them; Finance and the certification team see them on the invoice. */}
      {filler || can(user, 'invoices.manage') || can(user, 'invoices.view') ? <TravelCosts head={{ auditId: audit.id, ref: audit.ref, unit: S.unit, ship: vessel.name, shipRef: `${S.idLabel} ${vessel.ref}`, company: vessel.company, audit: atName(S, audit.auditType), date: audit.date, place: placeOf(audit), person: audit.person }} by={user.name} editable={attends(audit, user.name) || can(user, 'invoices.manage')} /> : null}
      {/* Role preview only: the drawn phone and a simulated lost connection, for demonstrations. Live, the sheet itself works on a phone and notices a lost connection. */}
      {!remote ? (
        <div className="preview-tools small">
          <span className="muted">Preview tools</span>
          <div className="seg device-toggle" role="group" aria-label="Device">
            {(['laptop', 'app'] as const).map((k) => <button key={k} className={mode === k ? 'on' : ''} onClick={() => setMode(k)}>{k === 'laptop' ? t('sheet.laptop') : t('sheet.app')}</button>)}
          </div>
          {filler ? <button className="btn sm" onClick={toggleOnline} aria-pressed={!online}>{online ? t('sheet.goOffline') : t('sheet.reconnect')}</button> : null}
        </div>
      ) : null}
      {approving ? (
        <ConfirmDialog title={`Approve ${audit.ref}?`} confirm="Approve and email client" onClose={() => setApproving(false)} onConfirm={approve}>
          <p>Result: <b>{r.result}</b></p>
          <p>The result and the findings are emailed to the main contacts of {vessel.name} and {vessel.company}.</p>
          <p>The answers can no longer change after this, and approval cannot be undone here.</p>
        </ConfirmDialog>
      ) : null}
      {returning ? <ReturnDialog person={audit.person} who={who} audit={S.audit.toLowerCase()} onClose={() => setReturning(false)} onReturn={returnToAuditor} /> : null}
      {moving ? (
        <RescheduleDialog S={S} audit={audit as ApiAudit} onClose={() => setMoving(false)} remote={remote}
          people={can(user, 'audits.viewAll') ? (d) => availabilityOn(S, { ...sd, audits: sd.audits.filter((x) => x.id !== audit.id) }, d, ops.leave).map((p) => ({ ...p, userId: auditors.find((a) => a.name === p.name)?.userId })) : undefined}
          onSaved={(res) => { replace(res); setMoving(false); toast(`${audit.ref} moved to ${fmtDate(res.date)}.`); }} />
      ) : null}
    </>
  );
}
