'use client';

import { useState, type FormEvent } from 'react';
import { ErrorSummary, Field, FormAlert } from '@gaf/ui';
import { fmtDate, type FormSection } from '@/lib/data';
import { ACCOUNT_LABELS, AccountPage, accountErrors, useApplyEnv } from './env';
import { typeName } from '@/lib/workspaces';
import { addressErrors, AddressFields, CancelForm, Choice, clean, country, CountryField, CountryList, date, email, FormSteps, imo, IMO_CHECK, joinAddress, label, maxLen, oneOf, personName, phone, Row, Section, Select, text, TextArea, useFormState, vat, website, whole, yesNo, type Errors } from './parts';

/*
 * Seagoing application form, page for page as "APPLICATION FORM (Ship)" on greenaward.org
 * (sea-shipping/certificate-holders-ships/certification/application-form/):
 * The Ship → The applicant → Address details → Statement of agreement.
 */

const BASE_PAGES = ['The ship', 'The applicant', 'Address details', 'Statement of agreement'];

const SHIP_TYPES = ['oil', 'chem', 'oilchem', 'lng', 'lpg', 'bulk', 'cement', 'gcc', 'cont', 'roro', 'off'];
const CLASS_SOCIETIES = [
  'ABS (American Bureau of Shipping)', 'BV (Bureau Veritas)', 'CCS (China Classification Society)', 'CRS (Croatian Register of Shipping)', 'DNV',
  'IRS (Indian Register of Shipping)', 'KR (Korean Register of Shipping)', "LR (Lloyd's Register)", 'NK (Nippon Kaiji Kyokai)',
  'PRS (Polish Register of Shipping)', 'RINA', 'RS (Russian Maritime Register of Shipping)',
].map((c) => ({ value: c, label: c }));
const CERTIFIED = [
  { value: 'yes', label: 'Yes, fill in below only when there are changes or specific requests (for example invoicing)' },
  { value: 'no', label: 'No, fill in below (an office audit by Green Award is required before a ship survey can take place)' },
];
const CROSS_REF = 'For cross reference only. It has no immediate influence on the certification.';

const LABELS: Record<string, string> = {
  shipName: 'Ship name', flag: 'Flag', imo: 'IMO number', shipType: 'Ship type', delivery: 'Delivery date', classSociety: 'Classification society',
  owner: 'Registered owner', ismManager: 'ISM manager', gt: 'Gross tonnage', dwt: 'Deadweight', shipEmail: 'Ship’s email address',
  psc: 'Detained by Port State Control in the last 2 years', violations: 'Environmental or safety violations in the last 2 years', incident: 'Involved in an incident in the last 2 years',
  firstName: 'First name', lastName: 'Last name', title: 'Title', email: 'Email', deptName: 'Department name', deptEmail: 'Department email', deptPhone: 'Department telephone', website: 'Website', phone: 'Company telephone', remarks1: 'Remarks', remarks3: 'Remarks', invoiceContact: 'Invoice contact person', vat: 'VAT number',
  certified: 'Is your company Green Award certified?',
  ...Object.fromEntries(['street', 'postal', 'invoice'].flatMap((g) => [['Street', 'street and number'], ['Line2', 'address line 2'], ['City', 'city'], ['Region', 'region'], ['Zip', 'postal code'], ['Country', 'country']].map(([k, n]) => [`${g}${k}`, `${g === 'street' ? 'Street' : g === 'postal' ? 'Postal' : 'Invoice'} address, ${n}`]))),
  invoiceEmail: 'Invoice email', agree: 'Statement of agreement', ...ACCOUNT_LABELS,
};

export function SeaApplication() {
  const { W, vessels, office, org, me, register, cancelHref, submit } = useApplyEnv();
  const PAGES = register ? [...BASE_PAGES, 'Your account'] : BASE_PAGES;
  const officeValid = !!office;
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState('');
  const main = org.contacts.find((c) => c.main);
  const [first = '', ...rest] = (main?.name ?? me.name ?? '').split(' ');
  const { v, set, patch, attempt, setAttempt, onBlur, visible, changed, nextPage } = useFormState({
    psc: '', violations: '', incident: '', certified: officeValid ? 'yes' : '',
    firstName: first, lastName: rest.join(' '), title: (main?.role ?? '').replace(/\s*\(main contact\)/i, ''), email: main?.email ?? me.email,
    streetCountry: org.country, ismManager: org.name, invoiceEmail: org.contacts.find((c) => /account|invoice/i.test(c.role))?.email ?? '',
  });
  const page = Number(v.page ?? 0);
  const candidates = vessels.filter((x) => x.status === 'not-enrolled');

  const check = (p: number): Errors => {
    if (p === 0) return {
      fromAccount: undefined,
      shipName: text(v.shipName, 'the name of the ship', { min: 2, max: 60, required: true }),
      flag: country(v.flag, 'the flag state'),
      imo: imo(v.imo) ?? (vessels.some((x) => x.ref === v.imo?.trim() && x.status !== 'not-enrolled') ? 'This ship is already certified or in application in your account.' : undefined),
      shipType: oneOf(v.shipType, SHIP_TYPES.map((x) => ({ value: x })), 'Choose the ship type.'),
      delivery: date(v.delivery, 'the delivery date', { past: true }),
      classSociety: v.classSociety ? oneOf(v.classSociety, CLASS_SOCIETIES, 'Choose a classification society from the list.') : undefined,
      owner: text(v.owner, 'the registered owner', { max: 100 }),
      ismManager: text(v.ismManager, 'the ISM manager', { max: 100 }),
      gt: whole(v.gt, 'the gross tonnage', { min: 100, max: 300000 }),
      dwt: whole(v.dwt, 'the deadweight', { min: 100, max: 600000 }),
      shipEmail: email(v.shipEmail, 'the ship’s email address'),
      psc: oneOf(v.psc, yesNo, 'Answer whether the vessel was detained by Port State Control in the last 2 years.'),
      violations: oneOf(v.violations, yesNo, 'Answer whether the vessel was involved in environmental or safety violations in the last 2 years.'),
      incident: oneOf(v.incident, yesNo, 'Answer whether the vessel was involved in an incident in the last 2 years.'),
      remarks1: maxLen(v.remarks1, 'remarks'),
    };
    if (p === 1) {
      // The applicant can be skipped only when the office is already certified; otherwise Green Award needs a contact.
      const needContact = !officeValid || !!(v.firstName?.trim() || v.lastName?.trim());
      return {
        firstName: personName(v.firstName, 'the first name of the contact person', needContact),
        lastName: personName(v.lastName, 'the last name of the contact person', needContact),
        title: text(v.title, 'the title', { max: 60 }),
        email: email(v.email, 'the email address of the contact person', !officeValid),
        deptName: text(v.deptName, 'the department name', { max: 80 }),
        deptEmail: email(v.deptEmail, 'the department email'),
        deptPhone: phone(v.deptPhone, 'the department telephone'),
        website: website(v.website),
        phone: phone(v.phone, 'the company telephone', !officeValid),
      };
    }
    if (p === 2) {
      const notCert = v.certified === 'no';
      return {
        certified: oneOf(v.certified, CERTIFIED, 'Tell us whether your company is Green Award certified.'),
        ...addressErrors(v, 'street', notCert),
        ...addressErrors(v, 'postal', false),
        invoiceContact: personName(v.invoiceContact, 'the invoice contact person'),
        ...addressErrors(v, 'invoice', false),
        invoiceEmail: email(v.invoiceEmail, 'the invoice email', notCert),
        vat: vat(v.vat, 'the VAT number', notCert),
        remarks3: maxLen(v.remarks3, 'remarks'),
      };
    }
    if (p === 3) return { agree: v.agree === 'yes' ? undefined : 'Confirm that you agree with the statement to submit the application.' };
    return accountErrors(v, true);
  };
  const errors = visible(check(page));

  const summary = (): FormSection[] => {
    const rows = (pairs: [string, string | undefined][]) => pairs.filter(([, x]) => x && x.trim()).map(([k, x]) => [k, x!.trim()] as [string, string]);
    return [
      { title: 'The ship', rows: rows([
        ['Ship name', v.shipName], ['Flag', v.flag], ['IMO number', v.imo], ['Ship type', typeName(W, v.shipType)], ['Delivery date', v.delivery ? fmtDate(v.delivery) : ''],
        ['Classification society', v.classSociety], ['Registered owner', v.owner], ['ISM manager', v.ismManager], ['Gross tonnage', v.gt], ['Deadweight', v.dwt],
        ['Ship’s email address', v.shipEmail], ['Detained by Port State Control (2 years)', label(yesNo, v.psc)],
        ['Environmental or safety violations (2 years)', label(yesNo, v.violations)], ['Involved in an incident (2 years)', label(yesNo, v.incident)], ['Remarks', v.remarks1],
      ]) },
      { title: 'The applicant', rows: rows([
        ['Contact person for Green Award', `${v.firstName ?? ''} ${v.lastName ?? ''}`], ['Title', v.title], ['Email', v.email], ['Department name', v.deptName],
        ['Department email', v.deptEmail], ['Department telephone', v.deptPhone], ['Website', v.website], ['Telephone', v.phone],
      ]) },
      { title: 'Address details', rows: rows([
        ['Company Green Award certified', v.certified === 'yes' ? 'Yes' : 'No'], ['Street address', joinAddress(v, 'street')], ['Postal address', joinAddress(v, 'postal')],
        ['Invoice contact person', v.invoiceContact], ['Invoice address', joinAddress(v, 'invoice')], ['Invoice email', v.invoiceEmail], ['VAT number', v.vat], ['Remarks', v.remarks3],
      ]) },
      { title: 'Statement of agreement', rows: [['Agreed', 'Yes']] },
    ];
  };

  const next = async (e: FormEvent) => {
    e.preventDefault();
    if (sending) return;
    if (Object.keys(clean(check(page))).length) { setAttempt((a) => a + 1); return; }
    nextPage();
    if (page < PAGES.length - 1) {
      // Registering: the account page starts from what the form already says.
      if (page === 3) patch({ accCompany: v.accCompany || v.ismManager || '', accFirst: v.accFirst || v.firstName || '', accLast: v.accLast || v.lastName || '', accEmail: v.accEmail || v.email || '' });
      patch({ page: String(page + 1) }); window.scrollTo(0, 0); return;
    }
    const existing = vessels.find((x) => x.ref === v.imo.trim());
    const company = register ? v.accCompany : org.name;
    setSending(true); setFailed('');
    try {
      await submit({
        vessel: {
          id: existing?.id, name: v.shipName.trim(), ref: v.imo.trim(), type: v.shipType, flag: v.flag.trim(), built: v.delivery ? v.delivery.slice(0, 4) : '', programme: 'ship',
          details: { gt: v.gt, dwt: v.dwt, classSociety: v.classSociety, owner: v.owner, ismManager: v.ismManager, email: v.shipEmail },
        },
        files: [], contact: `${v.firstName ?? ''} ${v.lastName ?? ''}`.trim() || `${v.accFirst ?? ''} ${v.accLast ?? ''}`.trim() || me.email,
        officeNeeded: v.certified === 'no', form: summary(), answers: v,
        company: {
          name: company, country: v.streetCountry, address: joinAddress(v, 'street'), postalAddress: joinAddress(v, 'postal'), invoiceAddress: joinAddress(v, 'invoice'),
          invoiceEmail: v.invoiceEmail, vat: v.vat, website: v.website, phone: v.phone, email: v.email,
        },
        account: register ? { firstName: v.accFirst, lastName: v.accLast, email: v.accEmail, password: v.accPassword, jobTitle: v.title } : undefined,
      });
    } catch (err) {
      setFailed(err instanceof Error ? err.message : 'The application could not be sent. Try again.');
      window.scrollTo(0, 0);
    } finally {
      setSending(false);
    }
  };
  const back = () => { nextPage(); patch({ page: String(page - 1) }); window.scrollTo(0, 0); };
  const fill = (id: string) => {
    const x = vessels.find((s) => s.id === id);
    if (x) patch({ shipName: x.name, imo: x.ref, shipType: x.type, flag: x.flag });
  };

  return (
    <div className="ap">
      <h2 className="ap-title">Application form (ship)</h2>
      <FormSteps steps={PAGES} at={page} />
      <FormAlert message={failed} />
      <ErrorSummary errors={errors} labels={LABELS} attempt={attempt} />
      <form onSubmit={next} onBlur={onBlur} noValidate className="ap-form">
        <CountryList />
        {page === 0 ? (
          <Section title="The ship" intro="The applicant below (the shipowner or their representative) applies for Green Award ship certification, and the office audit and ship survey that go with it, for the following ship.">
            {candidates.length ? (
              <Select id="fromAccount" label="Fill in from a ship in your account" optional placeholder="Choose a ship" value={v.fromAccount ?? ''}
                onChange={(id) => { set('fromAccount')(id); fill(id); }} options={candidates.map((x) => ({ value: x.id, label: `${x.name} · IMO ${x.ref}` }))} />
            ) : null}
            <Row>
              <Field id="shipName" label="Ship name" maxLength={60} placeholder="Enter the name of the ship" value={v.shipName ?? ''} onChange={(e) => set('shipName')(e.target.value)} error={errors.shipName} />
              <CountryField id="flag" label="Flag" value={v.flag ?? ''} onChange={set('flag')} error={errors.flag} />
            </Row>
            <Field id="imo" label="IMO number" hint={IMO_CHECK ? '7 digits, the last one is a check digit' : '7 digits'} inputMode="numeric" maxLength={7} className="mono" value={v.imo ?? ''} onChange={(e) => set('imo')(e.target.value)} error={errors.imo} />
            <Select id="shipType" label="Ship type" placeholder="Select type" value={v.shipType ?? ''} onChange={set('shipType')} options={SHIP_TYPES.map((t) => ({ value: t, label: typeName(W, t) }))} error={errors.shipType} />
            <Field id="delivery" label="Delivery date" optional type="date" value={v.delivery ?? ''} onChange={(e) => set('delivery')(e.target.value)} error={errors.delivery} />
            <Row>
              <Select id="classSociety" label="Classification society" optional placeholder="Select classification society" value={v.classSociety ?? ''} onChange={set('classSociety')} options={CLASS_SOCIETIES} error={errors.classSociety} />
              <Field id="owner" label="Registered owner" optional value={v.owner ?? ''} onChange={(e) => set('owner')(e.target.value)} error={errors.owner} />
            </Row>
            <Row>
              <Field id="ismManager" label="ISM manager" optional value={v.ismManager ?? ''} onChange={(e) => set('ismManager')(e.target.value)} error={errors.ismManager} />
              <Field id="gt" label="Gross tonnage" optional placeholder="ITC ’69" inputMode="decimal" value={v.gt ?? ''} onChange={(e) => set('gt')(e.target.value)} error={errors.gt} />
            </Row>
            <Row>
              <Field id="dwt" label="Deadweight" optional inputMode="decimal" value={v.dwt ?? ''} onChange={(e) => set('dwt')(e.target.value)} error={errors.dwt} />
              <Field id="shipEmail" label="Ship’s email address" optional type="email" value={v.shipEmail ?? ''} onChange={(e) => set('shipEmail')(e.target.value)} error={errors.shipEmail} />
            </Row>
            <Choice id="psc" label="Has the vessel been detained by Port State Control in the last 2 years?" hint={CROSS_REF} options={yesNo} value={v.psc} onChange={set('psc')} error={errors.psc} />
            <Choice id="violations" label="Has the vessel been involved in environmental or relevant safety violations in the last 2 years?" hint={CROSS_REF} options={yesNo} value={v.violations} onChange={set('violations')} error={errors.violations} />
            <Choice id="incident" label="Has the vessel been involved in an incident in the last 2 years?" hint={CROSS_REF} options={yesNo} value={v.incident} onChange={set('incident')} error={errors.incident} />
            <TextArea id="remarks1" label="Remarks" optional hint="Sister vessels, preferred date for the ship survey or office audit" value={v.remarks1 ?? ''} onChange={set('remarks1')} error={errors.remarks1} />
          </Section>
        ) : null}

        {page === 1 ? (
          <Section title="The applicant" intro={<>The company that has taken over responsibility for operating the ship from the shipowner. {officeValid ? <b>Skip this page if your office is certified and nothing has changed.</b> : <b>Your office is not certified yet, so Green Award needs a contact person.</b>}</>}>
            <h3 className="ap-sub">Contact person for Green Award</h3>
            <Row>
              <Field id="firstName" label="First name" optional={officeValid} autoComplete="given-name" value={v.firstName ?? ''} onChange={(e) => set('firstName')(e.target.value)} error={errors.firstName} />
              <Field id="lastName" label="Last name" optional={officeValid} autoComplete="family-name" value={v.lastName ?? ''} onChange={(e) => set('lastName')(e.target.value)} error={errors.lastName} />
            </Row>
            <Row>
              <Field id="title" label="Title" optional value={v.title ?? ''} onChange={(e) => set('title')(e.target.value)} error={errors.title} />
              <Field id="email" label="Email" optional={officeValid} type="email" value={v.email ?? ''} onChange={(e) => set('email')(e.target.value)} error={errors.email} />
            </Row>
            <h3 className="ap-sub">Department</h3>
            <Row>
              <Field id="deptName" label="Department name" optional value={v.deptName ?? ''} onChange={(e) => set('deptName')(e.target.value)} error={errors.deptName} />
              <Field id="deptEmail" label="Department email" optional type="email" value={v.deptEmail ?? ''} onChange={(e) => set('deptEmail')(e.target.value)} error={errors.deptEmail} />
            </Row>
            <Field id="deptPhone" label="Telephone" optional type="tel" value={v.deptPhone ?? ''} onChange={(e) => set('deptPhone')(e.target.value)} error={errors.deptPhone} />
            <h3 className="ap-sub">Company</h3>
            <Row>
              <Field id="website" label="Website" optional value={v.website ?? ''} onChange={(e) => set('website')(e.target.value)} error={errors.website} />
              <Field id="phone" label="Telephone" optional={officeValid} type="tel" value={v.phone ?? ''} onChange={(e) => set('phone')(e.target.value)} error={errors.phone} />
            </Row>
          </Section>
        ) : null}

        {page === 2 ? (
          <>
            <Section title="Address details">
              <Choice id="certified" label="Is your company Green Award certified?" options={CERTIFIED} value={v.certified} onChange={set('certified')} error={errors.certified}
                hint={officeValid && office ? `Your office certificate ${office.number} is in your account.` : undefined} />
              <h3 className="ap-sub">Street address</h3>
              <AddressFields prefix="street" v={v} set={set} errors={errors} optional={v.certified !== 'no'} />
              <h3 className="ap-sub">Postal address</h3>
              <AddressFields prefix="postal" v={v} set={set} errors={errors} optional />
            </Section>
            <Section title="Invoicing details">
              <Field id="invoiceContact" label="Contact person" optional value={v.invoiceContact ?? ''} onChange={(e) => set('invoiceContact')(e.target.value)} error={errors.invoiceContact} />
              <h3 className="ap-sub">Address</h3>
              <AddressFields prefix="invoice" v={v} set={set} errors={errors} optional />
              <Row>
                <Field id="invoiceEmail" label="Invoice email" optional={v.certified !== 'no'} type="email" value={v.invoiceEmail ?? ''} onChange={(e) => set('invoiceEmail')(e.target.value)} error={errors.invoiceEmail} />
                <Field id="vat" label="VAT number" optional={v.certified !== 'no'} hint="With country code, like NL001234567B01" value={v.vat ?? ''} onChange={(e) => set('vat')(e.target.value)} error={errors.vat} />
              </Row>
              <TextArea id="remarks3" label="Remarks" optional hint="Any specific requests for the address or invoicing details" value={v.remarks3 ?? ''} onChange={set('remarks3')} error={errors.remarks3} />
            </Section>
          </>
        ) : null}

        {page === 3 ? (
          <Section title="Statement of agreement">
            <div className="ap-statement">
              <b>The applicant</b>
              <ol>
                <li>By submitting this form, confirms having received or downloaded the Green Award Regulations and Assessment Criteria, the Requirements and the Privacy Statement, having taken note of them and agreeing with them.</li>
                <li>Agrees with the requirements of this form and confirms it has been completed truthfully.</li>
                <li>Allows the Bureau Green Award to obtain information about the ship’s performance from third parties.</li>
                <li>Will, on request, provide the latest Port State Control inspection report and other documents for the vessel(s) if more information is needed for cross reference.</li>
                <li>Will inform the Bureau Green Award of future ports of call at least once a month.</li>
              </ol>
              <b>The Bureau Green Award</b>
              <ol>
                <li>Keeps all information received confidential, except as provided in Article 17 of the Green Award Regulations.</li>
                <li>Will, on request, make available to the applicant all relevant information received or gathered from parties other than the applicant.</li>
                <li>Will, on certification, give the applicant a Green Award certificate signed by the Green Award Foundation.</li>
              </ol>
              <p>On receipt of this application form, the Bureau Green Award carries out an initial review. If more information or documents are needed, it will tell the applicant.</p>
            </div>
            <label className={`af-check${v.agree === 'yes' ? ' on' : ''}`}>
              <input type="checkbox" id="agree" checked={v.agree === 'yes'} onChange={(e) => set('agree')(e.target.checked ? 'yes' : '')} aria-invalid={errors.agree ? true : undefined} aria-describedby={errors.agree ? 'agree-error' : undefined} />
              <span>I have read the statement above and confirm that I agree with it.</span>
            </label>
            {errors.agree ? <span className="af-error" id="agree-error">{errors.agree}</span> : null}
          </Section>
        ) : null}

        {page === 4 ? <AccountPage v={v} set={set} errors={errors} askCompany /> : null}

        <div className="ap-actions">
          {page > 0 ? <button type="button" className="btn" onClick={back} disabled={sending}>Previous</button> : <CancelForm href={cancelHref} changed={changed} />}
          <button type="submit" className="btn primary" disabled={sending}>{page < PAGES.length - 1 ? 'Next' : sending ? 'Sending…' : 'Submit application'}</button>
        </div>
      </form>
    </div>
  );
}
