'use client';

import { useMemo, useState } from 'react';
import { elKey, secKey, type Element, type Question, type SchemeKey, type Section } from '@gaf/checklist-schema';
import { Icon } from '@/components/Icon';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { PageHead } from '@/components/PageHead';
import { UnsavedNotice } from '@/components/UnsavedNotice';
import { useWorkspace } from '@/lib/platform';
import type { Scope } from '@gaf/checklist-schema';
import { QuestionForm } from './QuestionForm';
import { EngineConfigCard } from './EngineConfigCard';
import { ENGINE_DEFAULT } from '@gaf/scoring-engine';

const PAGE = 60;

export function QuestionBankPage({ scheme }: { scheme: SchemeKey }) {
  const ws = useWorkspace(scheme);
  const { S, sd, ix, update, toast, remote } = ws;
  /* With the service on, question bank changes are not stored yet; every message says so. */
  const until = remote ? ' Not saved yet: it is gone after you reload the page.' : '';
  const sea = scheme === 'sea';
  const [q, setQ] = useState('');
  const [scope, setScope] = useState<Scope>('ship');
  const [part, setPart] = useState('all');
  const [sec, setSec] = useState('all');
  const [limit, setLimit] = useState(PAGE);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Question | null>(null);
  const [removing, setRemoving] = useState<Question | null>(null);
  const [resetting, setResetting] = useState(false);
  const [tag, setTag] = useState('all');

  const usedIn = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of sd.checklists) for (const id of c.items) m.set(id, (m.get(id) ?? 0) + 1);
    return m;
  }, [sd.checklists]);
  const sectionOptions = sea ? sd.sections.filter((s) => s.scope === scope && (part === 'all' || s.type === part)) : sd.elements;
  const rows = sd.questions.filter((x) =>
    (!sea || x.scope === scope) && (part === 'all' || x.type === part) &&
    (sec === 'all' || (sea ? secKey(x) : elKey(x)) === sec) &&
    (tag === 'all' || (x.tags ?? []).includes(tag)) &&
    (!q || `${x.code} ${x.text} ${(x.tags ?? []).join(' ')}`.toLowerCase().includes(q.toLowerCase())));
  const allTags = [...new Set(sd.questions.flatMap((x) => x.tags ?? []))].sort();
  const filter = (fn: () => void) => { fn(); setLimit(PAGE); };

  const save = (nq: Question, extra: { element?: Element | null; section?: Section | null }) => {
    if (editing) {
      update((d) => ({ ...d, questions: d.questions.map((x) => (x.id === nq.id ? nq : x)) }));
      setEditing(null);
      toast(`Saved ${nq.code}. Published checklists keep their version; new checklists use this wording.${until}`);
      return;
    }
    update((d) => ({
      ...d, questions: [...d.questions, nq],
      elements: extra.element ? [...d.elements, extra.element] : d.elements,
      sections: extra.section ? [...d.sections, extra.section] : d.sections,
    }));
    setOpen(false);
    toast(`Added ${nq.code}${extra.section ? ` in the new section ${extra.section.code}` : extra.element ? ` in the new ${sea ? 'element' : 'section'} ${extra.element.code}` : ''}. Pick it in the checklist builder; published checklists stay unchanged.${until}`);
  };
  const remove = (x: Question) => {
    const n = usedIn.get(x.id) ?? 0;
    if (n) { toast(`${x.code} is used in ${n} checklist${n === 1 ? '' : 's'}. Publish new versions without it first; published checklists stay as they are.`, 'error'); setRemoving(null); return; }
    update((d) => ({ ...d, questions: d.questions.filter((y) => y.id !== x.id) }));
    setRemoving(null);
    toast(`Deleted ${x.code} from the question bank.${until}`);
  };

  return (
    <>
      <PageHead icon="book" title="Question bank"
        sub={sea ? 'Every requirement from GAF’s office and ship checklists, grouped by section and element. Checklists are built by picking from here.'
          : 'Every requirement of part B (additional requirements) from GAF’s Inland navigation Programme of Requirements. Part A is the engine table, which every checklist includes.'}
        admin={<button className="btn primary" onClick={() => setOpen(true)}><Icon n="plus" s={16} />Add requirement</button>} />
      {remote ? <UnsavedNotice title="Changes on this page are not saved yet.">Requirements{sea ? '' : ' and engine values'} you add, change or delete here are gone after you reload the page, and colleagues do not see them.</UnsavedNotice> : null}
      {!sea ? (
        <EngineConfigCard cfg={sd.engineCfg ?? ENGINE_DEFAULT}
          onChange={(patch) => update((d) => ({ ...d, engineCfg: { ...(d.engineCfg ?? ENGINE_DEFAULT), ...patch } }))}
          onReset={() => setResetting(true)} />
      ) : null}
      <div className="toolbar">
        <input className="input" id="qq" aria-label="Search requirements" placeholder="Search code or text" value={q} onChange={(e) => filter(() => setQ(e.target.value))} />
        {sea ? (
          <>
            <div className="seg" role="group" aria-label="Scope">
              {S.scopes.map((s) => <button key={s.id} className={scope === s.id ? 'on' : ''} onClick={() => filter(() => { setScope(s.id); setSec('all'); })}>{s.name}</button>)}
            </div>
            <select className="input" id="qp" aria-label="Part" value={part} onChange={(e) => filter(() => { setPart(e.target.value); setSec('all'); })}>
              <option value="all">Basic, Ranking and Visual</option>{S.parts.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </>
        ) : null}
        <select className="input" id="qs" aria-label="Section" value={sec} onChange={(e) => filter(() => setSec(e.target.value))}>
          <option value="all">All sections</option>
          {sectionOptions.map((s) => <option key={s.key} value={s.key}>{sea && s.type ? `${s.type[0].toUpperCase()} · ` : ''}{s.code} {s.name}</option>)}
        </select>
        {allTags.length ? (
          <select className="input" id="qt" aria-label="Tag" value={tag} onChange={(e) => filter(() => setTag(e.target.value))}>
            <option value="all">All tags</option>{allTags.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        ) : null}
        <span className="small muted">{rows.length} of {sd.questions.length}</span>
      </div>
      <div className="tablewrap">
        <table>
          <thead><tr><th>Code</th><th>Requirement</th><th>Part</th><th>Element</th><th>Points</th>{sea ? <th>Interview</th> : null}<th>Used in</th><th><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>
            {rows.slice(0, limit).map((x) => {
              const el = ix.el.get(elKey(x));
              const used = usedIn.get(x.id) ?? 0;
              return (
                <tr key={x.id}>
                  <td className="mono small">{x.code}</td>
                  <td style={{ minWidth: 300 }}>
                    <div>{x.text}</div>
                    {x.guidance ? <div className="small muted">Focus: {x.guidance}</div> : null}
                    {x.alt ? <span className="tag" style={{ marginTop: 4 }}>Alternative</span> : null}
                    {(x.tags ?? []).length ? <div className="chips" style={{ marginTop: 4 }}>{(x.tags ?? []).map((t) => <button key={t} className="chip" onClick={() => filter(() => setTag(t))} title={`Show only ${t}`}>{t}</button>)}</div> : null}
                  </td>
                  <td><span className={`tag ${sea ? x.type : 'ranking'}`}>{sea ? S.parts.find((p) => p.id === x.type)?.name : 'Additional'}</span></td>
                  <td className="small" style={{ minWidth: 160 }}><span className="mono muted">{x.element}</span> {el?.name ?? ''}{x.subElement ? <div className="small muted">› {x.subElement}</div> : null}</td>
                  <td className="num">{x.type === 'ranking' ? x.points : '–'}</td>
                  {sea ? (
                    <td className="small" style={{ minWidth: 140 }}>
                      {x.interview?.length ? <>{x.interview.join(', ')}<div className="small muted">This question only</div></> : <span className="muted" title="The element’s interviewees">{el?.roles?.join(', ') || '–'}</span>}
                    </td>
                  ) : null}
                  <td className="small num">{used} checklist{used === 1 ? '' : 's'}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    <span style={{ display: 'inline-flex', gap: 6 }}>
                      <button className="btn sm" aria-label={`Edit ${x.code}`} onClick={() => setEditing(x)}>Edit</button>
                      <button className="btn sm ghost" aria-label={`Delete ${x.code}`} onClick={() => (used ? remove(x) : setRemoving(x))}>Delete</button>
                    </span>
                  </td>
                </tr>
              );
            })}
            {!rows.length ? <tr><td colSpan={sea ? 8 : 7} className="empty">No requirements match.</td></tr> : null}
          </tbody>
        </table>
      </div>
      {rows.length > limit ? <button className="btn" style={{ justifySelf: 'center' }} onClick={() => setLimit((l) => l + 100)}>Show 100 more ({rows.length - limit} left)</button> : null}
      {removing ? (
        <ConfirmDialog title={`Delete ${removing.code}?`} confirm="Delete requirement" danger onClose={() => setRemoving(null)} onConfirm={() => remove(removing)}>
          “{removing.text}” is removed from the question bank. No checklist uses it.
        </ConfirmDialog>
      ) : null}
      {resetting ? (
        <ConfirmDialog title="Reset the engine table?" confirm="Reset to GAF defaults" danger onClose={() => setResetting(false)}
          onConfirm={() => { update((d) => ({ ...d, engineCfg: undefined })); setResetting(false); toast(`Engine table reset to the GAF 2023 values.${until}`); }}>
          All points and options you changed go back to the GAF 2023 values. Scores change straight away, also for {S.audits.toLowerCase()} already started.
        </ConfirmDialog>
      ) : null}
      {open ? <QuestionForm ws={ws} onClose={() => setOpen(false)} onSave={save} /> : null}
      {editing ? <QuestionForm ws={ws} editing={editing} onClose={() => setEditing(null)} onSave={save} /> : null}
    </>
  );
}
