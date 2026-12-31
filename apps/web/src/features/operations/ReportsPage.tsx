'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Fragment, useState } from 'react';
import type { Audit, SchemeKey } from '@gaf/checklist-schema';
import { useSort } from '@/components/useSort';
import { PageHead } from '@/components/PageHead';
import { ListToolbar, SearchField, Segments } from '@/components/ListToolbar';
import { can, visibleAudits } from '@/lib/access';
import { useAuditDocuments } from '@/lib/audit-documents';
import { fmtDate, statusHelp, statusLabel, statusTone } from '@/lib/format';
import { useWorkspace } from '@/lib/platform';
import { routes } from '@/lib/routes';
import { atName } from '@/lib/schemes';
import { LockIcon } from './LockIcon';
import { DOC_KINDS, DOC_STATE_KEY, docName, docReady, docState, type DocKind } from './reportKinds';

type Show = 'all' | 'todo' | 'waiting' | 'done';
const HEAD: Record<DocKind, string> = { agenda: 'Agenda', note: 'Note', report: 'Report', letter: 'Letter (SLT)' };
const short = (d: string) => fmtDate(d).replace(/ \d{4}$/, '');

/** Agendas, survey notes, survey reports and certification letters for each audit. */
export function ReportsPage({ scheme }: { scheme: SchemeKey }) {
  const { S, sd, user } = useWorkspace(scheme);
  const { stateOf } = useAuditDocuments(scheme);
  const [show, setShow] = useState<Show>('all');
  const [q, setQ] = useState('');
  const letters = can(user, 'certificates.issue');
  const kinds: DocKind[] = DOC_KINDS.filter((k) => k !== 'letter' || letters || can(user, 'audits.viewAll'));
  const own = !can(user, 'audits.viewAll');
  const needle = q.trim().toLowerCase();
  const audits = visibleAudits(user, sd.audits).sort((a, b) => b.date.localeCompare(a.date))
    .filter((a) => !needle || `${S.vessels.find((x) => x.id === a.vesselId)?.name ?? ''} ${a.ref} ${a.person}`.toLowerCase().includes(needle));

  /* To do: a document can be prepared or sent now. Waiting: what is left is locked until a step. Done: every document is done. */
  const groupOf = (a: Audit): Exclude<Show, 'all'> => {
    const st = stateOf(a);
    if (kinds.some((k) => docReady(a, k).ok && !st[DOC_STATE_KEY[k]])) return 'todo';
    return kinds.every((k) => st[DOC_STATE_KEY[k]]) ? 'done' : 'waiting';
  };
  /** The one line that says what is left for the audit. */
  const leftOf = (a: Audit): { text: string; tone?: 'warn' } => {
    const st = stateOf(a);
    const states = kinds.map((k) => docState(a, k, st[DOC_STATE_KEY[k]]));
    const toSend = states.filter((s) => s.key === 'send').length;
    if (toSend) return { text: `${toSend} document${toSend === 1 ? '' : 's'} to ${toSend === 1 && states.find((s) => s.key === 'send')!.label === 'Hand over' ? 'hand over' : 'send'}`, tone: 'warn' };
    if (states.every((s) => s.key === 'sent')) return { text: 'All done' };
    if (a.status === 'Submitted') return { text: 'Waiting for approval' };
    if (states.some((s) => s.key === 'draft')) return { text: 'Report in draft' };
    return { text: a.status === 'Planned' ? `Waiting for the ${S.audit.toLowerCase()} to start` : 'Waiting for approval' };
  };
  /** What a row opens: the first document this person can send now, otherwise all documents of the audit. */
  const hrefOf = (a: Audit) => {
    const st = stateOf(a);
    const next = kinds.find((k) => (k !== 'letter' || letters) && docState(a, k, st[DOC_STATE_KEY[k]]).key === 'send');
    return next ? routes.reportDoc(scheme, a.id, next) : `${routes.auditSheet(scheme, a.id)}&tab=documents`;
  };
  const count = (s: Show) => (s === 'all' ? audits.length : audits.filter((a) => groupOf(a) === s).length);
  const rows = audits.filter((a) => show === 'all' || groupOf(a) === show);
  const sort = useSort<Audit>();
  const router = useRouter();
  const ORDER = ['locked', 'draft', 'final', 'send', 'sent'];
  const noun = (n: number) => `${n} ${S.audit.toLowerCase()}${n === 1 ? '' : 's'}`;

  return (
    <>
      <PageHead icon="file" title={`${S.audit} reports`} sub={own
        ? `Documents for your ${S.audits.toLowerCase()}: the agenda you send before, the note you hand over at the end, and the report the client gets after approval.`
        : `Agendas, notes and reports for every ${S.audit.toLowerCase()}${letters ? ', and the certification letter (SLT) once approved' : ''}.`} />
      <ListToolbar count={noun(rows.length)} onClear={needle || show !== 'all' ? () => { setQ(''); setShow('all'); } : undefined}>
        <SearchField value={q} onChange={setQ} label="Search reports" placeholder={`Search ${S.unit.toLowerCase()}, reference or person`} />
        <Segments label="Show" value={show} onChange={setShow} options={([['all', 'All'], ['todo', 'To do'], ['waiting', 'Waiting'], ['done', 'Done']] as [Show, string][]).map(([id, label]) => ({ id, label, count: count(id) }))} />
      </ListToolbar>
      <div className="tablewrap">
        <table className="ux-reports">
          <thead><tr>{sort.th(S.audit, (a) => S.vessels.find((x) => x.id === a.vesselId)?.name)}{sort.th('Status', (a) => statusLabel(a.status))}{kinds.map((k) => <Fragment key={k}>{sort.th(HEAD[k], (a) => { const d = docState(a, k, stateOf(a)[DOC_STATE_KEY[k]]); return `${ORDER.indexOf(d.key)} ${d.date ?? ''}`; }, { steps: ['Not started', 'Sent'] })}</Fragment>)}</tr></thead>
          <tbody>
            {sort.rows(rows).map((a) => {
              const v = S.vessels.find((x) => x.id === a.vesselId);
              const st = stateOf(a);
              const left = leftOf(a);
              const open = hrefOf(a);
              return (
                <tr key={a.id} className="click" onClick={(e) => { if (!(e.target as HTMLElement).closest('a, button')) router.push(open); }}>
                  <td>
                    <Link className="ux-rowlink" href={open} style={{ fontWeight: 600 }}>{v?.name}</Link>
                    <div className="small muted">{a.ref} · {atName(S, a.auditType)} · {fmtDate(a.date)}{own ? '' : ` · ${a.person}`}</div>
                    <div className={`small${left.tone ? ' ux-left' : ''}`}>{left.text}</div>
                  </td>
                  <td><span className={`pill status ${statusTone(a.status)} nowrap`} title={statusHelp(a.status)}>{statusLabel(a.status)}</span></td>
                  {kinds.map((k) => {
                    const raw = docState(a, k, st[DOC_STATE_KEY[k]]);
                    /* Only whoever issues certificates sends the letter; others see that it is ready. */
                    const s = raw.key === 'send' && k === 'letter' && !letters ? { key: 'final' as const, label: 'Ready' } : raw;
                    const href = routes.reportDoc(scheme, a.id, k);
                    const name = docName(S, a, k);
                    return (
                      <td key={k} className="nowrap">
                        {s.key === 'sent' ? <Link className="pill status good" href={href} title={`${name}: ${s.label.toLowerCase()} ${fmtDate(s.date!)}`}>{s.label} {short(s.date!)}</Link>
                          : s.key === 'send' ? <Link className="btn sm" href={href} title={name}>{s.label}</Link>
                          : s.key === 'locked' ? <span className="small muted ux-lock" title={`${name} can be prepared ${docReady(a, k).why?.toLowerCase() ?? s.label}`}><LockIcon />{s.label}</span>
                          : <Link className={`ux-doc ${s.key}`} href={href} title={s.key === 'final' ? `${name}: final, sent after approval` : `${name}: draft until the ${S.audit.toLowerCase()} is submitted`}>{s.label}</Link>}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
            {!rows.length ? <tr><td colSpan={2 + kinds.length} className="empty">{needle ? 'No reports match this search.' : show === 'todo' ? 'Nothing to prepare.' : show === 'all' ? `No ${S.audits.toLowerCase()} yet.` : 'Nothing here.'}</td></tr> : null}
          </tbody>
        </table>
      </div>
    </>
  );
}
