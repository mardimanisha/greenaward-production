'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { SchemeKey } from '@gaf/checklist-schema';
import { Icon } from '@/components/Icon';
import { FilterChip, ListToolbar, SearchField, Segments } from '@/components/ListToolbar';
import { PageHead } from '@/components/PageHead';
import { can } from '@/lib/access';
import { library, type LibraryItem } from '@/lib/operations';
import { useWorkspace } from '@/lib/platform';
import { routes } from '@/lib/routes';

/** A document can get a file to download later (an Excel or PDF URL); until then the row says it is not uploaded yet. */
type DocItem = LibraryItem & { file?: string; fileLabel?: string };
type Where = '' | 'platform' | 'file' | 'none';

/** Documents and templates (UX spec K5): blank checklists, guides, regulations and templates staff look things up in. */
export function LibraryPage({ scheme }: { scheme: SchemeKey }) {
  const { sd, user } = useWorkspace(scheme);
  const items: DocItem[] = library(scheme);
  const groups = [...new Set(items.map((i) => i.group))];
  const [g, setG] = useState('all');
  const [q, setQ] = useState('');
  const [where, setWhere] = useState<Where>('');
  const inPlatform = (id?: string) => sd.checklists.find((c) => c.id === id);
  const whereOf = (i: DocItem): Exclude<Where, ''> => (inPlatform(i.checklistId) ? 'platform' : i.file ? 'file' : 'none');
  const needle = q.trim().toLowerCase();
  const shown = items.filter((i) => (g === 'all' || i.group === g) && (!where || whereOf(i) === where) && (!needle || `${i.name} ${i.use} ${i.who}`.toLowerCase().includes(needle)));
  const open = can(user, 'checklists.manage');

  return (
    <>
      <PageHead icon="book" title="Documents and templates" sub="Blank checklists, reader's guides, regulations and the templates used before, during and after each audit. Checklists that are in the platform open there; the other documents can be downloaded once they are uploaded." />
      <ListToolbar label="Documents" count={`${shown.length} document${shown.length === 1 ? '' : 's'}`} onClear={needle || g !== 'all' || where ? () => { setQ(''); setG('all'); setWhere(''); } : undefined}>
        <SearchField value={q} onChange={setQ} placeholder="Search documents" />
        <Segments label="Kind of document" value={g} onChange={setG} options={[{ id: 'all', label: 'All', count: items.length }, ...groups.map((x) => ({ id: x, label: x, count: items.filter((i) => i.group === x).length }))]} />
        <FilterChip label="Where" value={where} onChange={(v) => setWhere(v as Where)} options={[{ value: 'platform', label: 'In the platform' }, { value: 'file', label: 'File to download' }, { value: 'none', label: 'Not uploaded yet' }]} />
      </ListToolbar>
      <div className="tablewrap">
        <table>
          <thead><tr><th>Document</th><th>Version</th><th>Used for</th><th>Used by</th><th><span className="sr-only">Open or download</span></th></tr></thead>
          <tbody>
            {shown.map((i) => {
              const cl = inPlatform(i.checklistId);
              return (
                <tr key={i.name}>
                  <td><div style={{ fontWeight: 600 }}>{i.name}</div><div className="small muted">{i.group}</div></td>
                  <td className="small nowrap">{cl ? cl.version : i.version ?? '–'}</td>
                  <td className="small">{i.use}</td>
                  <td className="small">{i.who}</td>
                  <td className="actions">
                    {cl ? (open ? <Link className="btn sm primary" href={routes.checklists(scheme)} aria-label={`Open ${i.name} in the platform`}>Open in platform</Link> : <span className="small muted">In the platform · {cl.version}</span>)
                      : i.file ? <a className="btn sm" href={i.file} download aria-label={`Download ${i.name}`}><Icon n="download" s={14} /> {i.fileLabel ?? 'Download'}</a>
                        : <span className="small muted">Not uploaded yet</span>}
                  </td>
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
