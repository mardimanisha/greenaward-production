'use client';

import Link from 'next/link';
import { Fragment, useState } from 'react';
import type { SchemeKey } from '@gaf/checklist-schema';
import { Icon } from '@/components/Icon';
import { PageHead } from '@/components/PageHead';
import { useWorkspace } from '@/lib/platform';
import { fmtDate, TODAY } from '@/lib/format';
import { routes } from '@/lib/routes';
import { atName, typeName } from '@/lib/schemes';
import { usePrintJob } from '@/features/audits/ChecklistPrint';

export function ChecklistsPage({ scheme }: { scheme: SchemeKey }) {
  const { S, sd, ix } = useWorkspace(scheme);
  const sea = scheme === 'sea';
  const [open, setOpen] = useState<string | null>(null);
  const pdf = usePrintJob();
  const usage = (id: string) => Object.values(sd.assignments).filter((v) => v === id).length;

  return (
    <>
      {pdf.node(S, ix)}
      <PageHead icon="list" title="Checklists" sub={`Published versions built from the question bank. A version stays fixed so old ${S.audits.toLowerCase()} can always be re-scored.`}
        admin={<Link className="btn primary" href={routes.builder(scheme)}><Icon n="plus" s={16} />New checklist</Link>} />
      <div className="tablewrap">
        <table>
          <thead><tr><th>Checklist</th><th>Version</th><th>{S.audit} types</th><th>{S.unit} types</th><th>Requirements</th><th title={`How many ${S.unit.toLowerCase()} and ${S.audit.toLowerCase()} type pairs use it`}>Used for</th><th>Source</th><th><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>
            {sd.checklists.map((c) => {
              const byType: Record<string, number> = {};
              for (const id of c.items) { const q = ix.q.get(id); if (q) byType[q.type] = (byType[q.type] ?? 0) + 1; }
              const lim = Object.values(c.limits ?? {}).reduce((a, l) => ({ max: a.max + l.max, min: a.min + l.min }), { max: 0, min: 0 });
              const used = usage(c.id);
              const later = (sd.scheduled ?? []).filter((x) => x.checklistId === c.id && x.from > TODAY);
              return (
                <Fragment key={c.id}>
                  <tr>
                    <td><button className="btn ghost sm" style={{ padding: 0, fontWeight: 600 }} aria-expanded={open === c.id} onClick={() => setOpen(open === c.id ? null : c.id)}><span aria-hidden="true">{open === c.id ? '▾' : '▸'}</span> {c.name}</button></td>
                    <td className="mono">v{c.version}</td>
                    <td className="small">{c.auditTypes.map((a) => atName(S, a)).join(', ')}</td>
                    <td className="small" style={{ maxWidth: 240 }}>{c.shipTypes.map((t) => typeName(S, t)).join(', ')}</td>
                    <td className="small num">{sea ? S.parts.filter((p) => byType[p.id]).map((p) => `${byType[p.id]} ${p.name.toLowerCase()}`).join(' · ') : `${c.engine ? 'A. Engine performance + ' : ''}${byType.ranking ?? 0} additional`}</td>
                    <td className="num">{used ? `${used} type pair${used === 1 ? '' : 's'}` : later.length ? null : <span className="muted">Not in use</span>}
                      {later.length ? <span className="pill brand">{later.length} type pair{later.length === 1 ? '' : 's'} from {fmtDate(later[0].from)}</span> : null}</td>
                    <td className="small mono muted" style={{ maxWidth: 220 }}>{c.source ?? `Checklist builder, ${fmtDate(c.published)}`}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <Link className="btn sm" aria-label={`New version of ${c.name}`} href={routes.builder(scheme, c.id)}>New version</Link>{' '}
                      <button className="btn sm" title="A blank copy to fill in by hand. Opens the print dialog: choose Save as PDF." onClick={() => pdf.print({
                        title: `${c.name} · v${c.version}`, meta: [[S.unit, ''], [S.idLabel, ''], [S.audit, ''], [S.person, ''], ['Date', '']],
                        questions: c.items.map((id) => ix.q.get(id)).filter((q): q is NonNullable<typeof q> => !!q), engine: !sea && !!c.engine, blank: true,
                      })}>Print a blank copy</button>
                    </td>
                  </tr>
                  {open === c.id ? (
                    <tr>
                      <td colSpan={8} style={{ background: 'var(--surface-2)' }}>
                        <div className="small" style={{ display: 'grid', gap: 6, padding: '4px 0' }}>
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
          </tbody>
        </table>
      </div>
    </>
  );
}
