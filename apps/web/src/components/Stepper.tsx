'use client';

import { Icon } from './Icon';

/** Numbered steps: done, current and upcoming (UX spec K2, E1). `onStep` lets users go back to a done step. */
export function Stepper({ steps, current, onStep }: { steps: string[]; current: number; onStep?: (i: number) => void }) {
  return (
    <ol className="stepper" aria-label="Steps">
      {steps.map((s, i) => {
        const state = i < current ? 'done' : i === current ? 'on' : '';
        const inner = <><span className="stepper-n">{i < current ? <Icon n="check" s={14} /> : i + 1}</span><span className="stepper-l">{s}</span></>;
        return (
          <li key={s} className={state} aria-current={i === current ? 'step' : undefined}>
            {onStep && i < current ? <button type="button" onClick={() => onStep(i)}>{inner}</button> : <span>{inner}</span>}
          </li>
        );
      })}
    </ol>
  );
}

/** A mini progress bar "Step n of N · label", with the days spent in the step (red after `late` days). */
export function StatusSteps({ step, total, label, days, late = 14 }: { step: number; total: number; label: string; days?: number; late?: number }) {
  return (
    <div className="statussteps">
      <div className="statussteps-bar" aria-hidden>{Array.from({ length: total }, (_, i) => <i key={i} className={i < step - 1 ? 'done' : i === step - 1 ? 'on' : ''} />)}</div>
      <div className="small">Step {step} of {total} · <b>{label}</b>{days !== undefined ? <span className={days > late ? ' statussteps-late' : ' muted'}> · {days} day{days === 1 ? '' : 's'} in this step</span> : null}</div>
    </div>
  );
}
