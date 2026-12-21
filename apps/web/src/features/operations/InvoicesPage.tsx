'use client';

import { useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import { ApiError } from '@gaf/auth';
import type { SchemeKey } from '@gaf/checklist-schema';
import { Kpi } from '@/components/charts';
import { PageHead } from '@/components/PageHead';
import { can } from '@/lib/access';
import { exportInvoices, loadCertificates, loadInvoices, payInvoice, raiseInvoice, remindInvoice, type RegisterVessel } from '@/lib/api-data';
import { fmtDate, TODAY } from '@/lib/format';
import { useLocalRegister } from '@/lib/register-local';
import { invoiceTotals, invoices, money, type Invoice } from '@/lib/operations';
import { useOps, type InvoiceStatus } from '@/lib/ops-store';
import { useWorkspace } from '@/lib/platform';
import { extensions } from '@/lib/extensions';
import { ExtensionBilling } from './Extensions';
import { billTo, InvoicePreview, type InvoiceParty, type InvoiceSheet } from './InvoiceDoc';
import { InvoiceDetails, invoiceRights, stageOf, type Stage } from './InvoiceDetails';
import { TariffsCard } from './TariffsCard';

const STAGES: Stage[] = ['To raise', 'Draft', 'Raised', 'Exported to finance', 'Paid'];
const TONE: Record<Stage, string> = { 'To raise': 'warn', Draft: 'warn', Raised: 'brand', 'Exported to finance': 'neutral', Paid: 'good' };
const dueOn = (date: string) => new Date(Date.parse(`${date}T00:00:00Z`) + 30 * 864e5).toISOString().slice(0, 10);
const csvCell = (x: unknown) => `"${String(x ?? '').replace(/"/g, '""')}"`;

/**
 * Invoices raised against certification events, exported in a batch to finance and marked paid once
 * finance confirms. The amounts come from the tariffs below the list.
 */
export function InvoicesPage({ scheme }: { scheme: SchemeKey }) {
  const { S, sd, user, toast, remote, setInvoices, setCertificates, companies } = useWorkspace(scheme);
  const local = useLocalRegister(scheme, S.vessels);
  const companyOf = (i: Invoice) => (remote ? companies.find((c) => (i.companyId ? c.id === i.companyId : c.name === i.company)) : local.companies.find((c) => c.aka === i.company));
  /** Where an invoice goes: the ship's own invoice addresses when it has them, or else the company's. */
  const emailsOf = (i: Invoice): string[] => {
    const own = (S.vessels.find((v) => v.id === i.vesselId) as RegisterVessel | undefined)?.invoiceEmails;
    const c = companyOf(i);
    return own?.length ? own : [c?.invoiceEmail, ...(c?.moreInvoiceEmails ?? [])].filter((e): e is string => !!e);
  };
  const [preview, setPreview] = useState<InvoiceSheet | null>(null);
  const [previewParty, setPreviewParty] = useState<InvoiceParty | null>(null);
  /* Opened from a ship's documents: that invoice's details open straight away. */
  const openId = useSearchParams().get('open');
  const [details, setDetails] = useState<string | null>(openId);
  const [busy, setBusy] = useState(false);
  const { ops, save } = useOps();
  const manage = can(user, 'invoices.manage');
  const rights = invoiceRights(user);
  const all = useMemo(() => invoices(S, sd, ops), [S, sd, ops]);
  const credits = ops.creditNotes.filter((c) => all.some((i) => i.id === c.invoiceId) || S.vessels.some((v) => v.id === c.vesselId));
  const partyOf = (i: { company: string; companyId?: string; vesselId?: string }): InvoiceParty => {
    const v = S.vessels.find((x) => x.id === i.vesselId);
    return { company: companyOf(i as Invoice), ship: v?.name, shipRef: v?.ref, emails: emailsOf(i as Invoice), billing: i.vesselId ? ops.shipBilling[i.vesselId] : undefined };
  };
  const sheetOf = (i: Invoice): InvoiceSheet => {
    const t = invoiceTotals(i, ops);
    const st = stageOf(i, ops);
    return { kind: 'invoice', no: i.no, date: i.date, company: i.company, lines: t.lines, net: t.net, vat: t.vat, rate: t.rate, draft: st === 'To raise' || st === 'Draft', po: ops.invoiceExtras[i.id]?.po };
  };
  const show = (sheet: InvoiceSheet, party: InvoiceParty) => { setPreview(sheet); setPreviewParty(party); };
  /* The to-do list opens this page on the raised invoices. */
  const wanted = useSearchParams().get('tab');
  const asked: Stage = STAGES.find((s) => s === wanted) ?? 'To raise';
  const [tab, setTab] = useState<Stage | 'all' | 'extensions' | 'credits'>(openId && !wanted ? 'all' : asked);
  const [seen, setSeen] = useState(asked);
  if (seen !== asked) { setSeen(asked); setTab(asked); }
  const exts = useMemo(() => extensions(S, sd, ops), [S, sd, ops]);
  const toCheck = exts.filter((e) => e.status === 'To check').length;
  /** The extended expiry date of the ship's certificate, so nobody invoices it without knowing. */
  const extendedTo = (i: Invoice) => (i.vesselId ? exts.find((e) => e.cert.vesselId === i.vesselId && !e.cert.revoked)?.cert.extendedTo : undefined);
  const shown = all.filter((i) => tab === 'all' || stageOf(i, ops) === tab);
  const reminders = manage && (tab === 'Raised' || tab === 'all');
  /** Runs an API change, then reloads the invoices: what is waiting changes along with the one that was raised or paid. */
  const apply = async (job: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try { await job(); setInvoices(await loadInvoices(scheme)); toast(done); }
    catch (e) { toast(e instanceof ApiError ? e.message : 'The invoice was not changed. Check the connection and try again.', 'error'); }
    finally { setBusy(false); }
  };
  /** Marking paid can complete a certificate: it is generated automatically, so the certificates are reloaded. */
  const pay = async (i: Invoice) => {
    setBusy(true);
    try {
      const r = await payInvoice(i.id);
      setInvoices(await loadInvoices(scheme));
      if (r.certificate) { const c = await loadCertificates(scheme); setCertificates(() => c); }
      toast(r.certificate ? `${i.no} marked paid. Certificate ${r.certificate} was created.` : `${i.no} marked paid.`);
    } catch (e) { toast(e instanceof ApiError ? e.message : 'The invoice was not changed. Check the connection and try again.', 'error'); }
    finally { setBusy(false); }
  };
  const remind = (i: Invoice) => {
    if (remote) { void apply(() => remindInvoice(i.id), `Payment reminder for ${i.no} sent to ${i.company}.`); return; }
    save((o) => ({ ...o, invoiceReminders: { ...o.invoiceReminders, [i.id]: TODAY } }));
    toast(`Reminder for ${i.no} marked as sent to ${emailsOf(i).join(', ') || i.company}.`);
  };
  const sum = (st: InvoiceStatus) => all.filter((i) => i.status === st).reduce((a, i) => a + invoiceTotals(i, ops).total, 0);
  const drafts = all.filter((i) => stageOf(i, ops) === 'Draft');
  const toApprove = rights.approve ? drafts.filter((i) => ops.invoiceExtras[i.id]?.draftBy !== user.name) : [];
  /** Finance approves a draft: that raises it. With the API the raised invoice gets a new id; what was added to the draft moves with it. */
  const approve = async (i: Invoice) => {
    const x = ops.invoiceExtras[i.id] ?? {};
    if (x.draftBy === user.name) { toast('You made this draft: someone else approves it.', 'error'); return; }
    const stamp = { ...x, approvedOn: TODAY, approvedBy: user.name };
    if (remote && i.raise) {
      setBusy(true);
      try {
        const made = await raiseInvoice(scheme, i.raise);
        save((o) => { const { [i.id]: _gone, ...rest } = o.invoiceExtras; void _gone; return { ...o, invoiceExtras: { ...rest, [made.id]: stamp } }; });
        setInvoices(await loadInvoices(scheme));
        setDetails(made.id);
        toast(`Approved: invoice ${made.number} raised for ${i.company}.`);
      } catch (e) { toast(e instanceof ApiError ? e.message : 'The invoice was not raised. Check the connection and try again.', 'error'); }
      finally { setBusy(false); }
      return;
    }
    save((o) => ({ ...o, invoices: { ...o.invoices, [i.id]: 'Raised' }, invoiceNets: { ...o.invoiceNets, [i.id]: i.net }, invoiceExtras: { ...o.invoiceExtras, [i.id]: stamp } }));
    toast(`Approved: invoice raised for ${i.company}. It can now be sent to the client.`);
  };
  /** What finance needs before the export: an address, and a VAT number for companies in the EU outside the Netherlands. */
  const gaps = (i: { company: string; companyId?: string; vesselId?: string }) => {
    const to = billTo(partyOf(i), i.company);
    return [!to.address.length ? 'no invoice address' : '', !to.emails.length ? 'no invoice email' : '', !to.vat ? 'no VAT number' : ''].filter(Boolean);
  };
  const raisedNow = all.filter((i) => i.status === 'Raised');
  const creditsNow = credits.filter((c) => c.status === 'Raised');
  const missing = raisedNow.filter((i) => gaps(i).length);
  const vesselName = (i: Invoice) => S.vessels.find((v) => v.id === i.vesselId)?.name;
  const set = (ids: string[], status: InvoiceStatus) => save((o) => ({ ...o, invoices: { ...o.invoices, ...Object.fromEntries(ids.map((id) => [id, status])) } }));

  const exportBatch = async () => {
    let batch = all.filter((i) => i.status === 'Raised');
    const creditBatch = creditsNow;
    if (remote) {
      try { batch = await exportInvoices(scheme); } catch (e) { toast(e instanceof ApiError ? e.message : 'The invoices were not exported. Check the connection and try again.', 'error'); return; }
    }
    /* One line per invoice or credit note, with what the finance system (Exact) needs to book it: debtor, VAT number, dates, purchase order, lines, VAT. */
    const head = ['Type', 'Number', 'Invoice date', 'Due date', 'Debtor name', 'Debtor address', 'Debtor VAT number', 'Debtor email', 'Certificate holder', S.unit, S.key === 'sea' ? 'IMO' : 'ENI', 'Purchase order', 'Description', 'Net', 'VAT %', 'VAT', 'Total', 'Currency', 'Corrects invoice'];
    const rowOf = (kind: string, no: string, date: string, src: { company: string; companyId?: string; vesselId?: string }, what: string, net: number, vat: number, rate: number, po?: string, ref?: string) => {
      const to = billTo(partyOf(src), src.company);
      const v = S.vessels.find((x) => x.id === src.vesselId);
      return [kind, no, date, kind === 'Invoice' ? dueOn(date) : date, to.name, to.address.join(', '), to.vat, to.emails.join('; '), src.company, v?.name ?? '', v?.ref ?? '', po ?? '', what, net, Math.round(rate * 100), vat, Math.round((net + vat) * 100) / 100, 'EUR', ref ?? ''];
    };
    const rows = [
      ...batch.map((i) => { const fromList = all.find((a) => a.no === i.no) ?? i; const t = invoiceTotals(fromList, ops); return rowOf('Invoice', i.no, i.date, i, t.lines.map((l) => l.text).join(' + '), t.net, t.vat, t.rate, ops.invoiceExtras[fromList.id]?.po); }),
      ...creditBatch.map((c) => rowOf('Credit note', c.no, c.date, c, c.reason, c.net, c.vat, c.net ? c.vat / c.net : 0, undefined, c.invoiceNo)),
    ];
    const csv = [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = `gaf-${scheme}-invoices-batch.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
    if (remote) setInvoices(await loadInvoices(scheme).catch(() => all)); else set(batch.map((i) => i.id), 'Exported to finance');
    if (creditBatch.length) save((o) => ({ ...o, creditNotes: o.creditNotes.map((c) => (creditBatch.some((b) => b.id === c.id) ? { ...c, status: 'Exported to finance' as const } : c)) }));
    toast(`Exported ${batch.length} invoice${batch.length === 1 ? '' : 's'}${creditBatch.length ? ` and ${creditBatch.length} credit note${creditBatch.length === 1 ? '' : 's'}` : ''} to finance as a CSV batch.`);
  };

  return (
    <>
      <PageHead icon="coin" title="Invoices" sub={`Raise the invoice after the ${S.audit.toLowerCase()} is approved, export it to finance, and mark it paid when finance confirms. The certificate follows after payment.${scheme === 'sea' && !remote ? ' The application fee invoice is made when an application is accepted.' : ''}${manage ? '' : ' You can read this page but not change it.'}`}
        admin={manage ? <button className="btn primary" disabled={!raisedNow.length && !creditsNow.length} onClick={() => void exportBatch()}>Export raised invoices to finance</button> : null} />
      <div className="kpis">
        <Kpi label="To raise" icon="inbox" tone={sum('To raise') ? 'warn' : ''} value={all.filter((i) => i.status === 'To raise').length} of={money(sum('To raise'))} />
        <Kpi label="Raised, not exported" icon="table" value={all.filter((i) => i.status === 'Raised').length} of={money(sum('Raised'))} />
        <Kpi label="With finance, unpaid" icon="clock" value={all.filter((i) => i.status === 'Exported to finance').length} of={money(sum('Exported to finance'))} />
        <Kpi label="Paid" icon="grid" value={all.filter((i) => i.status === 'Paid').length} of={money(sum('Paid'))} />
      </div>
      {toCheck && tab !== 'extensions' ? (
        <div className="notice" style={{ marginTop: 16, display: 'flex', gap: 12, alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
          <span><b>{toCheck} certificate extension{toCheck === 1 ? '' : 's'} to check.</b> {manage ? 'Raise an invoice for each one, or record that there is no charge.' : 'Finance still has to invoice them or record that there is no charge.'}</span>
          <button className="btn sm" onClick={() => setTab('extensions')}>Show extensions</button>
        </div>
      ) : null}
      {toApprove.length ? (
        <div className="notice" style={{ marginTop: 16, display: 'flex', gap: 12, alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
          <span><b>{toApprove.length} draft invoice{toApprove.length === 1 ? '' : 's'} to approve.</b> Approving raises the invoice and gives it its number.</span>
          <button className="btn sm" onClick={() => setTab('Draft')}>Show drafts</button>
        </div>
      ) : null}
      {manage && missing.length ? (
        <div className="notice" style={{ marginTop: 12 }}>
          <b>Check before the export to finance:</b> {missing.map((i) => `${i.no} (${gaps(i).join(', ')})`).join('; ')}. Add them under the ship&apos;s billing details or the company&apos;s invoice details.
        </div>
      ) : null}
      <div className="toolbar" style={{ marginTop: 16 }}>
        <div className="seg" role="tablist" aria-label="Invoice status">
          {[...STAGES, 'all' as const].map((s) => <button key={s} role="tab" aria-selected={tab === s} className={tab === s ? 'on' : ''} onClick={() => setTab(s)}>{s === 'all' ? 'All' : s === 'Draft' ? `Draft${drafts.length ? ` (${drafts.length})` : ''}` : s}</button>)}
          <button role="tab" aria-selected={tab === 'credits'} className={tab === 'credits' ? 'on' : ''} onClick={() => setTab('credits')}>Credit notes{credits.length ? ` (${credits.length})` : ''}</button>
          <button role="tab" aria-selected={tab === 'extensions'} className={tab === 'extensions' ? 'on' : ''} onClick={() => setTab('extensions')}>Extensions{toCheck ? ` (${toCheck} to check)` : ''}</button>
        </div>
      </div>
      <div style={{ display: 'grid', gap: 16 }}>
        {tab === 'extensions' ? <ExtensionBilling scheme={scheme} list={exts} manage={manage} /> : tab === 'credits' ? <div className="tablewrap">
          <table>
            <thead><tr><th>Credit note</th><th>Company</th><th>Reason</th><th>Date</th><th style={{ textAlign: 'right' }}>Total</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {credits.map((c) => (
                <tr key={c.id}>
                  <td className="mono small">{c.no}<div className="muted">corrects {c.invoiceNo}</div></td>
                  <td>{c.company}{vesselName(c as unknown as Invoice) ? <div className="small muted">{vesselName(c as unknown as Invoice)}</div> : null}</td>
                  <td className="small">{c.reason}<div className="muted">by {c.by}</div></td>
                  <td className="num small nowrap">{fmtDate(c.date)}</td>
                  <td className="num nowrap" style={{ textAlign: 'right' }}>{money(c.net + c.vat)}</td>
                  <td><span className={`pill status ${c.status === 'Raised' ? 'brand' : 'neutral'}`}>{c.status}</span>{c.sentOn ? <div className="small muted">sent {fmtDate(c.sentOn)}</div> : null}</td>
                  <td className="nowrap">
                    <button className="btn sm" onClick={() => show({ kind: 'credit', no: c.no, date: c.date, company: c.company, lines: [{ id: 'c', text: `Credit on invoice ${c.invoiceNo}`, amount: c.net }], net: c.net, vat: c.vat, rate: c.net ? c.vat / c.net : 0, ref: c.invoiceNo, reason: c.reason }, partyOf(c))}>Preview</button>{' '}
                    {rights.send && !c.sentOn ? <button className="btn sm" onClick={() => { save((o) => ({ ...o, creditNotes: o.creditNotes.map((x) => (x.id === c.id ? { ...x, sentOn: TODAY } : x)) })); toast(`Credit note ${c.no} recorded as sent. Save it as PDF from the preview and attach it.`); }}>Send to client</button> : null}
                  </td>
                </tr>
              ))}
              {!credits.length ? <tr><td colSpan={7} className="empty">No credit notes. Make one from a raised invoice (Open, then Credit note).</td></tr> : null}
            </tbody>
          </table>
        </div> : <div className="tablewrap">
          <table>
            <thead><tr><th>Invoice</th><th>Company</th><th>Item</th><th>Date</th><th style={{ textAlign: 'right' }}>Total</th><th>Status</th>{reminders ? <th>Reminder</th> : null}<th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {shown.map((i) => (
                <tr key={i.id}>
                  <td className="mono small">{i.no}{ops.invoiceExtras[i.id]?.po ? <div className="muted">PO {ops.invoiceExtras[i.id]!.po}</div> : null}</td>
                  <td><div>{billTo(partyOf(i), i.company).name}</div>{billTo(partyOf(i), i.company).name !== i.company ? <div className="small muted">for {i.company}</div> : null}{vesselName(i) ? <div className="small muted">{vesselName(i)}</div> : null}{extendedTo(i) ? <span className="tag">Certificate extended to {fmtDate(extendedTo(i))}</span> : null}</td>
                  <td className="small">{i.what}{invoiceTotals(i, ops).lines.length > 1 ? <div className="muted">+ {invoiceTotals(i, ops).lines.slice(1).map((l) => l.text).join(', ')}</div> : null}{i.rule ? <div className="muted">tariff rule: {i.rule}</div> : null}</td>
                  <td className="num small nowrap">{fmtDate(i.date)}</td>
                  <td className="num nowrap" style={{ textAlign: 'right' }}>{money(invoiceTotals(i, ops).total)}{invoiceTotals(i, ops).vat ? <div className="small muted">incl. VAT {money(invoiceTotals(i, ops).vat)}</div> : null}</td>
                  <td><span className={`pill status ${TONE[stageOf(i, ops)]}`}>{stageOf(i, ops)}</span>{ops.invoiceExtras[i.id]?.sentOn ? <div className="small muted">sent {fmtDate(ops.invoiceExtras[i.id]!.sentOn!)}</div> : ops.invoiceExtras[i.id]?.draftSentOn && stageOf(i, ops) === 'Draft' ? <div className="small muted">draft sent {fmtDate(ops.invoiceExtras[i.id]!.draftSentOn!)}</div> : null}</td>
                  {reminders ? <td className="nowrap">
                    {i.status === 'Raised' ? <>
                      <button className="btn sm" aria-label={`Email a payment reminder for ${i.no} to ${i.company}`} disabled={busy} onClick={() => remind(i)}>Email reminder to client</button>
                      {(i.remindedOn ?? ops.invoiceReminders[i.id]) ? <div className="small muted">Last sent {fmtDate((i.remindedOn ?? ops.invoiceReminders[i.id])!)}</div> : null}
                    </> : <span className="muted">–</span>}
                  </td> : null}
                  <td style={{ whiteSpace: 'nowrap' }}>
                    <button className="btn sm" aria-label={`Preview invoice for ${i.company}`} onClick={() => show(sheetOf(i), partyOf(i))}>Preview</button>{' '}
                    <button className="btn sm primary" aria-label={`Open invoice for ${i.company}`} onClick={() => setDetails(i.id)}>Open</button>{' '}
                    {manage && i.status === 'Exported to finance' ? <button className="btn sm" disabled={busy} title={`When all invoices for this ${S.audit.toLowerCase()} are paid, ${scheme === 'sea' ? 'the certificate is created' : 'the certificate can be created once its level is chosen'}.`} onClick={() => { if (remote) void pay(i); else { set([i.id], 'Paid'); toast(`Marked paid. ${scheme === 'sea' ? 'The certificate is created when all invoices are paid.' : 'The certificate still needs its level.'}`); } }}>Mark paid</button> : null}
                  </td>
                </tr>
              ))}
              {!shown.length ? <tr><td colSpan={8} className="empty">{tab === 'all' ? `No invoices yet. They can be raised after an ${S.audit.toLowerCase()} is approved.` : 'No invoices in this view.'}</td></tr> : null}
            </tbody>
          </table>
        </div>}
        <TariffsCard key={scheme} scheme={scheme} />
      </div>
      {preview && previewParty ? <InvoicePreview sheet={preview} scheme={scheme} party={previewParty} onClose={() => setPreview(null)} /> : null}
      {details && all.find((i) => i.id === details) ? (() => { const i = all.find((x) => x.id === details)!; return (
        <InvoiceDetails scheme={scheme} invoice={i} party={partyOf(i)} busy={busy} onClose={() => setDetails(null)}
          onPreview={() => show(sheetOf(i), partyOf(i))} onApprove={() => void approve(i)} />
      ); })() : null}
    </>
  );
}
