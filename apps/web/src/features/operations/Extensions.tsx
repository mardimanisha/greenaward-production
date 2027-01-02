'use client';

import { Req } from '@/components/Req';
import { useState } from 'react';
import { ApiError } from '@gaf/auth';
import type { SchemeKey } from '@gaf/checklist-schema';
import { useSort } from '@/components/useSort';
import { InfoTip, FieldTip } from '@/components/InfoTip';
import { Drawer } from '@/components/Drawer';
import { Modal } from '@/components/Modal';
import { extendCertificate, invoiceExtension, loadCertificates, loadInvoices, noChargeExtension } from '@/lib/api-data';
import { addMonths, type Extension } from '@/lib/extensions';
import { fmtDate, TODAY } from '@/lib/format';
import { addYears, daysFrom, money, type Certificate } from '@/lib/operations';
import { useOps } from '@/lib/ops-store';
import { useWorkspace } from '@/lib/platform';
import { downloadCsv } from '@/lib/vessel-report';

const TONE: Record<Extension['status'], string> = { 'To check': 'warn', Invoiced: 'good', 'No charge': 'neutral' };
const days = (e: Extension) => daysFrom(e.to) - daysFrom(e.from);
const problem = (e: unknown, text: string) => (e instanceof ApiError ? e.message : text);

/** Gives a certificate a later expiry date. Green Award's extensions so far were three months, so that is suggested. */
export function ExtendDrawer({ scheme, cert, holder, onClose }: { scheme: SchemeKey; cert: Certificate; holder: string; onClose: () => void }) {
  const { remote, setCertificates, toast } = useWorkspace(scheme);
  const { save } = useOps();
  const end = cert.extendedTo ?? cert.expires;
  const limit = addYears(cert.expires, 1);
  const suggested = addMonths(end, 3);
  const [until, setUntil] = useState(suggested >= TODAY && suggested <= limit ? suggested : '');
  const [decidedOn, setDecidedOn] = useState(TODAY);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    if (!until || until <= end) { setError(`Choose a new expiry date after ${fmtDate(end)}.`); return; }
    if (until < TODAY) { setError('The new expiry date is in the past.'); return; }
    if (until > limit) { setError(`A certificate can be extended to ${fmtDate(limit)} at the latest, one year after its original expiry date.`); return; }
    if (!decidedOn || decidedOn > TODAY) { setError('Enter the day management decided, today or earlier.'); return; }
    if (note.trim().length < 2) { setError('Enter the reason for the extension.'); return; }
    setBusy(true); setError('');
    const done = `${cert.no} extended to ${fmtDate(until)}. Review the new version, then send it to the client.`;
    try {
      if (remote) {
        const saved = await extendCertificate(cert.id, { until, decidedOn, note: note.trim() });
        setCertificates((r) => ({ ...r, certs: r.certs.map((x) => (x.id === saved.id ? saved : x)) }));
        toast(done);
      } else {
        save((o) => ({ ...o, certEvents: { ...o.certEvents, [cert.id]: [...(o.certEvents[cert.id] ?? []), { date: until, kind: 'Extension', note: note.trim(), on: TODAY, from: end, decidedOn }] } }));
        toast(`${done} Finance sees it on the Invoices page.`);
      }
      onClose();
    } catch (e) { setError(problem(e, 'The certificate was not extended. Check the connection and try again.')); setBusy(false); }
  };

  return (
    <Drawer label="Extend certificate" onClose={onClose}>
      <form noValidate style={{ display: 'grid', gap: 14 }} onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <div className="drawer-head stay"><h2 className="ph-title">Extend certificate <InfoTip label="About extending">This makes version {cert.version + 1}, which has to be reviewed and sent to the client again. Finance {remote ? 'gets an email and ' : ''}finds the extension on the Invoices page, to invoice it or record that there is no charge. The original expiry date stays on record.</InfoTip></h2><button type="button" className="btn sm" aria-label="Close panel" onClick={onClose}>Close</button></div>
        <p className="small muted">{cert.no} · {holder}</p>
        <p>Expires {fmtDate(end)}{cert.extendedTo ? `, already extended from ${fmtDate(cert.expires)}` : ''}.</p>
        <div className="field"><label htmlFor="ex-u">New expiry date<Req /></label><input id="ex-u" aria-required="true" type="date" className="input" min={end} max={limit} value={until} onChange={(e) => setUntil(e.target.value)} /></div>
        <div className="field"><label htmlFor="ex-d">Decided by management on<Req /></label><input id="ex-d" aria-required="true" type="date" className="input" max={TODAY} value={decidedOn} onChange={(e) => setDecidedOn(e.target.value)} /></div>
        <div className="field"><label htmlFor="ex-n">Reason<Req /></label><input id="ex-n" aria-required="true" className="input" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} /></div>
        {error ? <div className="notice small" role="alert">{error}</div> : null}
        <div className="chips"><button type="submit" className="btn primary" disabled={busy}>{busy ? 'Extending…' : 'Extend certificate'}</button><button type="button" className="btn cancel" disabled={busy} onClick={onClose}>Cancel</button></div>
      </form>
    </Drawer>
  );
}

/** All extensions with their dates and reason. `billing` adds what Finance did with each; `actions` adds a column of buttons. */
export function ExtensionsTable({ scheme, list, billing, actions }: { scheme: SchemeKey; list: Extension[]; billing: boolean; actions?: (e: Extension) => React.ReactNode }) {
  const { S } = useWorkspace(scheme);
  const name = (e: Extension) => (e.cert.vesselId ? S.vessels.find((v) => v.id === e.cert.vesselId)?.name : undefined) ?? 'Office certificate';
  const sort = useSort<Extension>();
  const exportCsv = () => downloadCsv(`gaf-${scheme}-extensions-${TODAY}.csv`, [
    ['Certificate', S.unit, 'Company', 'Original expiry date', 'Extended from', 'Extended to', 'Days', 'Decided on', 'Recorded on', 'Reason', ...(billing ? ['Finance', 'Invoice', 'Finance date', 'Finance note'] : [])],
    ...list.map((e) => [e.cert.no, name(e), e.cert.company, e.cert.expires, e.from, e.to, days(e), e.decidedOn ?? '', e.recordedOn, e.reason, ...(billing ? [e.status, e.invoice ?? '', e.billedOn ?? '', e.billingNote ?? ''] : [])]),
  ]);
  return (
    <div className="card">
      <div className="card-h">
        <div><h2 className="ph-title">Certificate extensions <InfoTip label="About certificate extensions">Certificates that got a later expiry date. The original date stays on record.</InfoTip></h2></div>
        <button className="btn" disabled={!list.length} onClick={exportCsv}>Export (CSV)</button>
      </div>
      <div className="tablewrap" style={{ border: 0, borderRadius: 0 }}>
        <table>
          <thead><tr>{sort.th('Certificate', (e) => e.cert.no)}{sort.th(`${S.unit} / company`, name)}{sort.th('Expiry date before', (e) => e.from)}{sort.th('Extended to', (e) => e.to)}{sort.th('Decided on', (e) => e.decidedOn)}{sort.th('Reason', (e) => e.reason)}{billing ? sort.th('Finance', (e) => e.status) : null}{actions ? <th><span className="sr-only">Actions</span></th> : null}</tr></thead>
          <tbody>
            {sort.rows(list).map((e) => (
              <tr key={e.id}>
                <td className="mono nowrap">{e.cert.no}{e.cert.revoked ? <div className="small muted">withdrawn</div> : null}</td>
                <td><div>{name(e)}</div><div className="small muted">{e.cert.company}</div></td>
                <td className="num small nowrap">{fmtDate(e.from)}{e.from !== e.cert.expires ? <div className="small muted">originally {fmtDate(e.cert.expires)}</div> : null}</td>
                <td className="num small nowrap"><b>{fmtDate(e.to)}</b><div className="small muted">{days(e)} days longer</div></td>
                <td className="num small nowrap">{fmtDate(e.decidedOn)}</td>
                <td className="small">{e.reason}</td>
                {billing ? <td><span className={`pill status ${TONE[e.status]}`}>{e.status}</span>{e.invoice ? <div className="small muted mono">{e.invoice}</div> : null}{e.billingNote ? <div className="small muted">{e.billingNote}</div> : null}</td> : null}
                {actions ? <td className="nowrap">{actions(e)}</td> : null}
              </tr>
            ))}
            {!list.length ? <tr><td colSpan={8} className="empty">No certificates have been extended.</td></tr> : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export interface ExtensionAct { e: Extension; mode: 'invoice' | 'none' }

/** Invoices one extension, or records why there is no charge. Used by the list of extensions and by the list of all invoices. */
export function ExtensionDialog({ scheme, act, onClose }: { scheme: SchemeKey; act: ExtensionAct; onClose: () => void }) {
  const { remote, setCertificates, setInvoices, toast } = useWorkspace(scheme);
  const { save } = useOps();
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    const { e, mode } = act;
    const text = value.trim(), raw = text.replace(',', '.'); // a comma is a decimal sign here, as in the tariffs
    const net = Number(raw);
    if (mode === 'invoice' && !(/^\d+(\.\d{1,2})?$/.test(raw) && net > 0 && net <= 1_000_000)) { setError('Enter an amount above 0 and up to 1000000, with at most two decimals and no thousands separator, like 450 or 450.50.'); return; }
    if (mode === 'none' && text.length < 2) { setError('Enter why there is no charge.'); return; }
    setBusy(true); setError('');
    const done = mode === 'invoice' ? `Invoice raised for the extension of ${e.cert.no}: ${money(net)} without VAT.` : `No charge recorded for the extension of ${e.cert.no}.`;
    if (!remote) {
      save((o) => ({ ...o, extensionBilling: { ...o.extensionBilling, [e.id]: mode === 'invoice'
        ? { status: 'Invoiced', on: TODAY, net, invoice: `${scheme === 'sea' ? '' : 'IS '}026.${200 + Object.values(o.extensionBilling).filter((b) => b.net).length + 1}` }
        : { status: 'No charge', on: TODAY, note: text } } }));
    } else {
      try { await (mode === 'invoice' ? invoiceExtension(e.id, net) : noChargeExtension(e.id, text)); }
      catch (x) { setError(problem(x, 'Nothing was recorded. Check the connection and try again.')); setBusy(false); return; }
      try {
        const [c, i] = await Promise.all([loadCertificates(scheme), loadInvoices(scheme)]);
        setCertificates(() => c); setInvoices(i);
      } catch { setBusy(false); onClose(); toast(`${done} The list could not be refreshed: reload the page.`, 'error'); return; }
    }
    setBusy(false); onClose(); toast(done);
  };

  return (
    <Modal title={act.mode === 'invoice' ? 'Raise invoice for extension' : 'No charge for extension'} onClose={() => onClose()}>
      <form noValidate style={{ display: 'grid', gap: 14 }} onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <p className="small muted">{act.e.cert.no} · {act.e.cert.company}. Extended from {fmtDate(act.e.from)} to {fmtDate(act.e.to)} ({days(act.e)} days).</p>
        {act.mode === 'invoice'
          ? <div className="field"><label htmlFor="xb-v">Amount without VAT (€)<Req /></label><input id="xb-v" aria-required="true" className="input num" inputMode="decimal" autoComplete="off" value={value} onChange={(e) => setValue(e.target.value)} /><FieldTip>The tariffs have no fixed fee for extensions. VAT is added for Dutch clients.</FieldTip></div>
          : <div className="field"><label htmlFor="xb-v">Reason<Req /></label><input id="xb-v" aria-required="true" className="input" maxLength={500} value={value} onChange={(e) => setValue(e.target.value)} /></div>}
        {error ? <div className="notice" role="alert">{error}</div> : null}
        <div className="chips"><button type="submit" className="btn primary" disabled={busy}>{act.mode === 'invoice' ? 'Raise invoice' : 'Record no charge'}</button><button type="button" className="btn cancel" disabled={busy} onClick={() => onClose()}>Cancel</button></div>
      </form>
    </Modal>
  );
}

/** Finance's view: every extension is invoiced, or marked as no charge with the reason. */
export function ExtensionBilling({ scheme, list, onAct }: { scheme: SchemeKey; list: Extension[]; /** Left out for people who may only read. */ onAct?: (a: ExtensionAct) => void }) {
  return (
    <ExtensionsTable scheme={scheme} list={list} billing actions={onAct ? (e) => (
      e.status === 'Invoiced' ? null : <>
        <button className="btn sm" aria-label={`Raise invoice for the extension of ${e.cert.no}`} onClick={() => onAct({ e, mode: 'invoice' })}>Raise invoice</button>{' '}
        {e.status === 'To check' ? <button className="btn sm ghost" aria-label={`No charge for the extension of ${e.cert.no}`} onClick={() => onAct({ e, mode: 'none' })}>No charge</button> : null}
      </>
    ) : undefined} />
  );
}
