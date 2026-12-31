/** @jsxImportSource react */
// Goes to the client: stays in English whatever language the console has.
'use client';

import { Fragment, useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Modal } from '@/components/Modal';
import type { Company } from '@/lib/api-data';
import type { ShipBilling } from '@/lib/ops-store';

export interface InvoiceParty {
  company: Company | undefined; ship?: string; shipType?: string;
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
  /** Credit note: the invoice it corrects, its date, and why. */
  ref?: string; refDate?: string; reason?: string;
  /** The certificate the fee is for. */
  cert?: { no: string; issued: string };
}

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

/** What Green Award prints at the top of its invoices. Seagoing and Inland have their own mailbox and bank account. */
const LETTERHEAD = {
  sea: { email: 'secretariat@greenaward.org', phone: '+31102170200', bank: 'ABN AMRO 48.15.42.388', iban: 'NL93ABNA0481542388' },
  inland: { email: 'inlandshipping@greenaward.org', phone: '+31-10-2170200', bank: 'ABN AMRO 56.79.91.121', iban: 'NL55 ABNA 0567 9911 21' },
};
const BENEFITS = 'https://www.greenaward.org/sea-shipping/incentive-providers/list-of-incentive-providers/';
const SLOGAN = {
  sea: ['The Green Award', 'bestows international', 'recognition upon seagoing', 'vessels which are', 'more than welcome', 'in any seaport'],
  inland: ['The Green Award', 'Bestows international', 'recognition upon safe and clean', 'ships, which are', 'more than welcome', 'in any port worldwide'],
};
/** The words on the invoice. Inland customers in the Netherlands get it in Dutch, all others in English. */
const WORDS = {
  en: { invoice: 'Invoice', credit: 'Credit Note', draft: 'Draft invoice', number: 'Invoice number', creditNumber: 'Credit note number', date: 'Invoice date', vatNo: 'Your VAT number', ref: 'Your reference', po: 'Purchase order', cert: 'Certificate nr.', what: 'Description', vat: 'VAT', total: 'Total', kvk: 'Chamber of Commerce', vatNr: 'VAT-nr.', bank: 'Bank account' },
  nl: { invoice: 'Factuur', credit: 'Creditnota', draft: 'Conceptfactuur', number: 'Factuurnummer', creditNumber: 'Creditnotanummer', date: 'Factuurdatum', vatNo: 'Uw BTW-nummer', ref: 'Uw referentie', po: 'Uw ordernummer', cert: 'Certificaat nr.', what: 'Omschrijving', vat: 'BTW', total: 'Totaal', kvk: 'Kamer van Koophandel', vatNr: 'BTW-nummer', bank: 'Bankrekening' },
};
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const dmy = (iso: string, by: '/' | '-') => iso.slice(0, 10).split('-').reverse().join(by);
const longDate = (iso: string) => `${iso.slice(8, 10)} ${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;

/** A line as it reads on the invoice: without our own reference in front, and with the certification fee named by kind of vessel. */
function lineText(text: string, scheme: 'sea' | 'inland', shipType?: string) {
  const t = text.replace(/^[A-Z][A-Z0-9/-]*\d[A-Z0-9/-]* · /, '');
  if (scheme === 'inland' && /^inspection fee/i.test(t)) return `Certification fee - ${shipType === 'push' ? 'push barge' : shipType === 'cruise' ? 'river cruise ship' : 'inland barge'}`;
  return t.charAt(0).toUpperCase() + t.slice(1);
}
/** The certificate year an annual fee is for: from the last anniversary of the certificate to the next. */
function feeYear(date: string, issued: string) {
  const day = issued.slice(4, 10);
  const from = Number(date.slice(0, 4)) - (date.slice(4, 10) < day ? 1 : 0);
  return `${longDate(`${from}${day}`)} to ${longDate(`${from + 1}${day}`)}`;
}

/** The invoice as a page, laid out like the invoices Green Award sends in 2026: used for the preview on screen and for the PDF (the browser's "Save as PDF"). */
function InvoicePage({ d, party, scheme }: { d: InvoiceSheet; party: InvoiceParty; scheme: 'sea' | 'inland' }) {
  const to = billTo(party, d.company);
  const credit = d.kind === 'credit', sea = scheme === 'sea';
  const lang = !sea && (d.vat !== 0 || /^NL/i.test(to.vat)) ? 'nl' : 'en';
  const w = WORDS[lang], head = LETTERHEAD[scheme];
  const amount = (n: number) => (n + 0).toLocaleString(sea ? 'en-GB' : 'nl-NL', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const day = (iso: string) => dmy(iso, sea ? '/' : '-');
  const title = credit ? w.credit : d.draft ? w.draft : w.invoice;
  /* A handling fee added as a line has its own place under the subtotal on Seagoing invoices. */
  const isHandling = (l: InvoiceSheet['lines'][number]) => sea && /^handling fee/i.test(l.text);
  const handling = d.lines.filter(isHandling).reduce((a, l) => a + l.amount, 0);
  const lines = d.lines.filter((l) => !isHandling(l));
  const meta: [string, ReactNode][] = [
    [credit ? w.creditNumber : w.number, d.draft || d.no === '–' ? '–' : d.no],
    [w.date, day(d.date)],
    ...(!sea && to.vat ? [[w.vatNo, to.vat] as [string, ReactNode]] : []),
    ...(d.po ? [[w.po, d.po] as [string, ReactNode]] : []),
  ];
  const cert = d.cert ? `${w.cert} ${d.cert.no} ${sea ? '- issue date' : 'd.d.'} ${dmy(d.cert.issued, '/')}` : '';
  if (party.ship || cert) meta.push([w.ref, <>{party.ship ? <b>{party.ship.toUpperCase()}</b> : cert}{party.ship && cert ? <div>{cert}</div> : null}</>]);
  return (
    <div className="inv-doc" lang={lang}>
      {d.draft ? <div className="inv-draft" aria-hidden>{lang === 'nl' ? 'CONCEPT' : 'DRAFT'}</div> : null}
      <header className="inv-letter">
        <div>Green Award, Westerkade 7B, 3016 CL Rotterdam, The Netherlands</div>
        <div>T {head.phone}, E {head.email}, I www.greenaward.org</div>
        <div>{w.kvk}: S 41134158, {sea ? 'Vat-Number' : w.vatNr}: NL 8031.06.646.B.01</div>
        <div>{w.bank}: {head.bank}, SWIFT-code: ABNANL2A, IBAN: {head.iban}</div>
      </header>
      <h3 className="inv-title">{sea ? title.toUpperCase() : title}</h3>
      <address className="inv-to"><b>{to.name}</b>{to.address.map((l) => <div key={l}>{l}</div>)}</address>
      <div className="inv-cols">
        <div>
          <dl className="inv-dl">{meta.map(([k, v]) => <Fragment key={k}><dt>{k}</dt><dd>{v}</dd></Fragment>)}</dl>
          <table className="inv-tbl">
            <thead><tr><th colSpan={2}>{w.what}</th><th>€</th></tr></thead>
            <tbody>
              {lines.map((l) => (
                <tr key={l.id}>
                  <td colSpan={2}>{lineText(l.text, scheme, party.shipType)}
                    {sea && !credit && d.cert && /^annual fee$/i.test(l.text) ? <div className="inv-note">{feeYear(d.date, d.cert.issued)}</div> : null}
                    {credit && d.reason ? <div className="inv-note">{d.reason}</div> : null}</td>
                  <td>{amount(l.amount)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              {sea ? <>
                <tr className="sum"><td /><th scope="row">Subtotal</th><td>{amount(d.net - handling)}</td></tr>
                <tr><td /><th scope="row">Handling fee</th><td>{amount(handling)}</td></tr>
                {d.vat ? <tr><td /><th scope="row">{Math.round(d.rate * 100)}% VAT</th><td>{amount(d.vat)}</td></tr> : null}
              </> : <tr><td /><th scope="row">{Math.round(d.rate * 100)}% {w.vat}</th><td>{amount(d.vat)}</td></tr>}
              <tr className="total"><td /><th scope="row">{credit ? w.total : sea ? 'Invoice total' : w.total}</th><td><b>{amount(d.net + d.vat)}</b></td></tr>
            </tfoot>
          </table>
        </div>
        <aside className="inv-side">
          <div className="inv-slogan" aria-hidden>{SLOGAN[scheme].map((l, n) => <span key={l} style={{ paddingLeft: `${n * 0.9}em` }}>{l.startsWith('more than') ? <><i>more{sea ? '' : ' than'}</i>{sea ? ' than' : ''} welcome</> : l}</span>)}</div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/green-award-logo.svg" alt="Green Award" />
        </aside>
      </div>
      <div className="inv-terms">
        {credit ? <p>{lang === 'nl' ? 'Dit is een creditnota voor factuurnummer' : 'This is a credit note for invoice number'} {d.ref}{d.refDate ? ` ${lang === 'nl' ? 'met factuurdatum' : 'invoice date'} ${dmy(d.refDate, '/')}` : ''}.</p>
          : sea ? <><p>Payment is requested within 30 days after date of invoice.</p><p>Please check the (financial) benefits for Green Award certified ships:<br />{BENEFITS}</p></>
          : lang === 'nl' ? <p>U wordt vriendelijk verzocht te betalen binnen 14 dagen na factuurdatum op <b>IBAN</b>: {head.iban}.</p>
          : <>
            {d.vat ? null : <p>Liability for the payment of VAT is reserved to the recipient.</p>}
            <p>Payment is requested within 14 days after invoice date, indicating invoice number and ship name.</p>
            <dl className="inv-dl"><dt>Bank account</dt><dd>ABN AMRO Bank nr. 56.79.91.121</dd><dt>Swift code</dt><dd>ABNANL2A</dd><dt>IBAN number</dt><dd>{head.iban}</dd></dl>
          </>}
        {sea && !d.vat ? <p>Out of scope EU VAT.</p> : null}
        {sea && to.vat ? <p>VAT Reg nr. {to.vat}</p> : null}
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {sea ? null : <img className="inv-thor" src="/brand/thor-heyerdahl.png" alt="The Thor Heyerdahl International Maritime Environmental Award" />}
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
      <Modal title={name} onClose={onClose} actions={<button className="btn primary" onClick={() => setPrinting(true)}>Print or save as PDF</button>}>
        <InvoicePage d={sheet} party={party} scheme={scheme} />
        {children}
      </Modal>
      {printing ? createPortal(<div id="print-root" className="print-doc"><InvoicePage d={sheet} party={party} scheme={scheme} /></div>, document.body) : null}
    </>
  );
}
