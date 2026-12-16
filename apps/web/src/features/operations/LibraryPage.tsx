'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { SchemeKey } from '@gaf/checklist-schema';
import { PageHead } from '@/components/PageHead';
import { can } from '@/lib/access';
import { library } from '@/lib/operations';
import { useWorkspace } from '@/lib/platform';
import { routes } from '@/lib/routes';

/** Blank checklists, guides, regulations and templates staff look things up in. */
export function LibraryPage({ scheme }: { scheme: SchemeKey }) {
  const { sd, user } = useWorkspace(scheme);
  const items = library(scheme);
  const groups = [...new Set(items.map((i) => i.group))];
  const [g, setG] = useState('all');
  const [q, setQ] = useState('');
  const shown = items.filter((i) => (g === 'all' || i.group === g) && (!q || `${i.name} ${i.use}`.toLowerCase().includes(q.toLowerCase())));
  const inPlatform = (id?: string) => sd.checklists.find((c) => c.id === id);

  return (
    <>
      <PageHead icon="book" title="Library" sub="Blank checklists, reader's guides, regulations and the templates used before, during and after each audit. Checklists that are in the platform show their version. The other documents are not available here yet; use the current Excel or PDF file." />
      <div className="toolbar">
        <div className="seg" role="group" aria-label="Group">
          <button className={g === 'all' ? 'on' : ''} onClick={() => setG('all')}>All</button>
          {groups.map((x) => <button key={x} className={g === x ? 'on' : ''} onClick={() => setG(x)}>{x}</button>)}
        </div>
        <input className="input" style={{ maxWidth: 280 }} placeholder="Search the library" aria-label="Search the library" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="tablewrap">
        <table>
          <thead><tr><th>Document</th><th>Version</th><th>Used for</th><th>Used by</th><th>Where</th></tr></thead>
          <tbody>
            {shown.map((i) => {
              const cl = inPlatform(i.checklistId);
              return (
                <tr key={i.name}>
                  <td><div style={{ fontWeight: 600 }}>{i.name}</div><div className="small muted">{i.group}</div></td>
                  <td className="small">{i.version ?? '–'}</td>
                  <td className="small">{i.use}</td>
                  <td className="small">{i.who}</td>
                  <td>{cl ? (can(user, 'checklists.manage') ? <Link className="pill status good" href={routes.checklists(scheme)}>In the platform · v{cl.version}</Link> : <span className="pill status good">In the platform · v{cl.version}</span>) : <span className="pill neutral">Not available yet</span>}</td>
                </tr>
              );
            })}
            {!shown.length ? <tr><td colSpan={5} className="empty">No documents match.</td></tr> : null}
          </tbody>
        </table>
      </div>
    </>
  );
}
