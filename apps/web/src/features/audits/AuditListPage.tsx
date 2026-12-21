'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useRouter } from '@/lib/nav-progress';
import { useMemo, useState } from 'react';
import type { AuditStatus, SchemeKey } from '@gaf/checklist-schema';
import { scoreAudit } from '@gaf/scoring-engine';
import { Icon } from '@/components/Icon';
import { PageHead } from '@/components/PageHead';
import { useWorkspace } from '@/lib/platform';
import { fmtDate, statusHelp, statusLabel, statusTone } from '@/lib/format';
import { routes } from '@/lib/routes';
import { can, visibleAudits } from '@/lib/access';
import { atName, typeName } from '@/lib/schemes';
import { currentCerts } from '@/lib/operations';
import { useOps } from '@/lib/ops-store';
import { SharedCalendar } from './SharedCalendar';

const STATUSES: AuditStatus[] = ['Planned', 'In progress', 'Submitted', 'Approved'];

export function AuditListPage({ scheme }: { scheme: SchemeKey }) {
  const { S, sd, ix, user } = useWorkspace(scheme);
  const mine = !can(user, 'audits.viewAll');
  /* The live result is for reviewers only, so it cannot bias the auditor (same rule as the audit sheet). */
  const showScore = can(user, 'audits.review');
  const router = useRouter();
  const { ops } = useOps();
  const certOf = useMemo(() => currentCerts(S, ops, sd), [S, ops, sd]);
  const [calendar, setCalendar] = useState(useSearchParams().get('view') === 'calendar');
  const [status, setStatus] = useState('all');
  const [type, setType] = useState('all');
  const [q, setQ] = useState('');
  /* Inland: regular inland vessels, river cruise vessels or river cruise terminals. */
  const [kind, setKind] = useState('all');
  const all = visibleAudits(user, sd.audits);
  const kindOf = (vt: string) => (vt === 'cruise' || vt === 'terminal' ? vt : 'inland');
  const kindCount = (k: string) => all.filter((a) => kindOf(S.vessels.find((x) => x.id === a.vesselId)?.type ?? '') === k).length;
  const rows = all
    .filter((a) => (status === 'all' || a.status === status) && (type === 'all' || a.auditType === type))
    .filter((a) => kind === 'all' || kindOf(S.vessels.find((x) => x.id === a.vesselId)?.type ?? '') === kind)
    .filter((a) => { const v = S.vessels.find((x) => x.id === a.vesselId)!; return !q || `${v.name} ${a.ref} ${v.company}`.toLowerCase().includes(q.toLowerCase()); });

  return (
    <>
      <PageHead icon="clipboard" title={mine ? `My ${S.audits.toLowerCase()}` : S.audits} sub={mine ? `${S.audits} assigned to you. Every ${S.audit.toLowerCase()} keeps the checklist version it started with.` : `Every ${S.audit.toLowerCase()} keeps the checklist version it started with.`}>
        {can(user, 'audits.plan') ? <Link className="btn primary" href={routes.newAudit(scheme)}><Icon n="plus" s={16} />Plan {S.audit.toLowerCase()}</Link> : null}
      </PageHead>
      <div className="seg" role="group" aria-label="View" style={{ justifySelf: 'start' }}>
        <button type="button" className={calendar ? '' : 'on'} aria-pressed={!calendar} onClick={() => setCalendar(false)}>{mine ? `My ${S.audits.toLowerCase()}` : 'List'}</button>
        <button type="button" className={calendar ? 'on' : ''} aria-pressed={calendar} onClick={() => setCalendar(true)}>Shared calendar</button>
      </div>
      {calendar ? <SharedCalendar scheme={scheme} /> : <>
      <div className="toolbar">
        <input className="input" id="aq" aria-label={`Search ${S.audits.toLowerCase()}`} placeholder={`Search ${S.unit.toLowerCase()}, reference, company`} value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="input" id="ast" aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="all">All statuses</option>{STATUSES.map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}
        </select>
        <select className="input" id="aat" aria-label={`${S.audit} type`} value={type} onChange={(e) => setType(e.target.value)}>
          <option value="all">All {S.audit.toLowerCase()} types</option>{S.auditTypes.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        {scheme === 'inland' ? (
          <select className="input" id="akind" aria-label="Vessel kind" value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="all">All vessels and terminals</option>
            <option value="inland">Inland vessels ({kindCount('inland')})</option>
            <option value="cruise">River cruise vessels ({kindCount('cruise')})</option>
            <option value="terminal">River cruise terminals ({kindCount('terminal')})</option>
          </select>
        ) : null}
      </div>
      <div className="tablewrap">
        <table>
          <thead><tr><th>Reference</th><th>{S.unit}</th><th>{S.audit} type</th><th>Checklist</th><th>{scheme === 'sea' ? 'Auditor or surveyor' : S.person}</th><th>Date</th><th>Certificate issued</th><th>Progress</th>{showScore ? <th>Result</th> : null}<th>Status</th></tr></thead>
          <tbody>
            {rows.map((a) => {
              const v = S.vessels.find((x) => x.id === a.vesselId)!;
              const cl = sd.checklists.find((c) => c.id === a.checklistId);
              const r = scoreAudit(scheme, ix, cl, a, v);
              return (
                <tr key={a.id} className="click" onClick={() => router.push(routes.auditSheet(scheme, a.id))}>
                  <td className="mono small"><Link href={routes.auditSheet(scheme, a.id)} onClick={(e) => e.stopPropagation()}>{a.ref}</Link></td>
                  <td><div style={{ fontWeight: 600 }}>{v.name}</div><div className="small muted">{typeName(S, v.type)}</div></td>
                  <td>{atName(S, a.auditType)}</td>
                  <td className="small">{cl?.name ?? '–'} <span className="mono muted">{cl ? `v${cl.version}` : ''}</span></td>
                  <td>{a.person}</td>
                  <td className="num">{fmtDate(a.date)}</td>
                  <td className="num small">{certOf.get(a.vesselId) ? fmtDate(certOf.get(a.vesselId)!.issued) : <span className="muted">–</span>}</td>
                  <td style={{ minWidth: 110 }}><div className="bar"><i style={{ width: `${r.total ? (r.answered / r.total) * 100 : 0}%` }} /></div><div className="small muted num">{r.answered}/{r.total}</div></td>
                  {showScore ? <td>{r.answered ? <span className={`pill ${r.tone}`}>{r.result}</span> : <span className="muted">–</span>}</td> : null}
                  <td><span className={`pill status ${statusTone(a.status)}`} title={statusHelp(a.status)}>{statusLabel(a.status)}</span></td>
                </tr>
              );
            })}
            {!rows.length ? <tr><td colSpan={showScore ? 10 : 9} className="empty">{all.length ? `No ${S.audits.toLowerCase()} match these filters.` : can(user, 'audits.plan') ? `No ${S.audits.toLowerCase()} yet. Choose “Plan ${S.audit.toLowerCase()}” to add the first one.` : `No ${S.audits.toLowerCase()} are assigned to you yet.`}</td></tr> : null}
          </tbody>
        </table>
      </div>
      </>}
    </>
  );
}
