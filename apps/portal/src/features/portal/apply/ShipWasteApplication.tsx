'use client';

import { useState, type FormEvent } from 'react';
import { ErrorSummary, Field, FormAlert } from '@gaf/ui';
import type { FormSection } from '@/lib/data';
import { canApplyWaste, SHIP_WASTE, WASTE_SITE } from '@/lib/ship-waste';
import { typeName } from '@/lib/workspaces';
import { ACCOUNT_LABELS, AccountPage, accountErrors, useApplyEnv } from './env';
import {
  addressErrors, AddressFields, CancelForm, clean, country, CountryField, CountryList, email, FormSteps, imo, IMO_CHECK, joinAddress, label, maxLen, MultiChoice, oneOf,
  personName, phone, registration, Row, Section, Select, text, TextArea, useFormState, vat, whole, type Errors,
} from './parts';

/*
 * Ship Waste module application form, page for page as on greenaward.org (sea-shipping/ship-waste-module/):
 * The applicant → The ship → Applying for → Statement of agreement.
 */

const BASE_PAGES = ['The applicant', 'The ship', 'Applying for', 'Statement of agreement'];

const RELATIONS = [
  { value: 'owner', label: 'Ship owner' }, { value: 'manager', label: 'Ship manager' }, { value: 'agent', label: 'Ship’s agent' }, { value: 'other', label: 'Other' },
];
const SHIP_TYPES = ['oil', 'chem', 'oilchem', 'lng', 'lpg', 'bulk', 'cont', 'roro', 'passenger', 'off', 'other'];
/** This form has one bulk carrier type; the certification form splits it in three. */
const formType = (t: string) => (t === 'cement' || t === 'gcc' ? 'bulk' : SHIP_TYPES.includes(t) ? t : '');
const MOTIVATIONS = [{ value: 'first', label: 'First application' }, { value: 'amendment', label: 'Amendment' }, { value: 'extension', label: 'Extension' }];
const motivation = (v: string | undefined) => MOTIVATIONS.filter((m) => (v ?? '').split(',').includes(m.value)).map((m) => m.label).join(', ');

const LABELS: Record<string, string> = {
  firstName: 'First name', lastName: 'Last name', registration: 'Chamber of Commerce number', company: 'Company name', relation: 'Relation to the ship', relationOther: 'Relation, other',
  phone: 'Telephone', email: 'Email (contact person)', deptEmail: 'Email (department)',
  invoiceCompany: 'Invoice company name', invoiceContact: 'Invoice contact person', invoiceEmail: 'Invoice email', vat: 'VAT number', po: 'Purchase order number',
  ...Object.fromEntries([['Street', 'street and number'], ['Line2', 'address line 2'], ['City', 'city'], ['Region', 'region'], ['Zip', 'postal code'], ['Country', 'country']].map(([k, n]) => [`invoice${k}`, `Invoice address, ${n}`])),
  shipName: 'Ship name', imo: 'IMO number', shipType: 'Ship type', shipTypeOther: 'Ship type, other', gt: 'Gross tonnage', ismManager: 'ISM manager', shipEmail: 'Ship’s email address',
  ismContact: 'ISM manager contact person', ismDept: 'ISM manager department', ismPhone: 'ISM manager telephone', ismEmail: 'ISM manager email (contact person)',
  ismDeptEmail: 'ISM manager email (department)', ismCity: 'ISM manager city', ismCountry: 'ISM manager country',
  motivation: 'Motivation for the application', remarks: 'Remarks', agree: 'Statement of agreement', ...ACCOUNT_LABELS,
};

export function ShipWasteApplication() {
  const { W, vessels, openWaste, org, me, register, cancelHref, submit } = useApplyEnv();
  const PAGES = register ? [...BASE_PAGES, 'Your account'] : BASE_PAGES;
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState('');
  const main = org.contacts.find((c) => c.main);
  const [first = '', ...rest] = (main?.name ?? me.name ?? '').split(' ');
  const { v, set, patch, attempt, setAttempt, onBlur, visible, changed, nextPage } = useFormState({
    firstName: first, lastName: rest.join(' '), company: org.name, phone: main?.phone ?? '', email: main?.email ?? me.email, invoiceCompany: org.name,
    invoiceEmail: org.contacts.find((c) => /account|invoice/i.test(c.role))?.email ?? '',
  });
  const page = Number(v.page ?? 0);
  const candidates = vessels.filter((x) => canApplyWaste(x, openWaste));

  /** Ships that cannot apply: already applied for, or certified and so covered without this module. */
  const blocked = () => {
    const ship = vessels.find((x) => x.ref === v.imo?.trim());
    if (!ship) return undefined;
    if (openWaste.has(ship.id)) return `${ship.name} already has a Ship Waste module application in progress.`;
    return ship.status === 'certified' ? `${ship.name} is Green Award certified, so it does not need this application or an extra verification. Contact Green Award for more information.` : undefined;
  };

  const check = (p: number): Errors => {
    if (p === 0) return {
      firstName: personName(v.firstName, 'the first name of the applicant', true),
      lastName: personName(v.lastName, 'the last name of the applicant', true),
      company: text(v.company, 'the company name', { min: 2, max: 120, required: true }),
      registration: registration(v.registration, 'the Chamber of Commerce number'),
      relation: oneOf(v.relation, RELATIONS, 'Choose the applicant’s relation to the ship.'),
      relationOther: v.relation === 'other' ? text(v.relationOther, 'the relation to the ship', { max: 80, required: true }) : undefined,
      email: email(v.email, 'the email address of the contact person', true),
      deptEmail: email(v.deptEmail, 'the department email'),
      phone: phone(v.phone, 'the telephone number'),
      invoiceCompany: text(v.invoiceCompany, 'the company name for the invoice', { max: 120 }),
      invoiceContact: personName(v.invoiceContact, 'the contact person for invoicing'),
      ...addressErrors(v, 'invoice', false),
      invoiceEmail: email(v.invoiceEmail, 'the invoice email'),
      vat: vat(v.vat),
      po: text(v.po, 'the purchase order number', { min: 1, max: 40 }),
    };
    if (p === 1) return {
      shipName: text(v.shipName, 'the name of the ship', { min: 2, max: 60, required: true }),
      imo: imo(v.imo) ?? blocked(),
      shipType: oneOf(v.shipType, SHIP_TYPES.map((x) => ({ value: x })), 'Choose the ship type.'),
      shipTypeOther: v.shipType === 'other' ? text(v.shipTypeOther, 'the ship type', { max: 60, required: true }) : undefined,
      gt: whole(v.gt, 'the gross tonnage', { min: 1, max: 300000 }),
      ismManager: text(v.ismManager, 'the ISM manager', { max: 100 }),
      shipEmail: email(v.shipEmail, 'the ship’s email address'),
      ismContact: personName(v.ismContact, 'the contact person of the ISM manager'),
      ismDept: text(v.ismDept, 'the department', { max: 80 }),
      ismEmail: email(v.ismEmail, 'the email address of the contact person'),
      ismDeptEmail: email(v.ismDeptEmail, 'the department email'),
      ismPhone: phone(v.ismPhone, 'the telephone number of the ISM manager'),
      ismCity: text(v.ismCity, 'the city', { max: 60 }),
      ismCountry: country(v.ismCountry, 'the country', false),
    };
    if (p === 2) return {
      motivation: motivation(v.motivation) ? undefined : 'Choose at least one reason for the application.',
      remarks: maxLen(v.remarks, 'remarks'),
    };
    if (p === 3) return { agree: v.agree === 'yes' ? undefined : 'Confirm that you agree with the statement to submit the application.' };
    return accountErrors(v, false);
  };
  const errors = visible(check(page));

  const summary = (): FormSection[] => {
    const rows = (pairs: [string, string | undefined][]) => pairs.filter(([, x]) => x && x.trim()).map(([k, x]) => [k, x!.trim()] as [string, string]);
    return [
      { title: 'The applicant', rows: rows([
        ['Applicant name', `${v.firstName} ${v.lastName}`], ['Company name', v.company], ['Chamber of Commerce number', v.registration],
        ['Relation to the ship', v.relation === 'other' ? `Other: ${v.relationOther?.trim()}` : label(RELATIONS, v.relation)],
        ['Email (contact person)', v.email], ['Email (department)', v.deptEmail], ['Telephone', v.phone],
      ]) },
      { title: 'Invoicing details', rows: rows([
        ['Company name', v.invoiceCompany], ['Contact person', v.invoiceContact], ['Invoice address', joinAddress(v, 'invoice')], ['Invoice email', v.invoiceEmail],
        ['VAT number', v.vat], ['Purchase order number', v.po],
      ]) },
      { title: 'The ship', rows: rows([
        ['Ship name', v.shipName], ['IMO number', v.imo], ['Ship type', v.shipType === 'other' ? `Other: ${v.shipTypeOther?.trim()}` : typeName(W, v.shipType)],
        ['Gross tonnage', v.gt], ['ISM manager', v.ismManager], ['Ship’s email address', v.shipEmail],
      ]) },
      { title: 'Contact details of the ISM manager', rows: rows([
        ['Contact person', v.ismContact], ['Department', v.ismDept], ['Email (contact person)', v.ismEmail], ['Email (department)', v.ismDeptEmail], ['Telephone', v.ismPhone],
        ['City and country', [v.ismCity, v.ismCountry].map((x) => x?.trim()).filter(Boolean).join(', ')],
      ]) },
      { title: 'Applying for', rows: rows([['Programme', 'Ship Waste module, Regulation (EU) 2022/91'], ['Motivation', motivation(v.motivation)], ['Remarks', v.remarks]]) },
      { title: 'Statement of agreement', rows: rows([['Agreed', 'Yes']]) },
    ].filter((s) => s.rows.length);
  };

  const next = async (e: FormEvent) => {
    e.preventDefault();
    if (sending) return;
    if (Object.keys(clean(check(page))).length) { setAttempt((a) => a + 1); return; }
    nextPage();
    if (page < PAGES.length - 1) {
      // Registering: the account page starts from what the form already says.
      if (page === 3) patch({ accFirst: v.accFirst || v.firstName, accLast: v.accLast || v.lastName, accEmail: v.accEmail || v.email });
      patch({ page: String(page + 1) }); window.scrollTo(0, 0); return;
    }
    const existing = vessels.find((x) => x.ref === v.imo.trim());
    setSending(true); setFailed('');
    try {
      await submit({
        vessel: {
          id: existing?.id, name: v.shipName.trim(), ref: v.imo.trim(), type: v.shipType, flag: existing?.flag ?? '', built: existing?.built ?? '', programme: SHIP_WASTE,
          details: { gt: v.gt, ismManager: v.ismManager, email: v.shipEmail, typeOther: v.shipType === 'other' ? v.shipTypeOther : undefined },
        },
        files: [], contact: `${v.firstName.trim()} ${v.lastName.trim()}`, officeNeeded: false, form: summary(), answers: v,
        company: { name: v.company, registration: v.registration, invoiceAddress: joinAddress(v, 'invoice'), invoiceEmail: v.invoiceEmail, vat: v.vat, phone: v.phone, email: v.email },
        account: register ? { firstName: v.accFirst, lastName: v.accLast, email: v.accEmail, password: v.accPassword, phone: v.phone } : undefined,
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
    if (x) patch({ shipName: x.name, imo: x.ref, shipType: formType(x.type) });
  };
  const f = (id: string) => ({ id, value: v[id] ?? '', onChange: (e: { target: { value: string } }) => set(id)(e.target.value), error: errors[id] });

  return (
    <div className="ap">
      <h2 className="ap-title">Application form (Ship Waste module)</h2>
      <FormSteps steps={PAGES} at={page} />
      <FormAlert message={failed} />
      <ErrorSummary errors={errors} labels={LABELS} attempt={attempt} />
      <form onSubmit={next} onBlur={onBlur} noValidate className="ap-form">
        <CountryList />
        {page === 0 ? (
          <>
            <Section title="The applicant" intro="The shipowner or their representative applies for verification of a ship under the Green Award Ship Waste module.">
              <Row>
                <Field {...f('firstName')} label="First name" autoComplete="given-name" />
                <Field {...f('lastName')} label="Last name" autoComplete="family-name" />
              </Row>
              <Row>
                <Field {...f('company')} label="Company name" autoComplete="organization" maxLength={120} />
                <Field {...f('registration')} label="Chamber of Commerce number (KvK)" optional />
              </Row>
              <Select id="relation" label="Relation to the ship" placeholder="Please select" value={v.relation ?? ''} onChange={set('relation')} options={RELATIONS} error={errors.relation} />
              {v.relation === 'other' ? <Field {...f('relationOther')} label="Please specify the relation" maxLength={80} /> : null}
              <Row>
                <Field {...f('email')} label="Email (contact person)" type="email" autoComplete="email" />
                <Field {...f('deptEmail')} label="Email (department)" optional type="email" />
              </Row>
              <Field {...f('phone')} label="Telephone" optional type="tel" autoComplete="tel" />
            </Section>
            <Section title="Invoicing details">
              <Row>
                <Field {...f('invoiceCompany')} label="Company name" optional maxLength={120} />
                <Field {...f('invoiceContact')} label="Contact person for invoicing" optional />
              </Row>
              <h3 className="ap-sub">Invoice address</h3>
              <AddressFields prefix="invoice" v={v} set={set} errors={errors} optional />
              <Field {...f('invoiceEmail')} label="Email for invoices" optional type="email" />
              <Row>
                <Field {...f('vat')} label="VAT number" optional hint="With country code" placeholder="NL001234567B01" />
                <Field {...f('po')} label="Purchase order (PO) number" optional maxLength={40} />
              </Row>
            </Section>
          </>
        ) : null}

        {page === 1 ? (
          <>
            <Section title="The ship" intro="Ships that are already Green Award certified do not need this application.">
              {candidates.length ? (
                <Select id="fromAccount" label="Fill in from a ship in your account" optional placeholder="Choose a ship" value={v.fromAccount ?? ''}
                  onChange={(id) => { set('fromAccount')(id); fill(id); }} options={candidates.map((x) => ({ value: x.id, label: `${x.name} · IMO ${x.ref}` }))} />
              ) : null}
              <Field {...f('shipName')} label="Ship name" maxLength={60} />
              <Field {...f('imo')} label="IMO number" hint={IMO_CHECK ? '7 digits, the last one is a check digit' : '7 digits'} inputMode="numeric" maxLength={7} className="mono" />
              <Select id="shipType" label="Ship type" placeholder="Select type" value={v.shipType ?? ''} onChange={set('shipType')} options={SHIP_TYPES.map((t) => ({ value: t, label: typeName(W, t) }))} error={errors.shipType} />
              {v.shipType === 'other' ? <Field {...f('shipTypeOther')} label="Please specify the ship type" maxLength={60} /> : null}
              <Row>
                <Field {...f('gt')} label="Gross tonnage (GT)" optional inputMode="numeric" />
                <Field {...f('ismManager')} label="ISM manager" optional />
              </Row>
              <Field {...f('shipEmail')} label="Ship’s email address" optional type="email" />
            </Section>
            <Section title="Contact details of the ISM manager" intro="The company responsible for operating the ship. Fill this in only if it differs from the applicant.">
              <Row>
                <Field {...f('ismContact')} label="Contact person" optional />
                <Field {...f('ismDept')} label="Department" optional />
              </Row>
              <Row>
                <Field {...f('ismEmail')} label="Email (contact person)" optional type="email" />
                <Field {...f('ismDeptEmail')} label="Email (department)" optional type="email" />
              </Row>
              <Field {...f('ismPhone')} label="Telephone" optional type="tel" />
              <Row>
                <Field {...f('ismCity')} label="City" optional />
                <CountryField id="ismCountry" label="Country" optional value={v.ismCountry ?? ''} onChange={set('ismCountry')} error={errors.ismCountry} />
              </Row>
            </Section>
          </>
        ) : null}

        {page === 2 ? (
          <Section title="Applying for">
            <div className="ap-statement">
              <b>Green Award Ship Waste module</b>
              <p>The module has 10 criteria and follows Regulation (EU) 2022/91. Green Award is the recognised verification body for it.</p>
              <ul>
                <li>After you apply, Green Award asks the ISM manager, or you on their behalf, for additional documents.</li>
                <li>Green Award attends on board to verify the criteria.</li>
                <li>The verification report is valid for 3 years.</li>
              </ul>
            </div>
            <MultiChoice id="motivation" label="Motivation for the application" options={MOTIVATIONS} value={v.motivation ?? ''} onChange={set('motivation')} error={errors.motivation} />
            <TextArea id="remarks" label="Remarks" optional hint="Any specific requests for the application" value={v.remarks ?? ''} onChange={set('remarks')} error={errors.remarks} />
          </Section>
        ) : null}

        {page === 3 ? (
          <Section title="Statement of agreement">
            <div className="ap-statement">
              <b>The applicant</b>
              <ol>
                <li>Has read this statement and the Privacy Policy and agrees with them.</li>
                <li>Fills in this form on behalf of the ISM manager, agrees with its requirements and has completed it truthfully.</li>
                <li>Allows the Bureau Green Award to obtain information about the ship’s performance from third parties.</li>
                <li>Will, on request, share documents of the ship if more information is needed for the assessment.</li>
                <li>Makes sure that the ISM manager cooperates with the verification, including the verification on board.</li>
                <li>Will pay the fees in the fee schedule of the Bureau Green Award.</li>
                <li>Understands that Green Award alone decides on the validity of the results, based on the information given with the application, and may revoke them if other information becomes known later.</li>
                <li>Acknowledges that the signed verification report goes to the ISM manager and, if the ISM manager asks for it, the information about the ship received from others.</li>
              </ol>
              <b>The Bureau Green Award</b>
              <ol>
                <li>Keeps all information received confidential, as set out below.</li>
                <li>Will, on request, give the ISM manager all relevant information about the ship received from parties other than the applicant.</li>
                <li>Will, after verification, give the ISM manager a verification report signed by the Green Award Foundation.</li>
              </ol>
              <b>Confidentiality</b>
              <ol>
                <li>Information about third parties stays confidential unless the ISM manager asks for it or the law requires it. The ship’s name and IMO number, its verification results and their validity date are not confidential: they are given to third parties such as port authorities.</li>
                <li>Green Award takes the measures needed to make sure its staff keep this information confidential.</li>
              </ol>
              <p>Read the <a href={WASTE_SITE.form} target="_blank" rel="noopener noreferrer">full statement on greenaward.org</a> and the <a href={WASTE_SITE.privacy} target="_blank" rel="noopener noreferrer">Privacy Policy</a>.</p>
            </div>
            <label className={`af-check${v.agree === 'yes' ? ' on' : ''}`}>
              <input type="checkbox" id="agree" checked={v.agree === 'yes'} onChange={(e) => set('agree')(e.target.checked ? 'yes' : '')} aria-invalid={errors.agree ? true : undefined} aria-describedby={errors.agree ? 'agree-error' : undefined} />
              <span>I have read and agree with the Statement of Agreement and the Privacy Policy, and want to submit the application.</span>
            </label>
            {errors.agree ? <span className="af-error" id="agree-error">{errors.agree}</span> : null}
          </Section>
        ) : null}

        {page === 4 ? <AccountPage v={v} set={set} errors={errors} askCompany={false} /> : null}

        <div className="ap-actions">
          {page > 0 ? <button type="button" className="btn" onClick={back} disabled={sending}>Previous</button> : <CancelForm href={cancelHref} changed={changed} />}
          <button type="submit" className="btn primary" disabled={sending}>{page < PAGES.length - 1 ? 'Next' : sending ? 'Sending…' : 'Submit application'}</button>
        </div>
      </form>
    </div>
  );
}
