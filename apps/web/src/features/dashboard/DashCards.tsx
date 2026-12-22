'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { EmptyState } from '@/components/EmptyState';
import { TODAY } from '@/lib/format';

const DAY = 864e5;
/** Whole days from a date until the console's today (0 for today or later). */
export const ageDays = (d: string) => Math.max(0, Math.round((Date.parse(TODAY) - Date.parse(d)) / DAY));
export const daysText = (n: number) => `${n} day${n === 1 ? '' : 's'}`;
/** Today as "Tuesday 24 Nov 2026". */
export const longToday = (fmt: (d: string) => string) =>
  `${new Date(`${TODAY}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' })} ${fmt(TODAY)}`;

/** One job in "Needs your action": what, how old, and the button that does it. */
export interface Task {
  key: string;
  title: string;
  sub: ReactNode;
  /** Days it has been waiting; tasks without an age come last. */
  age?: number;
  action: { label: string; href: string; primary?: boolean };
}

/** "Needs your action" (UX spec C4): one line per task, oldest first, each with the button that does the job. */
export function ActionsCard({ tasks }: { tasks: Task[] }) {
  const list = [...tasks].sort((a, b) => (b.age ?? -1) - (a.age ?? -1));
  return (
    <div className="card actions-card">
      <div className="card-h"><div><h2>Needs your action</h2><p className="small muted">{list.length ? `${list.length} task${list.length === 1 ? '' : 's'} · oldest first` : 'Nothing waiting'}</p></div></div>
      {list.length ? (
        <div className="list">
          {list.map((t) => (
            <div key={t.key} className="task">
              <div style={{ minWidth: 0 }}><b>{t.title}</b><div className="small muted">{t.sub}</div></div>
              <Link className={`btn sm${t.action.primary ? ' primary' : ''}`} href={t.action.href}>{t.action.label}</Link>
            </div>
          ))}
        </div>
      ) : <EmptyState icon="check" title="Nothing needs your action" text="Reviews, applications and other tasks appear here when they wait for you." />}
    </div>
  );
}

/** A group heading inside a card's list ("In progress", "Next 2 weeks", "Later"). */
export const ListGroup = ({ children }: { children: ReactNode }) => <div className="list-group" role="heading" aria-level={3}>{children}</div>;
