'use client';

import Link from 'next/link';
import { Fragment, useMemo, useState } from 'react';
import { applies, elKey, secKey, type Element, type Question, type SchemeKey, type Section } from '@gaf/checklist-schema';
import { useSort } from '@/components/useSort';
import { Icon } from '@/components/Icon';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { InfoTip } from '@/components/InfoTip';
import { FilterChip, ListToolbar, SearchField, Segments } from '@/components/ListToolbar';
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
/** Part A of Inland, the engine table: opens and closes with the sections of part B. */
const ENGINE = 'engine';
const num = (n: number) => n.toLocaleString('en');
/** Codes by number: 100, 101, 1000; 1200.2 before 1200.10. */
const byCode = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });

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
  /** The sections and elements that are closed. */
  const [closed, setClosed] = useState<ReadonlySet<string>>(() => new Set([ENGINE]));

  const usedIn = useMemo(() => {
    /* Checklists, not versions: one checklist with three versions counts once. */
    const m = new Map<string, Set<string>>();
    for (const c of sd.checklists) if (!c.removed) for (const id of c.items) m.set(id, (m.get(id) ?? new Set()).add(familyOf(c)));
    return new Map([...m].map(([id, s]) => [id, s.size]));
  }, [sd.checklists]);
  /* Elements 8101 to 8105 have no section of their own on GAF's list: they belong to 8100, like 8106 and up. */
  const secOf = (x: Question) => {
    if (x.section) return secKey(x);
    const base = `${x.scope}|${x.type}|${Math.floor(Number(x.element) / 100) * 100}`;
    return ix.sec.has(base) ? base : secKey(x);
  };
  /* A few inspection points stand under another element than their number says (8114.3 under 8113): here they follow their number. */
  const elOf = (x: Question) => {
    const own = `${x.scope}|${x.type}|${x.code.split('.')[0]}`;
    return x.type === 'visual' && ix.el.has(own) ? own : elKey(x);
  };
  const sectionOptions = sea ? sd.sections.filter((s) => s.scope === scope && (part === 'all' || s.type === part)) : sd.elements;
  const rows = sd.questions.filter((x) =>
    (!sea || x.scope === scope) && (part === 'all' || x.type === part) &&
    (sec === 'all' || (sea ? secOf(x) : elKey(x)) === sec) &&
    (tag === 'all' || (x.tags ?? []).includes(tag)) &&
    (shipType === 'all' || applies(x, [shipType])) &&
    (state === 'all' || !!x.inactive === (state === 'inactive')) &&
    (!q || `${x.code} ${x.text} ${x.interpretation ?? ''} ${(x.tags ?? []).join(' ')}`.toLowerCase().includes(q.toLowerCase()))).sort((a, b) => byCode(a.code, b.code));
  const sort = useSort<Question>();
  const secCount = new Map<string, number>(), elCount = new Map<string, number>();
  for (const x of rows) { if (sea) secCount.set(secOf(x), (secCount.get(secOf(x)) ?? 0) + 1); elCount.set(elOf(x), (elCount.get(elOf(x)) ?? 0) + 1); }
  const allTags = [...new Set(sd.questions.flatMap((x) => x.tags ?? []))].sort();
  const inactiveCount = sd.questions.filter((x) => x.inactive).length;
  /* A new search or filter opens every group again, so nothing found stays hidden. */
  const filter = (fn: () => void) => { fn(); setLimit(PAGE); setClosed((c) => new Set(c.has(ENGINE) ? [ENGINE] : [])); };
  /* Sections and elements stay together in code order; any other column gives one list without headings. */
  const grouped = !sort.on || sort.col === 'Code' || sort.col === 'Part';
  const groupKeys = [...(sea ? secCount.keys() : elCount.keys())];
  const allClosed = groupKeys.length > 0 && groupKeys.every((k) => closed.has(k));
  const toggleGroup = (key: string) => setClosed((c) => { const n = new Set(c); if (!n.delete(key)) n.add(key); return n; });
  const groupHead = (key: string, code: string | null | undefined, name: string, count: number | undefined, cls: string, cols: number) => (
    <tr className={cls}><th colSpan={cols} scope="colgroup">
      <button type="button" className="sec-toggle" aria-expanded={!closed.has(key)} onClick={() => toggleGroup(key)}>
        <Icon n="caretR" s={16} /><span><span className="mono">{code}</span> {name}<span className="muted"> · {num(count ?? 0)} requirement{count === 1 ? '' : 's'}</span></span>
      </button>
    </th></tr>
  );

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

  /* The headings first: the rows are ordered by the chosen one. */
  const head = <tr>{sort.th('Code', (x) => x.code, { steps: ['Lowest', 'Highest'] })}{sort.th('Requirement', (x) => x.text.replace(/^[^\p{L}\p{N}]+/u, ''))}{sort.th('Part', (x) => (sea ? S.parts.findIndex((p) => p.id === x.type) : 0), { steps: sea ? S.parts.map((p) => p.name) : ['Additional'] })}{sort.th(`${S.unit} types`, (x) => (x.ship === 'all' ? 'All types' : x.ship.map((t) => typeName(S, t)).join(', ')))}{sort.th('Points', (x) => (x.type === 'ranking' ? x.points : null))}{sea ? sort.th('Interview', (x) => (x.interview?.length ? x.interview : ix.el.get(elKey(x))?.roles ?? []).join(', ')) : null}{sort.th('Used in', (x) => usedIn.get(x.id) ?? 0)}<th><span className="sr-only">Actions</span></th></tr>;
  const ordered = sort.rows(rows);
  const isShut = (x: Question) => grouped && ((sea && closed.has(secOf(x))) || closed.has(elOf(x)));
  /* Closed groups keep their heading and do not count towards the rows shown. */
  const openCount = ordered.reduce((n, x) => n + (isShut(x) ? 0 : 1), 0);
  const left = Math.max(0, openCount - limit);
  const shown: Question[] = [];
  for (let i = 0, n = 0; i < ordered.length && (n < limit || isShut(ordered[i])); i++) { shown.push(ordered[i]); if (!isShut(ordered[i])) n++; }

  return (
    <>
      <PageHead icon="book" title="Question bank"
        sub={sea ? 'Every requirement from GAF’s office and ship checklists, grouped by section and element. Checklists are built by picking from here.'
          : 'Every requirement of part B (additional requirements) from GAF’s Inland navigation Programme of Requirements. Part A is the engine table, which every checklist includes.'}
        admin={<>{grouped && groupKeys.length ? <button className="btn" onClick={() => setClosed(allClosed ? new Set() : new Set([...groupKeys, ENGINE]))}>{allClosed ? 'Expand all' : 'Collapse all'}</button> : null}<button className="btn" onClick={() => setLists(true)}>Edit lists</button><button className="btn primary" onClick={() => setOpen(true)}><Icon n="plus" s={16} />Add requirement</button></>} />
      {remote ? <UnsavedNotice title="Changes on this page are not saved yet.">Requirements{sea ? '' : ' and engine values'} you add, change or deactivate here are gone after you reload the page, and colleagues do not see them.</UnsavedNotice> : null}
      {!sea ? (
        <EngineConfigCard open={!closed.has(ENGINE)} onToggle={() => toggleGroup(ENGINE)} cfg={sd.engineCfg ?? ENGINE_DEFAULT}
          onChange={(patch) => update((d) => ({ ...d, engineCfg: { ...(d.engineCfg ?? ENGINE_DEFAULT), ...patch } }))}
          onReset={() => setResetting(true)} />
      ) : null}
      <ListToolbar count={`${num(rows.length)} of ${num(sd.questions.length)}${inactiveCount && state !== 'inactive' ? ` · ${inactiveCount} inactive` : ''}`}
        onClear={q || part !== 'all' || sec !== 'all' || shipType !== 'all' || state !== 'all' || tag !== 'all' ? () => filter(() => { setQ(''); setPart('all'); setSec('all'); setShipType('all'); setState('all'); setTag('all'); }) : undefined}>
        <SearchField value={q} onChange={(v) => filter(() => setQ(v))} placeholder="Search code or text" label="Search requirements" />
        {sea ? (
          <>
            <Segments label="Scope" value={scope} onChange={(v) => filter(() => { setScope(v); setSec('all'); })} options={S.scopes.map((s) => ({ id: s.id, label: s.name }))} />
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
          <thead>{head}</thead>
          <tbody>
            {shown.map((x, i, shownRows) => {
              const el = ix.el.get(elKey(x));
              const used = usedIn.get(x.id) ?? 0;
              const section = sea ? ix.sec.get(secOf(x)) : null;
              const prev = shownRows[i - 1];
              /* Group headings: a section (seagoing) when it changes, then the element. */
              const newSec = grouped && sea && (!prev || secOf(prev) !== secOf(x));
              const secShut = grouped && sea && closed.has(secOf(x));
              const newEl = grouped && !secShut && (newSec || !prev || elOf(prev) !== elOf(x));
              const roles = x.interview?.length ? x.interview : el?.roles ?? [];
              const cols = sea ? 8 : 7;
              return (
                <Fragment key={x.id}>
                  {newSec ? groupHead(secOf(x), section?.code ?? x.section, section?.name ?? '', secCount.get(secOf(x)), 'qb-sec', cols) : null}
                  {newEl ? groupHead(elOf(x), ix.el.get(elOf(x))?.code ?? x.element, ix.el.get(elOf(x))?.name ?? '', elCount.get(elOf(x)), 'qb-el', cols) : null}
                  {isShut(x) ? null : <tr className={x.inactive ? 'inactive' : undefined}>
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
                  </tr>}
                </Fragment>
              );
            })}
            {!rows.length ? <tr><td colSpan={sea ? 8 : 7} className="empty">No requirements match.</td></tr> : null}
          </tbody>
        </table>
      </div>
      {left ? <button className="btn" style={{ justifySelf: 'center' }} onClick={() => setLimit((l) => l + 100)}>Show {Math.min(100, left)} more ({num(left)} left)</button> : null}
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
