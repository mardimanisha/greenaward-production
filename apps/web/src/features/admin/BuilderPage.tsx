'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import { publishChecklist } from '@/lib/api-data';
import { applies, elKey, secKey, type Checklist, type Question, type RequirementType, type SchemeKey } from '@gaf/checklist-schema';
import { getEngineConfig, limitsFor } from '@gaf/scoring-engine';
import { Icon } from '@/components/Icon';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { PageHead } from '@/components/PageHead';
import { useWorkspace } from '@/lib/platform';
import { fmtDate, TODAY } from '@/lib/format';
import { assignFrom, checklistOn } from '@/lib/assignments';
import { routes } from '@/lib/routes';
import { atName, atScope, typeName } from '@/lib/schemes';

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

interface TreeSection { key: string; code: string; name: string; elements: Map<string, { key: string; code: string; name: string; qs: Question[] }> }

export function BuilderPage({ scheme }: { scheme: SchemeKey }) {
  const { S, sd, ix, update, toast, remote } = useWorkspace(scheme);
  const router = useRouter();
  const sea = scheme === 'sea';
  const fromId = useSearchParams().get('from');
  const base = sd.checklists.find((c) => c.id === fromId);
  const [name, setName] = useState(base?.name ?? '');
  const [ats, setAts] = useState<string[]>(base?.auditTypes ?? []);
  const [sts, setSts] = useState<string[]>(base?.shipTypes ?? []);
  const [sel, setSel] = useState<Set<string>>(() => new Set((base?.items ?? []).filter((id) => !ix.q.get(id)?.inactive)));
  /* Requirements of the previous version that were set to inactive since: they are not carried over. */
  const dropped = (base?.items ?? []).filter((id) => ix.q.get(id)?.inactive).length;
  const [openSec, setOpenSec] = useState<string | null>(null);
  const [openEl, setOpenEl] = useState<string | null>(null);
  const [part, setPart] = useState<RequirementType>(sea ? 'basic' : 'ranking');
  const [error, setError] = useState('');
  /* First day the new version is used. Never filled in for the user: replacing the old version is their decision. */
  const [from, setFrom] = useState('');
  const later = from > TODAY;
  /* The live API may be older than the start dates; it would replace the old version at once. */
  const canSchedule = !remote || !!sd.scheduled;

  const scopes = [...new Set(ats.map((a) => atScope(S, a)))];
  const scope = scopes.length === 1 ? scopes[0] : sea ? null : 'ship';
  const toggle = (setter: React.Dispatch<React.SetStateAction<string[]>>, v: string) => setter((p) => (p.includes(v) ? p.filter((x) => x !== v) : [...p, v]));
  const setMany = (ids: string[], on: boolean) => setSel((prev) => { const n = new Set(prev); ids.forEach((id) => (on ? n.add(id) : n.delete(id))); return n; });
  const pool = sd.questions.filter((q) => !q.inactive && (!scope || q.scope === scope));
  const relevant = (q: Question) => !sts.length || applies(q, sts);
  const limits = useMemo(() => limitsFor(ix, [...sel]), [ix, sel]);
  const totals = Object.values(limits).reduce((a, l) => ({ max: a.max + l.max, min: a.min + l.min }), { max: 0, min: 0 });
  const selected = sd.questions.filter((q) => sel.has(q.id));
  const cells = ats.flatMap((a) => sts.map((t) => ({ a, t, current: sd.checklists.find((c) => c.id === checklistOn(sd, `${t}|${a}`, later ? from : TODAY)) })));
  /* One higher than the last version of this checklist, also one that has not started yet. */
  const nextVersion = `2026.${1 + Math.max(0, ...sd.checklists.filter((c) => c.id === base?.id || (base && c.name === base.name)).map((c) => Number(/^2026\.(\d+)$/.exec(c.version)?.[1] ?? 0)))}`;

  const preselect = () => {
    if (!ats.length || !sts.length) return setError(`Pick at least one ${S.audit.toLowerCase()} type and one ${S.unit.toLowerCase()} type first.`);
    if (sea && scopes.length > 1) return setError('An office audit and a ship survey need separate checklists.');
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
    if (!ats.length) return setError(`Pick at least one ${S.audit.toLowerCase()} type.`);
    if (sea && scopes.length > 1) return setError('An office audit and a ship survey need separate checklists.');
    if (!sts.length) return setError(`Pick at least one ${S.unit.toLowerCase()} type.`);
    if (!sel.size) return setError('Select at least one requirement.');
    if (!from) return setError('Choose the date this version starts.');
    if (from < TODAY) return setError('The start date cannot be in the past. Choose today or a later date.');
    if (later && !canSchedule) return setError('A later start date is not available for signed-in staff yet: it needs the next update of the Green Award service. Until then a version can only start today.');
    setError('');
    setConfirming(true);
  };
  const publish = async () => {
    const prefix = sea ? 'CLS' : 'CLI';
    let n = sd.checklists.length + 1;
    while (sd.checklists.some((c) => c.id === `${prefix}${String(n).padStart(2, '0')}`)) n++;
    const id = `${prefix}${String(n).padStart(2, '0')}`;
    const order = new Map(sd.questions.map((q, i) => [q.id, i]));
    const items = [...sel].sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0));
    let created: Checklist = { id, name: name.trim(), version: nextVersion, auditTypes: ats, shipTypes: sts, items, limits: limitsFor(ix, items), engine: !sea, published: TODAY };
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
    router.push(routes.matrix(scheme));
  };

  /* tree for the current part: sections → elements → requirements */
  const tree: TreeSection[] = [];
  for (const q of pool.filter((x) => x.type === part)) {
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

  return (
    <>
      <PageHead icon="layers" title={base ? `New version of ${base.name}` : 'Checklist builder'} sub="Choose where the checklist is used, then pick sections, elements or single requirements from the question bank. Publishing creates a fixed version, which replaces the old one on the date you choose." />
      <div className="card" style={{ padding: 18, display: 'grid', gap: 14 }}>
        <div className="field" style={{ maxWidth: 460 }}><label htmlFor="bn">Checklist name</label><input className="input" id="bn" placeholder={sea ? 'e.g. Chemical tanker · Ship survey' : 'e.g. Inland navigation · Push boats'} value={name} onChange={(e) => setName(e.target.value)} /></div>
        <div className="field"><span className="flabel" id="b-ats">{S.audit} types</span><div className="chips" role="group" aria-labelledby="b-ats">{S.auditTypes.map((t) => <button key={t.id} aria-pressed={ats.includes(t.id)} className={`chip${ats.includes(t.id) ? ' on' : ''}`} onClick={() => toggle(setAts, t.id)}>{t.name}</button>)}</div></div>
        <div className="field"><span className="flabel" id="b-sts">{S.unit} types</span><div className="chips" role="group" aria-labelledby="b-sts">{S.shipTypes.map((t) => <button key={t.id} aria-pressed={sts.includes(t.id)} className={`chip${sts.includes(t.id) ? ' on' : ''}`} onClick={() => toggle(setSts, t.id)}>{t.name}</button>)}</div></div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <button className="btn" onClick={preselect}>Pre-select requirements that apply</button>
          <span className="hint">{sea ? 'Selects every requirement of the chosen scope (office or ship) tagged for these ship types.' : 'Selects every additional requirement (part B). Part A, engine performance, is always part of an Inland checklist.'}</span>
        </div>
        {dropped ? <div className="notice small">{dropped} requirement{dropped === 1 ? '' : 's'} of v{base?.version} {dropped === 1 ? 'is' : 'are'} inactive now and left out of this version.</div> : null}
        {error ? <div className="pill bad" style={{ justifySelf: 'start' }}>{error}</div> : null}
      </div>

      <div className="builder">
        <div style={{ display: 'grid', gap: 10, minWidth: 0 }}>
          {sea ? (
            <>
              <div className="parts">
                {S.parts.map((p) => { const ids = pool.filter((q) => q.type === p.id).map((q) => q.id); return (
                  <button key={p.id} className={`part${part === p.id ? ' on' : ''}`} onClick={() => { setPart(p.id as RequirementType); setOpenSec(null); }}>{p.name} <span className="mono small muted">{ids.filter((id) => sel.has(id)).length}/{ids.length}</span></button>
                ); })}
              </div>
              {!scope ? <div className="notice small">{scopes.length > 1 ? 'An office audit and a ship survey need separate checklists. Pick audit types of one kind.' : 'Showing office and ship requirements. Pick an audit type to narrow it down.'}</div> : null}
            </>
          ) : (
            <div className="card" style={{ padding: '12px 16px', display: 'flex', gap: 10, alignItems: 'center' }}>
              <span className="ico"><Icon n="engine" s={16} /></span><div><b>A. Engine performance</b><div className="small muted">Fixed module, always included. Up to {getEngineConfig().max} points.</div></div>
            </div>
          )}
          <div className="card">
            {tree.map((s) => {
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
                    <span className="small muted num">{ids.filter((id) => sel.has(id)).length} of {ids.length} <span aria-hidden="true">{isOpen ? '▾' : '▸'}</span></span>
                  </div>
                  {isOpen ? [...s.elements.values()].map((e) => {
                    const eids = e.qs.map((q) => q.id);
                    const eo = openEl === e.key;
                    const lim = limits[e.key];
                    return (
                      <div key={e.key} style={{ borderTop: '1px solid var(--line-2)' }}>
                        <div className="bq" style={{ cursor: 'pointer', paddingLeft: 28 }} onClick={() => setOpenEl(eo ? null : e.key)}>
                          <TriCheck ids={eids} selected={sel} onSet={setMany} label={`Select element ${e.code}`} />
                          <span style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                            <button type="button" className="row-toggle" aria-expanded={eo}><span className="mono muted">{e.code}</span> {e.name} <span className="small muted">· {eids.length} requirement{eids.length > 1 ? 's' : ''}</span></button>
                            <span className="small muted num" style={{ flex: 'none' }}>{part === 'ranking' && lim ? `${lim.max} pts · min ${lim.min}` : ''} <span aria-hidden="true">{eo ? '▾' : '▸'}</span></span>
                          </span>
                        </div>
                        {eo ? e.qs.map((q) => (
                          <label key={q.id} className="bq" style={{ paddingLeft: 52 }}>
                            <input type="checkbox" id={`b-${q.id}`} checked={sel.has(q.id)} onChange={() => setMany([q.id], !sel.has(q.id))} />
                            <span>
                              <span>{q.text}</span>
                              <span className="meta">
                                <span className="mono small muted">{q.code}</span>
                                {q.type === 'ranking' ? <span className="tag ranking">{q.points} pts</span> : null}
                                {q.alt ? <span className="tag">Alternative</span> : null}
                                {q.added ? <span className="tag">Added</span> : null}
                              </span>
                            </span>
                          </label>
                        )) : null}
                      </div>
                    );
                  }) : null}
                </div>
              );
            })}
            {!tree.length ? <div className="empty">No requirements in this part.</div> : null}
          </div>
        </div>

        <div className="card sticky" style={{ display: 'grid' }}>
          <div className="card-h"><h2>Summary</h2><span className="mono small muted">v{nextVersion}</span></div>
          <div style={{ padding: '14px 20px', display: 'grid', gap: 8, borderBottom: '1px solid var(--line-2)' }}>
            <div className="kv"><span>Requirements selected</span><b className="num">{sel.size}</b></div>
            {sea ? S.parts.map((p) => <div key={p.id} className="kv small"><span className="muted">{p.name}</span><span className="num">{selected.filter((q) => q.type === p.id).length}</span></div>)
              : <div className="kv small"><span className="muted">A. Engine performance</span><span>Included</span></div>}
            <div className="kv small"><span className="muted">{sea ? 'Ranking elements' : 'Sections of part B'}</span><span className="num">{Object.keys(limits).length}</span></div>
            <div className="kv small"><span className="muted">{sea ? 'Ranking points (max · min)' : 'Points for part B (max)'}</span><span className="num">{totals.max}{sea ? ` · ${totals.min}` : ''}</span></div>
            <span className="hint">{sea ? 'Element maximums and minimums come from GAF’s score review sheet. If you leave requirements out, the maximum drops to what the selected ones can reach.' : 'Section maximums come from GAF’s score overview.'}</span>
          </div>
          <div style={{ padding: '14px 20px', display: 'grid', gap: 8 }}>
            <div className="field"><label htmlFor="b-from">New version starts on</label><input className="input" type="date" id="b-from" min={TODAY} value={from} onChange={(e) => setFrom(e.target.value)} />
              <span className="hint">{!from ? 'The old version stays in use until this date.' : later ? `The old version is used for ${S.audits.toLowerCase()} up to and including the day before.` : 'Today: the old version is replaced as soon as you publish.'}</span>
            </div>
            <h3>Will be assigned to</h3>
            {cells.length ? cells.map((c) => (
              <div key={`${c.t}${c.a}`} className="small"><b>{typeName(S, c.t)}</b> × {atName(S, c.a)}
                {c.current ? <div className="muted">replaces {c.current.name} v{c.current.version}{from ? ` on ${fmtDate(from)}` : ''}</div> : <div style={{ color: 'var(--good)' }}>had no checklist yet</div>}
              </div>
            )) : <span className="hint">Pick {S.audit.toLowerCase()} and {S.unit.toLowerCase()} types to see where it will be used.</span>}
            <button className="btn primary" style={{ justifyContent: 'center', marginTop: 6 }} disabled={saving} onClick={check}>Publish v{nextVersion}</button>
            {error ? <div className="pill bad" role="alert" style={{ justifySelf: 'start', whiteSpace: 'normal' }}>{error}</div> : null}
            <span className="hint">Once published, this version cannot be edited. Changes go into the next version.</span>
          </div>
        </div>
      </div>
      {confirming ? (
        <ConfirmDialog title={`Publish ${name.trim()} v${nextVersion}?`} confirm="Publish" onClose={() => setConfirming(false)} onConfirm={() => void publish()}>
          {later ? `${S.audits} dated ${fmtDate(from)} or later use this version. Until then the current version stays in use.` : `New ${S.audits.toLowerCase()} use this version from today, in place of the current one.`} It is for: {cells.map((c) => `${typeName(S, c.t)} × ${atName(S, c.a)}`).join(', ')}. {S.audits} already planned keep their version. A published version cannot be changed.
        </ConfirmDialog>
      ) : null}
    </>
  );
}
