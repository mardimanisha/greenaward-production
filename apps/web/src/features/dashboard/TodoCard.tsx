'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { SchemeKey } from '@gaf/checklist-schema';
import { EmptyState } from '@/components/EmptyState';
import { Icon } from '@/components/Icon';
import { InfoTip } from '@/components/InfoTip';
import { fmtDate, relDays, TODAY } from '@/lib/format';
import { useNotifications, type NoteGroup } from '@/lib/notifications';
import { addDays } from '@/lib/operations';
import { useWorkspace } from '@/lib/platform';

const FIRST = 8;
/** Items this many days old turn red. */
const LATE_DAYS = 7;

/** The notifications of the bell as a list: a row opens the application, audit, certificate or list it is about. */
export function TodoCard({ scheme }: { scheme: SchemeKey }) {
  const { S } = useWorkspace(scheme);
  const notes = useNotifications(scheme);
  const [picked, setGroup] = useState<'all' | NoteGroup>('all');
  const [more, setMore] = useState(false);

  const tabs: ['all' | NoteGroup, string][] = [['all', 'All'], ['applications', 'Applications'], ['audits', S.audits], ['certificates', 'Certificates'], ['invoices', 'Invoices'], ['checklists', 'Checklists']];
  const count = (g: 'all' | NoteGroup) => (g === 'all' ? notes.length : notes.filter((t) => t.group === g).length);
  const shown = tabs.filter(([g]) => g === 'all' || count(g));
  /* The last item of a group is gone: back to all of them. */
  const group = count(picked) ? picked : 'all';
  const list = notes.filter((t) => group === 'all' || t.group === group);
  return (
    <section className="card" aria-label="To do">
      <div className="card-h">
        <h2 className="ph-title">To do <span className="small muted num">{notes.length}</span><InfoTip label="About To do">Your notifications, newest first. Click one to open it. An item disappears once it is done; dates turn red after {LATE_DAYS} days.</InfoTip></h2>
      </div>
      {shown.length > 2 ? (
        <div className="todo-tabs">
          <div className="seg" role="group" aria-label="Show">{shown.map(([g, label]) => <button key={g} className={group === g ? 'on' : ''} aria-pressed={group === g} onClick={() => { setGroup(g); setMore(false); }}>{label} <span className="muted num">{count(g)}</span></button>)}</div>
        </div>
      ) : null}
      {list.length ? (
        <div className="todo">
          {(more ? list : list.slice(0, FIRST)).map((t) => (
            <Link key={t.key} className="todo-row" href={t.href}>
              <span className={`ico ${t.tone}`}><Icon n={t.icon} s={16} /></span>
              <div><b>{t.title}</b><div className="small muted">{t.text}</div></div>
              {t.date ? <span className={`small when ${t.date <= addDays(TODAY, -LATE_DAYS) ? 'late' : 'muted'}`} title={fmtDate(t.date)}>{relDays(t.date)}</span> : null}
              <span className="todo-go" aria-hidden="true"><Icon n="chevR" s={16} /></span>
            </Link>
          ))}
          {list.length > FIRST ? <div className="todo-row"><button type="button" className="btn sm ghost" onClick={() => setMore(!more)}>{more ? 'Show fewer' : `Show all ${list.length}`}</button></div> : null}
        </div>
      ) : <EmptyState icon="check" title="Nothing to do right now" />}
    </section>
  );
}
