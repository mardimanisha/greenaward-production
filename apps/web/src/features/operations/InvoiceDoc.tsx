'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Modal } from '@/components/Modal';
import { fmtDate } from '@/lib/format';
import { money } from '@/lib/operations';
import type { Company } from '@/lib/api-data';
import type { ShipBilling } from '@/lib/ops-store';

export interface InvoiceParty {
  company: Company | undefined; ship?: string; shipRef?: string;
  /** Where this invoice goes: the ship's own invoice addresses, or the company's. */
  emails?: string[];
  /** The ship's billing details: used before the company's invoice details. */
  billing?: ShipBilling;
}

/** What is printed: an invoice (a draft until it is raised) or a credit note. */
export interface InvoiceSheet {
  kind: 'invoice' | 'credit';
  no: string; date: string; company: string;
  lines: { id: string; text: string; amount: number }[];
  net: number; vat: number; rate: number;
  draft?: boolean; po?: string;
  /** Credit note: the invoice it corrects, and why. */
  ref?: string; reason?: string;
}

const dueOn = (date: string) => new Date(Date.parse(`${date}T00:00:00Z`) + 30 * 864e5).toISOString().slice(0, 10);
const linesOf = (text: string) => text.split(/\n/.test(text) ? /\n/ : /,\s*/).map((l) => l.trim()).filter(Boolean);

/** Who the invoice is addressed to: the ship's billing details first, then the company's invoice details, then its address. */
export function billTo(party: InvoiceParty, fallbackName: string) {
  const b = party.billing, c = party.company;
  return {
    name: b?.name || fallbackName,
    address: linesOf(b?.address || c?.invoiceAddress || c?.address || ''),
    vat: b?.vat || c?.vat || '',
    emails: b?.emails?.length ? b.emails : party.emails ?? [],
    from: b?.name || b?.address || b?.vat ? 'ship' as const : 'company' as const,
  };
}

/** The invoice as a page: used for the preview on screen and for the PDF (the browser's "Save as PDF"). */
function InvoicePage({ d, party, scheme }: { d: InvoiceSheet; party: InvoiceParty; scheme: 'sea' | 'inland' }) {
  const to = billTo(party, d.company);
  const credit = d.kind === 'credit';
  return (
    <div className="inv-doc" style={{ position: 'relative' }}>
      {d.draft ? <div aria-hidden style={{ position: 'absolute', inset: '35% 0 auto', textAlign: 'center', fontSize: 72, fontWeight: 800, color: 'rgba(200,0,0,.12)', transform: 'rotate(-18deg)', pointerEvents: 'none' }}>DRAFT</div> : null}
      <header className="inv-head">
        <div><div className="inv-brand">Green Award Foundation</div><div className="small">{scheme === 'sea' ? 'Seagoing' : 'Inland'} scheme</div></div>
        <div className="inv-title">{credit ? 'CREDIT NOTE' : d.draft ? 'DRAFT INVOICE' : 'INVOICE'}<div className="mono small">{d.draft || d.no === '–' ? 'Number given when it is raised' : d.no}</div></div>
      </header>
      <section className="inv-to">
        <div><div className="small muted">Invoice to</div><b>{to.name}</b>{to.address.map((l) => <div key={l}>{l}</div>)}{to.vat ? <div className="small">VAT {to.vat}</div> : null}{to.emails.map((e) => <div className="small" key={e}>{e}</div>)}</div>
        <dl className="inv-dl">
          <div><dt>{credit ? 'Date' : 'Invoice date'}</dt><dd>{fmtDate(d.date)}</dd></div>
          {credit ? <div><dt>Corrects invoice</dt><dd className="mono">{d.ref}</dd></div> : <div><dt>Payment due</dt><dd>{fmtDate(dueOn(d.date))}</dd></div>}
          {d.po ? <div><dt>Purchase order</dt><dd className="mono">{d.po}</dd></div> : null}
          {party.ship ? <div><dt>{scheme === 'sea' ? 'Ship' : 'Vessel'}</dt><dd>{party.ship}{party.shipRef ? ` (${scheme === 'sea' ? 'IMO' : 'ENI'} ${party.shipRef})` : ''}</dd></div> : null}
          {to.name !== d.company ? <div><dt>Certificate holder</dt><dd>{d.company}</dd></div> : null}
        </dl>
      </section>
      <table className="inv-tbl">
        <thead><tr><th>Description</th><th style={{ textAlign: 'right' }}>Amount</th></tr></thead>
        <tbody>
          {credit && d.reason ? <tr><td colSpan={2} className="small">Reason: {d.reason}</td></tr> : null}
          {d.lines.map((l) => <tr key={l.id}><td>{l.text}</td><td style={{ textAlign: 'right' }}>{money(l.amount)}</td></tr>)}
          <tr><td>VAT{d.vat ? ` ${Math.round(d.rate * 100)} %` : ' (not applicable outside the Netherlands)'}</td><td style={{ textAlign: 'right' }}>{money(d.vat)}</td></tr>
        </tbody>
        <tfoot><tr><th>{credit ? 'Total credited' : 'Total to pay'}</th><th style={{ textAlign: 'right' }}>{money(d.net + d.vat)}</th></tr></tfoot>
      </table>
      <p className="small muted">{credit ? 'This amount is credited to your account or refunded.' : d.draft ? 'This is a draft for your approval. Send us your purchase order number if you need one on the invoice.' : 'Please pay within 30 days and quote the invoice number.'}</p>
    </div>
  );
}

/** Preview of one invoice or credit note, with a button that saves it as a PDF through the print dialog. */
export function InvoicePreview({ sheet, party, scheme, onClose, children }: { sheet: InvoiceSheet; party: InvoiceParty; scheme: 'sea' | 'inland'; onClose: () => void; children?: ReactNode }) {
  const [printing, setPrinting] = useState(false);
  useEffect(() => {
    if (!printing) return;
    const done = () => setPrinting(false);
    window.addEventListener('afterprint', done);
    const t = window.setTimeout(() => window.print(), 150);
    return () => { window.removeEventListener('afterprint', done); window.clearTimeout(t); };
  }, [printing]);
  const prevTitle = typeof document !== 'undefined' ? document.title : '';
  const name = `${sheet.kind === 'credit' ? 'Credit note' : sheet.draft ? 'Draft invoice' : 'Invoice'} ${sheet.draft || sheet.no === '–' ? sheet.company : sheet.no}`;
  useEffect(() => {
    if (!printing) return;
    document.title = name; // the suggested file name
    return () => { document.title = prevTitle; };
  }, [printing, name, prevTitle]);
  return (
    <>
      <Modal title={name} onClose={onClose}>
        <InvoicePage d={sheet} party={party} scheme={scheme} />
        {children}
        <div className="chips" style={{ marginTop: 12 }}><button className="btn primary" onClick={() => setPrinting(true)}>Print or save as PDF</button><button className="btn" onClick={onClose}>Close</button></div>
      </Modal>
      {printing ? createPortal(<div id="print-root" className="print-doc"><InvoicePage d={sheet} party={party} scheme={scheme} /></div>, document.body) : null}
    </>
  );
}
