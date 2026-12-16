'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { SchemeKey } from '@gaf/checklist-schema';
import { PageHead } from '@/components/PageHead';
import { can, visibleAudits } from '@/lib/access';
import { useAuditDocuments } from '@/lib/audit-documents';
import { fmtDate, statusHelp, statusLabel, statusTone } from '@/lib/format';
import { useWorkspace } from '@/lib/platform';
import { routes } from '@/lib/routes';
import { atName } from '@/lib/schemes';
import { DOC_KINDS, DOC_STATE_KEY, docName, docReady, type DocKind } from './reportKinds';

/** Agendas, survey notes, survey reports and certification letters for each audit. */
export function ReportsPage({ scheme }: { scheme: SchemeKey }) {
  const { S, sd, user } = useWorkspace(scheme);
  const { stateOf } = useAuditDocuments(scheme);
  const [show, setShow] = useState<'todo' | 'all'>('todo');
  const letters = can(user, 'certificates.issue');
  const kinds: DocKind[] = DOC_KINDS.filter((k) => k !== 'letter' || letters || can(user, 'audits.viewAll'));
  const audits = visibleAudits(user, sd.audits).sort((a, b) => b.date.localeCompare(a.date));
  const open = (id: string, k: DocKind) => { const a = sd.audits.find((x) => x.id === id)!; return docReady(a, k).ok && !stateOf(a)[DOC_STATE_KEY[k]]; };
  const rows = audits.filter((a) => show === 'all' || kinds.some((k) => open(a.id, k)));
  const own = !can(user, 'audits.viewAll');

  return (
    <>
      <PageHead icon="file" title="Reports" sub={own
        ? `Documents for your ${S.audits.toLowerCase()}: the agenda you send before, the note you hand over at the end, and the report the client gets after approval.`
        : `Agendas, notes and reports for every ${S.audit.toLowerCase()}${letters ? ', and the certification letter (SLT) once approved' : ''}.`} />
      <div className="toolbar">
        <div className="seg" role="group" aria-label="Show">
          <button className={show === 'todo' ? 'on' : ''} onClick={() => setShow('todo')}>To do</button>
          <button className={show === 'all' ? 'on' : ''} onClick={() => setShow('all')}>All</button>
        </div>
        <span className="small muted">{rows.length} {S.audit.toLowerCase()}{rows.length === 1 ? '' : 's'}</span>
      </div>
      <div className="tablewrap">
        <table>
          <thead><tr><th>{S.audit}</th><th>Status</th>{kinds.map((k) => <th key={k}>{k === 'agenda' ? 'Agenda' : k === 'note' ? 'Note' : k === 'report' ? 'Report' : 'Letter (SLT)'}</th>)}</tr></thead>
          <tbody>
            {rows.map((a) => {
              const v = S.vessels.find((x) => x.id === a.vesselId);
              const st = stateOf(a);
              return (
                <tr key={a.id}>
                  <td><Link href={routes.brief(scheme, a.id)} style={{ fontWeight: 600 }}>{v?.name}</Link><div className="small muted">{a.ref} · {atName(S, a.auditType)} · {fmtDate(a.date)}{own ? '' : ` · ${a.person}`}</div></td>
                  <td><span className={`pill status ${statusTone(a.status)}`} title={statusHelp(a.status)}>{statusLabel(a.status)}</span></td>
                  {kinds.map((k) => {
                    const done = st[DOC_STATE_KEY[k]];
                    const r = docReady(a, k);
                    return (
                      <td key={k}>
                        {done ? <Link className="pill status good" href={routes.reportDoc(scheme, a.id, k)} title={docName(S, a, k)}>Done {fmtDate(done)}</Link>
                          : r.ok ? <Link className="btn sm" href={routes.reportDoc(scheme, a.id, k)} title={docName(S, a, k)}>Prepare</Link>
                          : <span className="small muted">{r.why}</span>}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
            {!rows.length ? <tr><td colSpan={2 + kinds.length} className="empty">{show === 'todo' ? 'Nothing to prepare.' : `No ${S.audits.toLowerCase()} yet.`}</td></tr> : null}
          </tbody>
        </table>
      </div>
    </>
  );
}
