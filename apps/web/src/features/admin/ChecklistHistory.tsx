'use client';

import Link from 'next/link';
import type { BankIndex, Question } from '@gaf/checklist-schema';
import { Modal } from '@/components/Modal';
import { versionChanges, type Family } from '@/lib/checklists';
import { fmtDate } from '@/lib/format';
import { routes } from '@/lib/routes';
import type { SchemeConfig } from '@/lib/schemes';
import { changesBetween } from './bank';
import { exportChecklist } from './checklist-excel';

function Codes({ title, qs }: { title: string; qs: Question[] }) {
  if (!qs.length) return null;
  return (
    <details className="small">
      <summary>{title}: {qs.length} requirement{qs.length === 1 ? '' : 's'}</summary>
      <ul className="ch-list">{qs.map((q) => <li key={q.id}><span className="mono muted">{q.code}</span> {q.text}</li>)}</ul>
    </details>
  );
}

/** Every version of one checklist, newest first, with what each one changed. */
export function ChecklistHistory({ S, ix, family, state, onClose }: { S: SchemeConfig; ix: BankIndex; family: Family; /** "In use", "Starts on …" and so on. */ state: (id: string) => string; onClose: () => void }) {
  const gone = family.removed ? family.versions.find((c) => c.removed)?.removed : null;
  return (
    <Modal title={`History of ${family.latest.name}`} onClose={onClose} actions={null}>
      <ol className="qh">
        {gone ? <li><div><b>Deleted</b> <span className="small muted">{fmtDate(gone.on)}{gone.by ? ` · ${gone.by}` : ''}</span></div><div className="small muted">It can no longer be used for new {S.audits.toLowerCase()}. {S.audits} that already use it keep it.</div></li> : null}
        {family.versions.map((c, i) => {
          const prev = family.versions.find((v) => v.id === c.from) ?? family.versions[i + 1];
          const d = prev ? versionChanges(ix, prev, c) : null;
          const none = d && !d.added.length && !d.removed.length && !d.reworded.length && !d.moved && prev.name === c.name;
          return (
            <li key={c.id}>
              <div><b className="mono">v{c.version}</b> <span className="small muted">published {fmtDate(c.published)}{c.by ? ` · ${c.by}` : ''}</span> {!family.removed ? <span className="pill neutral">{c.removed ? 'Deleted' : state(c.id)}</span> : null}</div>
              {!d ? <div className="small muted">First version, {c.items.length} requirements.</div> : null}
              {d && !none ? <div className="small muted">Changes compared with v{prev.version}:</div> : null}
              {none ? <div className="small muted">Same requirements, wording and order as v{prev.version}.</div> : null}
              {d ? (
                <>
                  {prev.name !== c.name ? <div className="small">Renamed from {prev.name}</div> : null}
                  <Codes title="Added" qs={d.added} />
                  <Codes title="Left out" qs={d.removed} />
                  {d.reworded.length ? (
                    <details className="small" open={d.reworded.length <= 3}>
                      <summary>Question changed: {d.reworded.length} requirement{d.reworded.length === 1 ? '' : 's'}</summary>
                      <div className="ch-list">
                        {d.reworded.map(({ before, after }) => (
                          <div key={after.id}><b className="mono">{after.code}</b>
                            {changesBetween(before, after, S).map((x) => (
                              <div key={x.field} className="qh-c"><span className="muted">{x.field}</span><span>{x.from ? <del>{x.from}</del> : null} {x.to ? <ins>{x.to}</ins> : <span className="muted">(empty)</span>}</span></div>
                            ))}
                          </div>
                        ))}
                      </div>
                    </details>
                  ) : null}
                  {d.moved ? <div className="small">Order of the questions changed</div> : null}
                </>
              ) : null}
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button className="btn sm" onClick={() => exportChecklist(S, ix, c)}>Export to Excel</button>
                <Link className="btn sm" href={routes.builder(S.key, c.id)}>New version from v{c.version}</Link>
              </div>
            </li>
          );
        })}
      </ol>
    </Modal>
  );
}
