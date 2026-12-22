'use client';

import Link from 'next/link';
import { useState } from 'react';
import { applies, type Checklist, type SchemeKey } from '@gaf/checklist-schema';
import { Icon } from '@/components/Icon';
import { InfoTip } from '@/components/InfoTip';
import { Modal } from '@/components/Modal';
import { PageHead } from '@/components/PageHead';
import { useWorkspace } from '@/lib/platform';
import { assignChecklist, moveChecklistStart } from '@/lib/api-data';
import { assignFrom, upcoming, type ScheduledChecklist } from '@/lib/assignments';
import { cellVersions } from '@/lib/checklists';
import { fmtDate, TODAY } from '@/lib/format';
import { routes } from '@/lib/routes';
import { atName, typeName, type SchemeConfig } from '@/lib/schemes';
import { StartDateDialog } from './StartDateDialog';
import { VersionPicker } from './VersionPicker';

export function MatrixPage({ scheme }: { scheme: SchemeKey }) {
  const { S, sd, ix, update, toast, remote } = useWorkspace(scheme);
  const [edit, setEdit] = useState<string | null>(null);
  const [moving, setMoving] = useState<ScheduledChecklist | null>(null);
  const [gapsOnly, setGapsOnly] = useState(false);
  const [filling, setFilling] = useState<string | null>(null);
  const unit = S.unit.toLowerCase(), audit = S.audit.toLowerCase();

  /** The row already names the type: "Oil tanker · Ship survey" shows as "Ship survey". */
  const short = (name: string, type: string) => (name.toLowerCase().startsWith(type.toLowerCase()) && name.slice(type.length).replace(/^[\s·:–-]+/, '')) || name;
  const keyOf = (t: string, a: string) => `${t}|${a}`;
  const total = S.shipTypes.length * S.auditTypes.length;
  const covered = S.shipTypes.reduce((n, t) => n + S.auditTypes.filter((a) => sd.assignments[keyOf(t.id, a.id)]).length, 0);
  const pct = total ? Math.round((covered / total) * 100) : 100;
  const emptyIn = (t: string) => S.auditTypes.filter((a) => !sd.assignments[keyOf(t, a.id)]);
  const rows = gapsOnly ? S.shipTypes.filter((t) => emptyIn(t.id).length) : S.shipTypes;
  /** The checklists that can be chosen for an audit type. */
  const choices = (a: string) => sd.checklists.filter((c) => !c.removed && (!c.auditTypes.length || c.auditTypes.includes(a)));

  const setCell = async (key: string, value: string) => {
    const [t, a] = key.split('|');
    setEdit(null);
    if (remote) {
      try { await assignChecklist(scheme, { shipType: t, auditType: a, checklistId: value || null }); }
      catch (e) { return toast(e instanceof Error ? e.message : 'The checklist was not assigned. Check the connection and try again.', 'error'); }
    }
    update((d) => assignFrom(d, [key], value || null));
    toast(value ? `${typeName(S, t)} × ${atName(S, a)} now uses ${sd.checklists.find((c) => c.id === value)?.name}.` : `Removed the checklist from ${typeName(S, t)} × ${atName(S, a)}.`);
  };

  /** Fills the empty cells of one row at once: one call per cell, then one change and one message. */
  const fillRow = async (t: string, picks: Record<string, string>) => {
    const chosen = Object.entries(picks).filter(([, id]) => id);
    setFilling(null);
    if (!chosen.length) return;
    if (remote) {
      try { for (const [a, id] of chosen) await assignChecklist(scheme, { shipType: t, auditType: a, checklistId: id }); }
      catch (e) { return toast(e instanceof Error ? e.message : 'Not every checklist was assigned. Check the connection and try again.', 'error'); }
    }
    update((d) => chosen.reduce((acc, [a, id]) => assignFrom(acc, [keyOf(t, a)], id), d));
    toast(`${typeName(S, t)}: assigned ${chosen.length} checklist${chosen.length === 1 ? '' : 's'} (${chosen.map(([a]) => atName(S, a)).join(', ')}).`);
  };

  /* A version starts on one date for all the types it was published for, so its date changes for all of them. */
  const movingPairs = moving ? (sd.scheduled ?? []).filter((c) => c.checklistId === moving.checklistId && c.from > TODAY) : [];
  const movingList = moving ? sd.checklists.find((c) => c.id === moving.checklistId) : undefined;
  const move = async (from: string | null): Promise<string | void> => {
    if (!moving || !movingList) return;
    const keys = movingPairs.map((c) => c.key);
    if (from && (sd.scheduled ?? []).some((c) => c.checklistId !== moving.checklistId && c.from === from && keys.includes(c.key))) return 'Another version already starts on that date for the same types. Choose another date.';
    if (remote) {
      try { await moveChecklistStart(scheme, moving.checklistId, from); }
      catch (e) { return e instanceof Error ? e.message : 'The date was not changed. Check the connection and try again.'; }
    }
    update((d) => {
      const rest = { ...d, checklists: d.checklists.map((c) => (c.id === moving.checklistId ? { ...c, startsOn: from } : c)), scheduled: (d.scheduled ?? []).filter((c) => !(c.checklistId === moving.checklistId && c.from > TODAY)) };
      return from ? assignFrom(rest, keys, moving.checklistId, from) : rest;
    });
    toast(from ? `${movingList.name} v${movingList.version} starts on ${fmtDate(from)}.` : `${movingList.name} v${movingList.version} will not replace the current version.`);
  };

  const fillType = filling ? S.shipTypes.find((t) => t.id === filling) : undefined;

  return (
    <>
      <PageHead icon="table" title="Assignment matrix"
        sub={<>Which checklist is used for each {unit} type and {audit} type. Without a checklist, that {audit} cannot be planned. Choices are saved immediately. The requirement count is for that {unit} type: requirements tagged for other types are left out. A new version with a start date is listed under ▾; choose it there to change the date.</>}
        admin={<>
          <label className="mx-gaps"><input type="checkbox" checked={gapsOnly} onChange={(e) => setGapsOnly(e.target.checked)} />Show only gaps</label>
          <Link className="btn primary" href={routes.builder(scheme)}><Icon n="plus" s={16} />New checklist</Link>
        </>} />
      <div className="card mx-cover">
        <b>Coverage</b>
        <span className="mx-bar" role="img" aria-label={`${pct} % covered`}><i style={{ width: `${pct}%` }} /></span>
        <span className="small"><b className="num">{covered}</b> of <b className="num">{total}</b> combinations · <b>{pct} %</b>{total - covered ? <> · <span className="mx-warn">{total - covered} {total - covered === 1 ? audit : S.audits.toLowerCase()} cannot be planned yet</span></> : ' · all covered'}</span>
      </div>
      <div className="tablewrap mx-wrap">
        <table className="matrix mx">
          <thead><tr><th>{S.unit} type</th>{S.auditTypes.map((a) => <th key={a.id}>{a.name}</th>)}</tr></thead>
          <tbody>
            {rows.map((t) => {
              const empty = emptyIn(t.id);
              return (
                <tr key={t.id}>
                  <th scope="row">
                    <span className="mx-type">
                      <span>{t.name}{t.note ? <InfoTip label={`About ${t.name}`}>{t.note}</InfoTip> : null}</span>
                      {empty.length ? <button type="button" className="btn sm ghost mx-fillbtn" aria-label={`Fill the empty cells of ${t.name}`} onClick={() => setFilling(t.id)}>Fill row</button> : null}
                    </span>
                  </th>
                  {S.auditTypes.map((a) => {
                    const key = keyOf(t.id, a.id);
                    const cl = sd.checklists.find((c) => c.id === sd.assignments[key]);
                    const n = cl ? cl.items.filter((id) => { const q = ix.q.get(id); return !!q && applies(q, [t.id]); }).length : 0;
                    const versions = cellVersions(sd, key);
                    const next = upcoming(sd, key);
                    const where = `${t.name}, ${a.name}`;
                    if (edit === key) return (
                      <td key={a.id}>
                        <select className="input" id={`m-${key}`} aria-label={`Checklist for ${where}`} autoFocus value={cl?.id ?? ''} onChange={(e) => setCell(key, e.target.value)} onBlur={() => setEdit(null)}>
                          <option value="">Not assigned</option>
                          {choices(a.id).map((c) => <option key={c.id} value={c.id}>{c.name} v{c.version}</option>)}
                        </select>
                      </td>
                    );
                    return (
                      <td key={a.id}>
                        {cl ? (
                          <span className="mx-cell">
                            <button type="button" className="mx-name" title={`${cl.name} v${cl.version} · ${n} requirements. Click to change`} aria-label={`${where}: ${cl.name} v${cl.version}, ${n} requirements. Change`} onClick={() => setEdit(key)}>
                              <span className="mx-n">{short(cl.name, t.name)}</span><span className="mono">v{cl.version}</span>
                            </button>
                            {versions.length > 1 ? (
                              <VersionPicker label={`Versions for ${where}`} mark={!!next.length} options={versions.map((v) => ({
                                id: v.list.id, version: v.list.version, state: v.state, on: v.state === 'current',
                                note: v.state === 'current' ? `in use · ${n} requirements` : v.state === 'upcoming' ? `starts ${fmtDate(v.from!)}` : v.state === 'retired' ? 'retired' : 'newer, not used here',
                                onSelect: v.state === 'upcoming' ? () => setMoving({ key, checklistId: v.list.id, from: v.from! })
                                  : v.state === 'other' ? () => void setCell(key, v.list.id) : undefined,
                              }))} />
                            ) : null}
                          </span>
                        ) : (
                          <>
                            <button type="button" className="mx-add" aria-label={`${where}: not assigned. Assign`} onClick={() => setEdit(key)}><span aria-hidden="true">+</span><span className="mx-add-l">Assign</span></button>
                            {next.map((u) => {
                              const nv = sd.checklists.find((c) => c.id === u.checklistId);
                              return nv ? <button key={u.from} type="button" className="btn ghost sm mx-next" aria-label={`${where}: ${nv.name} v${nv.version} starts on ${fmtDate(u.from)}. Change date`} onClick={() => setMoving(u)}>v{nv.version} from {fmtDate(u.from)}</button> : null;
                            })}
                          </>
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
            {!rows.length ? <tr><td colSpan={S.auditTypes.length + 1} className="empty">Every combination has a checklist.</td></tr> : null}
          </tbody>
        </table>
      </div>
      {fillType ? <FillRow S={S} type={fillType} empty={emptyIn(fillType.id).map((a) => a.id)} choices={choices} onSave={(p) => void fillRow(fillType.id, p)} onClose={() => setFilling(null)} /> : null}
      {moving && movingList ? <StartDateDialog name={`${movingList.name} v${movingList.version}`} from={moving.from} pairs={movingPairs.map((c) => { const [t, a] = c.key.split('|'); return `${typeName(S, t)} × ${atName(S, a)}`; })} onSave={move} onClose={() => setMoving(null)} /> : null}
    </>
  );
}

/** One drop-down per empty cell of a row, with a checklist made for that type pre-chosen when there is one. */
function FillRow({ S, type, empty, choices, onSave, onClose }: {
  S: SchemeConfig; type: { id: string; name: string }; empty: string[];
  choices: (a: string) => Checklist[]; onSave: (picks: Record<string, string>) => void; onClose: () => void;
}) {
  const [picks, setPicks] = useState<Record<string, string>>(() => Object.fromEntries(empty.map((a) => [a,
    choices(a).filter((c) => c.shipTypes.includes(type.id)).sort((x, y) => y.published.localeCompare(x.published))[0]?.id ?? ''])));
  const n = Object.values(picks).filter(Boolean).length;
  return (
    <Modal title={`Fill row: ${type.name}`} onClose={onClose}>
      <div className="mx-fill">
        {empty.map((a) => (
          <div key={a} className="field">
            <label htmlFor={`fill-${a}`}>{atName(S, a)}</label>
            <select className="input" id={`fill-${a}`} value={picks[a]} onChange={(e) => setPicks((p) => ({ ...p, [a]: e.target.value }))}>
              <option value="">Leave empty</option>
              {choices(a).map((c) => <option key={c.id} value={c.id}>{c.name} v{c.version}</option>)}
            </select>
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
        <button type="button" className="btn" onClick={onClose}>Cancel</button>
        <button type="button" className="btn primary" disabled={!n} onClick={() => onSave(picks)}>Assign {n} checklist{n === 1 ? '' : 's'}</button>
      </div>
    </Modal>
  );
}
