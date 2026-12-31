'use client';

import type { Question, QuestionChange } from '@gaf/checklist-schema';
import { Modal } from '@/components/Modal';

const ACTION: Record<QuestionChange['action'], string> = { added: 'Added', changed: 'Changed', deactivated: 'Set to inactive', reactivated: 'Set to active' };
const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

/** Everything that happened to one requirement, newest first, with the old and new wording like a tracked change. */
export function QuestionHistory({ q, onClose }: { q: Question; onClose: () => void }) {
  const list = [...(q.history ?? [])].reverse();
  return (
    <Modal title={`History of ${q.code}`} onClose={onClose} actions={null}>
      <p className="small muted">{q.text}</p>
      {list.length ? (
        <ol className="qh">
          {list.map((h, i) => (
            <li key={i}>
              <div><b>{ACTION[h.action]}</b> <span className="small muted">{when(h.at)} · {h.by}</span></div>
              {h.changes?.map((c) => (
                <div key={c.field} className="small qh-c">
                  <span className="muted">{c.field}</span>
                  <span>{c.from ? <del>{c.from}</del> : null} {c.to ? <ins>{c.to}</ins> : <span className="muted">(empty)</span>}</span>
                </div>
              ))}
            </li>
          ))}
        </ol>
      ) : <div className="empty">No changes yet. This is the wording {q.added ? 'it was added with' : 'from GAF’s checklist'}.</div>}
    </Modal>
  );
}
