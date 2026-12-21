'use client';

import { useState, type ReactNode } from 'react';
import { formatAddress, parseAddress, type AddressParts } from '@/lib/address';
import { companyState, type Company, type CompanyInput } from '@/lib/api-data';
import type { ShipType } from '@/lib/schemes';
import { AddressFields, EMAIL, EmailList, emailsIn } from './Fields';

const TEXT = ['country', 'phone', 'website', 'vat', 'registration', 'imoNumber'] as const;
type TextKey = (typeof TEXT)[number];
const ADDRESSES = ['address', 'postalAddress', 'invoiceAddress'] as const;
type AddressKey = (typeof ADDRESSES)[number];

/**
 * All details of a company, to add or edit it; shown in a dialog by the page. A field that is emptied is removed.
 * `full` is false while the API does not know the newer fields yet (status, ship types, more email addresses).
 */
export function CompanyForm({ company, shipTypes, fleetTypes = [], unit, units, sea, full = true, busy, children, onSave, onCancel }: {
  company?: Company; shipTypes: ShipType[];
  /** Types of the ships the company has now: always shown for it, ticked or not. */
  fleetTypes?: string[];
  unit: string; units: string; sea: boolean; full?: boolean; busy: boolean;
  /** The contacts, shown above the buttons. */
  children?: ReactNode;
  onSave: (c: CompanyInput & { name: string }) => void; onCancel: () => void;
}) {
  const [name, setName] = useState(company?.name ?? '');
  const [state, setState] = useState(companyState(company ?? {}));
  const [types, setTypes] = useState<string[]>(company?.shipTypes ?? []);
  const [text, setText] = useState(() => Object.fromEntries(TEXT.map((k) => [k, company?.[k] ?? ''])) as Record<TextKey, string>);
  const [emails, setEmails] = useState(() => [company?.email ?? '', ...(company?.moreEmails ?? [])]);
  const [invoiceEmails, setInvoiceEmails] = useState(() => [company?.invoiceEmail ?? '', ...(company?.moreInvoiceEmails ?? [])]);
  const [start] = useState(() => Object.fromEntries(ADDRESSES.map((k) => [k, parseAddress(company?.[k], company?.country)])) as Record<AddressKey, AddressParts>);
  const [address, setAddress] = useState(start);
  /* Checked here so a mistyped address is corrected before invoices or certificates go to it. */
  const [tried, setTried] = useState(false);
  const badVat = !!text.vat.trim() && !/^[A-Za-z0-9][A-Za-z0-9 .\-/]{3,19}$/.test(text.vat.trim());
  const badEmail = (l: string[]) => l.findIndex((e) => e.trim() && !EMAIL.test(e.trim()));
  const noun = unit.toLowerCase();

  const submit = () => {
    const first = badEmail(emails) >= 0 ? `co-email-${badEmail(emails)}` : badEmail(invoiceEmails) >= 0 ? `co-invoice-${badEmail(invoiceEmails)}` : badVat ? 'co-vat' : null;
    if (first) { setTried(true); document.getElementById(first)?.focus(); return; }
    const out: Record<string, unknown> = { name: name.trim() };
    /* A new company leaves empty fields out; for an existing one an emptied field is removed. */
    const put = (k: keyof Company, v: string) => { if (v) out[k] = v; else if (company?.[k]) out[k] = null; };
    for (const k of TEXT) put(k, text[k].trim());
    // An address nobody touched stays exactly as it is stored; one that was changed is written line by line.
    for (const k of ADDRESSES) if (JSON.stringify(address[k]) !== JSON.stringify(start[k])) put(k, formatAddress(address[k], text.country));
    const [email = '', ...moreEmails] = emailsIn(emails), [invoiceEmail = '', ...moreInvoiceEmails] = emailsIn(invoiceEmails);
    put('email', email); put('invoiceEmail', invoiceEmail);
    if (full) Object.assign(out, { moreEmails, moreInvoiceEmails, shipTypes: types, state });
    onSave(out as CompanyInput & { name: string });
  };
  const field = (k: TextKey, label: string) => (
    <div className="field"><label htmlFor={`co-${k}`}>{label}</label>
      <input className="input" id={`co-${k}`} value={text[k]} aria-invalid={k === 'vat' && tried && badVat} onChange={(e) => setText({ ...text, [k]: e.target.value })} />
      {k === 'vat' && tried && badVat ? <span className="pill bad" role="alert" style={{ justifySelf: 'start' }}>Enter the VAT number with letters and digits only, like NL123456789B01.</span> : null}</div>
  );
  const setAt = (k: AddressKey) => (v: AddressParts) => setAddress((a) => ({ ...a, [k]: v }));
  const typeName = (id: string) => shipTypes.find((t) => t.id === id)?.name ?? id;

  return (
    <div className="rg-form">
      <fieldset className="rg-set">
        <legend>Company</legend>
        <div className="rg-two">
          <div className="field"><label htmlFor="co-name">Name (required)</label><input className="input" id="co-name" required value={name} onChange={(e) => setName(e.target.value)} /></div>
          {full ? <div className="field"><label htmlFor="co-state">Status</label>
            <select className="input" id="co-state" value={state} onChange={(e) => setState(e.target.value as typeof state)}><option value="active">Active</option><option value="inactive">Inactive</option></select>
            <span className="hint">Inactive: no longer takes part in Green Award.</span></div> : null}
        </div>
        {full ? <div className="field"><span className="flabel" id="co-types">{unit} types</span>
          <div className="chips" role="group" aria-labelledby="co-types">{shipTypes.map((t) => { const on = types.includes(t.id); return <button type="button" key={t.id} aria-pressed={on} className={`chip${on ? ' on' : ''}`} onClick={() => setTypes((l) => (l.includes(t.id) ? l.filter((x) => x !== t.id) : [...l, t.id]))}>{t.name}</button>; })}</div>
          <span className="hint">{fleetTypes.length ? `From its ${units.toLowerCase()}: ${fleetTypes.map(typeName).join(', ')}. These are always shown. ` : ''}{sea ? 'Two companies can have the same name when their ship types differ.' : ''}</span></div>
          : <span className="hint">Status, {noun} types, contacts and more email addresses can be changed here after the next update of the Green Award service.</span>}
      </fieldset>

      <fieldset className="rg-set">
        <legend>Contact details</legend>
        <div className="rg-two">
          <EmailList id="co-email" label="Email" values={emails} onChange={setEmails} tried={tried} single={!full} />
          <div style={{ display: 'grid', gap: 12, alignContent: 'start' }}>{field('phone', 'Phone')}{field('website', 'Website')}</div>
        </div>
      </fieldset>

      <AddressFields id="co-addr" title="Address" value={address.address} onChange={setAt('address')} />
      <div className="rg-two">{field('country', 'Country')}</div>
      <AddressFields id="co-post" title="Postal address" same="Same as the address" value={address.postalAddress} onChange={setAt('postalAddress')} />

      <AddressFields id="co-inv" title="Invoice address" same="Same as the address" value={address.invoiceAddress} onChange={setAt('invoiceAddress')} />
      <div className="rg-two">
        <EmailList id="co-invoice" label="Invoice email" values={invoiceEmails} onChange={setInvoiceEmails} tried={tried} single={!full} hint={full ? `A ${noun} can have its own invoice email: fill it in when you edit the ${noun}.` : undefined} />
        {field('vat', 'VAT number')}
      </div>

      <fieldset className="rg-set">
        <legend>Registration</legend>
        <div className="rg-two">{field('registration', 'Registration number')}{field('imoNumber', 'IMO company number')}</div>
      </fieldset>

      {children}

      <div className="rg-foot"><button className="btn" onClick={onCancel}>Cancel</button><button className="btn primary" disabled={busy || name.trim().length < 2} onClick={submit}>{company ? 'Save changes' : 'Add company'}</button>{name.trim().length < 2 ? <span className="hint">Enter the company name to save.</span> : null}</div>
    </div>
  );
}
