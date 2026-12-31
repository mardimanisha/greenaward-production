import type { SchemeKey } from '@gaf/checklist-schema';
import { parseAddress } from './address';
import type { Company } from './api-data';
import { SHIP_GROUPS } from './ship-details';

/**
 * The application forms on greenaward.org ("Apply your ship", Seagoing and Inland): the same sections, fields and
 * choices, used to register and edit a ship. Left out are the parts only the client can do: the statement, the
 * signature and the upload of scans. A key that starts with @ is a field of the register itself; the others are kept
 * with the ship's details.
 */
export interface FormField {
  key: string; label: string;
  type?: 'date' | 'long' | 'whole' | 'email' | 'tel' | 'select' | 'choice' | 'country';
  options?: readonly string[];
  /** Has to be filled in to register a ship. */
  req?: boolean;
  /** Shown only then. */
  when?: (f: FormAnswers) => boolean;
  hint?: string; wide?: boolean;
}
export interface FormAnswers { type: string; get: (key: string) => string }
export interface FormSection { title: string; hint?: string; groups: { title?: string; three?: boolean; when?: (f: FormAnswers) => boolean; fields: FormField[] }[] }

const YES_NO = ['Yes', 'No'] as const;
export const ENGINE_USES = ['propulsion', 'bow thruster', 'generator'] as const;
export const ENGINE_ROWS = [1, 2, 3, 4, 5, 6] as const;

const CLASS_SOCIETIES = ['ABS (American Bureau of Shipping)', 'BV (Bureau Veritas)', 'CCS (China Classification Society)', 'CRS (Croatian Register of Shipping)', 'DNV', 'IRS (Indian Register of Shipping)', 'KR (Korean Register of Shipping)', "LR (Lloyd's Register)", 'NK (Nippon Kaiji Kyokai)', 'PRS (Polish Register of Shipping)', 'RINA', 'RS (Russian Maritime Register of Shipping)'];
const CEMT = ['0: Smaller vessels', 'I: Gross Finnow / Barge', 'II: Kampine-Barge', 'III: Hagenaar', 'III: Dortmund-Ems Canal vessel', 'III: Extended Dortmund-Ems Canal vessel', 'IVa: Rhine class / Rhine-Herne Canal vessel', 'IVa: Extended Rhine-Herne Canal vessel', 'Va: Large Rhine Class', 'Va: Extended Rhine class', 'Vb: 1x2 convoy', 'VIa: 2x1 convoy M10', 'VIa: 2x1 convoy M11', 'VIa: Large tanker (Rhine-max)', 'VIb: Push convoy 2×2 side by side', 'VIc: Push convoy 3×2 side by side', 'VIIa: Push convoy 2×3 side by side'];
const CO2 = ['May be shared, including ENI number', 'May be shared anonymously', 'May not be shared (no incentives can be provided)', 'CO2 emissions are not registered yet'];

const seaAddress = (p: string): FormField[] => [
  { key: `${p}Street`, label: 'Street address' }, { key: `${p}Line2`, label: 'Address line 2' }, { key: `${p}City`, label: 'City' },
  { key: `${p}State`, label: 'State / province / region' }, { key: `${p}Postcode`, label: 'ZIP / postal code' }, { key: `${p}Country`, label: 'Country', type: 'country' },
];
const inlandAddress = (p: string, when?: FormField['when']): FormField[] => [
  { key: `${p}Street`, label: 'Street', req: true, when }, { key: `${p}Number`, label: 'House number', when }, { key: `${p}City`, label: 'City', req: true, when },
  { key: `${p}Postcode`, label: 'Postal code', req: true, when }, { key: `${p}Country`, label: 'Country', type: 'country', req: true, when },
];
const engines = (p: string): FormField[] => [
  { key: `${p}Total`, label: 'Total number', type: 'whole' }, { key: `${p}Ccr`, label: 'Meet CCR-II', type: 'whole', hint: 'Number that meets the CCR-II requirements, original or treated.' },
  { key: `${p}Treated`, label: 'Treated exhaust', type: 'whole', hint: 'Number with treated exhaust emissions.' },
];
const vessel = (f: FormAnswers) => f.type !== 'terminal';
const passengers = (f: FormAnswers) => f.type === 'cruise' || f.type === 'ferry';
const otherOwner = (f: FormAnswers) => f.get('ownSame') === 'No';
const otherInvoice = (f: FormAnswers) => f.get('invoiceTo') === INVOICE_TO[2];
export const INVOICE_TO = ['Same as manager', 'Same as owner', 'Other'] as const;

const FROM_COMPANY = 'Filled in from the company, when it is known. A change here is kept with this ship; change the company itself on the Companies page.';

export const SHIP_FORM: Record<SchemeKey, FormSection[]> = {
  sea: [
    { title: 'The ship', groups: [
      { fields: [
        { key: '@name', label: 'Ship name', req: true }, { key: '@flag', label: 'Flag' }, { key: '@ref', label: 'IMO number', req: true }, { key: '@type', label: 'Ship type', req: true },
        { key: 'delivered', label: 'Delivery date', type: 'date' }, { key: 'classSociety', label: 'Classification society', type: 'select', options: CLASS_SOCIETIES },
        { key: '@owner', label: 'Registered owner' }, { key: '@company', label: 'ISM manager', req: true, hint: 'The company this ship is registered under.' },
        { key: 'gt', label: 'Gross tonnage', type: 'whole', hint: 'I.T.C. ’69. Also used by the tariff rules for invoices.' }, { key: 'dwt', label: 'Deadweight', type: 'whole' },
        { key: 'shipEmail', label: 'Ship’s email address', type: 'email' },
      ] },
      { title: 'In the last 2 years, has the vessel been', fields: [
        { key: 'detained', label: 'Detained by Port State Control?', type: 'choice', options: YES_NO, hint: 'For cross reference only: no immediate influence on the certification.' },
        { key: 'violations', label: 'Involved in environmental or safety violations?', type: 'choice', options: YES_NO, hint: 'For cross reference only: no immediate influence on the certification.' },
        { key: 'incident', label: 'Involved in an incident?', type: 'choice', options: YES_NO, hint: 'For cross reference only: no immediate influence on the certification.' },
      ] },
      { fields: [{ key: 'applicationRemark', label: 'Remarks', type: 'long', wide: true, hint: 'Sister vessels, preferred date of the ship survey or office audit.' }] },
    ] },
    { title: 'The applicant', hint: 'With an email address, this person becomes the ship’s main contact.', groups: [{ fields: [
      { key: 'appFirst', label: 'First name' }, { key: 'appLast', label: 'Last name' }, { key: 'appTitle', label: 'Title' }, { key: 'appEmail', label: 'Email', type: 'email' },
      { key: 'appDept', label: 'Department name' }, { key: 'appDeptEmail', label: 'Department email', type: 'email' }, { key: 'appPhone', label: 'Telephone', type: 'tel' }, { key: 'appPhone2', label: 'Second telephone', type: 'tel' },
      { key: 'coWebsite', label: 'Website' },
    ] }] },
    { title: 'Address details', hint: FROM_COMPANY, groups: [
      { fields: [{ key: 'coCertified', label: 'Is the company Green Award certified?', type: 'choice', options: YES_NO, wide: true, hint: 'If not, an office audit is needed before a ship survey can take place.' }] },
      { title: 'Street address', fields: seaAddress('co') }, { title: 'Postal address', fields: seaAddress('post') },
    ] },
    { title: 'Invoicing details', hint: 'Only when invoices for this ship go to another address than the company’s.', groups: [{ fields: [
      { key: 'invCompany', label: 'Company name on the invoice', hint: 'Left empty, the invoice is made out to the company.' }, { key: 'invContact', label: 'Contact person' }, ...seaAddress('inv'), { key: '@invoiceEmails', label: 'Invoice email' }, { key: 'invVat', label: 'VAT number' },
      { key: 'invRemark', label: 'Remarks', type: 'long', wide: true, hint: 'Any specific requests for the address or invoicing.' },
    ] }] },
  ],
  inland: [
    { title: 'A. The vessel', groups: [{ fields: [
      { key: '@name', label: 'Name', req: true }, { key: '@ref', label: 'ENI number', req: true }, { key: '@homePort', label: 'Home port', req: true }, { key: '@flag', label: 'Country', req: true }, { key: '@type', label: 'Vessel type', req: true },
      { key: 'pushedBarge', label: 'Name of pushed barge', when: (f) => f.type === 'push', hint: 'If there is a connection with the main barge.' },
      { key: 'tonnage', label: 'Max. tons deadweight', type: 'whole', req: true, when: (f) => vessel(f) && !passengers(f) }, { key: 'passengers', label: 'Max. number of passengers', type: 'whole', req: true, when: passengers },
      { key: 'cemt', label: 'CEMT class', type: 'select', options: CEMT, req: true, when: vessel }, { key: '@built', label: 'Delivery year', req: true, when: vessel },
      { key: 'shipEmail', label: 'Email address on board', type: 'email', req: true, when: vessel }, { key: 'boardPhone', label: 'Phone number on board', type: 'tel', req: true, when: vessel },
      { key: 'boardFirst', label: 'Contact person on board: first name', when: vessel }, { key: 'boardLast', label: 'Contact person on board: last name', when: vessel },
      { key: 'insurance', label: 'Insurance company', req: true, when: vessel },
    ] }] },
    { title: 'Engines', groups: [
      { title: 'Propulsion engines', three: true, when: vessel, fields: engines('engMain') }, { title: 'Thrusters', three: true, when: vessel, fields: engines('engThrust') }, { title: 'Auxiliary engines', three: true, when: vessel, fields: engines('engAux') },
      { when: vessel, fields: [{ key: 'ccr2', label: 'Do all engines meet at least the CCR2 requirement for NOx and PM (original or treated)?', type: 'choice', options: YES_NO, req: true, wide: true }] },
      { title: 'Engines’ power and operating hours', when: (f) => vessel(f) && f.get('ccr2') === 'No', fields: [{ key: '@engines', label: 'Engines', wide: true }, { key: 'engMore', label: 'More engines', type: 'long', wide: true, hint: 'Application, power in kW and operating hours a year.' }] },
    ] },
    { title: 'B. The applicant', hint: FROM_COMPANY, groups: [
      { fields: [
        { key: '@company', label: 'Company name', req: true, hint: 'The manager: the company this vessel is registered under.' }, { key: 'appFirst', label: 'Contact person: first name', req: true, hint: 'This person becomes the main contact.' }, { key: 'appLast', label: 'Contact person: last name', req: true },
        ...inlandAddress('co'), { key: 'coPhone', label: 'Phone number', type: 'tel', req: true }, { key: 'coEmail', label: 'Email address', type: 'email', req: true },
        { key: 'coVat', label: 'VAT number', req: true }, { key: 'coReg', label: 'Company registration number', req: true, hint: 'Chamber of Commerce registration number.' },
        { key: 'prefDate', label: 'Preferred inspection date', type: 'date' }, { key: 'prefPlace', label: 'Preferred place of inspection' },
      ] },
    ] },
    { title: 'C. The owner', groups: [{ fields: [
      { key: 'ownSame', label: 'Is the owner the same as the manager?', type: 'choice', options: YES_NO, req: true, wide: true, hint: 'The owner is also listed on the Green Award certificate.' },
      { key: '@owner', label: 'Company name', req: true, when: otherOwner }, ...inlandAddress('own', otherOwner), { key: 'ownVat', label: 'VAT number', req: true, when: otherOwner }, { key: 'ownReg', label: 'Company registration number', req: true, when: otherOwner },
    ] }] },
    { title: 'D. Invoice address', groups: [{ fields: [
      { key: 'invoiceTo', label: 'The invoice address is', type: 'choice', options: INVOICE_TO, req: true, wide: true },
      { key: 'invCompany', label: 'Company name', req: true, when: otherInvoice }, ...inlandAddress('inv', otherInvoice),
      { key: '@invoiceEmails', label: 'Email address', req: true, when: otherInvoice }, { key: 'invVat', label: 'VAT number', req: true, when: otherInvoice }, { key: 'invReg', label: 'Company registration number', req: true, when: otherInvoice },
    ] }] },
    { title: 'E. CO2 registration', groups: [{ when: vessel, fields: [{ key: 'co2Share', label: 'CO2 data', type: 'choice', options: CO2, req: true, wide: true }] }] },
  ],
};

/** The fields shown now: sections and groups without any are left out. */
export const shownForm = (scheme: SchemeKey, f: FormAnswers): FormSection[] => SHIP_FORM[scheme]
  .map((s) => ({ ...s, groups: s.groups.filter((g) => !g.when || g.when(f)).map((g) => ({ ...g, fields: g.fields.filter((x) => !x.when || x.when(f)) })).filter((g) => g.fields.length) }))
  .filter((s) => s.groups.length);

const FORM_KEYS = Object.fromEntries((['sea', 'inland'] as const).map((k) => [k, new Set(SHIP_FORM[k].flatMap((s) => s.groups.flatMap((g) => g.fields.map((x) => x.key))))])) as Record<SchemeKey, Set<string>>;
export const inForm = (scheme: SchemeKey, key: string) => FORM_KEYS[scheme].has(key);
/** What the console keeps next to the website's form, such as the certification history: shown when a ship is edited. */
export const moreGroups = (scheme: SchemeKey) => SHIP_GROUPS[scheme].map((g) => ({ ...g, fields: g.fields.filter((x) => !FORM_KEYS[scheme].has(x.key)) })).filter((g) => g.fields.length);

/** What is known of the company, for the address and applicant fields of the form. */
export function fromCompany(c: Company | undefined): Record<string, string> {
  if (!c) return {};
  const a = parseAddress(c.address, c.country), p = parseAddress(c.postalAddress, c.country);
  const out: Record<string, string | null | undefined> = {
    coStreet: a.line1, coLine2: a.line2, coState: a.line3, coCity: a.city, coPostcode: a.postcode, coCountry: c.country, coPhone: c.phone, coEmail: c.email, coVat: c.vat, coReg: c.registration, coWebsite: c.website,
    postStreet: p.line1, postLine2: p.line2, postState: p.line3, postCity: p.city, postPostcode: p.postcode,
  };
  return Object.fromEntries(Object.entries(out).filter((e): e is [string, string] => !!e[1]));
}

/** The six engine rows: power × hours, and each engine's share of the total. */
export function engineRows(get: (k: string) => string) {
  const rows = ENGINE_ROWS.map((n) => ({ n, use: get(`eng${n}Use`), kw: get(`eng${n}Kw`), hours: get(`eng${n}Hours`), kwh: Number(get(`eng${n}Kw`) || 0) * Number(get(`eng${n}Hours`) || 0) }));
  const total = rows.reduce((s, r) => s + r.kwh, 0);
  return rows.map((r) => ({ ...r, share: total && r.kwh ? Math.round((r.kwh / total) * 1000) / 10 : 0 }));
}

/** The answers of the form that the ship's data does not show elsewhere: only the ones filled in. */
export function formAnswers(scheme: SchemeKey, details: Record<string, string>, showDate: (iso: string) => string): { title: string; rows: [string, string][] }[] {
  const known = new Set(SHIP_GROUPS[scheme].flatMap((g) => g.fields.map((x) => x.key)));
  return SHIP_FORM[scheme].map((s) => ({ title: s.title.replace(/^[A-E]\. /, ''), rows: s.groups.flatMap((g) => g.fields.flatMap((x): [string, string][] => {
    if (x.key === '@engines') return engineRows((k) => details[k] ?? '').filter((r) => r.use || r.kwh).map((r) => [`Engine ${r.n}`, [r.use, r.kw && `${r.kw} kW`, r.hours && `${r.hours} hours a year`, r.share && `${r.share}%`].filter(Boolean).join(' · ')]);
    const v = details[x.key];
    if (x.key.startsWith('@') || known.has(x.key) || !v) return [];
    const label = g.title && !/^(In the last|Street address)/.test(g.title) ? `${g.title}: ${x.label.toLowerCase()}` : x.label;
    return [[label, x.type === 'date' ? showDate(v) : v]];
  })) })).filter((s) => s.rows.length);
}
