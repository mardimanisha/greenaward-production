'use client';

import { useState, type FormEvent } from 'react';
import { ErrorSummary, Field, FormAlert } from '@gaf/ui';
import { FilePick } from '@/components/ui';
import { fmtDate, type FormSection } from '@/lib/data';
import { ACCOUNT_LABELS, AccountPage, accountErrors, useApplyEnv } from './env';
import { programmeFor, typeName } from '@/lib/workspaces';
import { CancelForm, Choice, clean, country, CountryField, CountryList, date, decimal, email, eni, FormSteps, label, maxLen, oneOf, personName, phone, registration, Row, Section, Select, text, TextArea, useFormState, vat, whole, year, yesNo, type Errors } from './parts';

/*
 * Inland application form, page for page as "Application form" on greenaward.org (inland-shipping/application-form/):
 * The Ship (A + engines) → The applicant (B applicant, C owner, D invoice address) → CO2 registration (E, F sign and submit).
 */

const BASE_PAGES = ['The ship', 'The applicant', 'CO₂ registration'];
const SHIP_TYPES = ['tanker', 'dry', 'container', 'barge', 'vehicle', 'push', 'daypass', 'cruise', 'other'];
const CEMT = [
  '0: Smaller vessels', 'I: Gross Finnow / Barge', 'II: Kampine barge', 'III: Hagenaar', 'III: Dortmund-Ems Canal vessel', 'III: Extended Dortmund-Ems Canal vessel',
  'IVa: Rhine class / Rhine-Herne Canal vessel', 'IVa: Extended Rhine-Herne Canal vessel', 'Va: Large Rhine class', 'Va: Extended Rhine class', 'Vb: 1x2 convoy',
  'VIa: 2x1 convoy M10', 'VIa: 2x1 convoy M11', 'VIa: Large tanker (Rhine-max)', 'VIb: Push convoy 2×2 side by side', 'VIc: Push convoy 3×2 side by side', 'VIIa: Push convoy 2×3 side by side',
].map((c) => ({ value: c, label: c }));
const USES = [{ value: 'propulsion', label: 'Propulsion' }, { value: 'bow thruster', label: 'Bow thruster' }, { value: 'generator', label: 'Generator' }];
const ALL_CCR2 = [{ value: 'yes', label: 'Yes, all engines meet the CCR2 requirements' }, { value: 'no', label: 'No' }];
const INVOICE = [{ value: 'manager', label: 'Same as manager' }, { value: 'owner', label: 'Same as owner' }, { value: 'other', label: 'Other (fill in below)' }];
const CO2 = [
  { value: 'shared', label: 'My CO₂ data may be shared, including the ENI number.' },
  { value: 'anonymous', label: 'My CO₂ data may be shared anonymously.' },
  { value: 'not-shared', label: 'My CO₂ data may not be shared. (No incentives can then be given.)' },
  { value: 'not-yet', label: 'I do not register my CO₂ emissions yet.' },
];
const GROUPS = [['prop', 'Propulsion engines', 'Number of engines'], ['thr', 'Thrusters', 'Number'], ['aux', 'Auxiliary engines', 'Number']] as const;

interface Engine { use: string; kw: string; hours: string }
const num = (s: string) => Number((s || '').replace(',', '.')) || 0;

const LABELS: Record<string, string> = {
  name: 'Name', eni: 'ENI number', homePort: 'Home port', country: 'Country', shipType: 'Ship type', typeOther: 'Type, if other', dwt: 'Max. tons deadweight',
  passengers: 'Max. number of passengers', cemt: 'CEMT class', deliveryYear: 'Delivery year', emailOnBoard: 'Email address on board', phoneOnBoard: 'Phone number on board',
  insurer: 'Insurance company', allCcr2: 'All engines meet CCR2', company: 'Company name', contact: 'Contact person for Green Award', managerAddress: 'Address manager',
  phone: 'Phone number', email: 'Email address', vat: 'VAT number', coc: 'Chamber of Commerce number', files: 'Scans', ownerSame: 'Owner same as manager',
  ownerCompany: 'Owner company name', ownerAddress: 'Owner address', ownerVat: 'Owner VAT number', ownerCoc: 'Owner Chamber of Commerce number', invoiceIs: 'Invoice address',
  invCompany: 'Invoice company name', invAddress: 'Invoice address', invEmail: 'Invoice email address', invVat: 'Invoice VAT number', invCoc: 'Invoice Chamber of Commerce number',
  co2: 'CO₂ registration', signName: 'Name', sign: 'Sign and send', pushedBarge: 'Pushed barge', contactOnBoard: 'Contact person on board',
  moreEngines: 'More engines', prefDate: 'Preferred inspection date', prefPlace: 'Preferred place of inspection', ...ACCOUNT_LABELS,
};

export function InlandApplication() {
  const { W, vessels, org, me, register, cancelHref, submit } = useApplyEnv();
  const PAGES = register ? [...BASE_PAGES, 'Your account'] : BASE_PAGES;
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState('');
  const main = org.contacts.find((c) => c.main);
  const { v, set, patch, attempt, setAttempt, onBlur, visible, changed, nextPage, touch } = useFormState({
    country: '', company: org.name, contact: main?.name ?? me.name ?? '', managerAddress: [org.address, org.country].filter(Boolean).join(', '),
    phone: main?.phone ?? '', email: main?.email ?? me.email, ownerSame: '', invoiceIs: '', co2: '', allCcr2: '',
  });
  const [engines, setEngines] = useState<Engine[]>(() => Array.from({ length: 6 }, () => ({ use: '', kw: '', hours: '' })));
  const [files, setFiles] = useState<string[]>([]);
  const page = Number(v.page ?? 0);
  const candidates = vessels.filter((x) => x.status === 'not-enrolled');

  const kwh = engines.map((e) => num(e.kw) * num(e.hours));
  const total = kwh.reduce((s, x) => s + x, 0);
  const setEngine = (i: number, k: keyof Engine, val: string) => setEngines((p) => p.map((e, j) => (j === i ? { ...e, [k]: val } : e)));

  const check = (p: number): Errors => {
    if (p === 0) {
      const e: Errors = {
        fromAccount: undefined,
        name: text(v.name, 'the name of the ship', { min: 2, max: 60, required: true }),
        eni: eni(v.eni) ?? (vessels.some((x) => x.ref === v.eni?.trim() && x.status !== 'not-enrolled') ? 'This vessel is already certified or in application in your account.' : undefined),
        homePort: text(v.homePort, 'the home port', { min: 2, max: 60, required: true }),
        country: country(v.country),
        shipType: oneOf(v.shipType, SHIP_TYPES.map((x) => ({ value: x })), 'Choose the ship type.'),
        typeOther: v.shipType === 'other' ? text(v.typeOther, 'the ship type', { min: 3, max: 60, required: true }) : undefined,
        pushedBarge: text(v.pushedBarge, 'the name of the pushed barge', { max: 60 }),
        dwt: decimal(v.dwt, 'the maximum tons deadweight', { min: 0, max: 20000, required: true }),
        passengers: whole(v.passengers, 'the maximum number of passengers', { min: 0, max: 3000, required: true }),
        cemt: oneOf(v.cemt, CEMT, 'Choose the CEMT class.'),
        deliveryYear: year(v.deliveryYear, 'the delivery year', true),
        emailOnBoard: email(v.emailOnBoard, 'the email address on board', true),
        contactOnBoard: personName(v.contactOnBoard, 'the contact person on board'),
        phoneOnBoard: phone(v.phoneOnBoard, 'the phone number on board', true),
        insurer: text(v.insurer, 'the insurance company', { min: 2, max: 100, required: true }),
        allCcr2: oneOf(v.allCcr2, ALL_CCR2, 'Tell us whether all engines meet at least CCR2.'),
        moreEngines: maxLen(v.moreEngines, 'the extra engine details'),
      };
      GROUPS.forEach(([g, name]) => {
        const lower = name.toLowerCase();
        e[`${g}Total`] = whole(v[`${g}Total`], `the number of ${lower}`, { min: g === 'prop' ? 1 : 0, max: 20, required: g === 'prop' });
        const total = Number(v[`${g}Total`]) || 0;
        (['Ccr', 'Treated'] as const).forEach((s) => {
          const what = s === 'Ccr' ? `${lower} that meet CCR-II` : `${lower} with treated exhaust`;
          e[`${g}${s}`] = whole(v[`${g}${s}`], `the number of ${what}`, { min: 0, max: 20 })
            ?? (v[`${g}${s}`] && Number(v[`${g}${s}`]) > total ? `The number of ${what} cannot be more than the total number.` : undefined);
        });
      });
      const filled = engines.filter((en) => en.use || en.kw || en.hours).length;
      engines.forEach((en, i) => {
        const any = en.use || en.kw || en.hours;
        const n = `Engine ${i + 1}`;
        e[`engine${i}`] = (i === 0 && !filled) ? 'Enter at least one engine: its application, power and operating hours.'
          : any && !en.use ? `Choose what ${n.toLowerCase()} is used for.` : undefined;
        e[`engine${i}kw`] = any ? decimal(en.kw, `${n} power in kW`, { min: 1, max: 10000, required: true }) : undefined;
        e[`engine${i}hours`] = any ? decimal(en.hours, `${n} operating hours a year`, { min: 0, max: 8760, required: true }) : undefined;
      });
      return e;
    }
    if (p === 1) {
      const owner = v.ownerSame === 'no';
      const inv = v.invoiceIs === 'other';
      return {
        company: text(v.company, 'the company name', { min: 2, max: 100, required: true }),
        contact: personName(v.contact, 'the contact person for Green Award', true),
        managerAddress: text(v.managerAddress, 'the manager’s address', { min: 10, max: 300, required: true }),
        phone: phone(v.phone, 'the phone number', true),
        email: email(v.email, 'the email address', true),
        vat: vat(v.vat, 'the VAT number', true),
        coc: registration(v.coc, 'the Chamber of Commerce number', true),
        prefDate: date(v.prefDate, 'the preferred inspection date', { future: true }),
        prefPlace: text(v.prefPlace, 'the preferred place of inspection', { max: 100 }),
        ownerSame: oneOf(v.ownerSame, yesNo, 'Tell us whether the owner is the same as the manager.'),
        ownerCompany: owner ? text(v.ownerCompany, 'the owner’s company name', { min: 2, max: 100, required: true }) : undefined,
        ownerAddress: owner ? text(v.ownerAddress, 'the owner’s address', { min: 10, max: 300, required: true }) : undefined,
        ownerVat: owner ? vat(v.ownerVat, 'the owner’s VAT number', true) : undefined,
        ownerCoc: owner ? registration(v.ownerCoc, 'the owner’s Chamber of Commerce number', true) : undefined,
        invoiceIs: oneOf(v.invoiceIs, INVOICE, 'Choose the invoice address.') ?? (v.invoiceIs === 'owner' && !owner ? 'The owner is the same as the manager: choose “Same as manager”.' : undefined),
        invCompany: inv ? text(v.invCompany, 'the company name for the invoice', { min: 2, max: 100, required: true }) : undefined,
        invAddress: inv ? text(v.invAddress, 'the invoice address', { min: 10, max: 300, required: true }) : undefined,
        invEmail: inv ? email(v.invEmail, 'the invoice email address', true) : undefined,
        invVat: inv ? vat(v.invVat, 'the VAT number for the invoice', true) : undefined,
        invCoc: inv ? registration(v.invCoc, 'the Chamber of Commerce number for the invoice', true) : undefined,
      };
    }
    if (p === 3) return accountErrors(v, false);
    return {
      co2: oneOf(v.co2, CO2, 'Choose how your CO₂ data may be used.'),
      signName: personName(v.signName, 'your name to sign', true),
      sign: v.sign === 'yes' ? undefined : 'Confirm the declaration to send the application.',
    };
  };
  const errors = visible(check(page));
  const labels = { ...LABELS, ...Object.fromEntries(engines.flatMap((_, i) => [[`engine${i}`, `Engine ${i + 1}`], [`engine${i}kw`, `Engine ${i + 1} power`], [`engine${i}hours`, `Engine ${i + 1} hours`]])), ...Object.fromEntries(GROUPS.flatMap(([g, n]) => [['Total', 'total'], ['Ccr', 'meet CCR-II'], ['Treated', 'treated exhaust']].map(([s, w]) => [`${g}${s}`, `${n}: ${w}`]))) };

  const summary = (): FormSection[] => {
    const rows = (pairs: [string, string | undefined][]) => pairs.filter(([, x]) => x && x.trim()).map(([k, x]) => [k, x!.trim()] as [string, string]);
    const engineRows = engines.map((e, i) => (e.use || e.kw ? [`Engine ${i + 1}`, `${e.use || '—'} · ${e.kw || '?'} kW · ${e.hours || '?'} h/year · ${total ? Math.round((kwh[i] / total) * 100) : 0}%`] as [string, string] : null)).filter(Boolean) as [string, string][];
    return [
      { title: 'A. The ship', rows: rows([
        ['Name', v.name], ['ENI number', v.eni], ['Home port', v.homePort], ['Country', v.country], ['Ship type', v.shipType === 'other' ? `Other: ${v.typeOther}` : typeName(W, v.shipType)],
        ['Pushed barge', v.pushedBarge], ['Max. tons deadweight', v.dwt], ['Max. passengers', v.passengers], ['CEMT class', v.cemt], ['Delivery year', v.deliveryYear],
        ['Email on board', v.emailOnBoard], ['Contact person on board', v.contactOnBoard], ['Phone on board', v.phoneOnBoard], ['Insurance company', v.insurer],
      ]) },
      { title: 'Engines', rows: [
        ...rows(GROUPS.map(([g, n]) => [n, v[`${g}Total`] ? `${v[`${g}Total`]} in total · ${v[`${g}Ccr`] || 0} meet CCR-II · ${v[`${g}Treated`] || 0} treated` : ''] as [string, string])),
        ['All engines meet CCR2', label(ALL_CCR2, v.allCcr2)], ...engineRows, ...rows([['More engines', v.moreEngines]]),
      ] },
      { title: 'B. The applicant', rows: rows([
        ['Company name', v.company], ['Contact person', v.contact], ['Address manager', v.managerAddress], ['Phone', v.phone], ['Email', v.email], ['VAT number', v.vat],
        ['Chamber of Commerce number', v.coc], ['Preferred inspection date', v.prefDate ? fmtDate(v.prefDate) : ''], ['Preferred place of inspection', v.prefPlace], ['Scans', files.join(', ')],
      ]) },
      { title: 'C. The owner', rows: v.ownerSame === 'yes' ? [['Owner', 'Same as the manager']] : rows([['Company name', v.ownerCompany], ['Address', v.ownerAddress], ['VAT number', v.ownerVat], ['Chamber of Commerce number', v.ownerCoc]]) },
      { title: 'D. Invoice address', rows: v.invoiceIs !== 'other' ? [['Invoice address', label(INVOICE, v.invoiceIs)]] : rows([['Company name', v.invCompany], ['Address', v.invAddress], ['Email', v.invEmail], ['VAT number', v.invVat], ['Chamber of Commerce number', v.invCoc]]) },
      { title: 'E. CO₂ registration', rows: [['CO₂ data', label(CO2, v.co2)]] },
      { title: 'F. Sign and submit', rows: [['Signed by', v.signName.trim()]] },
    ];
  };

  const next = async (e: FormEvent) => {
    e.preventDefault();
    if (sending) return;
    if (Object.keys(clean(check(page))).length) { setAttempt((a) => a + 1); return; }
    nextPage();
    if (page < PAGES.length - 1) {
      if (page === 2) {
        // Registering: the account page starts from the contact person and email on the form.
        const [first = '', ...rest] = (v.contact ?? '').trim().split(/\s+/);
        patch({ accFirst: v.accFirst || first, accLast: v.accLast || rest.join(' '), accEmail: v.accEmail || v.email || '' });
      }
      patch({ page: String(page + 1) }); window.scrollTo(0, 0); return;
    }
    const existing = vessels.find((x) => x.ref === v.eni.trim());
    const invoice = v.invoiceIs === 'other' ? { address: v.invAddress, email: v.invEmail } : v.invoiceIs === 'owner' ? { address: v.ownerAddress, email: undefined } : { address: v.managerAddress, email: v.email };
    setSending(true); setFailed('');
    try {
      await submit({
        vessel: {
          id: existing?.id, name: v.name.trim(), ref: v.eni.trim(), type: v.shipType, flag: v.country.trim(), built: v.deliveryYear.trim(), homePort: v.homePort,
          programme: programmeFor(W, v.shipType),
          details: { typeOther: v.shipType === 'other' ? v.typeOther : undefined, dwt: v.dwt, passengers: v.passengers, cemt: v.cemt, pushedBarge: v.pushedBarge, emailOnBoard: v.emailOnBoard, phoneOnBoard: v.phoneOnBoard, insurer: v.insurer },
        },
        files, contact: v.contact.trim(), officeNeeded: false, form: summary(), answers: v,
        company: {
          name: v.company, address: v.managerAddress, invoiceAddress: invoice.address, invoiceEmail: invoice.email, vat: v.vat, registration: v.coc, phone: v.phone, email: v.email,
        },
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
    if (x) patch({ name: x.name, eni: x.ref, shipType: SHIP_TYPES.includes(x.type) ? x.type : 'other', country: x.flag, deliveryYear: x.built });
  };
  const f = (k: string) => ({ id: k, value: v[k] ?? '', onChange: (e: { target: { value: string } }) => set(k)(e.target.value), error: errors[k] });

  return (
    <div className="ap">
      <h2 className="ap-title">Application form</h2>
      <p className="ap-intro">To apply for the Green Award certificate, fill out the application form. Fields marked (optional) can be left empty.</p>
      <FormSteps steps={PAGES} at={page} />
      <FormAlert message={failed} />
      <ErrorSummary errors={errors} labels={labels} attempt={attempt} />
      <form onSubmit={next} onBlur={onBlur} noValidate className="ap-form">
        <CountryList />
        {page === 0 ? (
          <>
            <Section title="A. The ship">
              {candidates.length ? (
                <Select id="fromAccount" label="Fill in from a vessel in your account" optional placeholder="Choose a vessel" value={v.fromAccount ?? ''}
                  onChange={(id) => { set('fromAccount')(id); fill(id); }} options={candidates.map((x) => ({ value: x.id, label: `${x.name} · ENI ${x.ref}` }))} />
              ) : null}
              <Field label="Name" {...f('name')} />
              <Row>
                <Field label="ENI number" hint="8 digits" placeholder="99999999" inputMode="numeric" maxLength={8} className="mono" {...f('eni')} />
                <Field label="Home port" {...f('homePort')} />
              </Row>
              <CountryField id="country" label="Country" value={v.country ?? ''} onChange={set('country')} error={errors.country} />
              <Select id="shipType" label="Ship type" placeholder="Select a ship type" value={v.shipType ?? ''} onChange={set('shipType')} options={SHIP_TYPES.map((t) => ({ value: t, label: typeName(W, t) }))} error={errors.shipType} />
              {v.shipType === 'other' ? <Field label="Fill in the type, if other than mentioned above" {...f('typeOther')} /> : null}
              <Field label="Name of the pushed barge, if it is connected to the main barge" optional {...f('pushedBarge')} />
              <Row>
                <Field label="Max. tons deadweight" inputMode="decimal" {...f('dwt')} />
                <Field label="Max. number of passengers" inputMode="numeric" {...f('passengers')} />
              </Row>
              <Row>
                <Select id="cemt" label="CEMT class" placeholder="Select a CEMT class" value={v.cemt ?? ''} onChange={set('cemt')} options={CEMT} error={errors.cemt} />
                <Field label="Delivery year" placeholder="yyyy" inputMode="numeric" maxLength={4} {...f('deliveryYear')} />
              </Row>
              <Row>
                <Field label="Email address on board" type="email" {...f('emailOnBoard')} />
                <Field label="Phone number on board" type="tel" {...f('phoneOnBoard')} />
              </Row>
              <Row>
                <Field label="Contact person on board" optional {...f('contactOnBoard')} />
                <Field label="Insurance company" {...f('insurer')} />
              </Row>
            </Section>

            <Section title="Engines">
              <div className="ap-groups">
                {GROUPS.map(([g, name, total]) => (
                  <fieldset key={g} className="ap-group">
                    <legend>{name}</legend>
                    <Field label={`Total ${total.toLowerCase()}`} optional={g !== 'prop'} inputMode="numeric" {...f(`${g}Total`)} />
                    <Field label="Meet CCR-II (original or treated)" optional inputMode="numeric" {...f(`${g}Ccr`)} />
                    <Field label="With treated exhaust emissions" optional inputMode="numeric" {...f(`${g}Treated`)} />
                  </fieldset>
                ))}
              </div>
              <Choice id="allCcr2" label="Do all your engines meet at least the CCR2 requirement for NOx and PM (original or treated)?" options={ALL_CCR2} value={v.allCcr2} onChange={set('allCcr2')} error={errors.allCcr2} />
              <h3 className="ap-sub">Engines’ power and operating hours</h3>
              <div className="tablewrap">
                <table className="pp-table ap-engines">
                  <thead><tr><th>#</th><th>Application</th><th>Engine power (kW)</th><th>Operating hours a year</th><th className="r">Power × hours (kWh)</th><th className="r">Share of total</th></tr></thead>
                  <tbody>
                    {engines.map((en, i) => (
                      <tr key={i} className={errors[`engine${i}`] || errors[`engine${i}kw`] || errors[`engine${i}hours`] ? 'has-error' : ''}>
                        <td>{i + 1}.</td>
                        <td><select id={`engine${i}`} className="input" aria-label={`Engine ${i + 1} application`} aria-invalid={errors[`engine${i}`] ? true : undefined} value={en.use} onChange={(e) => setEngine(i, 'use', e.target.value)}><option value="">Select an application</option>{USES.map((u) => <option key={u.value} value={u.value}>{u.label}</option>)}</select></td>
                        <td><input id={`engine${i}kw`} className="input" inputMode="decimal" aria-label={`Engine ${i + 1} power in kW`} aria-invalid={errors[`engine${i}kw`] ? true : undefined} value={en.kw} onChange={(e) => setEngine(i, 'kw', e.target.value)} /></td>
                        <td><input id={`engine${i}hours`} className="input" inputMode="decimal" aria-label={`Engine ${i + 1} operating hours a year`} aria-invalid={errors[`engine${i}hours`] ? true : undefined} value={en.hours} onChange={(e) => setEngine(i, 'hours', e.target.value)} /></td>
                        <td className="r num">{kwh[i] ? kwh[i].toLocaleString('en-GB') : '—'}</td>
                        <td className="r num">{kwh[i] && total ? `${Math.round((kwh[i] / total) * 100)}%` : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {engines.flatMap((_, i) => [`engine${i}`, `engine${i}kw`, `engine${i}hours`]).map((k) => (errors[k] ? <span key={k} id={`${k}-error`} className="af-error">{errors[k]}</span> : null))}
              <TextArea id="moreEngines" label="If you have more engines, give the details here" optional value={v.moreEngines ?? ''} onChange={set('moreEngines')} error={errors.moreEngines} />
            </Section>
          </>
        ) : null}

        {page === 1 ? (
          <>
            <Section title="B. The applicant">
              <Field label="Company name" {...f('company')} />
              <Row>
                <Field label="Contact person for Green Award" {...f('contact')} />
                <Field label="Phone number" type="tel" {...f('phone')} />
              </Row>
              <TextArea id="managerAddress" label="Address manager" value={v.managerAddress ?? ''} onChange={set('managerAddress')} error={errors.managerAddress} rows={2} />
              <Field label="Email address" type="email" {...f('email')} />
              <Row>
                <Field label="VAT number" hint="With country code, like NL001234567B01" {...f('vat')} />
                <Field label="Chamber of Commerce registration number (company registration number)" {...f('coc')} />
              </Row>
              <Row>
                <Field label="Preferred inspection date" optional type="date" {...f('prefDate')} />
                <Field label="Preferred place of inspection" optional {...f('prefPlace')} />
              </Row>
              <p className="af-hint">If you give a preferred date and place, they are taken into account for the planning. The inspection is always planned around the inspector’s availability.</p>
              <FilePick id="files" label="Scans of CCR-2 certificates and/or reports of emission measurements, stern tube seals, list of engine power and operating hours"
                hint="Needed when not all engines meet the same emission requirements. PDF, image, Word or Excel; up to 6 files of 16 MB each." files={files} onChange={(fl) => { setFiles(fl); touch('files'); }} required={false} accept={['pdf', 'jpg', 'jpeg', 'png', 'xlsx', 'xls', 'doc', 'docx']} maxMb={16} maxFiles={6} />
            </Section>
            <Section title="C. The owner">
              <Choice id="ownerSame" label="Besides the manager, the ship’s owner is also named on the Green Award certificate. Is the owner the same as the manager?" options={yesNo} value={v.ownerSame} onChange={set('ownerSame')} error={errors.ownerSame} />
              {v.ownerSame === 'no' ? (
                <>
                  <Field label="Company name" {...f('ownerCompany')} />
                  <TextArea id="ownerAddress" label="Owner address" value={v.ownerAddress ?? ''} onChange={set('ownerAddress')} error={errors.ownerAddress} rows={2} />
                  <Row><Field label="VAT number" {...f('ownerVat')} /><Field label="Chamber of Commerce registration number" {...f('ownerCoc')} /></Row>
                </>
              ) : null}
            </Section>
            <Section title="D. Invoice address">
              <Choice id="invoiceIs" label="The invoice address is" options={v.ownerSame === 'no' ? INVOICE : INVOICE.filter((o) => o.value !== 'owner')} value={v.invoiceIs} onChange={set('invoiceIs')} error={errors.invoiceIs} />
              {v.invoiceIs === 'other' ? (
                <>
                  <Field label="Company name" {...f('invCompany')} />
                  <TextArea id="invAddress" label="Invoice address" value={v.invAddress ?? ''} onChange={set('invAddress')} error={errors.invAddress} rows={2} />
                  <Field label="Email address" type="email" {...f('invEmail')} />
                  <Row><Field label="VAT number" {...f('invVat')} /><Field label="Chamber of Commerce registration number" {...f('invCoc')} /></Row>
                </>
              ) : null}
            </Section>
          </>
        ) : null}

        {page === 2 ? (
          <>
            <Section title="E. CO₂ registration" intro={<>For what incentive providers offer, see <a href="https://greenaward.org/inland-shipping/incentive-providers/" target="_blank" rel="noopener noreferrer">Incentive providers</a> on greenaward.org.</>}>
              <Choice id="co2" label="CO₂ registration" options={CO2} value={v.co2} onChange={set('co2')} error={errors.co2} />
            </Section>
            <Section title="F. Sign and submit">
              <Field label="Name" autoComplete="name" {...f('signName')} />
              <label className={`af-check${v.sign === 'yes' ? ' on' : ''}`}>
                <input type="checkbox" id="sign" checked={v.sign === 'yes'} onChange={(e) => set('sign')(e.target.checked ? 'yes' : '')} aria-invalid={errors.sign ? true : undefined} aria-describedby={errors.sign ? 'sign-error' : undefined} />
                <span>I submit the ship on page 1 (The ship) for Green Award certification, and declare that I have received, am aware of and accept the Green Award regulations, the Green Award requirements for inland shipping, the published tariff and the Privacy Statement on the Green Award website.</span>
              </label>
              {errors.sign ? <span className="af-error" id="sign-error">{errors.sign}</span> : null}
            </Section>
          </>
        ) : null}

        {page === 3 ? <AccountPage v={v} set={set} errors={errors} askCompany={false} /> : null}

        <div className="ap-actions">
          {page > 0 ? <button type="button" className="btn" onClick={back} disabled={sending}>Previous</button> : <CancelForm href={cancelHref} changed={changed} />}
          <button type="submit" className="btn primary" disabled={sending}>{page < PAGES.length - 1 ? 'Next' : sending ? 'Sending…' : 'Submit application'}</button>
        </div>
      </form>
    </div>
  );
}
