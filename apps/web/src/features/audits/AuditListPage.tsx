'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useSort } from '@/components/useSort';
import { useRouter } from '@/lib/nav-progress';
import { useState } from 'react';
import type { AuditStatus, SchemeKey } from '@gaf/checklist-schema';
import { scoreAudit } from '@gaf/scoring-engine';
import { Icon } from '@/components/Icon';
import { PageHead } from '@/components/PageHead';
import { Person } from '@/components/Person';
import { FilterChip, ListToolbar, SearchField, Segments } from '@/components/ListToolbar';
import { useWorkspace } from '@/lib/platform';
import { fmtDate, statusHelp, statusLabel, statusTone } from '@/lib/format';
import { routes } from '@/lib/routes';
import { can, visibleAudits } from '@/lib/access';
import { atName, typeName } from '@/lib/schemes';
import { auditGroup, GROUP_LABEL, RESULT_GROUPS, type AuditGroup } from '@/lib/audit-groups';
import { kindOf } from '@/lib/due';
import { SharedCalendar } from './SharedCalendar';

const STATUSES: AuditStatus[] = ['Planned', 'In progress', 'Submitted', 'Approved'];

/** The scoring result in a few words for the list; the full sentence stays in the tooltip. */
function shortResult(result: string) {
  return result
    .replace(/ elements? below minimum$/, ' below min.')
    .replace(/ basic requirements? not met$/, ' basic not met')
    .replace(/^Main engine unknown or not certified$/, 'Engine not certified')
    .replace(/^Meets the requirements$/, 'Meets');
}

const fmtMonth = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });

/** A new address (a dashboard number, the breadcrumb) starts the list afresh. */
export function AuditListPage({ scheme }: { scheme: SchemeKey }) {
  return <AuditList key={useSearchParams().toString()} scheme={scheme} />;
}

function AuditList({ scheme }: { scheme: SchemeKey }) {
  const { S, sd, ix, user } = useWorkspace(scheme);
  const mine = !can(user, 'audits.viewAll');
  /* The live result is for reviewers only, so it cannot bias the auditor (same rule as the audit sheet). */
  const showScore = can(user, 'audits.review');
  const router = useRouter();
  const params = useSearchParams();
  const [calendar, setCalendar] = useState(params.get('view') === 'calendar');
  /* ?status= and ?month=YYYY-MM come from the dashboard chart (a click on one month's bar). */
  const [status, setStatus] = useState<'all' | AuditStatus>((params.get('status') as AuditStatus | null) ?? 'all');
  const [month, setMonth] = useState(params.get('month') ?? '');
  /* ?group= comes from a number on the dashboard's Audits card. */
  const [group, setGroup] = useState(() => { const g = params.get('group') as AuditGroup | null; return g && g in GROUP_LABEL && (can(user, 'results.view') || !RESULT_GROUPS.includes(g)) ? g : null; });
  const groupOf = (a: (typeof sd.audits)[number]) => { const v = vesselOf(a.vesselId), cl = sd.checklists.find((c) => c.id === a.checklistId); return auditGroup(a, v && cl ? scoreAudit(scheme, ix, cl, a, v).tone : undefined); };
  const [type, setType] = useState('');
  const [q, setQ] = useState('');
  /* Inland: regular inland vessels, river cruise vessels or river cruise terminals. */
  const [kind, setKind] = useState('');
  const all = visibleAudits(user, sd.audits);
  const vesselOf = (id: string) => S.vessels.find((x) => x.id === id);
  const kindCount = (k: string) => all.filter((a) => kindOf(vesselOf(a.vesselId)?.type ?? '') === k).length;
  /* Everything but the status, so the status counts follow the other filters. */
  const base = all
    .filter((a) => !type || a.auditType === type)
    .filter((a) => !group || groupOf(a) === group)
    .filter((a) => !month || a.date.startsWith(month))
    .filter((a) => !kind || kindOf(vesselOf(a.vesselId)?.type ?? '') === kind)
    .filter((a) => { const v = vesselOf(a.vesselId); const s = q.trim().toLowerCase(); return !s || `${v?.name} ${a.ref} ${v?.company} ${a.person} ${(a.team ?? []).join(' ')}`.toLowerCase().includes(s); });
  const rows = base.filter((a) => status === 'all' || a.status === status);
  const sort = useSort<(typeof rows)[number]>();
  const scoreOf = (a: (typeof rows)[number]) => scoreAudit(scheme, ix, sd.checklists.find((c) => c.id === a.checklistId), a, vesselOf(a.vesselId)!);
  const filtered = !!(q || type || kind || status !== 'all' || group) || !!month;
  const cols = showScore ? 9 : 8;
  const noun = S.audits.toLowerCase();

  return (
    <>
      <PageHead icon="clipboard" title={mine ? `My ${noun}` : S.audits} sub={mine ? `${S.audits} assigned to you. Every ${S.audit.toLowerCase()} keeps the checklist version it started with.` : `Every ${S.audit.toLowerCase()} keeps the checklist version it started with.`}>
        {can(user, 'audits.plan') ? <Link className="btn primary" href={routes.newAudit(scheme)}><Icon n="plus" s={16} />Plan {S.audit.toLowerCase()}</Link> : null}
      </PageHead>
      <div className="seg" role="group" aria-label="View" style={{ justifySelf: 'start' }}>
        <button type="button" className={calendar ? '' : 'on'} aria-pressed={!calendar} onClick={() => setCalendar(false)}>{mine ? `My ${noun}` : 'List'}</button>
        <button type="button" className={calendar ? 'on' : ''} aria-pressed={calendar} onClick={() => setCalendar(true)}>Shared calendar</button>
      </div>
      {calendar ? <SharedCalendar scheme={scheme} /> : <>
      {group ? <div className="small">Showing “{GROUP_LABEL[group]}” only. <button className="lt-clear" onClick={() => setGroup(null)}>Show all {noun}</button></div> : null}
      {month ? <div className="small">Showing {fmtMonth(month)} only. <button className="lt-clear" onClick={() => setMonth('')}>Show all months</button></div> : null}
      <ListToolbar count={`${rows.length} ${rows.length === 1 ? S.audit.toLowerCase() : noun}`} onClear={filtered ? () => { setQ(''); setType(''); setKind(''); setStatus('all'); setMonth(''); setGroup(null); } : undefined}>
        <SearchField value={q} onChange={setQ} label={`Search ${noun}`} placeholder={`Search ${S.unit.toLowerCase()}, reference, company or person`} />
        <Segments label="Status" value={status} onChange={setStatus}
          options={[{ id: 'all', label: 'All', count: base.length }, ...STATUSES.map((s) => ({ id: s, label: statusLabel(s), count: base.filter((a) => a.status === s).length }))]} />
        <FilterChip label={`${S.audit} type`} value={type} onChange={setType} options={S.auditTypes.map((t) => ({ value: t.id, label: t.name }))} />
        {scheme === 'inland' ? (
          <FilterChip label="Kind" value={kind} onChange={setKind} options={[
            { value: 'inland', label: `Inland vessels (${kindCount('inland')})` },
            { value: 'cruise', label: `River cruise vessels (${kindCount('cruise')})` },
            { value: 'terminal', label: `River cruise terminals (${kindCount('terminal')})` },
          ]} />
        ) : null}
      </ListToolbar>
      <div className="tablewrap rl">
        <table className="ux-audits">
          <thead><tr>{sort.th('Reference', (a) => a.ref)}{sort.th(S.unit, (a) => vesselOf(a.vesselId)?.name)}{sort.th(`${S.audit} type`, (a) => atName(S, a.auditType))}{sort.th(scheme === 'sea' ? 'Auditor or surveyor' : S.person, (a) => a.person)}{sort.th('Date', (a) => a.date)}{sort.th('Progress', (a) => { const r = scoreOf(a); return r.total ? r.answered / r.total : 0; })}{showScore ? sort.th('Result', (a) => { const r = scoreOf(a); return r.answered ? shortResult(r.result) : null; }) : null}{sort.th('Status', (a) => STATUSES.indexOf(a.status), { steps: STATUSES.map(statusLabel) })}<th aria-label="Open" /></tr></thead>
          <tbody>
            {sort.rows(rows).map((a) => {
              const v = vesselOf(a.vesselId)!;
              const cl = sd.checklists.find((c) => c.id === a.checklistId);
              const r = scoreAudit(scheme, ix, cl, a, v);
              const pct = r.total ? Math.round((r.answered / r.total) * 100) : 0;
              return (
                <tr key={a.id} className="click" onClick={() => router.push(routes.auditSheet(scheme, a.id))}>
                  <td data-label="Reference" className="mono small nowrap"><Link href={routes.auditSheet(scheme, a.id)} onClick={(e) => e.stopPropagation()}>{a.ref}</Link></td>
                  <td data-label={S.unit}><div style={{ fontWeight: 600 }}>{v.name}</div><div className="small muted">{typeName(S, v.type)}</div></td>
                  <td data-label={`${S.audit} type`}>{atName(S, a.auditType)}{cl ? <div className="small muted ux-cl" title={`${cl.name} v${cl.version}`}>{cl.name.replace(/^Inland navigation · /, '')}</div> : null}</td>
                  <td data-label={scheme === 'sea' ? 'Auditor or surveyor' : S.person}><Person name={a.person}>{a.team?.length ? <span className="small muted">with {a.team.join(', ')}</span> : null}</Person></td>
                  <td data-label="Date" className="num nowrap">{fmtDate(a.date)}</td>
                  <td data-label="Progress" className="ux-prog" title={`${r.answered} of ${r.total} answered`}><div className={`bar${pct === 100 ? ' full' : ''}`}><i style={{ width: `${pct}%` }} /></div><div className="small muted num">{pct} %</div></td>
                  {showScore ? <td data-label="Result">{r.answered ? <span className={`pill ${r.tone} nowrap`} title={r.result}>{shortResult(r.result)}</span> : <span className="muted">–</span>}</td> : null}
                  <td data-label="Status"><span className={`pill status ${statusTone(a.status)} nowrap`} title={statusHelp(a.status)}>{statusLabel(a.status)}</span></td>
                  <td data-label="" className="ux-chev" aria-hidden><Icon n="chevR" s={16} /></td>
                </tr>
              );
            })}
            {!rows.length ? <tr><td data-label="" colSpan={cols} className="empty">{all.length ? `No ${noun} match these filters.` : can(user, 'audits.plan') ? `No ${noun} yet. Choose “Plan ${S.audit.toLowerCase()}” to add the first one.` : `No ${noun} are assigned to you yet.`}</td></tr> : null}
          </tbody>
        </table>
      </div>
      </>}
    </>
  );
}
