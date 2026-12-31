'use client';

import Link from 'next/link';
import { useMemo } from 'react';
import type { SchemeKey } from '@gaf/checklist-schema';
import { SurveyWindow, WindowHelp } from '@/components/SurveyWindow';
import { can, canOpen, seesAudit } from '@/lib/access';
import { dueStatus } from '@/lib/due';
import { fmtDate, relDays, TODAY } from '@/lib/format';
import { dueList } from '@/lib/operations';
import { useOps } from '@/lib/ops-store';
import { useWorkspace } from '@/lib/platform';
import { routes } from '@/lib/routes';
import { ClientState } from './DueClient';

/**
 * What has to happen next for one ship that is due, with the button to do it: plan the survey or inspection, on a
 * proposed date if there is one, or open the one that is planned. Who may not plan reads who does. Nothing when the
 * ship is not due within a year.
 */
export function NextStep({ scheme, vesselId }: { scheme: SchemeKey; vesselId: string }) {
  const { S, sd, user } = useWorkspace(scheme);
  const { ops } = useOps();
  const r = useMemo(() => dueList(S, sd, ops, 366).find((x) => x.vessel.id === vesselId), [S, sd, ops, vesselId]);
  if (!r) return null;
  const planner = can(user, 'audits.plan');
  const everyone = can(user, 'audits.viewAll');
  const word = scheme === 'sea' ? 'survey' : 'inspection';
  const status = dueStatus(r);
  const proposals = r.planned ? [] : r.proposals.filter((p) => everyone || p.by === user.name);
  return (
    <section className="card next-step no-print" aria-label="Next step">
      <div className="ns-main">
        <h2>{r.planned ? `The ${word} is planned` : `Next step: plan the ${word}`} <span className={`pill status ${status.tone}`}>{r.planned ? 'Planned' : status.label}</span></h2>
        <p>{r.kind}, due {fmtDate(r.due)} ({relDays(r.due)}){r.planned ? `. Planned on ${fmtDate(r.planned.date)} with ${r.planned.person}.` : '. Not planned yet.'}</p>
        {proposals.map((p) => (
          <p key={p.id}>{p.by} proposed {fmtDate(p.date)}. {planner ? <Link href={`${routes.newAudit(scheme, vesselId)}&date=${p.date}&person=${encodeURIComponent(p.by)}&proposal=${p.id}`}>Plan on this date</Link> : null}</p>
        ))}
        {!r.planned && !planner ? <p className="muted">Your role cannot plan. The certification team or {scheme === 'sea' ? 'a surveyor' : 'an inspector'} does this.</p> : null}
      </div>
      <div className="ns-window"><span className="small muted">{scheme === 'sea' ? 'Survey' : 'Inspection'} window <WindowHelp scheme={scheme} /></span><SurveyWindow from={r.windowFrom} to={r.windowTo} due={r.due} on={r.planned?.date ?? TODAY} planned={!!r.planned} /></div>
      {scheme === 'inland' && !r.planned ? <div><span className="small muted">Client confirmation</span><ClientState r={r} scheme={scheme} edit={planner || can(user, 'audits.fillOwn') || can(user, 'certificates.issue')} /></div> : null}
      <div className="ns-act">
        {r.planned ? (seesAudit(user, r.planned) ? <Link className="btn primary" href={routes.brief(scheme, r.planned.id)}>Open the {word}</Link> : null)
          : planner ? <Link className="btn primary" href={routes.newAudit(scheme, vesselId)}>Plan {word}</Link> : null}
        {!r.planned && canOpen(user, 'reminders') ? <Link className="btn" href={routes.reminders(scheme)}>Client reminders</Link> : null}
      </div>
    </section>
  );
}
