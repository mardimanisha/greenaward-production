'use client';

import { Req } from '@/components/Req';
import { useState, type FormEvent } from 'react';
import { elementCode as codeInSection, elKey, isElementNumber, nextLetterCode, nextRequirementCode, sectionNumberError, type Element, type Question, type RequirementType, type Scope, type Section } from '@gaf/checklist-schema';
import { FieldTip, InfoTip } from '@/components/InfoTip';
import { useDialog } from '@/components/use-dialog';
import type { WorkspaceProps } from '@/lib/platform';
import { checklistsUsing, type QuestionUpdate } from '@/lib/checklists';
import { TODAY } from '@/lib/format';
import { rolesOf, tagsOf } from './bank';

/** Free tags on a requirement (hardware, documentation …): pick suggestions or type your own. */
export function TagPicker({ value, onChange, known }: { value: string[]; onChange: (v: string[]) => void; known: string[] }) {
  const [nv, setNv] = useState('');
  const has = (t: string) => value.some((x) => x.toLowerCase() === t.toLowerCase());
  const add = (t: string) => { const v = t.trim(); if (v && !has(v)) onChange([...value, v]); setNv(''); };
  const suggestions = known.filter((t) => !has(t));
  return (
    <div className="field"><label htmlFor="ftag">Tags</label>
      <div className="chips">
        {value.map((t) => <button type="button" key={t} className="chip on" aria-label={`Remove tag ${t}`} onClick={() => onChange(value.filter((x) => x !== t))}>{t} ×</button>)}
        {suggestions.slice(0, 20).map((t) => <button type="button" key={t} className="chip" onClick={() => add(t)}>+ {t}</button>)}
      </div>
      <div style={{ display: 'flex', gap: 6 }}>
        <input className="input" id="ftag" placeholder="Add your own tag" value={nv} onChange={(e) => setNv(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(nv); } }} />
        <button type="button" className="btn sm" onClick={() => add(nv)}>Add</button>
      </div>
      <FieldTip>Tags group requirements, for example by hardware or documentation, and can be used to filter the question bank.</FieldTip>
    </div>
  );
}

/**
 * Seagoing: who the question is asked to. "Same as the element" keeps the element's interviewees;
 * otherwise pick crew roles (ship) or departments (office), or type one that is not in the list.
 */
export function InterviewPicker({ value, onChange, known, inherited, office }: { value: string[]; onChange: (v: string[]) => void; known: string[]; inherited: string[]; office: boolean }) {
  const [nv, setNv] = useState('');
  const own = value.length > 0;
  const has = (r: string) => value.some((x) => x.toLowerCase() === r.toLowerCase());
  const toggle = (r: string) => onChange(has(r) ? value.filter((x) => x.toLowerCase() !== r.toLowerCase()) : [...value, r]);
  const add = () => { const v = nv.trim(); if (v && !has(v)) onChange([...value, v]); setNv(''); };
  const options = [...new Set([...known, ...value])];
  return (
    <div className="field"><label htmlFor="fiv">Interview</label>
      <div className="chips">
        <button type="button" className={`chip${own ? '' : ' on'}`} aria-pressed={!own} onClick={() => onChange([])}>Same as the element</button>
        {options.map((r) => <button type="button" key={r} className={`chip${has(r) ? ' on' : ''}`} aria-pressed={has(r)} onClick={() => toggle(r)}>{r}</button>)}
      </div>
      <div style={{ display: 'flex', gap: 6 }}>
        <input className="input" id="fiv" placeholder={office ? 'Add another department' : 'Add another crew role'} value={nv} onChange={(e) => setNv(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} />
        <button type="button" className="btn sm" onClick={add}>Add</button>
      </div>
      <FieldTip>{own ? `The ${office ? 'auditor' : 'surveyor'} asks this question to ${value.join(', ')}.` : inherited.length ? `Asked to the element’s interviewees: ${inherited.join(', ')}. Pick ${office ? 'departments' : 'roles'} to ask this question to someone else.` : `The element names no one to interview. Pick who this question is asked to.`}</FieldTip>
    </div>
  );
}

/** Inland: the element (sub-group) inside a section, picked from the section's existing ones or created on the spot. */
function SubElementField({ id, value, onChange, options, newName, onNewName }: { id: string; value: string; onChange: (v: string) => void; options: string[]; newName: string; onNewName: (v: string) => void }) {
  const list = value && value !== '__new' && !options.includes(value) ? [value, ...options] : options;
  return (
    <>
      <div className="field"><label htmlFor={id}>Element</label>
        <select className="input" id={id} value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">No element (directly in the section)</option>
          {list.map((o) => <option key={o} value={o}>{o}</option>)}
          <option value="__new">New element…</option>
        </select>
      </div>
      {value === '__new' ? <div className="field"><label htmlFor={`${id}-new`}>Element name<Req /></label><input className="input" id={`${id}-new`} aria-required="true" value={newName} onChange={(e) => onNewName(e.target.value)} placeholder="e.g. Alternative fuels" /></div> : null}
    </>
  );
}

/** Drawer form to add a requirement to the question bank, or edit an existing one. */
export function QuestionForm({ ws, editing, onClose, onSave }: {
  ws: WorkspaceProps; editing?: Question; onClose: () => void;
  onSave: (q: Question, extra: { element?: Element | null; section?: Section | null; checklists?: QuestionUpdate | null }) => void;
}) {
  const { S, sd, ix, remote } = ws;
  const box = useDialog<HTMLFormElement>(onClose);
  const sea = S.key === 'sea';
  const [scope, setScope] = useState<Scope>(editing?.scope ?? 'ship');
  const [type, setType] = useState<RequirementType>(editing?.type ?? 'ranking');
  const [section, setSection] = useState(editing ? editing.section : '');
  const [element, setElement] = useState(editing ? editing.element : '');
  const [newSecCode, setNewSecCode] = useState('');
  const [newSecName, setNewSecName] = useState('');
  const [newCode, setNewCode] = useState('');
  const [newName, setNewName] = useState('');
  /* Inland: the element inside the section ('' = none, '__new' = type a name). */
  const [subEl, setSubEl] = useState(editing?.subElement ?? '');
  const [newSubEl, setNewSubEl] = useState('');
  const [text, setText] = useState(editing?.text ?? '');
  const [points, setPoints] = useState(String(editing?.points ?? 5));
  const [guidance, setGuidance] = useState(editing?.guidance ?? '');
  const [interpretation, setInterpretation] = useState(editing?.interpretation ?? '');
  const [all, setAll] = useState(editing ? editing.ship === 'all' : !sea);
  const [ships, setShips] = useState<string[]>(editing && editing.ship !== 'all' ? editing.ship : sea ? ['oil'] : []);
  const [tags, setTags] = useState<string[]>(editing?.tags ?? []);
  const [interview, setInterview] = useState<string[]>(editing?.interview ?? []);
  const [error, setError] = useState('');
  /* The checklists in use with this question. Each gets a new version with the new wording, unless it is unticked.
     Signed in, question changes are not stored yet, so there is nothing to publish. */
  const using = editing && !remote ? checklistsUsing(sd, editing.id) : [];
  const [skip, setSkip] = useState<string[]>([]);
  const [from, setFrom] = useState('');
  const updating = using.filter((f) => !skip.includes(f.key));

  /* Sea: sections hold elements. Inland: a section is itself the element (B10, B20 …). */
  const sections = sea ? sd.sections.filter((s) => s.scope === scope && s.type === type) : sd.elements;
  const sectionCode = section || sections[0]?.code || '__new';
  const newSection = !editing && sectionCode === '__new';
  const elements = sea && !newSection ? sd.elements.filter((e) => e.scope === scope && e.type === type && e.section === sectionCode) : [];
  const elementCode = sea ? (newSection ? '__new' : element || elements[0]?.code || '__new') : sectionCode;
  const reset = (fn: () => void) => { fn(); setSection(''); setElement(''); };
  const subElements = !sea ? [...new Set(sd.questions.filter((q) => q.element === elementCode && q.subElement).map((q) => q.subElement as string))] : [];
  const knownTags = tagsOf(sd);
  /* Who can be interviewed: every role named on an element or question of this scope, most used first. */
  const qScope = editing?.scope ?? scope;
  const knownRoles = rolesOf(sd, qScope);
  const inheritedRoles = editing ? ix.el.get(elKey(editing))?.roles ?? [] : elements.find((x) => x.code === elementCode)?.roles ?? [];

  /* The code the requirement will get, shown while the form is filled in. */
  const secNo = newSection ? newSecCode.trim() : sectionCode;
  const elNo = newCode.trim();
  const secError = sea && newSection && secNo ? sectionNumberError(type, secNo) : null;
  const elCodeNow = !sea ? (newSection ? secNo.toUpperCase() : sectionCode)
    : elementCode !== '__new' ? elementCode : secNo && !secError && isElementNumber(elNo) ? codeInSection(secNo, elNo) : '';
  const codeIn = (el: string) => {
    const codes = sd.questions.filter((x) => x.element === el && (!sea || (x.scope === scope && x.type === type))).map((x) => x.code);
    return sea ? nextRequirementCode(el, codes) : nextLetterCode(el, codes);
  };
  const codeNow = elCodeNow ? codeIn(elCodeNow) : '';

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return setError('Write the requirement text.');
    if (!all && !ships.length) return setError(`Pick at least one ${S.unit.toLowerCase()} type.`);
    const t: RequirementType = sea ? type : 'ranking';
    const chosenSub = sea ? undefined : subEl === '__new' ? newSubEl.trim() : subEl;
    if (!sea && subEl === '__new' && !chosenSub) return setError('Give the new element a name.');
    if (editing) {
      if (updating.length && !from) return setError('Choose the date the updated checklists replace the old version, or untick them.');
      if (updating.length && from < TODAY) return setError('The start date cannot be in the past. Choose today or a later date.');
      return onSave({
        ...editing, text: text.trim(), points: t === 'ranking' ? Number(points) || 0 : undefined,
        guidance: t === 'visual' ? guidance : editing.guidance, interpretation: interpretation.trim() || undefined, ship: all ? 'all' : ships, tags: tags.length ? tags : undefined,
        interview: sea && interview.length ? interview : undefined,
        subElement: sea ? editing.subElement : chosenSub || undefined,
      }, { checklists: updating.length ? { families: updating.map((f) => f.key), from } : null });
    }
    let secCode = sectionCode;
    let newSec: Section | null = null;
    let elCode = elementCode;
    let newEl: Element | null = null;
    if (sea && newSection) {
      const wrong = sectionNumberError(type, secNo);
      if (wrong) return setError(wrong);
      if (!newSecName.trim()) return setError('Give the new section a name.');
      secCode = secNo;
      newSec = { key: `${scope}|${type}|${secCode}`, code: secCode, name: newSecName.trim(), scope, type };
      if (ix.sec.has(newSec.key)) return setError(`Section ${secCode} already exists.`);
    }
    if (!sea && sectionCode === '__new') {
      const code = newSecCode.trim().toUpperCase();
      if (!/^B\d+$/.test(code) || !newSecName.trim()) return setError('Give the new section a code like B80 and a name.');
      elCode = code;
      newEl = { key: `ship|ranking|${code}`, code, name: newSecName.trim() };
      if (ix.el.has(newEl.key)) return setError(`Section ${code} already exists.`);
    }
    if (sea && elementCode === '__new') {
      if (!isElementNumber(elNo) || !newName.trim()) return setError('Give the new element a number and a name.');
      if (elements.some((x) => x.code === elNo)) return setError(`Section ${secCode} already has element ${elNo}.`);
      elCode = codeInSection(secCode, elNo);
      newEl = { key: `${scope}|${type}|${elCode}`, code: elCode, name: newName.trim(), section: secCode, roles: [], scope, type };
      if (ix.el.has(newEl.key)) return setError(`Section ${secCode} already has element ${elNo}.`);
    }
    const code = codeIn(elCode);
    const id = sea ? `${scope[0].toUpperCase()}${type[0].toUpperCase()}-${code}` : `IB-${code.replace(' ', '')}`;
    onSave({
      id, code, scope: sea ? scope : 'ship', type: t, section: sea ? secCode : elCode, element: elCode, text: text.trim(),
      points: t === 'ranking' ? Number(points) || 0 : undefined, guidance: t === 'visual' ? guidance : undefined, interpretation: interpretation.trim() || undefined,
      ship: all ? 'all' : ships, added: true, tags: tags.length ? tags : undefined, subElement: chosenSub || undefined,
      interview: sea && interview.length ? interview : undefined,
    }, { element: newEl, section: newSec });
  };

  const title = editing ? `Edit ${editing.code}` : 'Add requirement';
  return (
    <div className="drawer-back" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <form className={`drawer ws-${S.key}`} onSubmit={submit} role="dialog" aria-modal="true" aria-label={title} ref={box}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><h2 className="ph-title">{title}{editing ? <InfoTip label="About changing a requirement">Section and element stay as they are, so the code does not change. {using.length ? 'A published version keeps its wording; the checklists below get a new version with your change.' : 'Published checklists keep the wording they were published with; new checklists use this version.'}</InfoTip> : null}</h2><button type="button" className="btn sm ghost" onClick={onClose}>Close</button></div>
        {sea && !editing ? (
          <>
            <div className="field"><label>Used in</label>
              <div className="seg">{S.scopes.map((s) => <button type="button" key={s.id} className={scope === s.id ? 'on' : ''} onClick={() => reset(() => { if (s.id !== scope) setInterview([]); setScope(s.id);if (s.id === 'office' && type === 'visual') setType('ranking'); })}>{s.name}</button>)}</div>
            </div>
            <div className="field"><label>Part</label>
              <div className="seg">{S.parts.filter((p) => scope === 'ship' || p.id !== 'visual').map((p) => <button type="button" key={p.id} className={type === p.id ? 'on' : ''} onClick={() => reset(() => setType(p.id as RequirementType))}>{p.name}</button>)}</div>
              <span className="hint">{S.parts.find((p) => p.id === type)?.hint}</span>
            </div>
          </>
        ) : null}
        {!editing ? (
          <>
            <div className="field"><label htmlFor="fsec">Section</label>
              <select className="input" id="fsec" value={sectionCode} onChange={(e) => { setSection(e.target.value); setElement(''); }}>
                {sections.map((s) => <option key={s.key} value={s.code}>{s.code} {s.name}</option>)}<option value="__new">New section…</option>
              </select>
            </div>
            {sectionCode === '__new' ? (
              <div style={{ display: 'grid', gridTemplateColumns: '110px 1fr', gap: 8 }}>
                <div className="field"><label htmlFor="fnsc">Code<Req /></label><input className="input" id="fnsc" aria-required="true" value={newSecCode} onChange={(e) => setNewSecCode(e.target.value)} placeholder={!sea ? 'e.g. B80' : type === 'basic' ? 'e.g. 600' : type === 'visual' ? 'e.g. 8600' : 'e.g. 1900'} aria-invalid={!!secError} /></div>
                <div className="field"><label htmlFor="fnsn">Section name<Req /></label>{sea && type !== 'visual' ? <FieldTip>{type === 'basic' ? 'Basic sections use a number up to 999.' : 'Ranking sections use a number from 1000.'}</FieldTip> : null}<input className="input" id="fnsn" aria-required="true" value={newSecName} onChange={(e) => setNewSecName(e.target.value)} /></div>
                {sea && type !== 'visual' && secError ? <span className="pill bad" role="alert" style={{ gridColumn: '1 / -1', justifySelf: 'start', whiteSpace: 'normal' }}>{secError}</span> : null}
              </div>
            ) : null}
            {!sea && !newSection ? <SubElementField id="fsub" value={subEl} onChange={setSubEl} options={subElements} newName={newSubEl} onNewName={setNewSubEl} /> : null}
            {sea ? (
              <>
                <div className="field"><label htmlFor="fel">Element</label>
                  <select className="input" id="fel" value={elementCode} disabled={newSection} onChange={(e) => setElement(e.target.value)}>
                    {elements.map((x) => <option key={x.key} value={x.code}>{x.code} {x.name}</option>)}<option value="__new">New element…</option>
                  </select>
                </div>
                {elementCode === '__new' ? (
                  <div style={{ display: 'grid', gridTemplateColumns: '110px 1fr', gap: 8 }}>
                    <div className="field"><label htmlFor="fnc">Number<Req /></label><FieldTip>The number counts inside this section only: other sections can use the same one.</FieldTip><input className="input" id="fnc" aria-required="true" value={newCode} onChange={(e) => setNewCode(e.target.value)} placeholder="e.g. 2" /></div>
                    <div className="field"><label htmlFor="fnn">Element name<Req /></label><input className="input" id="fnn" aria-required="true" value={newName} onChange={(e) => setNewName(e.target.value)} /></div>
                  </div>
                ) : null}
              </>
            ) : null}
          </>
        ) : null}
        {!editing ? (
          <div className="notice small" aria-live="polite">{codeNow ? <>Code: <b className="mono">{codeNow}</b> </> : 'Code '}<InfoTip label="About the code">{sea ? 'Section, then element, then requirement: 600.2.1 is section 600, element 2, requirement 1. Elements from GAF’s own checklists keep their code, such as 1200.' : 'The section and its next free letter.'}</InfoTip></div>
        ) : null}
        {editing && !sea ? <SubElementField id="fsub" value={subEl} onChange={setSubEl} options={subElements} newName={newSubEl} onNewName={setNewSubEl} /> : null}
        <div className="field"><label htmlFor="ft">Requirement<Req /></label><textarea className="input" id="ft" aria-required="true" value={text} onChange={(e) => setText(e.target.value)} /></div>
        <div className="field"><label htmlFor="fint">Question interpretation</label><textarea className="input" id="fint" value={interpretation} onChange={(e) => setInterpretation(e.target.value)} aria-describedby="fint-h" />
          <FieldTip id="fint-h">What the {qScope === 'office' ? 'auditor' : S.person.toLowerCase()} has to check, or how to read the question. Shown under it on the {S.audit.toLowerCase()} sheet.</FieldTip></div>
        {!sea || type === 'ranking' ? <div className="field"><label htmlFor="fpt">Points</label><input className="input num" style={{ maxWidth: 120 }} type="number" min={0} id="fpt" value={points} onChange={(e) => setPoints(e.target.value)} /></div> : null}
        {sea && type === 'visual' ? <div className="field"><label htmlFor="fg">Inspection focus</label><textarea className="input" id="fg" value={guidance} onChange={(e) => setGuidance(e.target.value)} /></div> : null}
        <div className="field"><label>Applies to</label>
          <div className="chips">
            <button type="button" className={`chip${all ? ' on' : ''}`} onClick={() => setAll(!all)}>All types</button>
            {!all ? S.shipTypes.map((t) => <button type="button" key={t.id} className={`chip${ships.includes(t.id) ? ' on' : ''}`} onClick={() => setShips((p) => (p.includes(t.id) ? p.filter((x) => x !== t.id) : [...p, t.id]))}>{t.name}</button>) : null}
          </div>
        </div>
        {sea ? <InterviewPicker value={interview} onChange={setInterview} known={knownRoles} inherited={inheritedRoles} office={qScope === 'office'} /> : null}
        <TagPicker value={tags} onChange={setTags} known={knownTags} />
        {using.length ? (
          <fieldset className="upd-cl">
            <legend>Update the checklists with this question</legend>
            {using.map((f) => (
              <label key={f.key}><input type="checkbox" checked={!skip.includes(f.key)} onChange={() => setSkip((p) => (p.includes(f.key) ? p.filter((k) => k !== f.key) : [...p, f.key]))} /><span>{f.latest.name} <span className="mono small muted">v{f.latest.version}</span></span></label>
            ))}
            {updating.length ? (
              <div className="field"><label htmlFor="fq-from">New version replaces the old one on</label><input className="input" type="date" id="fq-from" min={TODAY} value={from} onChange={(e) => { setFrom(e.target.value); setError(''); }} />
                <FieldTip>Until that date the old version stays in use. {S.audits} already planned keep their version. Several changes for the same date go into one new version.</FieldTip></div>
            ) : <InfoTip label="About the wording">The checklists keep the old wording. The next version you make in the checklist builder uses the new one.</InfoTip>}
          </fieldset>
        ) : null}
        {error ? <div className="pill bad" role="alert" style={{ justifySelf: 'start' }}>{error}</div> : null}
        <div style={{ display: 'flex', gap: 8 }}><button type="submit" className="btn primary">{editing ? 'Save changes' : 'Add to question bank'}</button><button type="button" className="btn cancel" onClick={onClose}>Cancel</button></div>
      </form>
    </div>
  );
}
