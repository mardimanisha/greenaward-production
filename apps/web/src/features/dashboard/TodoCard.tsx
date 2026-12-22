'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import type { SchemeKey } from '@gaf/checklist-schema';
import { Icon, type IconName } from '@/components/Icon';
import { can, canOpen, seesAudit } from '@/lib/access';
import { applicationTitle, isOpen, programmeLabel } from '@/lib/applications';
import { fmtDate, relDays, TODAY } from '@/lib/format';
import { addDays, certificates, certStatus, dueList } from '@/lib/operations';
import { useOps } from '@/lib/ops-store';
import { useWorkspace } from '@/lib/platform';
import { routes } from '@/lib/routes';
import { atName } from '@/lib/schemes';

type Group = 'applications' | 'checklists' | 'certificates' | 'planning';
interface Todo { key: string; group: Group; icon: IconName; tone: string; title: string; text: string; date?: string; action: string; href: string }

const FIRST = 8;

/**
 * The certification team's to-do list: new applications, checklists that surveyors and inspectors submitted, certificates to
 * review or send, and ships that are overdue. Newest first. Something leaves the list by itself once it is dealt with.
 */
export function TodoCard({ scheme }: { scheme: SchemeKey }) {
  const { S, sd, user, remote } = useWorkspace(scheme);
  const { ops } = useOps();
  const [group, setGroup] = useState<'all' | Group>('all');
  const [more, setMore] = useState(false);

  const todos = useMemo(() => {
    const out: Todo[] = [];
    const nameOf = (id?: string) => S.vessels.find((v) => v.id === id)?.name;
    if (canOpen(user, 'applications')) {
      for (const a of sd.applications.filter(isOpen)) {
        const text = `${a.ref} · ${a.company} · ${a.kind === 'company' ? 'company registration' : programmeLabel(a).toLowerCase()}`;
        const href = routes.applications(scheme, a.id);
        if (a.status === 'New') out.push({ key: a.id, group: 'applications', icon: 'inbox', tone: 'brand', title: `New application: ${applicationTitle(a)}`, text, date: a.received, action: 'Start review', href });
        else if (a.status === 'Under review') out.push({ key: a.id, group: 'applications', icon: 'inbox', tone: 'warn', title: `Finish the initial review: ${applicationTitle(a)}`, text, date: a.received, action: 'Continue', href });
        else out.push({ key: a.id, group: 'applications', icon: 'clock', tone: '', title: `Waiting for more information: ${applicationTitle(a)}`, text, date: a.history.at(-1)?.date ?? a.received, action: 'Open', href });
      }
    }
    if (can(user, 'audits.review')) {
      for (const a of sd.audits.filter((x) => x.status === 'Submitted' && seesAudit(user, x))) {
        out.push({ key: a.id, group: 'checklists', icon: 'clipboard', tone: 'warn', title: `${a.person} submitted the checklist of ${nameOf(a.vesselId) ?? a.ref}`, text: `${a.ref} · ${atName(S, a.auditType)} on ${fmtDate(a.date)}`, date: a.date, action: 'Review', href: routes.auditSheet(scheme, a.id) });
      }
    }
    if (canOpen(user, 'certificates')) {
      for (const c of certificates(S, ops, sd)) {
        if (['Revoked', 'Expired'].includes(certStatus(c))) continue;
        const d = remote ? { reviewed: c.reviewedOn, sent: c.sentOn } : ops.certDispatch[c.id]?.version === c.version ? ops.certDispatch[c.id] : undefined;
        if (d?.sent) continue;
        const what = nameOf(c.vesselId) ?? c.company;
        const text = `${c.no} · version ${c.version} · ${c.company}`;
        if (d?.reviewed) out.push({ key: c.id, group: 'certificates', icon: 'award', tone: 'warn', title: `Send the certificate of ${what} to the client`, text, date: d.reviewed, action: 'Open', href: routes.certificates(scheme, c.id) });
        else if (c.issued >= addDays(TODAY, -30)) out.push({ key: c.id, group: 'certificates', icon: 'award', tone: 'brand', title: `New certificate to review: ${what}`, text, date: c.issued, action: 'Review', href: routes.certificates(scheme, c.id) });
      }
    }
    out.sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''));
    if (canOpen(user, 'due')) {
      const late = dueList(S, sd, ops).filter((r) => r.overdue);
      if (late.length) out.push({ key: 'overdue', group: 'planning', icon: 'alert', tone: 'bad', title: `${late.length} ${(late.length === 1 ? S.unit : S.units).toLowerCase()} overdue for ${scheme === 'sea' ? 'a survey' : 'an inspection'}`, text: late.slice(0, 3).map((r) => r.vessel.name).join(', ') + (late.length > 3 ? ` and ${late.length - 3} more` : ''), action: 'Show', href: routes.due(scheme, { when: 'overdue' }) });
    }
    return out;
  }, [S, sd, ops, user, remote, scheme]);

  const tabs: ['all' | Group, string][] = [['all', 'All'], ['applications', 'Applications'], ['checklists', 'Submitted checklists'], ['certificates', 'Certificates'], ['planning', 'Overdue']];
  const list = todos.filter((t) => group === 'all' || t.group === group);
  const count = (g: 'all' | Group) => (g === 'all' ? todos.length : todos.filter((t) => t.group === g).length);
  return (
    <section className="card" aria-label="To do" style={{ marginBottom: 16 }}>
      <div className="card-h">
        <div><h2>To do <span className="small muted num">{todos.length}</span></h2><p className="small muted">New applications, submitted checklists and what else waits for certification, newest first. An item disappears once it is done.</p></div>
      </div>
      <div className="toolbar" style={{ padding: '0 20px 12px', margin: 0 }}>
        <div className="seg" role="group" aria-label="Show">{tabs.filter(([g]) => g === 'all' || count(g)).map(([g, label]) => <button key={g} className={group === g ? 'on' : ''} aria-pressed={group === g} onClick={() => { setGroup(g); setMore(false); }}>{label} <span className="muted num">{count(g)}</span></button>)}</div>
      </div>
      <div className="todo">
        {(more ? list : list.slice(0, FIRST)).map((t) => (
          <div key={`${t.group}-${t.key}`} className="todo-row">
            <span className={`ico ${t.tone}`}><Icon n={t.icon} s={16} /></span>
            <div><Link href={t.href} style={{ fontWeight: 600, color: 'inherit' }}>{t.title}</Link><div className="small muted">{t.text}</div></div>
            {t.date ? <span className="small muted when" title={fmtDate(t.date)}>{relDays(t.date)}</span> : null}
            <Link className="btn sm" href={t.href} aria-label={`${t.action}: ${t.title}`}>{t.action}</Link>
          </div>
        ))}
        {!list.length ? <div className="todo-row muted">Nothing to do right now.</div> : null}
        {list.length > FIRST ? <div className="todo-row"><button type="button" className="btn sm ghost" onClick={() => setMore(!more)}>{more ? 'Show fewer' : `Show all ${list.length}`}</button></div> : null}
      </div>
    </section>
  );
}
