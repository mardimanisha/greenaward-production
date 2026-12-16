'use client';

import { fmtDate, type Application, type WorkspaceData } from '@/lib/data';
import { isShipWaste } from '@/lib/ship-waste';
import { stepsFor, type Workspace } from '@/lib/workspaces';

export type StepState = 'done' | 'now' | 'next' | 'skipped';

export function stepStates(W: Workspace, a: Application): StepState[] {
  return stepsFor(W, a.programme).map((s, i) => {
    if (s.office && !a.officeNeeded) return 'skipped';
    if (a.status === 'certified' || i < a.stage) return 'done';
    return i === a.stage ? 'now' : 'next';
  });
}

/** Where an application stands, in Green Award's own steps. */
export function Tracker({ W, a, d, compact }: { W: Workspace; a: Application; d: WorkspaceData; compact?: boolean }) {
  const states = stepStates(W, a);
  const steps = stepsFor(W, a.programme);
  // Planned surveys belong to the certification, not to a Ship Waste module application.
  const audit = isShipWaste(a.programme) ? undefined : d.audits.find((x) => x.vesselId === a.vesselId && x.status !== 'completed');
  return (
    <ol className={`pp-track${compact ? ' compact' : ''}`}>
      {steps.map((s, i) => {
        const st = states[i];
        const log = a.log.find((l) => l.step === i);
        const surveyStep = W.key === 'sea' ? i === 4 : i === 2;
        return (
          <li key={s.title} className={st}>
            <span className="pp-track-dot" aria-hidden="true">{st === 'done' ? '✓' : st === 'skipped' ? '–' : compact ? i + 1 : <>{i + 1}<small>/{steps.length}</small></>}</span>
            <div className="pp-track-txt">
              <b>{s.title}<span className="sr-only">: {st === 'done' ? 'done' : st === 'now' ? 'in progress' : st === 'skipped' ? 'not needed' : 'to come'}</span></b>
              {compact ? null : <p className="small muted">{st === 'skipped' ? 'Not needed: your office certificate is still valid.' : s.text}</p>}
              {log ? <span className="small muted">{i === 0 ? 'Submitted' : 'Completed'} {fmtDate(log.date)}{log.note ? ` · ${log.note}` : ''}</span> : null}
              {st === 'now' && surveyStep && audit && !compact ? <span className="small">Planned for <b>{fmtDate(audit.date)}</b> at {audit.place}{audit.status === 'proposed' ? ' — please confirm the date' : ''}</span> : null}
              {st === 'now' && !compact ? <span className="small">{s.who === 'you' ? 'Waiting for you' : 'Green Award is working on this'}</span> : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export function progressLabel(W: Workspace, a: Application) {
  if (a.status === 'certified') return isShipWaste(a.programme) ? 'Verified' : 'Certified';
  return stepsFor(W, a.programme)[a.stage]?.title ?? '—';
}
