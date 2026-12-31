'use client';

import { useState } from 'react';
import type { Question, Scope } from '@gaf/checklist-schema';
import { InfoTip } from '@/components/InfoTip';
import { Modal } from '@/components/Modal';
import { inMatrix } from '@/lib/assignments';
import type { WorkspaceProps } from '@/lib/platform';
import { edited, replaceIn, rolesOf, tagsOf } from './bank';

const clean = (v: string) => v.trim().replace(/\s+/g, ' ');
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** One entry: change the name and save, or delete after a second click. */
function Row({ name, usage, others, merge, blocked, warn, onRename, onDelete }: {
  name: string;
  usage: string;
  others: string[];
  /** Renaming to a name that exists joins the two; without this it is refused. */
  merge?: boolean;
  /** Why it cannot be deleted. */
  blocked?: string;
  warn: string;
  onRename: (to: string) => void;
  onDelete: () => void;
}) {
  const [v, setV] = useState(name);
  const [asking, setAsking] = useState(false);
  const to = clean(v);
  const taken = others.find((o) => same(o, to));
  const ready = !!to && to !== name && (merge || !taken);
  const save = () => { if (ready) onRename(taken ?? to); };
  return (
    <li>
      <div className="bl-row">
        <input className="input" aria-label={`Name of ${name}`} value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') save(); }} />
        <span className="small muted">{usage}</span>
        <button type="button" className="btn sm" disabled={!ready} aria-label={`Save the new name of ${name}`} onClick={save}>{taken && merge ? 'Merge' : 'Save'}</button>
        <button type="button" className="btn sm ghost" aria-label={`Delete ${name}`} disabled={!!blocked} onClick={() => setAsking(true)}>Delete</button>
      </div>
      {taken ? <div className="hint">{merge ? `${taken} is already in the list. Merge joins the two.` : `${taken} already exists.`}</div> : null}
      {blocked ? <div className="hint">Cannot be deleted: {blocked}</div> : null}
      {asking ? (
        <div className="bl-ask small" role="alert">
          <span>{warn}</span>
          <span style={{ display: 'inline-flex', gap: 6 }}>
            <button type="button" className="btn sm" style={{ color: 'var(--bad)' }} onClick={onDelete}>Delete {name}</button>
            <button type="button" className="btn sm ghost" onClick={() => setAsking(false)}>Keep</button>
          </span>
        </div>
      ) : null}
    </li>
  );
}

function AddRow({ label, taken, onAdd }: { label: string; taken: string[]; onAdd: (v: string) => void }) {
  const [v, setV] = useState('');
  const name = clean(v);
  const dup = taken.find((t) => same(t, name));
  const add = () => { if (name && !dup) { onAdd(name); setV(''); } };
  return (
    <div>
      <div className="bl-row">
        <input className="input" aria-label={label} placeholder={label} value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') add(); }} />
        <button type="button" className="btn sm primary" disabled={!name || !!dup} onClick={add}>Add</button>
      </div>
      {dup ? <div className="hint">{dup} already exists.</div> : null}
    </div>
  );
}

type List = 'types' | 'tags' | 'roles';

/** The lists requirements pick from: ship types, tags and (seagoing) who is interviewed. Changes reach every requirement. */
export function BankLists({ ws, until, onClose }: { ws: WorkspaceProps; until: string; onClose: () => void }) {
  const { S, sd, user, update, toast } = ws;
  const sea = S.key === 'sea';
  const unit = S.unit.toLowerCase();
  const [list, setList] = useState<List>('types');
  const [scope, setScope] = useState<Scope>('ship');
  const tags = tagsOf(sd);
  const roles = rolesOf(sd, scope);
  const count = (n: number) => `${n} requirement${n === 1 ? '' : 's'}`;
  /** Replaces the requirements `touch` gives a new version of, and notes the change in their history. */
  const each = (qs: Question[], touch: (q: Question) => Question) => qs.map((q) => { const n = touch(q); return n === q ? q : edited(q, n, user.name, S); });
  const orNone = (v: string[]) => (v.length ? v : undefined);

  const addType = (name: string) => {
    const base = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) || 'type';
    let id = base;
    for (let i = 2; S.shipTypes.some((t) => t.id === id); i++) id = `${base}-${i}`;
    update((d) => ({ ...d, shipTypes: [...S.shipTypes, { id, name }] }));
    toast(`Added ${name}. Pick it under “Applies to” on the requirements it needs, and assign a checklist to it in the assignment matrix.${until}`);
  };
  const renameType = (id: string, from: string, to: string) => {
    update((d) => ({ ...d, shipTypes: S.shipTypes.map((t) => (t.id === id ? { ...t, name: to } : t)) }));
    toast(`Renamed ${from} to ${to}.${until}`);
  };
  const typeBlocked = (id: string) => {
    const reg = S.vessels.filter((v) => v.type === id).length;
    if (reg) return `${reg} ${(reg === 1 ? S.unit : S.units).toLowerCase()} on the register ${reg === 1 ? 'has' : 'have'} this type.`;
    if (S.auditTypes.some((a) => inMatrix(sd, `${id}|${a.id}`))) return 'it has checklists in the assignment matrix.';
    const only = sd.questions.filter((q) => q.ship !== 'all' && q.ship.length === 1 && q.ship[0] === id).length;
    return only ? `${count(only)} appl${only === 1 ? 'ies' : 'y'} to this type only.` : undefined;
  };
  const deleteType = (id: string, name: string) => {
    update((d) => ({
      ...d,
      shipTypes: S.shipTypes.filter((t) => t.id !== id),
      questions: each(d.questions, (q) => (q.ship !== 'all' && q.ship.includes(id) ? { ...q, ship: q.ship.filter((t) => t !== id) } : q)),
      assignments: Object.fromEntries(Object.entries(d.assignments).filter(([k]) => !k.startsWith(`${id}|`))),
    }));
    toast(`Deleted ${name}.${until}`);
  };
  const changeTag = (from: string, to: string | null) => {
    update((d) => ({
      ...d,
      tagList: replaceIn(tagsOf(d), from, to),
      questions: each(d.questions, (q) => (q.tags?.includes(from) ? { ...q, tags: orNone(replaceIn(q.tags, from, to)) } : q)),
    }));
    toast(`${to ? `Renamed the tag ${from} to ${to}` : `Deleted the tag ${from}`}.${until}`);
  };
  const changeRole = (from: string, to: string | null) => {
    update((d) => ({
      ...d,
      roleList: { ...d.roleList, [scope]: replaceIn(d.roleList?.[scope] ?? [], from, to) },
      elements: d.elements.map((e) => (e.scope === scope && e.roles?.includes(from) ? { ...e, roles: replaceIn(e.roles, from, to) } : e)),
      questions: each(d.questions, (q) => (q.scope === scope && q.interview?.includes(from) ? { ...q, interview: orNone(replaceIn(q.interview, from, to)) } : q)),
    }));
    toast(`${to ? `Renamed ${from} to ${to}` : `Deleted ${from}`} in the interview list.${until}`);
  };
  const tabs: [List, string][] = [['types', `${S.unit} types`], ['tags', 'Tags'], ...(sea ? [['roles', 'Interview'] as [List, string]] : [])];

  return (
    <Modal title="Edit lists" onClose={onClose} actions={null}>
      <div className="seg" role="group" aria-label="List">
        {tabs.map(([id, n]) => <button type="button" key={id} className={list === id ? 'on' : ''} aria-pressed={list === id} onClick={() => setList(id)}>{n}</button>)}
      </div>
      {list === 'types' ? (
        <>
          <InfoTip label="About this list">The {unit} types a requirement can apply to. The register, the checklist builder and the assignment matrix use the same list.</InfoTip>
          <AddRow label={`New ${unit} type`} taken={S.shipTypes.map((t) => t.name)} onAdd={addType} />
          <ul className="bl">
            {S.shipTypes.map((t) => (
              <Row key={`${t.id}|${t.name}`} name={t.name} others={S.shipTypes.filter((x) => x.id !== t.id).map((x) => x.name)} blocked={typeBlocked(t.id)}
                usage={count(sd.questions.filter((q) => q.ship !== 'all' && q.ship.includes(t.id)).length)}
                warn="It is taken off every requirement that names it." onRename={(to) => renameType(t.id, t.name, to)} onDelete={() => deleteType(t.id, t.name)} />
            ))}
          </ul>
        </>
      ) : null}
      {list === 'tags' ? (
        <>
          <InfoTip label="About tags">Correct a tag here and it changes on every requirement that has it.</InfoTip>
          <AddRow label="New tag" taken={tags} onAdd={(v) => { update((d) => ({ ...d, tagList: [...tagsOf(d), v] })); toast(`Added the tag ${v}.${until}`); }} />
          <ul className="bl">
            {tags.map((t) => (
              <Row key={t} name={t} merge others={tags.filter((x) => x !== t)} usage={count(sd.questions.filter((q) => q.tags?.includes(t)).length)}
                warn="It is taken off every requirement that has it." onRename={(to) => changeTag(t, to)} onDelete={() => changeTag(t, null)} />
            ))}
          </ul>
        </>
      ) : null}
      {list === 'roles' ? (
        <>
          <InfoTip label="About interviews">Who the questions are asked to: departments in the office, crew roles on board. A change here reaches every element and requirement of that kind.</InfoTip>
          <div className="seg" role="group" aria-label="Interview list">
            {S.scopes.map((s) => <button type="button" key={s.id} className={scope === s.id ? 'on' : ''} aria-pressed={scope === s.id} onClick={() => setScope(s.id)}>{s.name}</button>)}
          </div>
          <AddRow key={scope} label={scope === 'office' ? 'New department' : 'New crew role'} taken={roles}
            onAdd={(v) => { update((d) => ({ ...d, roleList: { ...d.roleList, [scope]: [...(d.roleList?.[scope] ?? []), v] } })); toast(`Added ${v} to the interview list.${until}`); }} />
          <ul className="bl">
            {roles.map((r) => {
              const els = sd.elements.filter((e) => e.scope === scope && e.roles?.includes(r)).length;
              return (
                <Row key={`${scope}|${r}`} name={r} merge others={roles.filter((x) => x !== r)}
                  usage={`${els} element${els === 1 ? '' : 's'}, ${count(sd.questions.filter((q) => q.scope === scope && q.interview?.includes(r)).length)}`}
                  warn="It is taken off every element and requirement that names it. A requirement left with nobody is asked to its element’s interviewees."
                  onRename={(to) => changeRole(r, to)} onDelete={() => changeRole(r, null)} />
              );
            })}
          </ul>
        </>
      ) : null}
    </Modal>
  );
}
