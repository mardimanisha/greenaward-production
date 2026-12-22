'use client';

import { useSearchParams } from 'next/navigation';
import { useRouter } from '@/lib/nav-progress';
import { useMemo, useState } from 'react';
import { publishChecklist } from '@/lib/api-data';
import { applies, elKey, secKey, type Checklist, type Question, type RequirementType, type SchemeKey } from '@gaf/checklist-schema';
import { getEngineConfig, limitsFor } from '@gaf/scoring-engine';
import { familyOf, fullOrder, nextId, nextVersion as versionAfter, putBefore } from '@/lib/checklists';
import Link from 'next/link';
import { Icon } from '@/components/Icon';
import { InfoTip } from '@/components/InfoTip';
import { Stepper } from '@/components/Stepper';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { PageHead } from '@/components/PageHead';
import { useWorkspace } from '@/lib/platform';
import { fmtDate, TODAY } from '@/lib/format';
import { assignFrom, checklistOn } from '@/lib/assignments';
import { routes } from '@/lib/routes';
import { atName, atScope, typeName } from '@/lib/schemes';
import { addQuestion } from './bank';
import { QuestionForm } from './QuestionForm';

/** Checkbox that shows "some selected" as indeterminate. */
function TriCheck({ ids, selected, onSet, label }: { ids: string[]; selected: Set<string>; onSet: (ids: string[], on: boolean) => void; label: string }) {
  const n = ids.filter((id) => selected.has(id)).length;
  const state = n === 0 ? 'none' : n === ids.length ? 'all' : 'some';
  return (
    <input type="checkbox" aria-label={label} checked={state === 'all'}
      ref={(el) => { if (el) el.indeterminate = state === 'some'; }}
      onChange={() => onSet(ids, state !== 'all')} onClick={(e) => e.stopPropagation()} />
  );
}

/** Up and down buttons that move a section, element or question past its neighbour. */
function Move({ name, up, down }: { name: string; up?: () => void; down?: () => void }) {
  return (
    <span className="bmove" onClick={(e) => e.stopPropagation()}>
      <button type="button" aria-label={`Move ${name} up`} title="Move up" disabled={!up} onClick={(e) => { e.preventDefault(); up?.(); }}>↑</button>
      <button type="button" aria-label={`Move ${name} down`} title="Move down" disabled={!down} onClick={(e) => { e.preventDefault(); down?.(); }}>↓</button>
    </span>
  );
}

interface TreeSection { key: string; code: string; name: string; elements: Map<string, { key: string; code: string; name: string; qs: Question[] }> }

export function BuilderPage({ scheme }: { scheme: SchemeKey }) {
  const ws = useWorkspace(scheme);
  const { S, sd, ix, user, update, toast, remote } = ws;
  const router = useRouter();
  const sea = scheme === 'sea';
  const fromId = useSearchParams().get('from');
  const base = sd.checklists.find((c) => c.id === fromId);
  const [name, setName] = useState(base?.name ?? '');
  /* A checklist is for one audit type. An older version can cover several: then the person chooses which one this is for. */
  const [at, setAt] = useState<string | null>(base?.auditTypes.length === 1 ? base.auditTypes[0] : null);
  const ats = useMemo(() => (at ? [at] : []), [at]);
  const [sts, setSts] = useState<string[]>(base?.shipTypes ?? []);
  const [sel, setSel] = useState<Set<string>>(() => new Set((base?.items ?? []).filter((id) => !ix.q.get(id)?.inactive)));
  /* Requirements of the previous version that were set to inactive since: they are not carried over. */
  const dropped = (base?.items ?? []).filter((id) => ix.q.get(id)?.inactive).length;
  const inBase = useMemo(() => new Set(base?.items ?? []), [base]);
  /* The order of the questions: the previous version's, or the question bank's, until something is moved. */
  const [order, setOrder] = useState<string[]>(base?.items ?? []);
  const ordered = useMemo(() => fullOrder(order, sd.questions), [order, sd.questions]);
  const [moved, setMoved] = useState(false);
  const [show, setShow] = useState<'all' | 'in' | 'out'>('all');
  const [adding, setAdding] = useState(false);
  const [openSec, setOpenSec] = useState<string | null>(null);
  const [openEl, setOpenEl] = useState<string | null>(null);
  const [part, setPart] = useState<RequirementType>(sea ? 'basic' : 'ranking');
  const [error, setError] = useState('');
  const [step, setStep] = useState(0);
  /* First day the new version is used. Never filled in for the user: replacing the old version is their decision. */
  const [from, setFrom] = useState('');
  const later = from > TODAY;
  /* The live API may be older than the start dates; it would replace the old version at once. */
  const canSchedule = !remote || !!sd.scheduled;

  const baseScopes = [...new Set((base?.auditTypes ?? []).map((a) => atScope(S, a)))];
  const scope = at ? atScope(S, at) : !sea ? 'ship' : baseScopes.length === 1 ? baseScopes[0] : null;
  const toggle = (setter: React.Dispatch<React.SetStateAction<string[]>>, v: string) => setter((p) => (p.includes(v) ? p.filter((x) => x !== v) : [...p, v]));
  const setMany = (ids: string[], on: boolean) => setSel((prev) => { const n = new Set(prev); ids.forEach((id) => (on ? n.add(id) : n.delete(id))); return n; });
  const pool = ordered.map((id) => ix.q.get(id)).filter((q): q is Question => !!q && !q.inactive && (!scope || q.scope === scope));
  /* What this version will hold, in its order. Questions of the other kind of audit, ticked before the type was chosen, do not count. */
  const selected = pool.filter((q) => sel.has(q.id));
  const items = selected.map((q) => q.id);
  const relevant = (q: Question) => !sts.length || applies(q, sts);
  const limits = limitsFor(ix, items);
  const newOnes = base ? pool.filter((q) => !inBase.has(q.id)) : [];
  const move = (first: string[], second: string[]) => { setOrder(putBefore(ordered, first, second)); setMoved(true); };
  const totals = Object.values(limits).reduce((a, l) => ({ max: a.max + l.max, min: a.min + l.min }), { max: 0, min: 0 });
  const cells = ats.flatMap((a) => sts.map((t) => ({ a, t, current: sd.checklists.find((c) => c.id === checklistOn(sd, `${t}|${a}`, later ? from : TODAY)) })));
  const nextVersion = versionAfter(sd.checklists, base && familyOf(base));

  const preselect = () => {
    if (!at || !sts.length) return setError(`Pick the ${S.audit.toLowerCase()} type and at least one ${S.unit.toLowerCase()} type first.`);
    const hit = pool.filter(relevant).map((q) => q.id);
    if (!hit.length) return setError(`No requirements are tagged for ${sts.map((t) => typeName(S, t)).join(', ')} yet. Tick requirements by hand, or import GAF’s checklist for that type first.`);
    setError('');
    setSel(new Set(hit));
  };

  const [saving, setSaving] = useState(false);
  const [confirming, setConfirming] = useState(false);
  /** Checks the form, then asks before publishing: a published version cannot be changed. */
  const check = () => {
    if (!name.trim()) return setError('Give the checklist a name.');
    if (!at) return setError(`Pick the ${S.audit.toLowerCase()} type this checklist is for.`);
    if (!sts.length) return setError(`Pick at least one ${S.unit.toLowerCase()} type.`);
    if (!items.length) return setError('Select at least one requirement.');
    if (!from) return setError('Choose the date this version starts.');
    if (from < TODAY) return setError('The start date cannot be in the past. Choose today or a later date.');
    if (later && !canSchedule) return setError('A later start date is not available for signed-in staff yet: it needs the next update of the Green Award service. Until then a version can only start today.');
    setError('');
    setConfirming(true);
  };
  const publish = async () => {
    const id = nextId(sd.checklists, scheme);
    let created: Checklist = { id, key: base ? familyOf(base) : id, from: base?.id, by: user.name, startsOn: from, name: name.trim(), version: nextVersion, auditTypes: ats, shipTypes: sts, items, limits: limitsFor(ix, items), engine: !sea, published: TODAY };
    if (remote) {
      // Saved in the Green Award API, so planning an audit finds this checklist and its questions.
      if (saving) return;
      setSaving(true);
      try {
        const saved = await publishChecklist(scheme, { name: name.trim(), from: base?.id, items, auditTypes: ats, shipTypes: sts, ...(later ? { startsOn: from } : {}) });
        created = { ...saved, auditTypes: ats, shipTypes: sts };
      } catch (e) {
        setSaving(false);
        setConfirming(false);
        return setError(e instanceof Error ? e.message : 'The checklist could not be published.');
      }
    }
    update((d) => ({ ...assignFrom(d, cells.map((c) => `${c.t}|${c.a}`), created.id, from), checklists: [...d.checklists, created] }));
    toast(`Published ${name.trim()} v${created.version}. ${later ? `It starts on ${fmtDate(from)}` : 'It is used from today'} for ${cells.length} ${S.unit.toLowerCase()} and ${S.audit.toLowerCase()} type pair${cells.length > 1 ? 's' : ''}. ${S.audits} already planned keep their version.`);
    router.push(routes.checklists(scheme));
  };
  /* A requirement that is not in the question bank yet: added there and ticked here at once. */
  const add = (q: Question, extra: Parameters<typeof addQuestion>[2]) => {
    update((d) => addQuestion(d, q, extra, user.name));
    setMany([q.id], true);
    setAdding(false);
    setPart(q.type); setOpenSec(sea ? secKey(q) : elKey(q)); setOpenEl(elKey(q));
    toast(`Added ${q.code} to the question bank and ticked it for this checklist.`);
  };

  /* tree for the current part: sections → elements → requirements */
  const tree: TreeSection[] = [];
  for (const q of pool.filter((x) => x.type === part && (show === 'all' || inBase.has(x.id) === (show === 'in')))) {
    const sk = sea ? secKey(q) : elKey(q);
    let s = tree.find((x) => x.key === sk);
    if (!s) {
      const meta = sea ? ix.sec.get(sk) : ix.el.get(sk);
      s = { key: sk, code: meta?.code ?? q.section, name: meta?.name ?? '', elements: new Map() };
      tree.push(s);
    }
    const ek = elKey(q);
    if (!s.elements.has(ek)) { const m = ix.el.get(ek); s.elements.set(ek, { key: ek, code: m?.code ?? q.element, name: m?.name ?? '', qs: [] }); }
    s.elements.get(ek)!.qs.push(q);
  }

  const steps = ['Scope', 'Requirements', 'Review and publish'];
  const scoped = !!name.trim() && !!at && sts.length > 0;
  const applying = pool.filter(relevant).length;
  const go = (i: number) => { setError(''); setStep(i); window.scrollTo({ top: 0 }); };
  const errorLine = error ? <div className="pill bad" role="alert" style={{ justifySelf: 'start', whiteSpace: 'normal' }}>{error}</div> : null;

  return (
    <>
      <PageHead icon="layers" title={base ? `New version of ${base.name}` : 'Checklist builder'} sub="Choose where the checklist is used, then pick sections, elements or single requirements from the question bank. Publishing creates a fixed version, which replaces the old one on the date you choose." />
      <Stepper steps={steps} current={step} onStep={go} />

      {step === 0 ? (
        <div className="card bd-step">
          <div className="field" style={{ maxWidth: 460 }}><label htmlFor="bn">Name</label><input className="input" id="bn" placeholder={sea ? 'e.g. Chemical tanker · Ship survey' : 'e.g. Inland navigation · Push boats'} value={name} onChange={(e) => setName(e.target.value)} /></div>
          <div className="field">
            <span className="flabel bd-label" id="b-ats">{S.audit} type
              <InfoTip label={`About the ${S.audit.toLowerCase()} type`}>
                A checklist is for one {S.audit.toLowerCase()} type. Picking another one replaces your choice.
                {base && base.auditTypes.length > 1 ? ` v${base.version} is used for ${base.auditTypes.map((a) => atName(S, a)).join(', ')}: pick the one this version is for. The others keep the version they have.` : ''}
              </InfoTip>
            </span>
            <div className="chips" role="radiogroup" aria-labelledby="b-ats">{S.auditTypes.map((t) => <button key={t.id} type="button" role="radio" aria-checked={at === t.id} className={`chip bd-chip${at === t.id ? ' on' : ''}`} onClick={() => setAt(t.id)}>{at === t.id ? <Icon n="check" s={14} /> : null}{t.name}</button>)}</div>
          </div>
          <div className="field">
            <span className="flabel bd-label" id="b-sts">{S.unit} types</span>
            <div className="chips" role="group" aria-labelledby="b-sts">{S.shipTypes.map((t) => { const on = sts.includes(t.id); return <button key={t.id} type="button" aria-pressed={on} className={`chip bd-chip${on ? ' on' : ''}`} onClick={() => toggle(setSts, t.id)}>{on ? <Icon n="check" s={14} /> : null}{t.name}</button>; })}</div>
          </div>
          {at && sts.length ? <div className="bd-result"><b>{atName(S, at)} · {sts.map((t) => typeName(S, t)).join(', ')}</b> · {applying} requirement{applying === 1 ? '' : 's'} apply</div> : null}
          {dropped ? <div className="notice small">{dropped} requirement{dropped === 1 ? '' : 's'} of v{base?.version} {dropped === 1 ? 'is' : 'are'} inactive now and left out of this version.</div> : null}
          {errorLine}
          <div className="bd-foot">
            <Link className="btn" href={routes.checklists(scheme)}>Cancel</Link>
            <button type="button" className="btn primary" disabled={!scoped} onClick={() => go(1)}>Next: choose requirements<Icon n="chevR" s={16} /></button>
          </div>
        </div>
      ) : null}

      {step === 1 ? (
        <div className="bd-req">
          {sea ? (
            <div className="parts">
              {S.parts.map((p) => { const ids = pool.filter((q) => q.type === p.id).map((q) => q.id); return (
                <button key={p.id} type="button" className={`part${part === p.id ? ' on' : ''}`} onClick={() => { setPart(p.id as RequirementType); setOpenSec(null); }}>{p.name} <span className="mono small muted">{ids.filter((id) => sel.has(id)).length}/{ids.length}</span></button>
              ); })}
            </div>
          ) : (
            <div className="card" style={{ padding: '12px 16px', display: 'flex', gap: 10, alignItems: 'center' }}>
              <span className="ico"><Icon n="engine" s={16} /></span><div><b>A. Engine performance</b><div className="small muted">Fixed module, always included. Up to {getEngineConfig().max} points.</div></div>
            </div>
          )}
          <div className="bd-tools">
            <span className="bd-label">
              <button type="button" className="btn" onClick={preselect}>Pre-select requirements that apply</button>
              <InfoTip label="About pre-select">{sea ? 'Selects every requirement of the chosen scope (office or ship) tagged for these ship types.' : 'Selects every additional requirement (part B). Part A, engine performance, is always part of an Inland checklist.'}</InfoTip>
            </span>
            {base ? (
              <div className="seg" role="group" aria-label="Show requirements">
                {([['all', 'All'], ['in', `In v${base.version}`], ['out', `Not in v${base.version} (${newOnes.length})`]] as const).map(([k, l]) => <button key={k} type="button" className={show === k ? 'on' : ''} aria-pressed={show === k} onClick={() => setShow(k)}>{l}</button>)}
              </div>
            ) : null}
            {!remote ? <button type="button" className="btn" onClick={() => setAdding(true)}><Icon n="plus" s={16} />Add a new requirement or element</button> : null}
            <span className="bd-label small muted">Order<InfoTip label="About the order">Open a section and use ↑ ↓ to change the order.</InfoTip>{moved ? <button type="button" className="btn ghost sm" onClick={() => { setOrder(base?.items ?? []); setMoved(false); }}>Undo the new order</button> : null}</span>
          </div>
          <div className="card">
            {tree.map((s, si) => {
              const secIds = (x?: TreeSection) => (x ? [...x.elements.values()].flatMap((e) => e.qs.map((q) => q.id)) : []);
              const ids = [...s.elements.values()].flatMap((e) => e.qs.map((q) => q.id));
              const isOpen = openSec === s.key;
              const dim = !ids.some((id) => { const q = ix.q.get(id); return !!q && relevant(q); });
              return (
                <div key={s.key} className="bcat">
                  <div className="bcat-h" style={dim ? { opacity: 0.55 } : undefined} onClick={() => setOpenSec(isOpen ? null : s.key)}>
                    <span style={{ display: 'flex', gap: 10, alignItems: 'center', minWidth: 0 }}>
                      <TriCheck ids={ids} selected={sel} onSet={setMany} label={`Select section ${s.code}`} />
                      <button type="button" className="row-toggle" aria-expanded={isOpen}><span className="mono muted">{s.code}</span> <b>{s.name}</b></button>
                    </span>
                    <span style={{ display: 'inline-flex', gap: 10, alignItems: 'center', flex: 'none' }}>
                      <span className="small muted num">{ids.filter((id) => sel.has(id)).length} of {ids.length}</span>
                      <Move name={`section ${s.code}`} up={tree[si - 1] && (() => move(ids, secIds(tree[si - 1])))} down={tree[si + 1] && (() => move(secIds(tree[si + 1]), ids))} />
                      <span className="small muted" aria-hidden="true">{isOpen ? '▾' : '▸'}</span>
                    </span>
                  </div>
                  {isOpen ? [...s.elements.values()].map((e, ei, els) => {
                    const eids = e.qs.map((q) => q.id);
                    const elIds = (x: (typeof els)[number]) => x.qs.map((q) => q.id);
                    const eo = openEl === e.key;
                    const lim = limits[e.key];
                    return (
                      <div key={e.key} style={{ borderTop: '1px solid var(--line-2)' }}>
                        <div className="bq" style={{ cursor: 'pointer', paddingLeft: 28 }} onClick={() => setOpenEl(eo ? null : e.key)}>
                          <TriCheck ids={eids} selected={sel} onSet={setMany} label={`Select element ${e.code}`} />
                          <span style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                            <button type="button" className="row-toggle" aria-expanded={eo}><span className="mono muted">{e.code}</span> {e.name} <span className="small muted">· {eids.length} requirement{eids.length > 1 ? 's' : ''}</span></button>
                            <span style={{ display: 'inline-flex', gap: 10, alignItems: 'center', flex: 'none' }}>
                              <span className="small muted num">{part === 'ranking' && lim ? `${lim.max} pts · min ${lim.min}` : ''}</span>
                              {els.length > 1 ? <Move name={`element ${e.code}`} up={els[ei - 1] && (() => move(eids, elIds(els[ei - 1])))} down={els[ei + 1] && (() => move(elIds(els[ei + 1]), eids))} /> : null}
                              <span className="small muted" aria-hidden="true">{eo ? '▾' : '▸'}</span>
                            </span>
                          </span>
                        </div>
                        {eo ? e.qs.map((q, qi) => (
                          <label key={q.id} className="bq withmove" style={{ paddingLeft: 52 }}>
                            <input type="checkbox" id={`b-${q.id}`} checked={sel.has(q.id)} onChange={() => setMany([q.id], !sel.has(q.id))} />
                            <span>
                              <span>{q.text}</span>
                              <span className="meta">
                                <span className="mono small muted">{q.code}</span>
                                {q.type === 'ranking' ? <span className="tag ptag ptag-ranking">{q.points} pts</span> : null}
                                {q.alt ? <span className="tag">Alternative</span> : null}
                                {q.added ? <span className="tag">Added</span> : null}
                                {base && !inBase.has(q.id) ? <span className="pill brand">Not in v{base.version}</span> : null}
                              </span>
                            </span>
                            <Move name={q.code} up={e.qs[qi - 1] && (() => move([q.id], [e.qs[qi - 1].id]))} down={e.qs[qi + 1] && (() => move([e.qs[qi + 1].id], [q.id]))} />
                          </label>
                        )) : null}
                      </div>
                    );
                  }) : null}
                </div>
              );
            })}
            {!tree.length ? <div className="empty">{show === 'out' ? `Every requirement of this part is already in v${base?.version}.` : 'No requirements in this part.'}</div> : null}
          </div>
          {errorLine}
          <div className="bd-foot card">
            <button type="button" className="btn" onClick={() => go(0)}><Icon n="chevL" s={16} />Back</button>
            <span className="small"><b className="num">{items.length}</b> requirement{items.length === 1 ? '' : 's'} selected{sea ? ` · ${S.parts.map((p) => `${selected.filter((q) => q.type === p.id).length} ${p.name.toLowerCase()}`).join(' · ')}` : ''}</span>
            <button type="button" className="btn primary" disabled={!items.length} onClick={() => go(2)}>Next: review and publish<Icon n="chevR" s={16} /></button>
          </div>
        </div>
      ) : null}

      {step === 2 ? (
        <div className="bd-review">
          <div className="card" style={{ display: 'grid', alignContent: 'start' }}>
            <div className="card-h"><h2>{name.trim()}</h2><span className="mono small muted">v{nextVersion}</span></div>
            <div style={{ padding: '14px 20px', display: 'grid', gap: 8 }}>
              <div className="kv small"><span className="muted">{S.audit} type</span><span>{at ? atName(S, at) : '–'}</span></div>
              <div className="kv small"><span className="muted">{S.unit} types</span><span style={{ textAlign: 'right' }}>{sts.map((t) => typeName(S, t)).join(', ')}</span></div>
              <div className="kv"><span>Requirements selected</span><b className="num">{items.length}</b></div>
              {base ? <div className="kv small"><span className="muted">Compared with v{base.version}</span><span className="num">{items.filter((id) => !inBase.has(id)).length} added · {base.items.filter((id) => !items.includes(id)).length} left out{moved ? ' · new order' : ''}</span></div> : null}
              {sea ? S.parts.map((p) => <div key={p.id} className="kv small"><span className="muted">{p.name}</span><span className="num">{selected.filter((q) => q.type === p.id).length}</span></div>)
                : <div className="kv small"><span className="muted">A. Engine performance</span><span>Included</span></div>}
              <div className="kv small"><span className="muted">{sea ? 'Ranking elements' : 'Sections of part B'}</span><span className="num">{Object.keys(limits).length}</span></div>
              <div className="kv small">
                <span className="muted bd-label">{sea ? 'Ranking points (max · min)' : 'Points for part B (max)'}
                  <InfoTip label="About the points">{sea ? 'Element maximums and minimums come from GAF’s score review sheet. If you leave requirements out, the maximum drops to what the selected ones can reach.' : 'Section maximums come from GAF’s score overview.'}</InfoTip>
                </span>
                <span className="num">{totals.max}{sea ? ` · ${totals.min}` : ''}</span>
              </div>
            </div>
          </div>
          <div className="card" style={{ padding: '14px 20px', display: 'grid', gap: 10, alignContent: 'start' }}>
            <div className="field"><label htmlFor="b-from" className="bd-label">New version starts on<InfoTip label="About the start date">The old version stays in use until this date. Once published, this version cannot be edited: changes go into the next version.</InfoTip></label>
              <input className="input" type="date" id="b-from" min={TODAY} value={from} onChange={(e) => setFrom(e.target.value)} style={{ maxWidth: 220 }} />
              {from ? <span className="hint">{later ? `The old version is used for ${S.audits.toLowerCase()} up to and including the day before.` : 'Today: the old version is replaced as soon as you publish.'}</span> : null}
            </div>
            <h3>Will be assigned to</h3>
            {cells.map((c) => (
              <div key={`${c.t}${c.a}`} className="small"><b>{typeName(S, c.t)}</b> × {atName(S, c.a)}
                {c.current ? <div className="muted">replaces {c.current.name} v{c.current.version}{from ? ` on ${fmtDate(from)}` : ''}</div> : <div style={{ color: 'var(--good)' }}>had no checklist yet</div>}
              </div>
            ))}
          </div>
          {errorLine}
          <div className="bd-foot card">
            <button type="button" className="btn" onClick={() => go(1)}><Icon n="chevL" s={16} />Back</button>
            <button type="button" className="btn primary" disabled={saving} onClick={check}>Publish v{nextVersion}</button>
          </div>
        </div>
      ) : null}
      {adding ? <QuestionForm ws={ws} onClose={() => setAdding(false)} onSave={add} /> : null}
      {confirming ? (
        <ConfirmDialog title={`Publish ${name.trim()} v${nextVersion}?`} confirm="Publish" onClose={() => setConfirming(false)} onConfirm={() => void publish()}>
          {later ? `${S.audits} dated ${fmtDate(from)} or later use this version. Until then the current version stays in use.` : `New ${S.audits.toLowerCase()} use this version from today, in place of the current one.`} It is for: {cells.map((c) => `${typeName(S, c.t)} × ${atName(S, c.a)}`).join(', ')}. {S.audits} already planned keep their version. A published version cannot be changed.
        </ConfirmDialog>
      ) : null}
    </>
  );
}
