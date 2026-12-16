import type { Element } from '@gaf/checklist-schema';
import type { ElementScore } from '@gaf/scoring-engine';
import { elementName } from '@gaf/translations';
import { useLang, useT } from '@/lib/i18n';

const STATUS: Record<ElementScore['status'], [string, 'el.pass' | 'el.below' | 'el.open' | 'el.na']> = {
  pass: ['good', 'el.pass'],
  below: ['bad', 'el.below'],
  open: ['neutral', 'el.open'],
  na: ['neutral', 'el.na'],
};

/** Element (norm group) header: name, who to interview and, for ranking, the element score. */
export function ElementHead({ el, score, compact }: { el: Pick<Element, 'code' | 'name' | 'roles'>; score?: ElementScore; compact?: boolean }) {
  const st = score ? STATUS[score.status] : null;
  const lang = useLang();
  const t = useT();
  return (
    <div className="el-h">
      <div style={{ minWidth: 0 }}>
        <div style={{ fontWeight: 600 }}><span className="mono muted">{el.code}</span> {elementName(lang, el.code, el.name)}</div>
        {!compact && el.roles?.length ? (
          <div className="roles"><span className="small muted">{t('el.interview')}</span>{el.roles.map((r) => <span key={r} className="role">{r}</span>)}</div>
        ) : null}
      </div>
      {score && st ? (
        <div style={{ textAlign: 'right', display: 'grid', gap: 4, justifyItems: 'end' }}>
          <span className="num small"><b>{score.score}</b> / {score.max} pts{score.min ? ` · min ${score.min}` : ''}{score.min && score.min === score.max ? ' (all required)' : ''}</span>
          <span className={`pill ${st[0]}`}>{t(st[1])}</span>
        </div>
      ) : null}
    </div>
  );
}
