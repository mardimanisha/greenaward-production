'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { elKey, secKey, type Answer, type AuditStatus, type Engine, type Question, type SchemeKey } from '@gaf/checklist-schema';
import { scoreAudit, type ElementScore } from '@gaf/scoring-engine';
import { useWorkspace } from '@/lib/platform';
import { approveAudit, returnAudit, saveAnswer, loadFindings, saveEngines, setFinding, startAudit, submitAudit, outbox, setSimulatedOffline, type ApiAudit } from '@/lib/api-data';
import { fmtDate, NEGATIVE, statusHelp, statusLabel, statusTone } from '@/lib/format';
import { routes } from '@/lib/routes';
import { can, canFill, seesAudit } from '@/lib/access';
import { atName, personFor, typeName, type Part } from '@/lib/schemes';
import { ItemCard } from './ItemCard';
import { ElementHead } from './ElementHead';
import { RescheduleDialog } from './RescheduleDialog';
import { EngineTable } from './EngineTable';
import { usePrintJob } from './ChecklistPrint';
import { ScorePanel } from './ScorePanel';
import { useT } from '@/lib/i18n';
import { AdminActions } from '@/components/shell/admin';
import { BackLink } from '@/components/BackLink';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { usePageTitle } from '@/components/use-page-title';
import { briefName } from '@/features/operations/reportKinds';
import { ReturnDialog } from './ReturnDialog';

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
  const { S, sd, ix, user, update, toast, remote } = useWorkspace(scheme);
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
  const [attention, setAttention] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [moving, setMoving] = useState(false);
  const [approving, setApproving] = useState(false);
  const [returning, setReturning] = useState(false);
  const contentRef = useRef<HTMLDivElement>(null);
  const scoreRef = useRef<HTMLDivElement>(null);
  /* Hooks stay above the early returns below, so every render calls them in the same order. */
  const confirmRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (confirm) confirmRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, [confirm]);
  usePageTitle(audit ? `${audit.ref} ${S.vessels.find((v) => v.id === audit.vesselId)?.name ?? ''}`.trim() : S.audit);
  const focusId = focus?.q ? `q-${focus.q}` : focus?.el ? `el-${focus.el}` : null;
  const toFocus = () => { if (focusId) document.getElementById(focusId)?.scrollIntoView({ block: 'start', behavior: 'smooth' }); };
  /* Scroll to the highlighted requirement once it has rendered. It stays in its place: the checklist order never changes. */
  useEffect(() => {
    if (!focusId) return;
    const t = window.setTimeout(() => document.getElementById(focusId)?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 80);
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
  const printSheet = (blank: boolean) => pdf.print({
    title: `${cl?.name ?? 'Checklist'}${cl ? ` · v${cl.version}` : ''}`,
    meta: [[S.unit, blank ? '' : vessel.name], [S.idLabel, blank ? '' : vessel.ref], [atName(S, audit.auditType), blank ? '' : audit.ref], [who, blank ? '' : audit.person], ['Date', blank ? '' : fmtDate(audit.date)]],
    questions: r.qs, answers: blank ? undefined : audit.answers, engines: blank ? [] : audit.engines, engineNotes: audit.engineNotes,
    engine: scheme === 'inland' && !!cl?.engine, blank,
  });
  const locked = audit.status === 'Submitted' || audit.status === 'Approved';
  /* Only the assigned surveyor (or an administrator) changes answers; everyone else who can open it reads it. */
  const filler = canFill(user, audit);
  /* Planning comes first: the audit is planned, then the person doing it starts it. Answers open once it has started. */
  const notStarted = audit.status === 'Planned';
  const readOnly = locked || !filler || notStarted;
  /* The live score (ranking points, minimums, elements below minimum) is shown only to reviewers, so it cannot bias the auditor while filling the sheet. */
  const showScore = can(user, 'audits.review');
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
  const setAnswer = (qid: string, patch: Partial<Answer>) => {
    if (readOnly && !(findingOpen && Object.keys(patch).every((k) => k === 'finding'))) return;
    const next = { ...(audit.answers[qid] ?? {}), ...patch };
    update((d) => ({ ...d, audits: d.audits.map((a) => (a.id !== audit.id ? a : { ...a, status: touched(a.status), answers: { ...a.answers, [qid]: next } })) }));
    if (remote) {
      // A finding is its own record on the server; the answer carries only the value, remark and photos.
      if ('finding' in patch) setFinding(audit.id, qid, patch.finding ?? null).then(() => loadFindings(audit.id)).then((findings) => update((d) => ({ ...d, audits: d.audits.map((a) => (a.id === audit.id ? { ...a, findings } as typeof a : a)) }))).catch((e) => { fail(e); setAnswerLocal(qid, { finding: audit.answers[qid]?.finding ?? null }); });
      if ('v' in patch || 'remark' in patch || 'photos' in patch) saveAnswer(audit.id, qid, next).then((res) => { if (res) setStatus(res.status); }).catch(fail);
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
  /* The API only accepts a complete sheet, so say so straight away instead of opening a confirmation that would end in a refusal. */
  const requestSubmit = () => {
    if (remote && unanswered > 0) { toast(`Cannot submit yet: ${unanswered} requirement${unanswered > 1 ? 's are' : ' is'} still unanswered. Answer every requirement, then submit.`, 'error'); return; }
    setConfirm(true);
  };
  /* Shown at the top of the page in the laptop view and inside the phone frame in the field-app view, so it is always on screen. */
  const confirmBar = (
    <div className="confirm" ref={confirmRef}>
      <span>{unanswered ? `${unanswered} requirement${unanswered > 1 ? 's are' : ' is'} still unanswered. Submit anyway?` : 'Everything is answered. Submit for review?'} Submitting locks the sheet.</span>
      <span style={{ display: 'flex', gap: 8 }}><button className="btn" onClick={() => setConfirm(false)}>Keep working</button><button className="btn primary" onClick={submit}>Submit</button></span>
    </div>
  );

  /* parts, sections and elements present in this checklist */
  const parts = S.parts.filter((p) => (p.id === 'engine' ? !!cl?.engine : r.qs.some((q) => q.type === p.id)));
  const partQs = r.qs.filter((q) => q.type === part);
  const sections: { key: string; code: string; name: string; n: number; done: number }[] = [];
  for (const q of partQs) {
    const k = groupKey(q);
    if (sections.some((s) => s.key === k)) continue;
    const meta = scheme === 'sea' ? ix.sec.get(k) : ix.el.get(k);
    const qs = partQs.filter((x) => groupKey(x) === k);
    sections.push({ key: k, code: q.section, name: meta?.name ?? q.section, n: qs.length, done: qs.filter((x) => audit.answers[x.id]?.v).length });
  }
  const curSec = sections.some((s) => s.key === sec) ? sec : sections[0]?.key;
  const secQs = partQs.filter((q) => groupKey(q) === curSec);
  const elementKeys = [...new Set(secQs.map(elKey))];
  const elScore = new Map(r.els.map((e) => [e.key, e]));
  const choosePart = (p: PartId) => { setPart(p); setSec(null); };
  /* Choose a section and bring its first requirement into view (the bar sits at the end of the long list on tablets and phones). */
  const pickSection = (k: string) => { setSec(k); contentRef.current?.scrollIntoView({ block: 'start' }); };
  const secIndex = sections.findIndex((s) => s.key === curSec);
  const prevSec = sections[secIndex - 1];
  const nextSec = sections[secIndex + 1];
  const jump = (e: ElementScore) => { setPart('ranking'); setSec(scheme === 'sea' ? `${e.key.split('|').slice(0, 2).join('|')}|${e.section}` : e.key); };
  /* Requirements that need attention: a finding is raised, or the answer is negative. */
  const needs = r.qs.filter((q) => { const a = audit.answers[q.id]; return !!a?.finding || (!!a?.v && NEGATIVE.has(a.v)); });
  const needEls = [...new Set(needs.map(elKey))];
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

  const attentionList = (compact: boolean) => (
    <div className="qlist">
      {needs.length ? needEls.map((k) => {
        const el = ix.el.get(k) ?? { code: k.split('|')[2], name: '' };
        const qs = needs.filter((q) => elKey(q) === k);
        return (
          <div key={k} className="el">
            <ElementHead el={el} score={showScore && qs[0].type === 'ranking' ? elScore.get(k) : undefined} compact={compact} />
            {qs.map((q) => <ItemCard key={q.id} S={S} q={q} a={audit.answers[q.id]} locked={readOnly} findingOpen={findingOpen} onChange={(patch) => setAnswer(q.id, patch)} onLocate={() => locate(q)} />)}
          </div>
        );
      }) : <div className="empty card">Nothing needs attention: no findings raised and no negative answers yet.</div>}
    </div>
  );

  const body = (compact: boolean) => attention ? attentionList(compact) : part === 'engine'
    ? <EngineTable engines={audit.engines} onChange={setEngines} locked={readOnly} compact={compact} notes={audit.engineNotes} onNotes={setEngineNotes} previous={previousEngines} />
    : (
      <div className="qlist">
        {elementKeys.map((k) => {
          const el = ix.el.get(k) ?? { code: k.split('|')[2], name: '' };
          return (
            <div key={k} id={`el-${k}`} className={`el${focus?.el === k ? ' focus' : ''}`}>
              <ElementHead el={el} score={showScore && part === 'ranking' ? elScore.get(k) : undefined} compact={compact} />
              {secQs.filter((q) => elKey(q) === k).map((q) => (
                <ItemCard key={q.id} S={S} q={q} a={audit.answers[q.id]} locked={readOnly} findingOpen={findingOpen} focused={focus?.q === q.id} onChange={(patch) => setAnswer(q.id, patch)} />
              ))}
            </div>
          );
        })}
      </div>
    );

  const filterSeg = (
    <div className="seg attention-seg" role="group" aria-label="Show requirements">
      <button className={!attention ? 'on' : ''} onClick={() => setAttention(false)}>All requirements</button>
      <button className={attention ? 'on' : ''} onClick={() => setAttention(true)}>Needs attention <span className={`count${needs.length ? ' hot' : ''}`}>{needs.length}</span></button>
    </div>
  );

  return (
    <>
      {pdf.node(S, ix)}
      <div className="audit-head">
        <div className="page-head">
          <div>
            <BackLink href={routes.audits(scheme)} label={(can(user, 'audits.viewAll') ? S.audits : `my ${S.audits}`).toLowerCase()} />
            <div className="small mono muted">{audit.ref}</div>
            <h1>{vessel.name} · {atName(S, audit.auditType)}</h1>
            <div className="audit-meta" style={{ marginTop: 6 }}>
              <span>{typeName(S, vessel.type)}</span><span>{vessel.company}</span><span>{who}: <b>{audit.person}</b></span><span>{fmtDate(audit.date)}</span>
              <span>Checklist: <b>{cl?.name ?? '–'}</b> <span className="mono">v{cl?.version}</span> (this version is fixed for this {S.audit.toLowerCase()})</span>
            </div>
          </div>
          <span className={`pill status lg ${statusTone(audit.status)}`} role="status" title={statusHelp(audit.status)}>{statusLabel(audit.status)}</span>
        </div>
        <div className="audit-tools">
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            {/* The drawn phone and the offline switch are for demonstrations. In live use the sheet itself works on a phone and notices a lost connection. */}
            {!remote ? <div className="seg device-toggle" role="group" aria-label="Device">
              {(['laptop', 'app'] as const).map((k) => <button key={k} className={mode === k ? 'on' : ''} onClick={() => setMode(k)}>{k === 'laptop' ? t('sheet.laptop') : t('sheet.app')}</button>)}
            </div> : null}
            {filler ? <>
              <span className={`conn ${online ? 'on' : 'off'}`} role="status">{online ? t('sheet.online') : t('sheet.offlineQueued', { n: queue })}</span>
              {!remote ? <button className="btn" onClick={toggleOnline} aria-pressed={!online}>{online ? t('sheet.goOffline') : t('sheet.reconnect')}</button> : null}
            </> : null}
            {filterSeg}
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button className="btn" onClick={() => printSheet(false)} >Print or save as PDF</button>
            <button className="btn" onClick={() => printSheet(true)} title="A blank copy of this checklist to fill in by hand">Print a blank copy</button>
            {!readOnly ? <button className="btn primary" onClick={requestSubmit}>Submit for review</button> : null}
            {audit.status === 'Submitted' && can(user, 'audits.review') ? (
              <>
                <button className="btn" onClick={() => setReturning(true)}>Return to {who.toLowerCase()}</button>
                <button className="btn primary" onClick={() => setApproving(true)}>Approve and email client</button>
              </>
            ) : null}
          </div>
          <AdminActions row>
            <Link className="btn" href={routes.brief(scheme, audit.id)}>{briefName(S, audit)}</Link>
            {remote && can(user, 'audits.plan') && (audit.status === 'Planned' || audit.status === 'In progress') ? <button className="btn" onClick={() => setMoving(true)}>Change date or place</button> : null}
            {can(user, 'reports.write') || can(user, 'audits.plan') ? <Link className="btn" href={routes.reports(scheme)}>All reports</Link> : null}
          </AdminActions>
        </div>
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
              <b>Finding{focusAnswer?.finding ? ` · ${focusAnswer.finding}` : focusScore ? ' · Major' : ''}:</b>{' '}
              {focusQuestion ? <><span className="mono">{focusQuestion.code}</span> {focusQuestion.text}</> : <><span className="mono">{focusElement?.code}</span> {focusElement?.name}{showScore && focusScore ? `: ${focusScore.score} of ${focusScore.min} minimum points` : ''}</>}
            </span>
            <span style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button className="btn sm" onClick={toFocus}>Go to it</button>
              <Link className="btn sm" href={routes.findings(scheme)}>Back to findings</Link>
              <button className="btn sm ghost" onClick={() => setFocus(null)}>Clear</button>
            </span>
          </div>
        ) : null}
        {attention ? (
          <div className="status-banner brand" role="status">
            <span className="sb-ico" aria-hidden="true"><i>{needs.length}</i></span>
            <span className="sb-msg"><b>Needs attention:</b> {needs.length} requirement{needs.length === 1 ? '' : 's'} with a finding raised or a negative answer, across all parts.</span>
            <button className="btn sm" onClick={() => setAttention(false)}>Show all requirements</button>
          </div>
        ) : null}
        {confirm && mode === 'laptop' ? confirmBar : null}
        {mode === 'laptop' && !attention ? (
          <div className="parts" role="tablist" aria-label="Parts of the checklist">
            {parts.map((p) => { const [done, n] = partProgress(p.id); return (
              <button key={p.id} id={`part-${p.id}`} role="tab" aria-controls="part-panel" aria-selected={part === p.id} className={`part${part === p.id ? ' on' : ''}`} onClick={() => choosePart(p.id)} title={p.hint}>{p.name} <span className="mono small muted">{done}/{n}</span></button>
            ); })}
          </div>
        ) : null}
      </div>

      {mode === 'laptop' ? (
        <div className={`audit-grid${part === 'engine' || attention ? ' noside' : ''}${showScore ? '' : ' noscore'}`}>
          {part === 'engine' || attention ? null : (
            <nav className="secnav" aria-label="Sections">
              {sections.map((s) => (
                <button key={s.key} className={curSec === s.key ? 'on' : ''} onClick={() => setSec(s.key)} title={s.name}>
                  <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}><span className="mono muted">{s.code}</span> {s.name}</span>
                  <span className="c">{s.done}/{s.n}</span>
                </button>
              ))}
            </nav>
          )}
          <div ref={contentRef} className="sheet-content" id="part-panel" role={attention ? undefined : 'tabpanel'} aria-labelledby={attention ? undefined : `part-${part}`}>
            {!attention && part !== 'engine' && sections.length ? <div className="small muted">{S.parts.find((p) => p.id === part)?.hint}</div> : null}
            {body(false)}
            {/* Tablets and phones: the section list is hidden, so this bar stays at the bottom of the screen to move between sections and show the score. */}
            <div className="sheet-bar" role="navigation" aria-label="Sections and score">
              {!attention && part !== 'engine' && sections.length ? (
                <div className="sheet-bar-nav">
                  <button className="btn icon" aria-label="Previous section" disabled={!prevSec} onClick={() => prevSec && pickSection(prevSec.key)}>‹</button>
                  <select className="input" aria-label="Section" value={curSec ?? ''} onChange={(e) => pickSection(e.target.value)}>
                    {sections.map((s) => <option key={s.key} value={s.key}>{s.code} {s.name} ({s.done}/{s.n})</option>)}
                  </select>
                  <button className="btn icon" aria-label="Next section" disabled={!nextSec} onClick={() => nextSec && pickSection(nextSec.key)}>›</button>
                </div>
              ) : null}
              {showScore ? (
                <button className="sheet-bar-score" onClick={() => scoreRef.current?.scrollIntoView({ block: 'start' })} aria-label="Show the full score" title={r.result}>
                  <span className={`tone-dot ${r.tone}`} aria-hidden="true" /><span className={`pill ${r.tone}`}>{r.result}</span><span className="num muted">{r.answered}/{r.total}</span>
                </button>
              ) : <span className="sheet-bar-score num muted" aria-label="Answered">{r.answered}/{r.total} answered</span>}
            </div>
          </div>
          {showScore ? <div ref={scoreRef} className="score-wrap"><ScorePanel S={S} r={r} ix={ix} onJump={jump} /></div> : null}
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
            <div className="app-head"><span className="s">Green Award field app · {S.name}</span><span className="t">{vessel.name}</span><span className="s">{atName(S, audit.auditType)} · {cl ? `${cl.name} v${cl.version}` : ''}</span></div>
            <div className="app-score">{showScore ? <span className={`pill ${r.tone}`}>{r.result}</span> : <span className="small muted">Answered</span>}<span className="muted num">{r.answered}/{r.total}</span></div>
            <div className="app-cats">
              {parts.map((p) => <button key={p.id} className={`chip${!attention && part === p.id ? ' on' : ''}`} onClick={() => { setAttention(false); choosePart(p.id); }}>{p.name}</button>)}
              <button className={`chip${attention ? ' on' : ''}`} onClick={() => setAttention(!attention)}>Needs attention ({needs.length})</button>
            </div>
            {!attention && part !== 'engine' ? (
              <div style={{ padding: '8px 12px', background: 'var(--surface)', borderBottom: '1px solid var(--line)' }}>
                <select className="input" id="phone-sec" aria-label="Section" value={curSec ?? ''} onChange={(e) => setSec(e.target.value)}>
                  {sections.map((s) => <option key={s.key} value={s.key}>{s.code} {s.name} ({s.done}/{s.n})</option>)}
                </select>
              </div>
            ) : null}
            <div className="app-body">{body(true)}</div>
            {confirm ? <div className="app-confirm">{confirmBar}</div> : null}
            <div className="app-foot"><button className="btn" onClick={toggleOnline}>{online ? 'Go offline' : 'Reconnect and sync'}</button>{!readOnly ? <button className="btn primary" onClick={requestSubmit}>Submit</button> : null}</div>
          </div></div>
          <div className="phone-note">
            <h2>Same {S.audit.toLowerCase()}, same checklist, on the phone</h2>
            <p className="muted">This is the field app view of {audit.ref}. It loads the same pinned checklist and the same answers as the laptop view, and scores them with the same code.</p>
            {showScore ? <ScorePanel S={S} r={r} ix={ix} onJump={jump} /> : null}
          </div>
        </div>
      )}
      {approving ? (
        <ConfirmDialog title={`Approve ${audit.ref}?`} confirm="Approve and email client" onClose={() => setApproving(false)} onConfirm={approve}>
          <p>Result: <b>{r.result}</b></p>
          <p>The result and the findings are emailed to the main contacts of {vessel.name} and {vessel.company}.</p>
          <p>The answers can no longer change after this, and approval cannot be undone here.</p>
        </ConfirmDialog>
      ) : null}
      {returning ? <ReturnDialog person={audit.person} who={who} audit={S.audit.toLowerCase()} onClose={() => setReturning(false)} onReturn={returnToAuditor} /> : null}
      {moving ? (
        <RescheduleDialog S={S} audit={audit as ApiAudit} onClose={() => setMoving(false)}
          onSaved={(res) => { replace(res); setMoving(false); toast(`${audit.ref} moved to ${fmtDate(res.date)}.`); }} />
      ) : null}
    </>
  );
}
