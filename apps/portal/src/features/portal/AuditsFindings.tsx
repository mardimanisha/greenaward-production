'use client';

import { useState } from 'react';
import { usePortal } from '@/components/PortalShell';
import { Icon } from '@/components/Icon';
import { Done, Empty, FilePick, Modal, PageHead, Pill, ScoreBar } from '@/components/ui';
import { confirmAudit, day, daysUntil, fmtDate, requestAuditChange, respondFinding, vesselName, type Audit, type Finding, parseDate } from '@/lib/data';
import { personFor } from '@/lib/workspaces';

export function Audits() {
  const { W, d } = usePortal();
  const [change, setChange] = useState<Audit | null>(null);
  const [result, setResult] = useState<Audit | null>(null);
  const [date, setDate] = useState('');
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');
  const [sent, setSent] = useState('');
  const confirm = async (a: Audit) => { setSent(''); if (await confirmAudit(W.key, a.id)) setSent(`Date confirmed: ${a.kind} of ${vesselName(d, a.vesselId)} on ${fmtDate(a.date)}. Green Award can see your answer.`); };
  const planned = d.audits.filter((a) => a.status !== 'completed').sort((a, b) => a.date.localeCompare(b.date));
  const done = d.audits.filter((a) => a.status === 'completed').sort((a, b) => b.date.localeCompare(a.date));
  const partName = (id: string) => W.parts.find((p) => p.id === id)?.name ?? id;

  const sendChange = async () => {
    if (!change) return;
    if (!date || daysUntil(date) < 1) { setErr('Choose a date from tomorrow onwards.'); return; }
    if (!note.trim()) { setErr('Tell the planner why, and where the ' + W.unit.toLowerCase() + ' will be.'); return; }
    setChange(null); setSent('');
    if (await requestAuditChange(W.key, change.id, date, note.trim())) setSent(`Your request for ${fmtDate(date)} was sent. Green Award replies by email.`);
  };

  return (
    <>
      <PageHead title={W.audits} sub={W.key === 'sea'
        ? 'Green Award plans the office audit (2 days, 2 auditors) and ship surveys (1 day, 1 surveyor). Confirm each proposed date or ask for another.'
        : 'Green Award plans each inspection on board or on site. Confirm the proposed date or ask for another.'} />

      {sent ? <Done text={sent} /> : null}
      <section className="pp-section" aria-labelledby="pl-t">
        <h2 id="pl-t">Planned</h2>
        {planned.length ? (
          <div className="pp-audits">
            {planned.map((a) => (
              <article key={a.id} className="card pp-audit">
                <span className="pp-date big"><b>{parseDate(a.date).getDate()}</b><span>{parseDate(a.date).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })}</span></span>
                <div className="pp-audit-txt">
                  <b>{a.kind} · {vesselName(d, a.vesselId)}</b>
                  <span className="small muted">{a.place} · {a.days} {a.days === 1 ? 'day' : 'days'} · {personFor(W, a.kind)} {a.person} · {a.id}</span>
                  {a.request ? <span className="small">You asked for <b>{fmtDate(a.request.date)}</b>: “{a.request.note}”. The planner will reply by email.</span> : null}
                </div>
                <div className="pp-audit-act">
                  {a.status === 'proposed' ? (
                    <>
                      <button className="btn primary sm" onClick={() => void confirm(a)}>Confirm date</button>
                      <button className="btn sm" onClick={() => { setChange(a); setDate(''); setNote(''); setErr(''); }}>Ask for another date</button>
                    </>
                  ) : a.status === 'change-requested' ? <Pill tone="neutral">New date asked</Pill> : <Pill tone="good"><Icon n="clipboard" s={13} />Confirmed</Pill>}
                </div>
              </article>
            ))}
          </div>
        ) : <Empty icon="calendar" title={`No ${W.audits.toLowerCase()} planned`} />}
      </section>

      <section className="pp-section" aria-labelledby="dn-t">
        <h2 id="dn-t">Completed</h2>
        <div className="card tablewrap">
          <table className="pp-table">
            <thead><tr><th>Date</th><th>{W.audit}</th><th>{W.unit}</th><th>Carried out by</th><th>Result</th><th>Findings</th><th><span className="sr-only">Action</span></th></tr></thead>
            <tbody>
              {done.map((a) => {
                const f = d.findings.filter((x) => x.auditId === a.id);
                return (
                  <tr key={a.id}>
                    <td>{fmtDate(a.date)}</td><td>{a.kind}</td><td>{vesselName(d, a.vesselId)}</td><td>{a.person}</td>
                    <td>{a.result === 'passed' ? <Pill tone="good">Passed</Pill> : a.result === 'conditional' ? <Pill tone="warn">Passed once findings close</Pill> : <Pill tone="bad">Not passed</Pill>}</td>
                    <td className="num">{f.length ? `${f.filter((x) => x.status !== 'closed').length} open of ${f.length}` : 'None'}</td>
                    <td className="pp-td-act"><button className="btn sm" onClick={() => setResult(a)}>Results</button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {done.length ? null : <Empty icon="clipboard" title={`No completed ${W.audits.toLowerCase()} yet`} />}
        </div>
      </section>

      {change ? (
        <Modal title="Ask for another date" onClose={() => setChange(null)} footer={<><button className="btn" onClick={() => setChange(null)}>Cancel</button><button className="btn primary" onClick={sendChange}>Send to the planner</button></>}>
          <p className="small muted">{change.kind} · {vesselName(d, change.vesselId)} · proposed {fmtDate(change.date)}</p>
          {err ? <div className="af-alert bad" role="alert">{err}</div> : null}
          <div className="af-field"><label htmlFor="nd">Preferred date</label><input id="nd" type="date" className="input" min={day(1)} value={date} onChange={(e) => setDate(e.target.value)} /></div>
          <div className="af-field"><label htmlFor="nn">Why, and where will the {W.unit.toLowerCase()} be?</label><textarea id="nn" className="input" rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="For example: at sea until the 20th, then in Rotterdam for 3 days" /></div>
        </Modal>
      ) : null}

      {result ? (
        <Modal title={`${result.kind} · ${vesselName(d, result.vesselId)}`} wide onClose={() => setResult(null)} footer={<button className="btn" onClick={() => setResult(null)}>Close</button>}>
          <p className="small muted">{fmtDate(result.date)} · {result.place} · {personFor(W, result.kind)} {result.person} · {result.id}</p>
          <div className="pp-scores">
            {(result.parts ?? []).map((p) => <ScoreBar key={p.id} label={partName(p.id)} hint={W.parts.find((x) => x.id === p.id)?.hint} {...p} />)}
          </div>
          <h3>Findings</h3>
          <FindingList items={d.findings.filter((f) => f.auditId === result.id)} compact />
        </Modal>
      ) : null}
    </>
  );
}

const sevPill = (f: Finding) => f.severity === 'major' ? <Pill tone="bad">Major</Pill> : f.severity === 'minor' ? <Pill tone="warn">Minor</Pill> : f.severity === 'improvement' ? <Pill tone="neutral">Improvement note</Pill> : <Pill tone="neutral">Observation</Pill>;

function FindingList({ items, onRespond, compact }: { items: Finding[]; onRespond?: (f: Finding) => void; compact?: boolean }) {
  const { W, d } = usePortal();
  if (!items.length) return <Empty icon="clipboard" title="No findings" />;
  return (
    <ul className="pp-findings">
      {items.map((f) => {
        const n = daysUntil(f.due);
        return (
          <li key={f.id} className={`card pp-finding ${f.status}`}>
            <div className="pp-finding-top">
              <span className="small mono muted">{f.id}</span>{sevPill(f)}<span className="tag">{W.parts.find((p) => p.id === f.part)?.name ?? f.part}</span>
              {f.status === 'open' ? <Pill tone={n < 0 ? 'bad' : 'warn'}>{n < 0 ? `Overdue ${-n} days` : `Due ${fmtDate(f.due)}`}</Pill> : f.status === 'submitted' ? <Pill tone="brand">With Green Award</Pill> : <Pill tone="good">Closed</Pill>}
            </div>
            <p>{f.text}</p>
            {compact ? null : <span className="small muted">{vesselName(d, f.vesselId)} · {d.audits.find((a) => a.id === f.auditId)?.kind} {fmtDate(d.audits.find((a) => a.id === f.auditId)?.date ?? f.due)}</span>}
            {f.response ? (
              <div className="pp-response">
                <span className="small muted">Your corrective action · {fmtDate(f.response.date)}</span>
                <p className="small">{f.response.text}</p>
                {f.response.files.length ? <span className="small muted"><Icon n="file" s={13} /> {f.response.files.join(', ')}</span> : null}
                {f.closedNote ? <span className="small good">Green Award: {f.closedNote}</span> : null}
              </div>
            ) : null}
            {onRespond && f.status === 'open' ? <div><button className="btn primary sm" onClick={() => onRespond(f)}>Send corrective action</button></div> : null}
          </li>
        );
      })}
    </ul>
  );
}

export function Findings() {
  const { W, d } = usePortal();
  const [show, setShow] = useState<'open' | 'submitted' | 'closed'>('open');
  const [resp, setResp] = useState<Finding | null>(null);
  const [text, setText] = useState('');
  const [files, setFiles] = useState<string[]>([]);
  const [err, setErr] = useState('');
  const [sent, setSent] = useState('');
  const count = (s: string) => d.findings.filter((f) => f.status === s).length;
  const list = d.findings.filter((f) => f.status === show).sort((a, b) => a.due.localeCompare(b.due));

  const send = async () => {
    if (!resp) return;
    if (text.trim().length < 15) { setErr('Describe the root cause and the corrective action in a sentence or two (at least 15 characters).'); return; }
    if (!files.length) { setErr('Attach evidence, such as a photo, record or updated procedure.'); return; }
    setResp(null); setSent('');
    if (await respondFinding(W.key, resp.id, text.trim(), files)) setSent(`Corrective action for ${resp.id} sent. Green Award checks it and closes the finding, or contacts you.`);
  };

  return (
    <>
      <PageHead title="Findings" sub={`Findings from ${W.audits.toLowerCase()}. Send a corrective action with evidence before the due date; Green Award then closes the finding.`} />
      {sent ? <Done text={sent} /> : null}
      <div className="pp-toolbar">
        <div className="seg" role="group" aria-label="Show">
          {([['open', 'To answer'], ['submitted', 'With Green Award'], ['closed', 'Closed']] as const).map(([k, l]) => (
            <button key={k} className={show === k ? 'on' : ''} aria-pressed={show === k} onClick={() => setShow(k)}>{l} <span className="num muted">{count(k)}</span></button>
          ))}
        </div>
      </div>
      <FindingList items={list} onRespond={(f) => { setResp(f); setText(''); setFiles([]); setErr(''); }} />

      {resp ? (
        <Modal title={`Corrective action for ${resp.id}`} onClose={() => setResp(null)} footer={<><button className="btn" onClick={() => setResp(null)}>Cancel</button><button className="btn primary" onClick={send}>Send to Green Award</button></>}>
          <p className="small">{resp.text}</p>
          <p className="small muted">Describe the root cause and the corrective action in a sentence or two, and attach evidence. Both are required.</p>
          {err ? <div className="af-alert bad" role="alert">{err}</div> : null}
          <div className="af-field"><label htmlFor="ca">Root cause and corrective action</label><textarea id="ca" className="input" rows={4} value={text} onChange={(e) => setText(e.target.value)} /></div>
          <FilePick id="ev" label="Evidence" hint="Photos, records, updated procedures" files={files} onChange={setFiles} required />
        </Modal>
      ) : null}
    </>
  );
}
