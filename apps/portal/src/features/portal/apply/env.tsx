'use client';

import { useRouter } from 'next/navigation';
import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { api, apiConfigured, confirmError, newPasswordError } from '@gaf/auth';
import { Field, PasswordField } from '@gaf/ui';
import { usePortal } from '@/components/PortalShell';
import { certState, LIVE, sendApplication, submitApplication, type Certificate, type FormSection, type Organisation, type Vessel } from '@/lib/data';
import { openWaste } from '@/lib/ship-waste';
import type { Workspace } from '@/lib/workspaces';
import { email, personName, Row, Section, text, type Errors } from './parts';

/*
 * Where an application form is filled in: inside the portal (signed in, the company's ships known), or on the public
 * registration page (no account yet; the form ends with a "Your account" page). The forms are the same.
 */

/** What a form hands over when it is sent. */
export interface Submission {
  vessel: { id?: string; name: string; ref: string; type: string; flag: string; built: string; homePort?: string; programme: string; details?: Record<string, string | undefined> };
  files: string[];
  contact: string;
  officeNeeded: boolean;
  form: FormSection[];
  answers: Record<string, string>;
  company: {
    name: string; country?: string; address?: string; postalAddress?: string; invoiceAddress?: string; invoiceEmail?: string;
    vat?: string; registration?: string; website?: string; phone?: string; email?: string;
  };
  account?: { firstName: string; lastName: string; email: string; password: string; jobTitle?: string; phone?: string };
}

export interface ApplyEnv {
  W: Workspace;
  /** Ships in the account (none when registering). */
  vessels: Vessel[];
  /** Ids of the ships with an open Ship Waste module application. */
  openWaste: Set<string>;
  /** Sea: the company's office certificate. */
  office?: Certificate;
  org: Organisation;
  me: { name: string; email: string };
  /** Registering: no account yet. */
  register: boolean;
  cancelHref: string;
  /** Sends the application; throws with a message to show when it is refused. */
  submit: (s: Submission) => Promise<void>;
}

const Ctx = createContext<ApplyEnv | null>(null);

export function useApplyEnv(): ApplyEnv {
  const c = useContext(Ctx);
  if (!c) throw new Error('useApplyEnv is used outside an ApplyEnvProvider');
  return c;
}

export const ApplyEnvProvider = ({ env, children }: { env: ApplyEnv; children: ReactNode }) => <Ctx.Provider value={env}>{children}</Ctx.Provider>;

/* ---------- to the API ---------- */

const tidy = (s?: string) => (s?.trim() ? s.trim() : undefined);
const tidyPhone = (s?: string) => tidy(s?.replace(/\./g, ' '));
const tidyVat = (s?: string) => tidy(s?.replace(/[\s.-]/g, '').toUpperCase());
const SECRET = /password/i;

/** The application as the API takes it (SubmitApplicationDto). */
export function toApiApplication(s: Submission) {
  const built = Number(s.vessel.built);
  const details = Object.fromEntries(Object.entries(s.vessel.details ?? {}).filter(([, x]) => x && x.trim()).map(([k, x]) => [k, x!.trim()]));
  return {
    vessel: s.vessel.id ? { id: s.vessel.id } : {
      name: s.vessel.name.trim(), ref: s.vessel.ref.trim(), type: s.vessel.type, flag: tidy(s.vessel.flag),
      built: Number.isInteger(built) && built >= 1850 ? built : undefined, homePort: tidy(s.vessel.homePort), details,
    },
    programme: s.vessel.programme,
    answers: Object.fromEntries(Object.entries(s.answers).filter(([k]) => !SECRET.test(k))),
    form: s.form,
    contactName: tidy(s.contact),
    files: s.files.length ? s.files.map((name) => ({ name })) : undefined,
  };
}

/** The registration as the API takes it (RegisterDto). */
export function toApiRegistration(s: Submission) {
  const a = s.account!;
  const c = s.company;
  return {
    account: { firstName: a.firstName.trim(), lastName: a.lastName.trim(), email: a.email.trim(), password: a.password, jobTitle: tidy(a.jobTitle), phone: tidyPhone(a.phone) },
    company: {
      name: c.name.trim(), country: tidy(c.country), address: tidy(c.address), postalAddress: tidy(c.postalAddress), invoiceAddress: tidy(c.invoiceAddress),
      invoiceEmail: tidy(c.invoiceEmail), vat: tidyVat(c.vat), registration: tidy(c.registration), website: tidy(c.website), phone: tidyPhone(c.phone), email: tidy(c.email),
    },
    application: toApiApplication(s),
  };
}

/** Inside the portal: the signed-in company's ships, and sending to the API (or the sample store). */
export function PortalApplyEnv({ cancelHref, children }: { cancelHref?: string; children: ReactNode }) {
  const { W, d, all, session } = usePortal();
  const router = useRouter();
  const env = useMemo<ApplyEnv>(() => {
    const office = d.certificates.find((c) => c.vesselId === null && certState(c) !== 'expired');
    return {
      W, vessels: d.vessels, openWaste: new Set(d.vessels.filter((v) => openWaste(d, v.id)).map((v) => v.id)), office, org: all.organisation, me: { name: session.name ?? '', email: session.email }, register: false,
      cancelHref: cancelHref ?? `/${W.key}/applications/`,
      submit: async (s) => {
        if (LIVE) await sendApplication(W.key, toApiApplication(s));
        else submitApplication(W.key, { vessel: s.vessel, files: s.files, contact: s.contact, officeNeeded: s.officeNeeded, form: s.form });
        router.push(`/${W.key}/applications/`);
      },
    };
  }, [W, d, all, session, router, cancelHref]);
  return <ApplyEnvProvider env={env}>{children}</ApplyEnvProvider>;
}

/** Remembered for the "check your email" page, without putting the address in the link. */
export const REGISTERED = 'gaf-portal-registered';

/** On the registration page: no account yet. */
export function RegisterApplyEnv({ W, children }: { W: Workspace; children: ReactNode }) {
  const router = useRouter();
  const env = useMemo<ApplyEnv>(() => ({
    W, vessels: [], openWaste: new Set(), org: { name: '', country: '', address: '', doc: '', contacts: [] }, me: { name: '', email: '' }, register: true, cancelHref: '/register/',
    submit: async (s) => {
      let result: { ref?: string; access?: string } = {};
      // Without the API (sample mode) nothing is stored; the confirmation page is shown as it would be.
      if (apiConfigured) result = await api<{ ref: string; access: string }>(`/portal/register/${W.key}`, { method: 'POST', body: toApiRegistration(s) });
      try { sessionStorage.setItem(REGISTERED, JSON.stringify({ email: s.account!.email.trim(), ref: result.ref, access: result.access, scheme: W.key, ship: s.vessel.name })); } catch { /* storage blocked */ }
      router.push('/register/sent/');
    },
  }), [W, router]);
  return <ApplyEnvProvider env={env}>{children}</ApplyEnvProvider>;
}

/* ---------- the "Your account" page ---------- */

export const ACCOUNT_LABELS: Record<string, string> = {
  accCompany: 'Company name', accFirst: 'First name', accLast: 'Last name', accEmail: 'Email', accPassword: 'Password', accPassword2: 'Repeat password',
};

export function accountErrors(v: Record<string, string>, askCompany: boolean): Errors {
  return {
    accCompany: askCompany ? text(v.accCompany, 'the company name', { min: 2, max: 120, required: true }) : undefined,
    accFirst: personName(v.accFirst, 'your first name', true),
    accLast: personName(v.accLast, 'your last name', true),
    accEmail: email(v.accEmail, 'your email address', true),
    accPassword: newPasswordError(v.accPassword ?? ''),
    accPassword2: confirmError(v.accPassword ?? '', v.accPassword2 ?? ''),
  };
}

export function AccountPage({ v, set, errors, askCompany }: { v: Record<string, string>; set: (k: string) => (x: string) => void; errors: Errors; askCompany: boolean }) {
  const f = (k: string) => ({ id: k, value: v[k] ?? '', onChange: (e: { target: { value: string } }) => set(k)(e.target.value), error: errors[k] });
  return (
    <Section title="Your account" intro="With this account you log in to the Green Award client portal to follow your application, and later your audits, certificates and invoices. We send a link to your email address to confirm it.">
      {askCompany ? <Field {...f('accCompany')} label="Company name" hint="The company that applies (the ISM manager or DOC holder)" autoComplete="organization" maxLength={120} /> : null}
      <Row>
        <Field {...f('accFirst')} label="First name" autoComplete="given-name" />
        <Field {...f('accLast')} label="Last name" autoComplete="family-name" />
      </Row>
      <Field {...f('accEmail')} label="Email" type="email" autoComplete="email" hint="You log in with this address" />
      <Row>
        <PasswordField id="accPassword" label="Password" value={v.accPassword ?? ''} onChange={set('accPassword')} error={errors.accPassword} autoComplete="new-password" showRules />
        <PasswordField id="accPassword2" label="Repeat password" value={v.accPassword2 ?? ''} onChange={set('accPassword2')} error={errors.accPassword2} autoComplete="new-password" />
      </Row>
    </Section>
  );
}
