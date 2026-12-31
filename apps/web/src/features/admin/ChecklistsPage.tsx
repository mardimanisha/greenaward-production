'use client';

import Link from 'next/link';
import { Fragment, useState } from 'react';
import type { Checklist, SchemeKey } from '@gaf/checklist-schema';
import { useSort } from '@/components/useSort';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Icon } from '@/components/Icon';
import { ListToolbar, SearchField, Segments } from '@/components/ListToolbar';
import { PageHead } from '@/components/PageHead';
import { RowMenu } from '@/components/RowMenu';
import { useWorkspace } from '@/lib/platform';
import { deleteChecklist } from '@/lib/api-data';
import { families, questionsOf, removeFamily, type Family } from '@/lib/checklists';
import { fmtDate, TODAY } from '@/lib/format';
import { routes } from '@/lib/routes';
import { atName, typeName } from '@/lib/schemes';
import { usePrintJob } from '@/features/audits/ChecklistPrint';
import { ChecklistHistory } from './ChecklistHistory';
import { exportChecklist } from './checklist-excel';
import { VersionPicker } from './VersionPicker';

export function ChecklistsPage({ scheme }: { scheme: SchemeKey }) {
  const { S, sd, ix, user, update, toast, remote } = useWorkspace(scheme);
  const sea = scheme === 'sea';
  const [open, setOpen] = useState<string | null>(null);
  const [history, setHistory] = useState<string | null>(null);
  const [removing, setRemoving] = useState<Family | null>(null);
  const [showRemoved, setShowRemoved] = useState(false);
  const [q, setQ] = useState('');
  /** The version a row shows, when the user picked another one under ▾. */
  const [picked, setPicked] = useState<Record<string, string>>({});
  const pdf = usePrintJob();
  const all = families(sd.checklists);
  const gone = all.filter((f) => f.removed);
  const listed = (showRemoved ? gone : all.filter((f) => !f.removed)).filter((f) => !q || f.versions.some((c) => `${c.name} v${c.version}`.toLowerCase().includes(q.toLowerCase())));
  const pairs = (id: string) => Object.entries(sd.assignments).filter(([, v]) => v === id).map(([k]) => k);
  const later = (id: string) => (sd.scheduled ?? []).filter((x) => x.checklistId === id && x.from > TODAY);
  const n = (count: number) => `${count} type pair${count === 1 ? '' : 's'}`;
  const state = (id: string) => {
    const used = pairs(id).length, next = later(id);
    return [used ? `In use for ${n(used)}` : '', next.length ? `Starts on ${fmtDate(next[0].from)}` : ''].filter(Boolean).join(' · ') || 'Not in use';
  };
  /* What is shown for a checklist: the version used for most type pairs today, otherwise the newest. */
  const usual = (f: Family): Checklist => (f.removed ? f.latest : [...f.versions].filter((c) => pairs(c.id).length).sort((a, b) => pairs(b.id).length - pairs(a.id).length)[0] ?? f.latest);
  const shown = (f: Family): Checklist => f.versions.find((c) => c.id === picked[f.key]) ?? usual(f);
  const usedNow = removing ? removing.versions.flatMap((c) => pairs(c.id)) : [];

  const remove = async (f: Family) => {
    if (remote) {
      try { await deleteChecklist(scheme, f.latest.id); }
      catch (e) { return toast(e instanceof Error ? e.message : 'The checklist was not deleted. Check the connection and try again.', 'error'); }
    }
    update((d) => removeFamily(d, f.key, user.name));
    toast(`${f.latest.name} is deleted. You find it with its history under Deleted.`);
  };
  const askRemove = (f: Family) => {
    if (remote && !sd.checklistTools) return toast('A checklist cannot be deleted yet.', 'error');
    setRemoving(f);
  };
  const printBlank = (c: Checklist) => pdf.print({
    title: `${c.name} · v${c.version}`, meta: [[S.unit, ''], [S.idLabel, ''], [S.audit, ''], [S.person, ''], ['Date', ''], ...(sea ? [] : [['Location', ''] as [string, string]])],
    questions: questionsOf(ix, c), engine: !sea && !!c.engine, blank: true,
  });

  const sort = useSort<Family>();
  const shownHistory = all.find((f) => f.key === history);
  const live = all.length - gone.length;

  return (
    <>
      {pdf.node(S, ix)}
      <PageHead icon="list" title="Checklists" sub={`Every checklist with its versions. A published version stays fixed, so old ${S.audits.toLowerCase()} can always be re-scored; a change makes a new version of the same checklist.`}
        admin={<Link className="btn primary" href={routes.builder(scheme)}><Icon n="plus" s={16} />New checklist</Link>} />
      <ListToolbar count={`${listed.length} checklist${listed.length === 1 ? '' : 's'}`} onClear={q ? () => setQ('') : undefined}>
        <SearchField value={q} onChange={setQ} placeholder="Search checklist name" />
        {gone.length ? (
          <Segments label="Show checklists" value={showRemoved ? 'gone' : 'live'} onChange={(v) => setShowRemoved(v === 'gone')}
            options={[{ id: 'live', label: 'In use', count: live }, { id: 'gone', label: 'Deleted', count: gone.length }]} />
        ) : null}
      </ListToolbar>
      <div className="tablewrap">
        <table className="cl-table">
          <thead><tr>{sort.th('Checklist', (f) => shown(f).name)}{sort.th('Version', (f) => shown(f).version)}{sort.th(`${S.audit} types`, (f) => shown(f).auditTypes.map((a) => atName(S, a)).join(', '))}{sort.th(`${S.unit} types`, (f) => shown(f).shipTypes.map((x) => typeName(S, x)).join(', '))}{sort.th('Requirements', (f) => questionsOf(ix, shown(f)).length)}<th><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>
            {sort.rows(listed).map((f) => {
              const c = shown(f);
              const byType: Record<string, number> = {};
              for (const x of questionsOf(ix, c)) byType[x.type] = (byType[x.type] ?? 0) + 1;
              const lim = Object.values(c.limits ?? {}).reduce((a, l) => ({ max: a.max + l.max, min: a.min + l.min }), { max: 0, min: 0 });
              const used = f.versions.reduce((s, v) => s + pairs(v.id).length, 0);
              const next = f.versions.flatMap((v) => later(v.id).slice(0, 1).map((l) => ({ v, from: l.from })))[0];
              const vs = f.versions.length;
              return (
                <Fragment key={f.key}>
                  <tr>
                    <td>
                      <button type="button" className="cl-name" aria-expanded={open === f.key} onClick={() => setOpen(open === f.key ? null : f.key)}>{c.name}</button>
                      <div className="small muted nowrap">
                        {vs} version{vs === 1 ? '' : 's'} · {f.removed ? <span className="pill neutral">Deleted {fmtDate(c.removed!.on)}</span> : used ? n(used) : 'not in use'}
                        {next ? <> · <span className="cl-next">v{next.v.version} from {fmtDate(next.from)}</span></> : null}
                      </div>
                    </td>
                    <td className="nowrap">
                      <span className="mono">v{c.version}</span>
                      {vs > 1 ? (
                        <VersionPicker label={`Versions of ${c.name}`} mark={!!next} options={f.versions.map((v) => {
                          const p = pairs(v.id).length, l = later(v.id)[0];
                          return {
                            id: v.id, version: v.version, on: v.id === c.id, onSelect: () => setPicked((m) => ({ ...m, [f.key]: v.id })),
                            state: p ? 'current' : l ? 'upcoming' : v.removed || v.published < c.published ? 'retired' : 'other',
                            note: p ? `in use · ${n(p)}` : l ? `starts ${fmtDate(l.from)}` : v.removed ? 'deleted' : `not in use · published ${fmtDate(v.published)}`,
                          };
                        })} />
                      ) : null}
                    </td>
                    <td className="small">{(pairs(c.id).length ? S.auditTypes.map((a) => a.id).filter((a) => pairs(c.id).some((k) => k.endsWith(`|${a}`))) : c.auditTypes).map((a) => atName(S, a)).join(', ')}</td>
                    <td className="small cl-types">{c.shipTypes.map((t) => typeName(S, t)).join(', ')}</td>
                    <td className="small nowrap">
                      {sea ? S.parts.filter((p) => byType[p.id]).map((p) => <span key={p.id} className="tag cl-count">{byType[p.id]} {p.name.toLowerCase()}</span>)
                        : <span className="tag cl-count">{c.engine ? 'A. Engine + ' : ''}{byType.ranking ?? 0} additional</span>}
                    </td>
                    <td className="actions">
                      {f.removed ? null : <Link className="btn sm" aria-label={`New version of ${c.name}`} href={routes.builder(scheme, f.latest.id)}>New version</Link>}
                      <RowMenu label={`More actions for ${c.name}`} items={[
                        { label: `Version history (${vs})`, onSelect: () => setHistory(f.key) },
                        { label: 'Export to Excel', onSelect: () => exportChecklist(S, ix, c) },
                        { label: 'Print a blank copy', onSelect: () => printBlank(c) },
                        !f.removed && { label: 'Delete checklist…', danger: true, onSelect: () => askRemove(f) },
                      ]} />
                    </td>
                  </tr>
                  {open === f.key ? (
                    <tr>
                      <td colSpan={6} style={{ background: 'var(--surface-2)' }}>
                        <div className="small" style={{ display: 'grid', gap: 6, padding: '4px 0' }}>
                          <div><b>v{c.version}:</b> {state(c.id)}.</div>
                          <div><b>Source:</b> {c.source ?? 'Checklist builder'}, published {fmtDate(c.published)}{c.by ? ` by ${c.by}` : ''}.</div>
                          <div><b>Ranking points:</b> {lim.max} max{sea ? `, ${lim.min} minimum required` : ''} across {Object.keys(c.limits ?? {}).length} {sea ? 'elements' : 'sections'}.</div>
                          <div style={{ columns: '2 280px', columnGap: 24 }}>
                            {Object.entries(c.limits ?? {}).map(([k, l]) => { const el = ix.el.get(k); return (
                              <div key={k} style={{ breakInside: 'avoid', display: 'flex', justifyContent: 'space-between', gap: 8, padding: '2px 0' }}>
                                <span><span className="mono muted">{el?.code}</span> {el?.name}</span><span className="num muted">{l.max}{sea ? ` / ${l.min}` : ''}</span>
                              </div>
                            ); })}
                          </div>
                          {!sea && c.engine ? (
                            <div><b>A. Engine performance, reference:</b>
                              {/* eslint-disable-next-line @next/next/no-img-element -- static export, a small reference picture */}
                              <img src="/images/engine-emission-limits.png" alt="Emission limits for IWT engines" style={{ display: 'block', maxWidth: 560, width: '100%', marginTop: 6, border: '1px solid var(--border)', borderRadius: 6 }} />
                            </div>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              );
            })}
            {!listed.length ? <tr><td colSpan={6} className="empty">{q ? 'No checklist matches.' : 'No checklists yet.'}</td></tr> : null}
          </tbody>
        </table>
      </div>
      {shownHistory ? <ChecklistHistory S={S} ix={ix} family={shownHistory} state={state} onClose={() => setHistory(null)} /> : null}
      {removing ? (
        <ConfirmDialog title={`Delete ${removing.latest.name}?`} confirm="Delete checklist" danger onClose={() => setRemoving(null)} onConfirm={() => remove(removing)}>
          <p>All {removing.versions.length} version{removing.versions.length === 1 ? '' : 's'} can no longer be used for new {S.audits.toLowerCase()}. {S.audits} that already use this checklist keep it, and its history stays visible under Deleted.</p>
          {usedNow.length ? <p><b>It is in use now.</b> No {S.audit.toLowerCase()} can be planned for these types until you assign another checklist in the assignment matrix: {usedNow.map((k) => { const [t, a] = k.split('|'); return `${typeName(S, t)} × ${atName(S, a)}`; }).join(', ')}.</p> : null}
        </ConfirmDialog>
      ) : null}
    </>
  );
}
