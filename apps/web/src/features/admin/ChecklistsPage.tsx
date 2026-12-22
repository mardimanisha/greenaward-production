'use client';

import Link from 'next/link';
import { Fragment, useState } from 'react';
import type { Checklist, SchemeKey } from '@gaf/checklist-schema';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Icon } from '@/components/Icon';
import { PageHead } from '@/components/PageHead';
import { useWorkspace } from '@/lib/platform';
import { deleteChecklist } from '@/lib/api-data';
import { families, questionsOf, removeFamily, type Family } from '@/lib/checklists';
import { fmtDate, TODAY } from '@/lib/format';
import { routes } from '@/lib/routes';
import { atName, typeName } from '@/lib/schemes';
import { usePrintJob } from '@/features/audits/ChecklistPrint';
import { ChecklistHistory } from './ChecklistHistory';
import { exportChecklist } from './checklist-excel';

export function ChecklistsPage({ scheme }: { scheme: SchemeKey }) {
  const { S, sd, ix, user, update, toast, remote } = useWorkspace(scheme);
  const sea = scheme === 'sea';
  const [open, setOpen] = useState<string | null>(null);
  const [history, setHistory] = useState<string | null>(null);
  const [removing, setRemoving] = useState<Family | null>(null);
  const [showRemoved, setShowRemoved] = useState(false);
  const pdf = usePrintJob();
  const all = families(sd.checklists);
  const gone = all.filter((f) => f.removed);
  const listed = showRemoved ? gone : all.filter((f) => !f.removed);
  const pairs = (id: string) => Object.entries(sd.assignments).filter(([, v]) => v === id).map(([k]) => k);
  const later = (id: string) => (sd.scheduled ?? []).filter((x) => x.checklistId === id && x.from > TODAY);
  const n = (count: number) => `${count} type pair${count === 1 ? '' : 's'}`;
  const state = (id: string) => {
    const used = pairs(id).length, next = later(id);
    return [used ? `In use for ${n(used)}` : '', next.length ? `Starts on ${fmtDate(next[0].from)}` : ''].filter(Boolean).join(' · ') || 'Not in use';
  };
  /* What is shown for a checklist: the version used for most type pairs today, otherwise the newest. */
  const shown = (f: Family): Checklist => (f.removed ? f.latest : [...f.versions].filter((c) => pairs(c.id).length).sort((a, b) => pairs(b.id).length - pairs(a.id).length)[0] ?? f.latest);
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
    if (remote && !sd.checklistTools) return toast('A checklist cannot be deleted by signed-in staff yet: it needs the next update of the Green Award service.', 'error');
    setRemoving(f);
  };

  const shownHistory = all.find((f) => f.key === history);

  return (
    <>
      {pdf.node(S, ix)}
      <PageHead icon="list" title="Checklists" sub={`Every checklist with its versions. A published version stays fixed, so old ${S.audits.toLowerCase()} can always be re-scored; a change makes a new version of the same checklist.`}
        admin={<Link className="btn primary" href={routes.builder(scheme)}><Icon n="plus" s={16} />New checklist</Link>} />
      {gone.length ? (
        <div className="toolbar"><div className="seg" role="group" aria-label="Show checklists">
          <button className={showRemoved ? '' : 'on'} aria-pressed={!showRemoved} onClick={() => setShowRemoved(false)}>Checklists</button>
          <button className={showRemoved ? 'on' : ''} aria-pressed={showRemoved} onClick={() => setShowRemoved(true)}>Deleted ({gone.length})</button>
        </div></div>
      ) : null}
      <div className="tablewrap">
        <table>
          <thead><tr><th>Checklist</th><th>Version</th><th>{S.audit} types</th><th>{S.unit} types</th><th>Requirements</th><th title={`How many ${S.unit.toLowerCase()} and ${S.audit.toLowerCase()} type pairs use it`}>Used for</th></tr></thead>
          <tbody>
            {listed.map((f) => {
              const c = shown(f);
              const byType: Record<string, number> = {};
              for (const q of questionsOf(ix, c)) byType[q.type] = (byType[q.type] ?? 0) + 1;
              const lim = Object.values(c.limits ?? {}).reduce((a, l) => ({ max: a.max + l.max, min: a.min + l.min }), { max: 0, min: 0 });
              const active = f.versions.filter((v) => pairs(v.id).length || later(v.id).length);
              return (
                <Fragment key={f.key}>
                  <tr>
                    <td><button className="row-toggle" style={{ fontWeight: 600, minWidth: 150 }} aria-expanded={open === f.key} onClick={() => setOpen(open === f.key ? null : f.key)}><span aria-hidden="true">{open === f.key ? '▾' : '▸'}</span> {c.name}</button>
                      <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap', minWidth: 270, marginTop: 8 }}>
                        <Link className="btn sm" aria-label={`New version of ${c.name}`} href={routes.builder(scheme, f.latest.id)}>New version</Link>
                        <button className="btn sm" aria-label={`History of ${c.name}`} onClick={() => setHistory(f.key)}>History ({f.versions.length})</button>
                        <button className="btn sm" aria-label={`Export ${c.name} to Excel`} title={`v${c.version} as an Excel file with columns to write proposals in`} onClick={() => exportChecklist(S, ix, c)}>Export to Excel</button>
                        <button className="btn sm" title="A blank copy to fill in by hand. Opens the print dialog: choose Save as PDF." onClick={() => pdf.print({
                          title: `${c.name} · v${c.version}`, meta: [[S.unit, ''], [S.idLabel, ''], [S.audit, ''], [S.person, ''], ['Date', ''], ...(sea ? [] : [['Location', ''] as [string, string]])],
                          questions: questionsOf(ix, c), engine: !sea && !!c.engine, blank: true,
                        })}>Print a blank copy</button>
                        {f.removed ? null : <button className="btn sm ghost" style={{ color: 'var(--bad)' }} aria-label={`Delete ${c.name}`} onClick={() => askRemove(f)}>Delete</button>}
                      </span>
                    </td>
                    <td><span className="mono">v{c.version}</span><div className="small muted">{f.versions.length} version{f.versions.length === 1 ? '' : 's'}</div></td>
                    <td className="small">{(pairs(c.id).length ? S.auditTypes.map((a) => a.id).filter((a) => pairs(c.id).some((k) => k.endsWith(`|${a}`))) : c.auditTypes).map((a) => atName(S, a)).join(', ')}</td>
                    <td className="small" style={{ maxWidth: 240 }}>{c.shipTypes.map((t) => typeName(S, t)).join(', ')}</td>
                    <td className="small num">{sea ? S.parts.filter((p) => byType[p.id]).map((p) => `${byType[p.id]} ${p.name.toLowerCase()}`).join(' · ') : `${c.engine ? 'A. Engine performance + ' : ''}${byType.ranking ?? 0} additional`}</td>
                    <td className="small">
                      {f.removed ? <span className="pill neutral">Deleted {fmtDate(c.removed!.on)}</span> : !active.length ? <span className="muted">Not in use</span> : active.map((v) => (
                        <div key={v.id} style={{ whiteSpace: 'nowrap' }}>
                          {pairs(v.id).length ? <div className="num">{active.length > 1 ? <span className="mono muted">v{v.version} · </span> : null}{n(pairs(v.id).length)}</div> : null}
                          {later(v.id).length ? <span className="pill brand">v{v.version} from {fmtDate(later(v.id)[0].from)}</span> : null}
                        </div>
                      ))}
                    </td>
                  </tr>
                  {open === f.key ? (
                    <tr>
                      <td colSpan={6} style={{ background: 'var(--surface-2)' }}>
                        <div className="small" style={{ display: 'grid', gap: 6, padding: '4px 0' }}>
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
            {!listed.length ? <tr><td colSpan={6} className="empty">No checklists yet.</td></tr> : null}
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
