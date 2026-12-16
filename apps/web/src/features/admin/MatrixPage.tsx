'use client';

import Link from 'next/link';
import { useState } from 'react';
import { applies, type SchemeKey } from '@gaf/checklist-schema';
import { Icon } from '@/components/Icon';
import { PageHead } from '@/components/PageHead';
import { useWorkspace } from '@/lib/platform';
import { assignChecklist } from '@/lib/api-data';
import { countGaps } from '@/lib/findings';
import { routes } from '@/lib/routes';
import { atName, typeName } from '@/lib/schemes';

export function MatrixPage({ scheme }: { scheme: SchemeKey }) {
  const { S, sd, ix, update, toast, remote } = useWorkspace(scheme);
  const [edit, setEdit] = useState<string | null>(null);
  const gaps = countGaps(S, sd);

  const setCell = async (key: string, value: string) => {
    const [t, a] = key.split('|');
    setEdit(null);
    if (remote) {
      try { await assignChecklist(scheme, { shipType: t, auditType: a, checklistId: value || null }); }
      catch (e) { return toast(e instanceof Error ? e.message : 'The checklist was not assigned. Check the connection and try again.', 'error'); }
    }
    update((d) => ({ ...d, assignments: { ...d.assignments, [key]: value || null } }));
    toast(value ? `${typeName(S, t)} × ${atName(S, a)} now uses ${sd.checklists.find((c) => c.id === value)?.name}.` : `Removed the checklist from ${typeName(S, t)} × ${atName(S, a)}.`);
  };

  return (
    <>
      <PageHead icon="table" title="Assignment matrix" sub={`Which checklist is used for each ${S.unit.toLowerCase()} type and ${S.audit.toLowerCase()} type. Without a checklist, that ${S.audit.toLowerCase()} cannot be planned. Choices are saved immediately.`}
        admin={<div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          {gaps ? <span className="pill warn">{gaps} without a checklist</span> : <span className="pill good">All covered</span>}
          <Link className="btn primary" href={routes.builder(scheme)}><Icon n="plus" s={16} />New checklist</Link>
        </div>} />
      <div className="tablewrap">
        <table className="matrix">
          <thead><tr><th>{S.unit} type</th>{S.auditTypes.map((a) => <th key={a.id}>{a.name}</th>)}</tr></thead>
          <tbody>
            {S.shipTypes.map((t) => (
              <tr key={t.id}>
                <td style={{ minWidth: 170 }}><div style={{ fontWeight: 600 }}>{t.name}</div>{t.note ? <div className="small muted">{t.note}</div> : null}</td>
                {S.auditTypes.map((a) => {
                  const key = `${t.id}|${a.id}`;
                  const cl = sd.checklists.find((c) => c.id === sd.assignments[key]);
                  const n = cl ? cl.items.filter((id) => { const q = ix.q.get(id); return !!q && applies(q, [t.id]); }).length : 0;
                  return (
                    <td key={a.id}>
                      {edit === key ? (
                        <select className="input" id={`m-${key}`} aria-label={`Checklist for ${t.name}, ${a.name}`} autoFocus value={cl?.id ?? ''} onChange={(e) => setCell(key, e.target.value)} onBlur={() => setEdit(null)}>
                          <option value="">Not assigned</option>
                          {sd.checklists.filter((c) => c.auditTypes.includes(a.id)).map((c) => <option key={c.id} value={c.id}>{c.name} v{c.version}</option>)}
                        </select>
                      ) : (
                        <button className={`cell${cl ? '' : ' gap'}`} aria-label={`${t.name}, ${a.name}: ${cl ? `${cl.name} v${cl.version}` : 'not assigned'}. Change`} onClick={() => setEdit(key)}>
                          {cl ? <><span className="n">{cl.name}</span><span className="muted mono">v{cl.version} · {n} requirements</span></> : <><span className="n">Not assigned</span><span>Click to assign</span></>}
                        </button>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="hint">The requirement count is for that {S.unit.toLowerCase()} type: requirements tagged for other types are left out automatically.</p>
    </>
  );
}
