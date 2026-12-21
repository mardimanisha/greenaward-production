'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Modal } from '@/components/Modal';
import { fmtDate } from '@/lib/format';
import { money, type Invoice } from '@/lib/operations';
import type { Company } from '@/lib/api-data';

export interface InvoiceParty { company: Company | undefined; ship?: string; /** Where this invoice goes: the ship's own invoice addresses, or the company's. */ emails?: string[] }

const dueOn = (date: string) => new Date(Date.parse(`${date}T00:00:00Z`) + 30 * 864e5).toISOString().slice(0, 10);

/** The invoice as a page: used for the preview on screen and for the PDF (the browser's "Save as PDF"). */
function InvoicePage({ i, party, scheme }: { i: Invoice; party: InvoiceParty; scheme: 'sea' | 'inland' }) {
  const c = party.company;
  const address = (c?.invoiceAddress || c?.address || '').split(/\n/.test(c?.invoiceAddress || c?.address || '') ? /\n/ : /,\s*/).filter(Boolean);
  return (
    <div className="inv-doc">
      <header className="inv-head">
        <div><div className="inv-brand">Green Award Foundation</div><div className="small">{scheme === 'sea' ? 'Seagoing' : 'Inland'} scheme</div></div>
        <div className="inv-title">INVOICE<div className="mono small">{i.no === '–' ? 'Not numbered yet' : i.no}</div></div>
      </header>
      <section className="inv-to">
        <div><div className="small muted">Invoice to</div><b>{i.company}</b>{address.map((l) => <div key={l}>{l}</div>)}{c?.vat ? <div className="small">VAT {c.vat}</div> : null}{party.emails?.map((e) => <div className="small" key={e}>{e}</div>)}</div>
        <dl className="inv-dl">
          <div><dt>Invoice date</dt><dd>{fmtDate(i.date)}</dd></div>
          <div><dt>Payment due</dt><dd>{fmtDate(dueOn(i.date))}</dd></div>
          {party.ship ? <div><dt>{scheme === 'sea' ? 'Ship' : 'Vessel'}</dt><dd>{party.ship}</dd></div> : null}
        </dl>
      </section>
      <table className="inv-tbl">
        <thead><tr><th>Description</th><th style={{ textAlign: 'right' }}>Amount</th></tr></thead>
        <tbody>
          <tr><td>{i.what}</td><td style={{ textAlign: 'right' }}>{money(i.net)}</td></tr>
          <tr><td>VAT{i.vat ? ' 21 %' : ' (not applicable outside the Netherlands)'}</td><td style={{ textAlign: 'right' }}>{money(i.vat)}</td></tr>
        </tbody>
        <tfoot><tr><th>Total to pay</th><th style={{ textAlign: 'right' }}>{money(i.net + i.vat)}</th></tr></tfoot>
      </table>
      <p className="small muted">Please pay within 30 days and quote the invoice number.</p>
    </div>
  );
}

/** Preview of one invoice, with a button that saves it as a PDF through the print dialog. */
export function InvoicePreview({ invoice, party, scheme, onClose }: { invoice: Invoice; party: InvoiceParty; scheme: 'sea' | 'inland'; onClose: () => void }) {
  const [printing, setPrinting] = useState(false);
  useEffect(() => {
    if (!printing) return;
    const done = () => setPrinting(false);
    window.addEventListener('afterprint', done);
    const t = window.setTimeout(() => window.print(), 150);
    return () => { window.removeEventListener('afterprint', done); window.clearTimeout(t); };
  }, [printing]);
  const prevTitle = typeof document !== 'undefined' ? document.title : '';
  useEffect(() => {
    if (!printing) return;
    document.title = `Invoice ${invoice.no === '–' ? invoice.id : invoice.no}`; // the suggested file name
    return () => { document.title = prevTitle; };
  }, [printing, invoice, prevTitle]);
  return (
    <>
      <Modal title={`Invoice preview · ${invoice.no === '–' ? invoice.company : invoice.no}`} onClose={onClose}>
        <InvoicePage i={invoice} party={party} scheme={scheme} />
        <div className="chips" style={{ marginTop: 12 }}><button className="btn primary" onClick={() => setPrinting(true)} >Print or save as PDF</button><button className="btn" onClick={onClose}>Close</button></div>
      </Modal>
      {printing ? createPortal(<div id="print-root" className="print-doc"><InvoicePage i={invoice} party={party} scheme={scheme} /></div>, document.body) : null}
    </>
  );
}
