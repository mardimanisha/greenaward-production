'use client';

import Link from 'next/link';
import { useState, useSyncExternalStore } from 'react';
import type { SchemeKey } from '@gaf/checklist-schema';
import { useSort } from '@/components/useSort';
import { EmptyState } from '@/components/EmptyState';
import { Modal } from '@/components/Modal';
import { PageHead } from '@/components/PageHead';
import { Kpi } from '@/components/charts';
import { outbox } from '@/lib/api-data';
import { attends } from '@/lib/access';
import { fmtDate, relDays, statusHelp, statusLabel, statusTone } from '@/lib/format';
import { daysFrom } from '@/lib/operations';
import { useOps } from '@/lib/ops-store';
import { useWorkspace } from '@/lib/platform';
import { routes } from '@/lib/routes';
import { atName } from '@/lib/schemes';

interface Queue { groups: Record<string, number>; pending: number; conflicts: number; flushing: boolean; at: number | null }

/** The device's queue as text, so the page only redraws when something in it changes. */
const readQueue = () => {
  const box = outbox(), s = box.state();
  const groups: Record<string, number> = {};
  for (const op of box.pendingOps()) groups[op.group] = (groups[op.group] ?? 0) + 1;
  return JSON.stringify({ groups, pending: s.pending, conflicts: s.conflicts.length, flushing: s.flushing, at: s.lastSyncedAt });
};
const EMPTY = '{"groups":{},"pending":0,"conflicts":0,"flushing":false,"at":null}';
const readEmpty = () => EMPTY;
const watchQueue = (redraw: () => void) => outbox().subscribe(redraw);
const watchNothing = () => () => undefined;

/**
 * Field app sync: the person's open audits on this device, what is answered, and what still has to be sent.
 * With the service on, the numbers come from the device's own queue of unsent changes.
 */
export function SyncPage({ scheme }: { scheme: SchemeKey }) {
  const { S, sd, user, toast, remote } = useWorkspace(scheme);
  const { ops, save } = useOps();
  const queue = JSON.parse(useSyncExternalStore(remote ? watchQueue : watchNothing, remote ? readQueue : readEmpty, readEmpty)) as Queue;
  const mine = sd.audits.filter((a) => attends(a, user.name) && a.status !== 'Approved').sort((a, b) => a.date.localeCompare(b.date));
  const sort = useSort<(typeof mine)[number]>();
  const auto = (date: string) => daysFrom(date) <= 14;
  /* With the service on, every audit on the list is copied to this device when the console opens with a connection. */
  const kept = (id: string, date: string) => remote || (ops.offline[id] ?? auto(date));
  const nKept = mine.filter((a) => kept(a.id, a.date)).length;
  const [help, setHelp] = useState(false);
  const send = async () => {
    const s = await outbox().flush();
    if (s.pending) toast(`${s.pending} change${s.pending === 1 ? ' is' : 's are'} still waiting. Check the connection and try again.`, 'error');
    else toast(s.conflicts.length ? `Sent. ${s.conflicts.length} change${s.conflicts.length === 1 ? ' was' : 's were'} not applied, because someone else changed the same answer.` : 'All changes are sent.');
  };

  return (
    <>
      <PageHead icon="cloud" title="Field app sync" sub={remote
        ? `Your open ${S.audits.toLowerCase()} are kept on this device, so you can work without a connection. Answers are sent as soon as you are back online. If someone else changed the same answer meanwhile, their version stays and you are told.`
        : `Choose which ${S.audits.toLowerCase()} stay on this device for work without a connection.`}>
        {remote ? <button className="btn primary" disabled={!queue.pending || queue.flushing} title={queue.pending ? undefined : 'Nothing is waiting to be sent'} onClick={() => void send()}>{queue.flushing ? 'Sending…' : 'Send now'}</button> : null}
      </PageHead>
      {!mine.length ? (
        <div className="card">
          <EmptyState icon="cloud" title={`No ${S.audits.toLowerCase()} on this device`} text={`${S.audits} assigned to you appear here and keep working without a connection.`}>
            <Link className="btn primary" href={routes.audits(scheme)}>Go to all {S.audits.toLowerCase()}</Link>
            <button className="btn" onClick={() => setHelp(true)}>How offline sync works</button>
          </EmptyState>
        </div>
      ) : (
        <>
          <div className="kpis">
            <Kpi label="Kept on this device" icon="clipboard" value={nKept} of={`of ${mine.length} open`} />
            {remote ? <Kpi label="Waiting to be sent" icon="swap" tone={queue.pending ? 'warn' : ''} value={queue.pending} of={queue.pending ? 'only on this device so far' : queue.at ? `last sent at ${new Date(queue.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}` : 'everything is sent'} /> : null}
            {remote ? <Kpi label="Not applied" icon="alert" tone={queue.conflicts ? 'bad' : ''} value={queue.conflicts} of="changed by someone else" /> : null}
          </div>
          <div className="tablewrap" style={{ marginTop: 16 }}>
            <table>
              <thead><tr>{sort.th(S.audit, (a) => S.vessels.find((x) => x.id === a.vesselId)?.name)}{sort.th('Date', (a) => a.date)}{sort.th('Status', (a) => statusLabel(a.status))}{sort.th('Answered', (a) => Object.values(a.answers).filter((x) => x?.v).length)}{remote ? sort.th('Waiting to be sent', (a) => queue.groups[a.id] ?? 0) : null}{sort.th('On this device', (a) => (remote || kept(a.id, a.date) ? 0 : 1), { steps: ['Saved here', 'Not saved here'] })}</tr></thead>
              <tbody>
                {sort.rows(mine).map((a) => {
                  const v = S.vessels.find((x) => x.id === a.vesselId);
                  const n = Object.values(a.answers).filter((x) => x?.v).length;
                  const on = kept(a.id, a.date);
                  const waiting = queue.groups[a.id] ?? 0;
                  return (
                    <tr key={a.id}>
                      <td><Link href={routes.auditSheet(scheme, a.id)} style={{ fontWeight: 600 }}>{v?.name}</Link><div className="small muted">{a.ref} · {atName(S, a.auditType)}</div></td>
                      <td className="num small">{fmtDate(a.date)}<div className="small muted">{relDays(a.date)}</div></td>
                      <td><span className={`pill status ${statusTone(a.status)}`} title={statusHelp(a.status)}>{statusLabel(a.status)}</span></td>
                      <td className="num">{n}</td>
                      {remote ? <td className="num">{waiting ? <span className="pill warn">{waiting}</span> : '0'}</td> : null}
                      <td>
                        {remote ? <span className="pill good">Kept</span> : (
                          <label className="af-check" style={{ display: 'inline-flex', gap: 8, alignItems: 'center', padding: '4px 10px' }}>
                            <input type="checkbox" checked={on} onChange={() => { save((o) => ({ ...o, offline: { ...o.offline, [a.id]: !on } })); toast(on ? `${a.ref} removed from this device.` : `${a.ref} kept on this device for offline work.`); }} />
                            <span className="small">{on ? 'Kept offline' : 'Online only'}{ops.offline[a.id] === undefined && on ? ' (next 14 days)' : ''}</span>
                          </label>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
      {help ? (
        <Modal title="How offline sync works" onClose={() => setHelp(false)} actions={null}>
          <ul className="sync-help">
            <li>Open {S.audits.toLowerCase()} assigned to you are kept on this device{remote ? ' whenever the console opens with a connection' : ' (those in the next 14 days, or the ones you tick)'}.</li>
            <li>Answer the requirements as usual, also without a connection: the answers are saved on this device first.</li>
            <li>As soon as you are back online the answers are sent.{remote ? ' "Send now" sends them straight away.' : ''}</li>
            <li>If someone else changed the same answer meanwhile, their version stays and you are told.</li>
          </ul>
        </Modal>
      ) : null}
    </>
  );
}
