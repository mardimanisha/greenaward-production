'use client';

import { useMemo, useState } from 'react';
import { applies, elKey, secKey, type Element, type Question, type SchemeKey, type Section } from '@gaf/checklist-schema';
import { Icon } from '@/components/Icon';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { PageHead } from '@/components/PageHead';
import { UnsavedNotice } from '@/components/UnsavedNotice';
import { useWorkspace } from '@/lib/platform';
import type { Scope } from '@gaf/checklist-schema';
import { typeName } from '@/lib/schemes';
import { fmtDate } from '@/lib/format';
import { applyQuestionEdit, familyOf, type QuestionUpdate } from '@/lib/checklists';
import { addQuestion, edited, setInactive } from './bank';
import { BankLists } from './BankLists';
import { QuestionForm } from './QuestionForm';
import { QuestionHistory } from './QuestionHistory';
import { EngineConfigCard } from './EngineConfigCard';
import { ENGINE_DEFAULT } from '@gaf/scoring-engine';

const PAGE = 60;

export function QuestionBankPage({ scheme }: { scheme: SchemeKey }) {
  const ws = useWorkspace(scheme);
  const { S, sd, ix, user, update, toast, remote } = ws;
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
  const [shipType, setShipType] = useState('all');
  const [state, setState] = useState<'all' | 'active' | 'inactive'>('all');
  const [history, setHistory] = useState<Question | null>(null);
  const [lists, setLists] = useState(false);

  const usedIn = useMemo(() => {
    /* Checklists, not versions: one checklist with three versions counts once. */
    const m = new Map<string, Set<string>>();
    for (const c of sd.checklists) if (!c.removed) for (const id of c.items) m.set(id, (m.get(id) ?? new Set()).add(familyOf(c)));
    return new Map([...m].map(([id, s]) => [id, s.size]));
  }, [sd.checklists]);
  const sectionOptions = sea ? sd.sections.filter((s) => s.scope === scope && (part === 'all' || s.type === part)) : sd.elements;
  const rows = sd.questions.filter((x) =>
    (!sea || x.scope === scope) && (part === 'all' || x.type === part) &&
    (sec === 'all' || (sea ? secKey(x) : elKey(x)) === sec) &&
    (tag === 'all' || (x.tags ?? []).includes(tag)) &&
    (shipType === 'all' || applies(x, [shipType])) &&
    (state === 'all' || !!x.inactive === (state === 'inactive')) &&
    (!q || `${x.code} ${x.text} ${x.interpretation ?? ''} ${(x.tags ?? []).join(' ')}`.toLowerCase().includes(q.toLowerCase())));
  const allTags = [...new Set(sd.questions.flatMap((x) => x.tags ?? []))].sort();
  const inactiveCount = sd.questions.filter((x) => x.inactive).length;
  const filter = (fn: () => void) => { fn(); setLimit(PAGE); };

  const save = (nq: Question, extra: { element?: Element | null; section?: Section | null; checklists?: QuestionUpdate | null }) => {
    if (editing) {
      const next = edited(editing, nq, user.name, S);
      setEditing(null);
      if (next === editing) return toast(`Nothing changed in ${nq.code}.`);
      const plan = extra.checklists ?? null;
      const { made } = applyQuestionEdit(scheme, sd, next, plan, user.name);
      update((d) => applyQuestionEdit(scheme, d, next, plan, user.name).sd);
      toast(made.length
        ? `Saved ${nq.code}. Updated: ${made.map((m) => `${m.list.name} v${m.list.version}, used from ${fmtDate(m.at)}`).join('; ')}. ${S.audits} already planned keep their version.`
        : `Saved ${nq.code}. Published checklists keep the wording they have; new versions use this one.${until}`);
      return;
    }
    update((d) => addQuestion(d, nq, extra, user.name));
    setOpen(false);
    toast(`Added ${nq.code}${extra.section ? ` in the new section ${extra.section.code}` : extra.element ? ` in the new ${sea ? 'element' : 'section'} ${extra.element.code}` : ''}. Pick it in the checklist builder; published checklists stay unchanged.${until}`);
  };
  /** Nothing is deleted: a requirement goes out of use and stays visible with its history. */
  const toggleActive = (x: Question) => {
    const off = !x.inactive;
    update((d) => ({ ...d, questions: d.questions.map((y) => (y.id === x.id ? setInactive(y, off, user.name) : y)) }));
    toast(off ? `${x.code} is inactive now. New checklists cannot use it; published checklists stay as they are.${until}` : `${x.code} is active again.${until}`);
  };

  return (
    <>
      <PageHead icon="book" title="Question bank"
        sub={sea ? 'Every requirement from GAF’s office and ship checklists, grouped by section and element. Checklists are built by picking from here.'
          : 'Every requirement of part B (additional requirements) from GAF’s Inland navigation Programme of Requirements. Part A is the engine table, which every checklist includes.'}
        admin={<><button className="btn" onClick={() => setLists(true)}>Edit lists</button><button className="btn primary" onClick={() => setOpen(true)}><Icon n="plus" s={16} />Add requirement</button></>} />
      {remote ? <UnsavedNotice title="Changes on this page are not saved yet.">Requirements{sea ? '' : ' and engine values'} you add, change or deactivate here are gone after you reload the page, and colleagues do not see them.</UnsavedNotice> : null}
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
        <select className="input" id="qst" aria-label={`${S.unit} type`} value={shipType} onChange={(e) => filter(() => setShipType(e.target.value))}>
          <option value="all">All {S.unit.toLowerCase()} types</option>{S.shipTypes.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        <select className="input" id="qac" aria-label="Status" value={state} onChange={(e) => filter(() => setState(e.target.value as typeof state))}>
          <option value="all">Active and inactive</option><option value="active">Active only</option><option value="inactive">Inactive only</option>
        </select>
        {allTags.length ? (
          <select className="input" id="qt" aria-label="Tag" value={tag} onChange={(e) => filter(() => setTag(e.target.value))}>
            <option value="all">All tags</option>{allTags.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        ) : null}
        <span className="small muted">{rows.length} of {sd.questions.length}{inactiveCount ? ` · ${inactiveCount} inactive` : ''}</span>
      </div>
      <div className="tablewrap">
        <table>
          <thead><tr><th>Code</th><th>Section and element</th><th>Requirement</th><th>Part</th><th>{S.unit} types</th><th>Points</th>{sea ? <th>Interview</th> : null}<th>Used in</th><th><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>
            {rows.slice(0, limit).map((x) => {
              const el = ix.el.get(elKey(x));
              const used = usedIn.get(x.id) ?? 0;
              const section = sea ? ix.sec.get(secKey(x)) : null;
              return (
                <tr key={x.id} className={x.inactive ? 'inactive' : undefined}>
                  <td className="small"><span className="mono" style={{ whiteSpace: 'nowrap' }}>{x.code}</span>{x.inactive ? <div><span className="pill neutral">Inactive</span></div> : null}</td>
                  <td className="small" style={{ minWidth: 180 }}>
                    {section ? <div className="muted"><span className="mono">{section.code}</span> {section.name}</div> : null}
                    <div><span className="mono muted">{x.element}</span> {el?.name ?? ''}</div>
                    {x.subElement ? <div className="muted">› {x.subElement}</div> : null}
                  </td>
                  <td style={{ minWidth: 300 }}>
                    <div className="qtext">{x.text}</div>
                    {x.guidance ? <div className="small muted">Focus: {x.guidance}</div> : null}
                    {x.interpretation ? <div className="small muted" style={{ whiteSpace: 'pre-line' }}><b>Interpretation:</b> {x.interpretation}</div> : null}
                    {x.alt ? <span className="tag" style={{ marginTop: 4 }}>Alternative</span> : null}
                    {(x.tags ?? []).length ? <div className="chips" style={{ marginTop: 4 }}>{(x.tags ?? []).map((t) => <button key={t} className="chip" onClick={() => filter(() => setTag(t))} title={`Show only ${t}`}>{t}</button>)}</div> : null}
                  </td>
                  <td><span className={`tag ${sea ? x.type : 'ranking'}`}>{sea ? S.parts.find((p) => p.id === x.type)?.name : 'Additional'}</span></td>
                  <td className="small" style={{ minWidth: 110 }}>{x.ship === 'all' ? 'All types' : x.ship.map((t) => typeName(S, t)).join(', ')}</td>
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
                      <button className="btn sm ghost" aria-label={`History of ${x.code}`} onClick={() => setHistory(x)}>History{x.history?.length ? ` (${x.history.length})` : ''}</button>
                      <button className="btn sm ghost" aria-label={`${x.inactive ? 'Activate' : 'Deactivate'} ${x.code}`} onClick={() => (x.inactive ? toggleActive(x) : setRemoving(x))}>{x.inactive ? 'Activate' : 'Deactivate'}</button>
                    </span>
                  </td>
                </tr>
              );
            })}
            {!rows.length ? <tr><td colSpan={sea ? 9 : 8} className="empty">No requirements match.</td></tr> : null}
          </tbody>
        </table>
      </div>
      {rows.length > limit ? <button className="btn" style={{ justifySelf: 'center' }} onClick={() => setLimit((l) => l + 100)}>Show 100 more ({rows.length - limit} left)</button> : null}
      {removing ? (
        <ConfirmDialog title={`Set ${removing.code} to inactive?`} confirm="Set to inactive" danger onClose={() => setRemoving(null)} onConfirm={() => toggleActive(removing)}>
          “{removing.text}” stays in the question bank, marked Inactive, and new checklists cannot use it. {usedIn.get(removing.id) ? 'Published checklists that use it stay as they are; publish a new version to leave it out.' : 'No checklist uses it.'} You can activate it again.
        </ConfirmDialog>
      ) : null}
      {resetting ? (
        <ConfirmDialog title="Reset the engine table?" confirm="Reset to GAF defaults" danger onClose={() => setResetting(false)}
          onConfirm={() => { update((d) => ({ ...d, engineCfg: undefined })); setResetting(false); toast(`Engine table reset to the GAF 2023 values.${until}`); }}>
          All points and options you changed go back to the GAF 2023 values. Scores change straight away, also for {S.audits.toLowerCase()} already started.
        </ConfirmDialog>
      ) : null}
      {open ? <QuestionForm ws={ws} onClose={() => setOpen(false)} onSave={save} /> : null}
      {history ? <QuestionHistory q={history} onClose={() => setHistory(null)} /> : null}
      {lists ? <BankLists ws={ws} until={until} onClose={() => setLists(false)} /> : null}
      {editing ? <QuestionForm ws={ws} editing={editing} onClose={() => setEditing(null)} onSave={save} /> : null}
    </>
  );
}
