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
import { invoices, money, type Invoice } from '@/lib/operations';
import { useOps, type InvoiceStatus } from '@/lib/ops-store';
import { useWorkspace } from '@/lib/platform';
import { extensions } from '@/lib/extensions';
import { ExtensionBilling } from './Extensions';
import { InvoicePreview } from './InvoiceDoc';
import { TariffsCard } from './TariffsCard';

const STATUSES: InvoiceStatus[] = ['To raise', 'Raised', 'Exported to finance', 'Paid'];
const TONE: Record<InvoiceStatus, string> = { 'To raise': 'warn', Raised: 'brand', 'Exported to finance': 'neutral', Paid: 'good' };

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
  const [preview, setPreview] = useState<Invoice | null>(null);
  const [busy, setBusy] = useState(false);
  const { ops, save } = useOps();
  const manage = can(user, 'invoices.manage');
  const all = useMemo(() => invoices(S, sd, ops), [S, sd, ops]);
  /* The to-do list opens this page on the raised invoices. */
  const wanted = useSearchParams().get('tab');
  const asked: InvoiceStatus = STATUSES.find((s) => s === wanted) ?? 'To raise';
  const [tab, setTab] = useState<InvoiceStatus | 'all' | 'extensions'>(asked);
  const [seen, setSeen] = useState(asked);
  if (seen !== asked) { setSeen(asked); setTab(asked); }
  const exts = useMemo(() => extensions(S, sd, ops), [S, sd, ops]);
  const toCheck = exts.filter((e) => e.status === 'To check').length;
  /** The extended expiry date of the ship's certificate, so nobody invoices it without knowing. */
  const extendedTo = (i: Invoice) => (i.vesselId ? exts.find((e) => e.cert.vesselId === i.vesselId && !e.cert.revoked)?.cert.extendedTo : undefined);
  const shown = all.filter((i) => tab === 'all' || i.status === tab);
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
  const sum = (st: InvoiceStatus) => all.filter((i) => i.status === st).reduce((a, i) => a + i.net + i.vat, 0);
  const vesselName = (i: Invoice) => S.vessels.find((v) => v.id === i.vesselId)?.name;
  const set = (ids: string[], status: InvoiceStatus) => save((o) => ({ ...o, invoices: { ...o.invoices, ...Object.fromEntries(ids.map((id) => [id, status])) } }));

  const exportBatch = async () => {
    let batch = all.filter((i) => i.status === 'Raised');
    if (remote) {
      try { batch = await exportInvoices(scheme); } catch (e) { toast(e instanceof ApiError ? e.message : 'The invoices were not exported. Check the connection and try again.', 'error'); return; }
    }
    const csv = [`Invoice,Company,${S.unit},Item,Date,Net,VAT,Total`, ...batch.map((i) => [i.no, i.company, vesselName(i) ?? '', i.what, i.date, i.net, i.vat, i.net + i.vat].map((x) => `"${String(x).replace(/"/g, '""')}"`).join(','))].join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = `gaf-${scheme}-invoices-batch.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
    if (remote) setInvoices(await loadInvoices(scheme).catch(() => all)); else set(batch.map((i) => i.id), 'Exported to finance');
    toast(`Exported ${batch.length} invoice${batch.length === 1 ? '' : 's'} to finance as a CSV batch.`);
  };

  return (
    <>
      <PageHead icon="coin" title="Invoices" sub={`Raise the invoice after the ${S.audit.toLowerCase()} is approved, export it to finance, and mark it paid when finance confirms. The certificate follows after payment.${scheme === 'sea' && !remote ? ' The application fee invoice is made when an application is accepted.' : ''}${manage ? '' : ' You can read this page but not change it.'}`}
        admin={manage ? <button className="btn primary" disabled={!all.some((i) => i.status === 'Raised')} onClick={() => void exportBatch()}>Export raised invoices to finance</button> : null} />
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
      <div className="toolbar" style={{ marginTop: 16 }}>
        <div className="seg" role="tablist" aria-label="Invoice status">
          {[...STATUSES, 'all' as const].map((s) => <button key={s} role="tab" aria-selected={tab === s} className={tab === s ? 'on' : ''} onClick={() => setTab(s)}>{s === 'all' ? 'All' : s}</button>)}
          <button role="tab" aria-selected={tab === 'extensions'} className={tab === 'extensions' ? 'on' : ''} onClick={() => setTab('extensions')}>Extensions{toCheck ? ` (${toCheck} to check)` : ''}</button>
        </div>
      </div>
      <div style={{ display: 'grid', gap: 16 }}>
        {tab === 'extensions' ? <ExtensionBilling scheme={scheme} list={exts} manage={manage} /> : <div className="tablewrap">
          <table>
            <thead><tr><th>Invoice</th><th>Company</th><th>Item</th><th>Date</th><th style={{ textAlign: 'right' }}>Total</th><th>Status</th>{reminders ? <th>Reminder</th> : null}<th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {shown.map((i) => (
                <tr key={i.id}>
                  <td className="mono small">{i.no}</td>
                  <td><div>{i.company}</div>{vesselName(i) ? <div className="small muted">{vesselName(i)}</div> : null}{extendedTo(i) ? <span className="tag">Certificate extended to {fmtDate(extendedTo(i))}</span> : null}</td>
                  <td className="small">{i.what}</td>
                  <td className="num small nowrap">{fmtDate(i.date)}</td>
                  <td className="num nowrap" style={{ textAlign: 'right' }}>{money(i.net + i.vat)}{i.vat ? <div className="small muted">incl. VAT {money(i.vat)}</div> : null}</td>
                  <td><span className={`pill status ${TONE[i.status]}`}>{i.status}</span></td>
                  {reminders ? <td className="nowrap">
                    {i.status === 'Raised' ? <>
                      <button className="btn sm" aria-label={`Email a payment reminder for ${i.no} to ${i.company}`} disabled={busy} onClick={() => remind(i)}>Email reminder to client</button>
                      {(i.remindedOn ?? ops.invoiceReminders[i.id]) ? <div className="small muted">Last sent {fmtDate((i.remindedOn ?? ops.invoiceReminders[i.id])!)}</div> : null}
                    </> : <span className="muted">–</span>}
                  </td> : null}
                  <td style={{ whiteSpace: 'nowrap' }}>
                    <button className="btn sm" aria-label={`Preview invoice for ${i.company}`} onClick={() => setPreview(i)}>Preview</button>{' '}
                    {manage && i.status === 'To raise' ? <button className="btn sm" disabled={busy} onClick={() => { if (remote && i.raise) void apply(() => raiseInvoice(scheme, i.raise!), `Invoice raised for ${i.company}.`); else { save((o) => ({ ...o, invoices: { ...o.invoices, [i.id]: 'Raised' }, invoiceNets: { ...o.invoiceNets, [i.id]: i.net } })); toast(`Invoice raised for ${i.company}.`); } }}>Raise invoice</button> : null}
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
      {preview ? <InvoicePreview invoice={preview} scheme={scheme} onClose={() => setPreview(null)}
        party={{ company: companyOf(preview), ship: vesselName(preview), emails: emailsOf(preview) }} /> : null}
    </>
  );
}
