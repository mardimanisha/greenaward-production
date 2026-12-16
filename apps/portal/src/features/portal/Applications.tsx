'use client';

import Link from 'next/link';
import { useState } from 'react';
import { usePortal } from '@/components/PortalShell';
import { Icon } from '@/components/Icon';
import { Done, Empty, FilePick, PageHead, Pill } from '@/components/ui';
import { addApplicationFiles, fmtDate, vesselName, type Application } from '@/lib/data';
import { isShipWaste } from '@/lib/ship-waste';
import { programmeName, typeName } from '@/lib/workspaces';
import { progressLabel, stepStates, Tracker } from './Tracker';

export const ApplicationPill = ({ a }: { a: Application }) => a.status === 'certified' ? <Pill tone="good">{isShipWaste(a.programme) ? 'Verified' : 'Certified'}</Pill> : a.status === 'action' ? <Pill tone="warn">Action needed</Pill> : a.status === 'closed' ? <Pill tone="neutral">Closed</Pill> : <Pill tone="brand">In progress</Pill>;

export function Applications() {
  const { W, d } = usePortal();
  const [sel, setSel] = useState<string | null>(() => d.applications.find((a) => a.status !== 'certified')?.id ?? d.applications[0]?.id ?? null);
  const [extra, setExtra] = useState<string[]>([]);
  const [sent, setSent] = useState('');
  const sendFiles = async (id: string) => {
    const n = extra.length;
    setSent('');
    if (await addApplicationFiles(W.key, id, extra)) { setExtra([]); setSent(`${n} ${n === 1 ? 'file' : 'files'} sent for application ${id}.`); }
  };
  const a = d.applications.find((x) => x.id === sel);
  const v = a ? d.vessels.find((x) => x.id === a.vesselId) : undefined;

  return (
    <>
      <PageHead title="Applications" sub={`Each ${W.unit.toLowerCase()} is applied for with its own application form. Follow every step here.`}
        actions={<>
          {W.key === 'sea' ? <Link className="btn" href="/sea/ship-waste/">Ship Waste module</Link> : null}
          <Link className="btn primary" href={`/${W.key}/applications/new/`}><Icon n="plus" s={16} />{W.applyLabel}</Link>
        </>} />
      {sent ? <Done text={sent} /> : null}
      {d.applications.length ? null : <Empty icon="clipboard" title="No applications yet" text={`Apply for certification of your first ${W.unit.toLowerCase()} to start.`} />}
      <div className="pp-split">
        <ul className="pp-pick" aria-label="Applications">
          {d.applications.map((x) => {
            const st = stepStates(W, x);
            const total = st.filter((s) => s !== 'skipped').length;
            const done = st.filter((s) => s === 'done').length;
            return (
              <li key={x.id}>
                <button className={`card pp-pick-item${x.id === sel ? ' on' : ''}`} onClick={() => { setSel(x.id); setExtra([]); setSent(''); }} aria-pressed={x.id === sel}>
                  <span className="pp-pick-top"><b>{vesselName(d, x.vesselId)}</b><ApplicationPill a={x} /></span>
                  <span className="small muted">{isShipWaste(x.programme) ? 'Ship Waste module · ' : ''}{x.id} · submitted {fmtDate(x.submitted)}</span>
                  <span className="pp-mini" aria-hidden="true"><span style={{ width: `${(done / total) * 100}%` }} /></span>
                  <span className="small">{progressLabel(W, x)} <span className="muted">· step {Math.min(done + 1, total)} of {total}</span></span>
                </button>
              </li>
            );
          })}
        </ul>

        {a && v ? (
          <section className="card pp-card" aria-labelledby="app-detail">
            <div className="pp-card-head">
              <div><h2 id="app-detail">{v.name}</h2><span className="small muted">{a.id} · {typeName(W, v.type)} · {W.idLabel} {v.ref}</span></div>
              <ApplicationPill a={a} />
            </div>
            {a.note ? (
              <div className="pp-callout warn" role="status">
                <Icon n="info" /><div><b>Green Award asked for information</b><p className="small">{a.note}</p></div>
              </div>
            ) : null}
            <div className="pp-kvs">
              <div><span>Programme</span><b>{programmeName(W, a.programme)}</b></div>
              <div><span>Submitted</span><b>{fmtDate(a.submitted)}</b></div>
              <div><span>Contact</span><b>{a.contact}</b></div>
              {W.key === 'sea' && !isShipWaste(a.programme) ? <div><span>Office audit</span><b>{a.officeNeeded ? 'Included (first ship)' : 'Not needed'}</b></div> : null}
            </div>
            <h3>Progress</h3>
            <Tracker W={W} a={a} d={d} />
            {a.form?.length ? (
              <details className="ap-answers">
                <summary>Application form as submitted</summary>
                {a.form.map((sec) => (
                  <div key={sec.title} className="ap-answers-sec">
                    <h4>{sec.title}</h4>
                    <dl>{sec.rows.map(([k, val]) => <div key={k}><dt>{k}</dt><dd>{val}</dd></div>)}</dl>
                  </div>
                ))}
              </details>
            ) : null}
            <h3>Documents sent</h3>
            {a.files.length ? <ul className="pp-file-list">{a.files.map((f) => <li key={f}><Icon n="file" s={14} /><span>{f}</span></li>)}</ul> : <p className="small muted">No documents yet.</p>}
            {a.status !== 'certified' ? (
              <div className="pp-add">
                <FilePick id="extra" label="Send more documents" hint="Add anything Green Award asked for." files={extra} onChange={setExtra} required />
                <button className="btn primary sm" disabled={!extra.length} onClick={() => void sendFiles(a.id)}>{extra.length ? `Send ${extra.length} ${extra.length === 1 ? 'file' : 'files'}` : 'Choose files first'}</button>
              </div>
            ) : null}
          </section>
        ) : null}
      </div>
    </>
  );
}
