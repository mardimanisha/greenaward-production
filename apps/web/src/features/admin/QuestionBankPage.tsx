'use client';

import Link from 'next/link';
import { Fragment, useMemo, useState } from 'react';
import { applies, elKey, secKey, type Element, type Question, type SchemeKey, type Section } from '@gaf/checklist-schema';
import { Icon } from '@/components/Icon';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { InfoTip } from '@/components/InfoTip';
import { FilterChip, ListToolbar, SearchField } from '@/components/ListToolbar';
import { RowMenu } from '@/components/RowMenu';
import { PageHead } from '@/components/PageHead';
import { UnsavedNotice } from '@/components/UnsavedNotice';
import { useWorkspace } from '@/lib/platform';
import type { Scope } from '@gaf/checklist-schema';
import { routes } from '@/lib/routes';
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
const num = (n: number) => n.toLocaleString('en');

/** The first two names and "+6"; the full list shows on hover and keyboard focus. */
function ShortList({ items, label, note }: { items: string[]; label: string; note?: string }) {
  const rest = items.length - 2;
  return (
    <span className="qb-short" title={rest > 0 ? undefined : note}>
      {items.slice(0, 2).join(', ')}
      {rest > 0 ? (
        <span className="qb-more" tabIndex={0} role="note" aria-label={`${label}: ${items.join(', ')}${note ? `. ${note}` : ''}`}>
          +{rest}
          <span className="qb-more-pop" aria-hidden="true">{items.join(', ')}{note ? <span className="qb-more-note">{note}</span> : null}</span>
        </span>
      ) : null}
    </span>
  );
}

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
  const secCount = new Map<string, number>(), elCount = new Map<string, number>();
  for (const x of rows) { if (sea) secCount.set(secKey(x), (secCount.get(secKey(x)) ?? 0) + 1); elCount.set(elKey(x), (elCount.get(elKey(x)) ?? 0) + 1); }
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
      <ListToolbar count={`${num(rows.length)} of ${num(sd.questions.length)}${inactiveCount && state !== 'inactive' ? ` · ${inactiveCount} inactive` : ''}`}
        onClear={q || part !== 'all' || sec !== 'all' || shipType !== 'all' || state !== 'all' || tag !== 'all' ? () => filter(() => { setQ(''); setPart('all'); setSec('all'); setShipType('all'); setState('all'); setTag('all'); }) : undefined}>
        <SearchField value={q} onChange={(v) => filter(() => setQ(v))} placeholder="Search code or text" label="Search requirements" />
        {sea ? (
          <>
            <div className="seg lt-seg" role="group" aria-label="Scope">
              {S.scopes.map((s) => <button key={s.id} type="button" className={scope === s.id ? 'on' : ''} aria-pressed={scope === s.id} onClick={() => filter(() => { setScope(s.id); setSec('all'); })}>{s.name}</button>)}
            </div>
            <FilterChip label="Part" value={part === 'all' ? '' : part} onChange={(v) => filter(() => { setPart(v || 'all'); setSec('all'); })} options={S.parts.map((p) => ({ value: p.id, label: p.name }))} />
          </>
        ) : null}
        <FilterChip label="Section" value={sec === 'all' ? '' : sec} onChange={(v) => filter(() => setSec(v || 'all'))}
          options={sectionOptions.map((s) => ({ value: s.key, label: `${sea && s.type ? `${s.type[0].toUpperCase()} · ` : ''}${s.code} ${s.name}` }))} />
        <FilterChip label={`${S.unit} type`} value={shipType === 'all' ? '' : shipType} onChange={(v) => filter(() => setShipType(v || 'all'))} options={S.shipTypes.map((t) => ({ value: t.id, label: t.name }))} />
        <FilterChip label="Status" value={state === 'all' ? '' : state} onChange={(v) => filter(() => setState((v || 'all') as typeof state))} options={[{ value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }]} />
        {allTags.length ? <FilterChip label="Tag" value={tag === 'all' ? '' : tag} onChange={(v) => filter(() => setTag(v || 'all'))} options={allTags.map((t) => ({ value: t, label: t }))} /> : null}
      </ListToolbar>
      <div className="tablewrap">
        <table className="qb-table">
          <thead><tr><th>Code</th><th>Requirement</th><th>Part</th><th>{S.unit} types</th><th>Points</th>{sea ? <th>Interview</th> : null}<th>Used in</th><th><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>
            {rows.slice(0, limit).map((x, i, shownRows) => {
              const el = ix.el.get(elKey(x));
              const used = usedIn.get(x.id) ?? 0;
              const section = sea ? ix.sec.get(secKey(x)) : null;
              const prev = shownRows[i - 1];
              /* Group headings: a section (seagoing) when it changes, then the element. */
              const newSec = sea && (!prev || secKey(prev) !== secKey(x));
              const newEl = newSec || !prev || elKey(prev) !== elKey(x);
              const roles = x.interview?.length ? x.interview : el?.roles ?? [];
              const cols = sea ? 8 : 7;
              return (
                <Fragment key={x.id}>
                  {newSec ? <tr className="qb-sec"><th colSpan={cols} scope="colgroup"><span className="mono">{section?.code ?? x.section}</span> {section?.name ?? ''}<span className="muted"> · {num(secCount.get(secKey(x)) ?? 0)} requirements</span></th></tr> : null}
                  {newEl ? <tr className="qb-el"><th colSpan={cols} scope="colgroup"><span className="mono">{x.element}</span> {el?.name ?? ''}{!sea ? <span className="muted"> · {num(elCount.get(elKey(x)) ?? 0)} requirements</span> : null}</th></tr> : null}
                  <tr className={x.inactive ? 'inactive' : undefined}>
                    <td className="small"><span className="mono nowrap">{x.code}</span>{x.inactive ? <div><span className="pill neutral">Inactive</span></div> : null}</td>
                    <td className="qb-req">
                      <div className="qtext">{x.text}{x.guidance || x.interpretation ? (
                        <InfoTip label={`Focus and interpretation of ${x.code}`}>
                          {x.guidance ? <span style={{ display: 'block' }}><b>Focus:</b> {x.guidance}</span> : null}
                          {x.interpretation ? <span style={{ display: 'block', whiteSpace: 'pre-line' }}><b>Interpretation:</b> {x.interpretation}</span> : null}
                        </InfoTip>
                      ) : null}</div>
                      {x.subElement || x.alt || (x.tags ?? []).length ? (
                        <div className="qb-meta">
                          {x.subElement ? <span className="small muted">› {x.subElement}</span> : null}
                          {x.alt ? <span className="tag">Alternative</span> : null}
                          {(x.tags ?? []).map((t) => <button key={t} type="button" className="chip qb-tagchip" onClick={() => filter(() => setTag(t))} title={`Show only ${t}`}>{t}</button>)}
                        </div>
                      ) : null}
                    </td>
                    <td><span className={`tag ptag ptag-${sea ? x.type : 'ranking'}`}>{sea ? S.parts.find((p) => p.id === x.type)?.name : 'Additional'}</span></td>
                    <td className="small"><ShortList items={x.ship === 'all' ? ['All types'] : x.ship.map((t) => typeName(S, t))} label={`${S.unit} types of ${x.code}`} /></td>
                    <td className="small num nowrap">{x.type === 'ranking' ? x.points : <span className="muted">pass/fail</span>}</td>
                    {sea ? (
                      <td className="small">
                        {roles.length ? <ShortList items={roles} label={`Interview for ${x.code}`} note={x.interview?.length ? 'This question only' : 'The element’s interviewees'} /> : <span className="muted">–</span>}
                      </td>
                    ) : null}
                    <td className="small nowrap">{used ? <Link href={routes.checklists(scheme)}>{used} checklist{used === 1 ? '' : 's'}</Link> : <span className="muted">0 checklists</span>}</td>
                    <td className="actions">
                      <button type="button" className="btn sm" aria-label={`Edit ${x.code}`} onClick={() => setEditing(x)}>Edit</button>
                      <RowMenu label={`More actions for ${x.code}`} items={[
                        { label: `History${x.history?.length ? ` (${x.history.length})` : ''}`, onSelect: () => setHistory(x) },
                        x.inactive ? { label: 'Activate', onSelect: () => toggleActive(x) } : { label: 'Deactivate…', danger: true, onSelect: () => setRemoving(x) },
                      ]} />
                    </td>
                  </tr>
                </Fragment>
              );
            })}
            {!rows.length ? <tr><td colSpan={sea ? 8 : 7} className="empty">No requirements match.</td></tr> : null}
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
