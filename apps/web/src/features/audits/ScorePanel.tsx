import type { BankIndex } from '@gaf/checklist-schema';
import { getEngineConfig, type AuditScore, type ElementScore } from '@gaf/scoring-engine';
import { Ring } from '@/components/charts';
import type { SchemeConfig } from '@/lib/schemes';

/** Live score for the audit sheet. Same numbers in the laptop and field-app views. */
export function ScorePanel({ S, r, ix, onJump }: { S: SchemeConfig; r: AuditScore; ix: BankIndex; onJump: (e: ElementScore) => void }) {
  const sea = S.key === 'sea';
  const enginePts = r.engine?.score ?? 0;
  return (
    <div className="card score">
      <div className="sec">
        <div className="ring">
          <Ring pct={sea ? r.pct : enginePts / 6} label={sea ? undefined : enginePts} />
          <div style={{ display: 'grid', gap: 4 }}>
            <span className="small muted">{sea ? 'Ranking score' : 'List A points'}</span>
            <span className={`pill ${r.tone}`} style={{ justifySelf: 'start' }}>{r.result}</span>
          </div>
        </div>
      </div>
      {sea ? (
        <div className="sec">
          <div className="kv"><span>Ranking points</span><span className="num"><b>{r.score}</b> / {r.max}</span></div>
          <div className="kv"><span>Minimum required</span><span className="num">{r.min}</span></div>
          <div className="kv"><span>Basic requirements</span><span className="num">{r.basic.met}/{r.basic.total} met</span></div>
          {r.basic.failed ? <div className="kv" style={{ color: 'var(--bad)' }}><span>Basic not met</span><span className="num">{r.basic.failed}</span></div> : null}
          {r.visual.total ? <div className="kv"><span>Visual satisfactory</span><span className="num">{r.visual.ok}/{r.visual.total}{r.visual.nok ? ` · ${r.visual.nok} not` : ''}</span></div> : null}
        </div>
      ) : (
        <div className="sec">
          <div className="kv"><span>List A · engines</span><span className="num"><b>{enginePts}</b> / {getEngineConfig().max}</span></div>
          <div className="kv"><span>List B · additional</span><span className="num"><b>{r.score}</b> / {r.max}</span></div>
        </div>
      )}
      <div className="sec">
        <div className="kv"><span>Answered</span><span className="num">{r.answered}/{r.total}</span></div>
        <div className="bar"><i style={{ width: `${r.total ? (r.answered / r.total) * 100 : 0}%` }} /></div>
      </div>
      {r.below.length ? (
        <div className="sec">
          <span className="small" style={{ color: 'var(--bad)', fontWeight: 600 }}>Elements below minimum (a finding is issued)</span>
          {r.below.slice(0, 8).map((e) => (
            <button key={e.key} className="btn sm ghost" style={{ justifyContent: 'space-between', width: '100%' }} onClick={() => onJump(e)}>
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{e.code} {ix.el.get(e.key)?.name ?? ''}</span><span className="num">{e.score}/{e.min}</span>
            </button>
          ))}
        </div>
      ) : null}
      <div className="sec hint">
        {sea ? 'Each element is scored on its own and capped at its maximum, because alternative items exclude each other. An element below its minimum raises a finding.'
          : 'List B sections are capped at their maximum, because alternatives exclude each other.'}
      </div>
    </div>
  );
}
