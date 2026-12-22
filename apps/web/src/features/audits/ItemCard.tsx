'use client';

import { useRef, useState, type KeyboardEvent } from 'react';
import { SEVERITIES, type Answer, type Question, type Severity } from '@gaf/checklist-schema';
import { inlandPoints } from '@gaf/scoring-engine';
import { answerSet, NEGATIVE } from '@/lib/format';
import type { SchemeConfig } from '@/lib/schemes';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { questionText, type UiKey } from '@gaf/translations';
import { useLang, useT } from '@/lib/i18n';
import { Icon } from '@/components/Icon';
import { Interviewees } from './Interviewees';

/* On the phone the answers sit in one row, so they use the short words. */
const SHORT: Record<string, string> = { Complied: 'Yes', 'Not complied': 'No', Satisfactory: 'OK', 'Not satisfactory': 'Not OK' };

const ANSWER_KEY: Record<string, UiKey> = { Yes: 'ans.yes', No: 'ans.no', 'N/A': 'ans.na', Complied: 'ans.complied', 'Not complied': 'ans.notComplied', Satisfactory: 'ans.ok', 'Not satisfactory': 'ans.nok' };

const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));

/**
 * One requirement on the audit sheet: a compact row on a laptop (code and question left, answers right, UX spec E3) and a
 * card on a phone. Remark and Finding are icons beside the answers; the remark, who was asked and the finding open below.
 * Keys C / N / A (or Y, 1, 2, 3) answer the requirement that has the focus and move on to the next open one; ↓ / ↑ move
 * between requirements; R opens the remark.
 */
export function ItemCard({ S, q, a, locked, findingOpen, onChange, focused, onLocate, compact, roles, people = [], elementAsked }: { S: SchemeConfig; q: Question; a?: Answer; locked: boolean; /** A reviewer can still raise findings on a submitted sheet. */ findingOpen?: boolean; onChange: (patch: Partial<Answer>) => void; focused?: boolean; onLocate?: () => void; /** Field-app view: short answer words. */ compact?: boolean; /** Who to interview, from the element when the requirement has none of its own. */ roles?: string[]; /** Everyone who can be interviewed (seagoing). */ people?: string[]; /** Who the whole element was asked to: the row only lists its own people when they differ. */ elementAsked?: string[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const findingLocked = locked && !findingOpen;
  const [showRemark, setShowRemark] = useState(!!a?.remark);
  const [raising, setRaising] = useState(false);
  const [removing, setRemoving] = useState(false);
  const lang = useLang();
  const t = useT();
  const shown = questionText(lang, q);
  const v = a?.v;
  /* Inland List B: points are entered (0 to the maximum) or the question is N/A, like the Score column in GAF's sheet. */
  const inland = S.key === 'inland';
  const max = q.points ?? 0;
  const pts = inland ? inlandPoints(q, a) : null;
  const setPts = (raw: string) => {
    if (raw === '') { onChange({ v: undefined, pts: undefined }); return; }
    const n = Math.max(0, Math.min(max, Math.round(Number(raw))));
    onChange({ v: 'pts', pts: Number.isNaN(n) ? 0 : n });
  };
  const set = answerSet(S, q);
  const longWord = (label: string) => (ANSWER_KEY[label] ? t(ANSWER_KEY[label]) : label);
  const shortWord = (label: string) => longWord(SHORT[label] ?? label);
  /* Seagoing ranking: N/A also loses the points, so it is marked like a negative answer. */
  const lost = !!v && (NEGATIVE.has(v) || (q.type === 'ranking' && !inland && v === 'na' && max > 0));
  const nextOpen = () => window.requestAnimationFrame(() => {
    const all = [...document.querySelectorAll<HTMLElement>('.card.q')];
    const nx = all.slice(all.indexOf(ref.current!) + 1).find((x) => x.classList.contains('open'));
    if (nx) { nx.focus({ preventScroll: true }); nx.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
  });
  const step = (dir: 1 | -1) => {
    const all = [...document.querySelectorAll<HTMLElement>('.card.q')];
    const nx = all[all.indexOf(ref.current!) + dir];
    if (nx) { nx.focus({ preventScroll: true }); nx.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = (e.target as HTMLElement).tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); step(e.key === 'ArrowDown' ? 1 : -1); return; }
    const k = e.key.toLowerCase();
    if (k === 'r') { e.preventDefault(); setShowRemark(true); window.setTimeout(() => document.getElementById(`rm-${q.id}`)?.focus(), 0); return; }
    if (locked || inland) return;
    const pick = k === 'c' || k === 'y' || k === '1' ? set.find(([x]) => x !== 'na' && !NEGATIVE.has(x))
      : k === 'n' || k === '2' ? set.find(([x]) => NEGATIVE.has(x))
      : k === 'a' || k === '3' ? set.find(([x]) => x === 'na') : undefined;
    if (!pick) return;
    e.preventDefault();
    onChange({ v: pick[0] });
    nextOpen();
  };
  const raiseOrRemove = findingLocked ? null : a?.finding ? () => setRemoving(true) : () => setRaising(!raising);
  const tools = (
    <span className="q-tools">
      <button className={`q-ico${a?.remark ? ' on' : ''}`} aria-expanded={showRemark} aria-label={`${t('q.remark')} ${q.code}${a?.remark ? ' (written)' : ''}`} title={t('q.remark')} onClick={() => setShowRemark(!showRemark)}><Icon n="pencil" s={15} /></button>
      <button className={`q-ico flag${a?.finding ? ' on' : ''}`} disabled={!raiseOrRemove} aria-label={`${a?.finding ? t('q.removeFinding') : t('q.raiseFinding')} ${q.code}`} title={a?.finding ? t('q.removeFinding') : t('q.raiseFinding')} onClick={() => raiseOrRemove?.()}><Icon n="flag" s={15} /></button>
    </span>
  );
  return (
    <div id={`q-${q.id}`} ref={ref} tabIndex={-1} onKeyDown={onKey}
      className={`card q q-row ${v ? 'answered' : 'open'}${lost ? ' failed' : ''}${q.alt ? ' alt' : ''}${focused ? ' focus' : ''}`}>
      <span className="q-code mono">{q.code}</span>
      <div className="q-main">
      <div className="q-top">
        <span className="mono small muted q-code-in">{q.code}</span>
        {q.type === 'ranking' && inland ? <span className="tag ranking">{t('q.max', { n: max })}</span> : null}
        {/* Seagoing ranking: the points this answer earns, not only the points available. */}
        {q.type === 'ranking' && !inland ? (
          !v ? <span className="tag earned open" title={`Not answered yet: worth ${max} points`}>– / {max}</span>
          : v === 'na' ? <span className="tag earned na" title={`N/A: the ${max} points are not earned`}>N/A · {max}</span>
          : <span className={`tag earned ${v === 'yes' ? 'good' : 'bad'}`} title={v === 'yes' ? `Complied: ${max} of ${max} points` : `Not complied: 0 of ${max} points`}>{v === 'yes' ? max : 0} / {max}</span>
        ) : null}
        {q.alt ? <span className="tag or" title={`${t('q.alternative')}: only one of the alternatives can score`}>OR</span> : null}
        {(q.tags ?? []).map((tg) => <span key={tg} className="tag">{tg}</span>)}
        {q.type === 'basic' ? <span className="tag basic">{t('q.basic')}</span> : null}
        {q.type === 'visual' ? <span className="tag visual">{t('q.visual')}</span> : null}
        {focused ? <span className="pill bad status">Opened from Findings</span> : null}
        {onLocate ? <button className="btn sm ghost" style={{ marginLeft: 'auto' }} onClick={onLocate}>{t('q.showInChecklist')}</button> : null}
      </div>
      {q.subElement ? <div className="small muted">{q.subElement}</div> : null}
      {shown.prompt ? <div className="small muted">{shown.prompt}</div> : null}
      <div className="q-text" lang={shown.text === q.text ? 'en' : lang}>{shown.text}</div>
      {q.guidance ? <div className="q-guid"><b>{t('q.focus')}</b> {q.guidance}</div> : null}
      {q.interpretation ? <div className="q-guid" style={{ whiteSpace: 'pre-line' }}><b>{t('q.interpretation')}</b> {q.interpretation}</div> : null}
      {/* Who was asked: listed on the element; a requirement shows its own people only when they differ, and all labels with the remark. */}
      {!inland && (showRemark || !elementAsked || !sameSet(a?.asked ?? [], elementAsked)) ? (
        <Interviewees name={q.code} options={people} suggested={q.interview?.length ? q.interview : roles ?? []} chosen={a?.asked ?? []} locked={locked} full={showRemark && !locked}
          onChange={(r, on) => onChange({ asked: on ? [...(a?.asked ?? []), r] : (a?.asked ?? []).filter((x) => x !== r) })} />
      ) : null}
      </div>
      {inland ? (
        <div className="score-row" role="group" aria-label={`Points for ${q.code}`}>
          <label className="score-in" htmlFor={`pt-${q.id}`}>
            <span className="small muted">{t('q.score')}</span>
            <input className="input num" id={`pt-${q.id}`} type="number" min={0} max={max} step={1} inputMode="numeric" placeholder="–"
              disabled={locked || v === 'na'} value={pts ?? ''} onChange={(e) => setPts(e.target.value)} />
            <span className="small muted">{t('q.ofMax', { n: max })}</span>
          </label>
          <button className="ans" disabled={locked || v === 'na'} aria-pressed={pts === max} onClick={() => setPts(pts === max ? '' : String(max))}>{pts === max ? t('q.clearScore') : t('q.fullPoints')}</button>
          <button className={`ans na${v === 'na' ? ' on' : ''}`} disabled={locked} aria-pressed={v === 'na'} onClick={() => onChange({ v: v === 'na' ? undefined : 'na', pts: undefined })}>{t('ans.na')}</button>
          {pts != null ? <span className={`small num score-diff${pts < max ? ' short' : ''}`}>{pts === max ? t('q.fullPoints') : t('q.vsMax', { n: pts - max })}</span> : null}
          {tools}
        </div>
      ) : (
      <div className="answers" role="group" aria-label={`Answer to ${q.code}`}>
        {set.map(([val, label]) => (
          <button key={val} disabled={locked}
            aria-pressed={v === val}
            className={`ans${v === val ? ' on' : ''}${NEGATIVE.has(val) ? ' no' : ''}${val === 'na' ? ' na' : ''}`}
            onClick={() => onChange({ v: v === val ? undefined : val })}>
            {compact && SHORT[label] ? shortWord(label)
              /* Laptop rows use the short word (Yes / No) and keep the full one for screen readers and the card layout. */
              : SHORT[label] ? <><span className="ans-long">{longWord(label)}</span><span className="ans-short" aria-hidden="true">{shortWord(label)}</span></>
              : longWord(label)}
          </button>
        ))}
        {tools}
      </div>
      )}
      {a?.photos || a?.finding || (raising && !findingLocked) ? <div className="q-actions">
        {/* Photos cannot be stored yet, so there is no button for them. A count saved earlier stays visible. */}
        {a?.photos ? <span className="small muted">{t('q.photos', { n: a.photos })}</span> : null}
        {a?.finding ? (
          <>
            {findingLocked ? <span className="pill bad">{t('q.finding', { severity: t(`sev.${a.finding}`) })}</span> : (
              <>
                <label className="small" htmlFor={`sev-${q.id}`} style={{ color: 'var(--bad)' }}>{t('q.findingLabel')}</label>
                <select className="input" style={{ width: 'auto', padding: '3px 8px' }} id={`sev-${q.id}`} aria-label={`${t('q.findingLabel')} ${q.code}`} value={a.finding} onChange={(e) => onChange({ finding: e.target.value as Severity })}>
                  {SEVERITIES.map((s) => <option key={s} value={s}>{t(`sev.${s}`)}</option>)}
                </select>
                <button className="btn sm ghost" onClick={() => setRemoving(true)}>{t('q.removeFinding')}</button>
              </>
            )}
          </>
        ) : raising && !findingLocked ? (
          <>
            {/* The category is chosen before the finding exists, so nothing is raised by one click. */}
            <select className="input" style={{ width: 'auto', padding: '3px 8px' }} id={`sev-${q.id}`} autoFocus aria-label={`${t('q.chooseSeverity')} ${q.code}`} value="" onChange={(e) => { if (e.target.value) { onChange({ finding: e.target.value as Severity }); setRaising(false); } }}>
              <option value="">{t('q.chooseSeverity')}</option>
              {SEVERITIES.map((s) => <option key={s} value={s}>{t(`sev.${s}`)}</option>)}
            </select>
            <button className="btn sm ghost" onClick={() => setRaising(false)}>{t('q.cancel')}</button>
          </>
        ) : null}
      </div> : null}
      {showRemark ? (
        <textarea className="input" id={`rm-${q.id}`} aria-label="Remark" disabled={locked} placeholder="Remark for the report" value={a?.remark ?? ''} onChange={(e) => onChange({ remark: e.target.value })} />
      ) : null}
      {removing ? (
        <ConfirmDialog title={t('q.removeFinding')} confirm={t('q.removeFinding')} danger onClose={() => setRemoving(false)} onConfirm={() => onChange({ finding: null })}>
          <p>{t('q.removeFindingText', { code: q.code })}</p>
        </ConfirmDialog>
      ) : null}
    </div>
  );
}
