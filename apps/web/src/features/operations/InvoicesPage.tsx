'use client';

import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ApiError } from '@gaf/auth';
import type { SchemeKey } from '@gaf/checklist-schema';
import Link from 'next/link';
import { useSort } from '@/components/useSort';
import { BulkBar } from '@/components/BulkBar';
import { FilterSelect } from '@/components/FilterSelect';
import { Icon } from '@/components/Icon';
import { PageHead } from '@/components/PageHead';
import { RowMenu } from '@/components/RowMenu';
import { can } from '@/lib/access';
import { routes } from '@/lib/routes';
import { loadCertificates, loadInvoices, payInvoice, raiseInvoice, remindInvoice } from '@/lib/api-data';
import { fmtDate, TODAY } from '@/lib/format';
import { invoiceTotals, invoices, money, type Invoice } from '@/lib/operations';
import { useOps, type InvoiceStatus } from '@/lib/ops-store';
import { useWorkspace } from '@/lib/platform';
import { extensions, type Extension } from '@/lib/extensions';
import { ExtensionBilling, ExtensionDialog, type ExtensionAct } from './Extensions';
import { billTo, InvoicePreview, type InvoiceParty, type InvoiceSheet } from './InvoiceDoc';
import { draftOf, InvoiceDetails, invoiceRights, stageOf, type Stage } from './InvoiceDetails';
import { useInvoiceSheets } from './useInvoiceSheets';

const STAGES: Stage[] = ['To raise', 'Draft', 'Raised', 'Paid'];
const TONE: Record<Stage, string> = { 'To raise': 'warn', Draft: 'warn', Raised: 'brand', Paid: 'good' };

/** A row of the list. An extension Finance still has to look at has no invoice yet, so it brings its extension along. */
type Row = Invoice & { ext?: Extension };

/**
 * Invoices raised against certification events and marked paid once the payment is in. The amounts come from the
 * tariffs (Settings → Tariffs). A row opens the invoice; everything about it is there, the list shows the essentials.
 */
export function InvoicesPage({ scheme }: { scheme: SchemeKey }) {
  const { S, sd, user, toast, remote, setInvoices, setCertificates } = useWorkspace(scheme);
  const { certOf, emailsOf, partyOf, sheetOf } = useInvoiceSheets(scheme);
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
  const show = (sheet: InvoiceSheet, party: InvoiceParty) => { setPreview(sheet); setPreviewParty(party); };
  /* All invoices, unless a link asks for one stage (the to-do list, the dashboard) or for the invoices to raise. */
  const wanted = useSearchParams().get('tab');
  const selectAsked = useSearchParams().get('select') === 'to-raise';
  const asked: Stage | 'all' = STAGES.find((s) => s === wanted) ?? (selectAsked ? 'To raise' : 'all');
  const [tab, setTab] = useState<Stage | 'all' | 'ext-raise' | 'extensions' | 'credits'>(asked);
  const [seen, setSeen] = useState(asked);
  if (seen !== asked) { setSeen(asked); setTab(asked); }
  const exts = useMemo(() => extensions(S, sd, ops), [S, sd, ops]);
  const [act, setAct] = useState<ExtensionAct | null>(null);
  /* Extensions that still need an invoice stand in the same list, at the stage To raise. */
  const extRows: Row[] = exts.filter((e) => e.status === 'To check').map((e) => ({ id: `ext-${e.id}`, no: '–', company: e.cert.company, vesselId: e.cert.vesselId, what: `${e.cert.no} · extension to ${fmtDate(e.to)}`, date: e.recordedOn, net: 0, vat: 0, status: 'To raise', ext: e }));
  const everything: Row[] = [...all, ...extRows].sort((a, b) => b.date.localeCompare(a.date));
  const shown = tab === 'ext-raise' ? extRows : everything.filter((i) => tab === 'all' || stageOf(i, ops) === tab);
  const sort = useSort<Row>();
  const creditSort = useSort<(typeof credits)[number]>();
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
  const inStage = (st: Stage) => everything.filter((i) => stageOf(i, ops) === st);
  const sumOf = (list: Invoice[]) => list.reduce((a, i) => a + invoiceTotals(i, ops).total, 0);
  /* Several invoices to raise at once (UX spec H1): the same draft as "Make draft" in the invoice, for each selected row. */
  const [picked, setPicked] = useState<string[]>([]);
  const canPick = rights.prepare && tab === 'To raise';
  const pickable = canPick ? shown.filter((i) => !i.ext && stageOf(i, ops) === 'To raise') : [];
  const chosen = pickable.filter((i) => picked.includes(i.id));
  /* ?select=to-raise (from the finance dashboard) starts with every invoice to raise selected. */
  const selectedOnce = useRef(false);
  const pickIds = pickable.map((i) => i.id).join(',');
  useEffect(() => {
    if (!selectAsked || selectedOnce.current || !pickIds) return;
    selectedOnce.current = true;
    setPicked(pickIds.split(','));
  }, [selectAsked, pickIds]);
  const togglePick = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const makeDrafts = () => {
    if (!rights.prepare || !chosen.length) return;
    for (const i of chosen) {
      const d = draftOf(i, ops, user.name, ops.invoiceExtras[i.id]?.po);
      save((o) => ({ ...o, invoiceExtras: { ...o.invoiceExtras, [i.id]: { ...o.invoiceExtras[i.id], ...d } } }));
    }
    const n = chosen.length;
    setPicked([]);
    toast(`${n} draft${n === 1 ? '' : 's'} made. ${rights.approve ? `Someone else in Finance approves ${n === 1 ? 'it' : 'them'}.` : `Finance is notified to approve ${n === 1 ? 'it' : 'them'}.`}`);
  };
  const [gapList, setGapList] = useState(false);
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
  /** What an invoice needs before it can go out: an address, an email address and a VAT number. */
  const gaps = (i: { company: string; companyId?: string; vesselId?: string }) => {
    const to = billTo(partyOf(i), i.company);
    return [!to.address.length ? 'no invoice address' : '', !to.emails.length ? 'no invoice email' : '', !to.vat ? 'no VAT number' : ''].filter(Boolean);
  };
  const missing = all.filter((i) => i.status === 'Raised' && gaps(i).length);
  const vesselName = (i: Invoice) => S.vessels.find((v) => v.id === i.vesselId)?.name;
  const set = (ids: string[], status: InvoiceStatus) => save((o) => ({ ...o, invoices: { ...o.invoices, ...Object.fromEntries(ids.map((id) => [id, status])) } }));

  const markPaid = (i: Invoice) => {
    if (remote) { void pay(i); return; }
    set([i.id], 'Paid');
    toast(`Marked paid. ${scheme === 'sea' ? 'The certificate is created when all invoices are paid.' : 'The certificate still needs its level.'}`);
  };

  /** A row opens its invoice; an extension without one opens the question Finance has to answer. */
  const openRow = (i: Row) => { if (!i.ext) setDetails(i.id); else if (manage) setAct({ e: i.ext, mode: 'invoice' }); };

  return (
    <>
      <PageHead icon="coin" title="Invoices" sub={<>Raise the invoice after the {S.audit.toLowerCase()} is approved, send it, and mark it paid. The certificate follows after payment. The amounts come from <Link href={routes.tariffs(scheme)}>Settings → Tariffs</Link>.{manage ? '' : ' You can read this page but not change it.'}</>} />
      {extRows.length && tab !== 'ext-raise' ? (
        <div className="notice inv-line" role="status">
          <Icon n="alert" s={16} /><span><b>{extRows.length} certificate extension{extRows.length === 1 ? '' : 's'} to raise.</b> {manage ? 'Invoice each one or record no charge.' : 'Finance still has to invoice them.'}</span>
          <button className="lt-clear" onClick={() => setTab('ext-raise')}>Show extensions</button>
        </div>
      ) : null}
      {manage && missing.length ? (
        <div className="notice inv-line warn" role="status">
          <Icon n="alert" s={16} /><span><b>{missing.length} raised invoice{missing.length === 1 ? '' : 's'} miss{missing.length === 1 ? 'es' : ''} billing details.</b></span>
          <button className="lt-clear" aria-expanded={gapList} aria-controls="inv-gaps" onClick={() => setGapList((v) => !v)}>{gapList ? 'Hide list' : 'Show list'}</button>
        </div>
      ) : null}
      {manage && missing.length && gapList ? (
        <div className="card inv-gaps" id="inv-gaps">
          <ul>{missing.map((i) => <li key={i.id}><button className="lt-clear mono" onClick={() => setDetails(i.id)}>{i.no}</button> <span className="small">{billTo(partyOf(i), i.company).name}{vesselName(i) ? ` · ${vesselName(i)}` : ''}</span> <span className="small muted">{gaps(i).join(', ')}</span></li>)}</ul>
        </div>
      ) : null}
      <div className="inv-stages" role="tablist" aria-label="Invoice stage">
        {STAGES.map((s) => {
          const list = inStage(s);
          return (
            <button key={s} role="tab" aria-selected={tab === s} className={`inv-stage${tab === s ? ' on' : ''}`} onClick={() => setTab(tab === s ? 'all' : s)}>
              <span className="small">{s}</span>
              <span><b>{money(sumOf(list))}</b> <span className="small muted">· {list.length}</span></span>
            </button>
          );
        })}
      </div>
      <div className="inv-views">
        <FilterSelect label="View" value={tab} onChange={(v) => setTab(v as typeof tab)} options={[
          { value: 'all', label: 'All invoices', count: everything.length },
          { value: 'ext-raise', label: 'Extensions to raise', count: extRows.length },
          { value: 'extensions', label: 'All extensions', count: exts.length },
          ...STAGES.map((s) => ({ value: s, label: s, count: inStage(s).length })),
          { value: 'credits', label: 'Credit notes', count: credits.length },
        ]} />
      </div>
      <div style={{ display: 'grid', gap: 16 }}>
        {tab === 'extensions' ? <ExtensionBilling scheme={scheme} list={exts} onAct={manage ? setAct : undefined} /> : tab === 'credits' ? <div className="tablewrap">
          <table>
            <thead><tr>{creditSort.th('Credit note', (c) => c.no)}{creditSort.th('Company', (c) => c.company)}{creditSort.th('Reason', (c) => c.reason)}{creditSort.th('Date', (c) => c.date)}{creditSort.th('Total', (c) => c.net + c.vat, { style: { textAlign: 'right' } })}{creditSort.th('Sent', (c) => c.sentOn)}<th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {creditSort.rows(credits).map((c) => (
                <tr key={c.id}>
                  <td className="mono small">{c.no}<div className="muted">corrects {c.invoiceNo}</div></td>
                  <td>{c.company}{vesselName(c as unknown as Invoice) ? <div className="small muted">{vesselName(c as unknown as Invoice)}</div> : null}</td>
                  <td className="small">{c.reason}</td>
                  <td className="num small nowrap">{fmtDate(c.date)}</td>
                  <td className="num nowrap" style={{ textAlign: 'right' }}>{money(c.net + c.vat)}</td>
                  <td className="small nowrap">{c.sentOn ? fmtDate(c.sentOn) : <span className="muted">Not sent</span>}</td>
                  <td className="nowrap">
                    <button className="btn sm" onClick={() => show({ kind: 'credit', no: c.no, date: c.date, company: c.company, lines: [{ id: 'c', text: `Credit on invoice ${c.invoiceNo}`, amount: c.net }], net: c.net, vat: c.vat, rate: c.net ? c.vat / c.net : 0, ref: c.invoiceNo, refDate: all.find((i) => i.id === c.invoiceId)?.date, reason: c.reason, cert: certOf(c) }, partyOf(c))}>Preview</button>{' '}
                    {rights.send && !c.sentOn ? <button className="btn sm" onClick={() => { save((o) => ({ ...o, creditNotes: o.creditNotes.map((x) => (x.id === c.id ? { ...x, sentOn: TODAY } : x)) })); toast(`Credit note ${c.no} recorded as sent. Save it as PDF from the preview and attach it.`); }}>Send to client</button> : null}
                  </td>
                </tr>
              ))}
              {!credits.length ? <tr><td colSpan={7} className="empty">No credit notes.</td></tr> : null}
            </tbody>
          </table>
        </div> : <div className="tablewrap">
          <BulkBar count={chosen.length} total={money(sumOf(chosen))} onClear={() => setPicked([])}>
            <button className="btn sm primary" onClick={makeDrafts}>Create {chosen.length} draft invoice{chosen.length === 1 ? '' : 's'}</button>
          </BulkBar>
          <table>
            <thead><tr>{canPick ? <th className="inv-pick"><input type="checkbox" aria-label="Select all invoices to raise" disabled={!pickable.length} checked={!!pickable.length && chosen.length === pickable.length} onChange={(e) => setPicked(e.target.checked ? pickable.map((i) => i.id) : [])} /></th> : null}{sort.th('Invoice', (i) => i.no)}{sort.th('Company', (i) => billTo(partyOf(i), i.company).name)}{sort.th('Item', (i) => i.what)}{sort.th('Date', (i) => i.date)}{sort.th('Total', (i) => invoiceTotals(i, ops).total, { style: { textAlign: 'right' } })}{sort.th('Status', (i) => STAGES.indexOf(stageOf(i, ops)), { steps: STAGES })}<th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {sort.rows(shown).map((i) => (
                <tr key={i.id} className={`ux-click${picked.includes(i.id) && canPick ? ' picked' : ''}`} onClick={() => openRow(i)}>
                  {canPick ? <td className="inv-pick" onClick={(e) => e.stopPropagation()}>{!i.ext && stageOf(i, ops) === 'To raise' ? <input type="checkbox" aria-label={`Select the invoice for ${i.company}${vesselName(i) ? `, ${vesselName(i)}` : ''}`} checked={picked.includes(i.id)} onChange={() => togglePick(i.id)} /> : null}</td> : null}
                  <td className="mono small nowrap">{i.no}</td>
                  <td><button type="button" className="ux-rowlink" aria-label={`Open invoice for ${i.company}${vesselName(i) ? `, ${vesselName(i)}` : ''}`} onClick={(e) => { e.stopPropagation(); openRow(i); }}>{billTo(partyOf(i), i.company).name}</button>{vesselName(i) ? <div className="small muted">{vesselName(i)}</div> : null}</td>
                  <td className="small">{i.ext ? <><span className="tag">Extension</span> </> : null}{i.what}</td>
                  <td className="num small nowrap">{fmtDate(i.date)}</td>
                  <td className="num nowrap" style={{ textAlign: 'right' }}>{i.ext ? <span className="muted small">Not set</span> : money(invoiceTotals(i, ops).total)}</td>
                  <td><span className={`pill status ${TONE[stageOf(i, ops)]}`}>{stageOf(i, ops)}</span></td>
                  <td className="actions" onClick={(e) => e.stopPropagation()}>
                    {i.ext ? (manage ? <div className="inv-act">
                      <button className="btn sm" aria-label={`Raise invoice for the extension of ${i.ext.cert.no}`} onClick={() => setAct({ e: i.ext!, mode: 'invoice' })}>Raise invoice</button>
                      <RowMenu label={`More actions for the extension of ${i.ext.cert.no}`} items={[{ label: 'No charge', onSelect: () => setAct({ e: i.ext!, mode: 'none' }) }]} />
                    </div> : null) : <div className="inv-act">
                      {manage && i.status === 'Raised' ? <button className="btn sm" disabled={busy} aria-label={`Mark ${i.no} paid`} onClick={() => markPaid(i)}>Mark paid</button> : null}
                      <RowMenu label={`More actions for the invoice for ${i.company}`} items={[
                        { label: 'Preview', onSelect: () => show(sheetOf(i), partyOf(i)) },
                        manage && i.status === 'Raised' && { label: 'Email reminder', disabled: busy, onSelect: () => remind(i) },
                      ]} />
                    </div>}
                  </td>
                </tr>
              ))}
              {!shown.length ? <tr><td colSpan={9} className="empty">{tab === 'all' ? `No invoices yet. They can be raised after an ${S.audit.toLowerCase()} is approved.` : 'No invoices in this view.'}</td></tr> : null}
            </tbody>
          </table>
        </div>}
      </div>
      {act ? <ExtensionDialog scheme={scheme} act={act} onClose={() => setAct(null)} /> : null}
      {preview && previewParty ? <InvoicePreview sheet={preview} scheme={scheme} party={previewParty} onClose={() => setPreview(null)} /> : null}
      {details && all.find((i) => i.id === details) ? (() => { const i = all.find((x) => x.id === details)!; return (
        <InvoiceDetails scheme={scheme} invoice={i} party={partyOf(i)} busy={busy} onClose={() => setDetails(null)}
          onPreview={() => show(sheetOf(i), partyOf(i))} onApprove={() => void approve(i)} />
      ); })() : null}
    </>
  );
}
