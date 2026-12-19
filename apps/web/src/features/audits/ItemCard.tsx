'use client';

import { useState } from 'react';
import type { Answer, Question, Severity } from '@gaf/checklist-schema';
import { inlandPoints } from '@gaf/scoring-engine';
import { answerSet, NEGATIVE } from '@/lib/format';
import type { SchemeConfig } from '@/lib/schemes';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { questionText, type UiKey } from '@gaf/translations';
import { useLang, useT } from '@/lib/i18n';

const ANSWER_KEY: Record<string, UiKey> = { Yes: 'ans.yes', No: 'ans.no', 'N/A': 'ans.na', Complied: 'ans.complied', 'Not complied': 'ans.notComplied', Satisfactory: 'ans.ok', 'Not satisfactory': 'ans.nok' };

const SEVERITIES: Severity[] = ['Critical', 'Major', 'Minor', 'Observation'];

/** One requirement on the audit sheet: answer buttons, remark, photo and finding. */
export function ItemCard({ S, q, a, locked, findingOpen, onChange, focused, onLocate }: { S: SchemeConfig; q: Question; a?: Answer; locked: boolean; /** A reviewer can still raise findings on a submitted sheet. */ findingOpen?: boolean; onChange: (patch: Partial<Answer>) => void; focused?: boolean; onLocate?: () => void }) {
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
  return (
    <div id={`q-${q.id}`} className={`card q${v ? ' answered' : ''}${v && NEGATIVE.has(v) ? ' failed' : ''}${focused ? ' focus' : ''}`}>
      <div className="q-top">
        <span className="mono small muted">{q.code}</span>
        {q.type === 'ranking' ? <span className="tag ranking">{inland ? t('q.max', { n: max }) : t('q.points', { n: max })}</span> : null}
        {q.alt ? <span className="tag">{t('q.alternative')}</span> : null}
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
      {q.interview?.length ? <div className="roles"><span className="small muted">{t('el.interview')}</span>{q.interview.map((r) => <span key={r} className="role">{r}</span>)}</div> : null}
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
        </div>
      ) : (
      <div className="answers" role="group" aria-label={`Answer to ${q.code}`}>
        {answerSet(S, q).map(([val, label]) => (
          <button key={val} disabled={locked}
            aria-pressed={v === val}
            className={`ans${v === val ? ' on' : ''}${NEGATIVE.has(val) ? ' no' : ''}${val === 'na' ? ' na' : ''}`}
            onClick={() => onChange({ v: v === val ? undefined : val })}>{ANSWER_KEY[label] ? t(ANSWER_KEY[label]) : label}</button>
        ))}
      </div>
      )}
      <div className="q-actions">
        <button className="btn sm ghost" aria-expanded={showRemark} onClick={() => setShowRemark(!showRemark)}>{t('q.remark')}{a?.remark ? ' ✓' : ''}</button>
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
        ) : <button className="btn sm ghost" disabled={findingLocked} onClick={() => setRaising(true)}>{t('q.raiseFinding')}</button>}
      </div>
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
