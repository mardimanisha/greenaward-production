'use client';

import { Req } from '@/components/Req';
import Link from 'next/link';
import { useState } from 'react';
import type { SchemeKey } from '@gaf/checklist-schema';
import { LocalOnly } from '@/components/LocalOnly';
import { Modal } from '@/components/Modal';
import { canOpen } from '@/lib/access';
import { CONFIRM_TONE, confirmKey, confirmOf } from '@/lib/client-confirm';
import { fmtDate, TODAY } from '@/lib/format';
import type { DueRow } from '@/lib/operations';
import { newId, useOps, type ClientConfirm } from '@/lib/ops-store';
import { useWorkspace } from '@/lib/platform';
import { routes } from '@/lib/routes';

/** Inland: whether the client was reminded and applied again or confirmed, which is needed before the inspection is planned. */
export function ClientState({ r, scheme, edit }: { r: DueRow; scheme: SchemeKey; edit: boolean }) {
  const { sd, user, toast } = useWorkspace(scheme);
  const { ops, save } = useOps();
  const c = confirmOf(r, sd.applications, ops);
  const key = confirmKey(r);
  const own = ops.clientConfirm?.[key];
  const put = (patch: ClientConfirm, text: string) => { save((o) => ({ ...o, clientConfirm: { ...o.clientConfirm, [key]: { ...o.clientConfirm?.[key], ...patch } } })); toast(text); };
  const undo = () => save((o) => { const all = { ...o.clientConfirm }; if (own?.confirmedOn) all[key] = { askedOn: own.askedOn, askedBy: own.askedBy }; else delete all[key]; return { ...o, clientConfirm: all }; });
  return (
    <div>
      <span className={`pill status ${CONFIRM_TONE[c.state]}`}>{c.state}</span>
      {c.state !== 'Not asked yet' ? (
        <div className="small muted">
          {c.application ? <>applied {fmtDate(c.on!)}{canOpen(user, 'applications') ? <> · <Link href={routes.applications(scheme, c.application.id)}>{c.application.ref}</Link></> : null}</> : `${c.state === 'Confirmed' ? '' : 'reminder sent '}${fmtDate(c.on!)}`}
        </div>
      ) : null}
      {edit && !c.application ? (
        <div style={{ display: 'flex', gap: 6, marginTop: 4, flexWrap: 'wrap' }}>
          {c.state === 'Not asked yet' ? <button className="btn sm ghost" aria-label={`Reminder sent to the client of ${r.vessel.name}`} onClick={() => put({ askedOn: TODAY, askedBy: user.name }, `${r.vessel.name}: waiting for the client.`)}>Mark reminder sent</button> : null}
          {c.state !== 'Confirmed' ? <button className="btn sm ghost" aria-label={`Client of ${r.vessel.name} confirmed`} onClick={() => put({ confirmedOn: TODAY, confirmedBy: user.name }, `${r.vessel.name}: confirmed by the client. The inspection can be planned.`)}>Mark confirmed</button> : null}
          {own?.askedOn || own?.confirmedOn ? <button className="btn sm ghost" aria-label={`Undo for ${r.vessel.name}`} onClick={undo}>Undo</button> : null}
        </div>
      ) : null}
    </div>
  );
}

export const ClientCell = (p: Parameters<typeof ClientState>[0]) => <td><ClientState {...p} /></td>;

/** Internal comments of inspectors and certification about the next inspection of one ship. */
export function CommentsDialog({ scheme, vesselId, edit, onClose }: { scheme: SchemeKey; vesselId: string; edit: boolean; onClose: () => void }) {
  const { S, user } = useWorkspace(scheme);
  const { ops, save } = useOps();
  const [text, setText] = useState('');
  const list = ops.dueComments?.[vesselId] ?? [];
  const add = () => {
    if (!text.trim()) return;
    save((o) => ({ ...o, dueComments: { ...o.dueComments, [vesselId]: [...(o.dueComments?.[vesselId] ?? []), { id: newId(), text: text.trim(), by: user.name, on: TODAY }] } }));
    setText('');
  };
  const remove = (id: string) => save((o) => ({ ...o, dueComments: { ...o.dueComments, [vesselId]: (o.dueComments?.[vesselId] ?? []).filter((c) => c.id !== id) } }));
  return (
    <Modal title={`Internal comments · ${S.vessels.find((v) => v.id === vesselId)?.name ?? ''}`} tip={<>For inspectors and the certification team. Clients never see this.<LocalOnly /></>} onClose={onClose} actions={edit ? <button className="btn primary" disabled={!text.trim()} onClick={add}>Add comment</button> : null}>
      {list.map((c) => (
        <div key={c.id} className="card" style={{ padding: 12 }}>
          <div style={{ whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>{c.text}</div>
          <div className="small muted" style={{ marginTop: 4 }}>{c.by} · {fmtDate(c.on)}{c.by === user.name ? <> · <button type="button" className="link-btn" onClick={() => remove(c.id)}>Delete</button></> : null}</div>
        </div>
      ))}
      {!list.length ? <p className="muted" style={{ margin: 0 }}>No comments yet.</p> : null}
      {edit ? <>
        <div className="field"><label htmlFor="due-note">New comment<Req /></label><textarea className="input" id="due-note" aria-required="true" rows={3} placeholder="e.g. Skipper prefers a morning; vessel is in the yard until 10 January" value={text} onChange={(e) => setText(e.target.value)} /></div>
      </> : null}
    </Modal>
  );
}
