'use client';

import { Fragment, useState } from 'react';
import type { SchemeKey } from '@gaf/checklist-schema';
import { FieldTip, InfoTip } from '@/components/InfoTip';
import { LocalOnly } from '@/components/LocalOnly';
import { Modal } from '@/components/Modal';
import { Req } from '@/components/Req';
import type { Company } from '@/lib/api-data';
import { allCountries, codeOf, countryName } from '@/lib/countries';
import type { ShipType } from '@/lib/schemes';
import { ENGINE_USES, engineRows, fromCompany, inForm, moreGroups, shownForm, type FormField } from '@/lib/ship-form';
import { EMAIL, EMAIL_HELP, EmailList, VAT, VAT_HELP } from './Fields';

export interface ShipDraft { id?: string; name: string; ref: string; type: string; companyId: string; newCompany: string; flag: string; built: string; homePort: string; owner: string; active: boolean; invoiceEmails: string[] }
type Details = Record<string, string>;

/**
 * Register or edit a ship with the fields of the application form on greenaward.org (lib/ship-form.ts). `details` holds
 * the fields the register itself has no place for. `onSave` gets the ones that were asked for this ship.
 */
export function ShipForm({ scheme, unit, audits, shipTypes, companies, companyLabel, ship, details, tools, codes, busy, refProblem, onShip, onDetails, onSave, onClose, children }: {
  scheme: SchemeKey; unit: string; audits: string; shipTypes: ShipType[];
  companies: Company[]; companyLabel: (c: Company) => string;
  ship: ShipDraft; details: Details;
  /** False while the API does not take the owner, status and invoice emails yet. */
  tools: boolean;
  /** The register writes flags as country codes instead of names. */
  codes: boolean;
  busy: boolean; refProblem?: string;
  onShip: (s: ShipDraft) => void; onDetails: (d: Details) => void;
  onSave: (all: Details) => void; onClose: () => void;
  children?: React.ReactNode;
}) {
  const [tried, setTried] = useState(false);
  const fresh = !ship.id;
  const known = fromCompany(companies.find((c) => c.id === ship.companyId));
  const get = (k: string) => details[k] ?? known[k] ?? '';
  const set = (k: string, v: string) => onDetails({ ...details, [k]: v });
  const f = (k: 'name' | 'ref' | 'type' | 'companyId' | 'newCompany' | 'flag' | 'built' | 'homePort' | 'owner', v: string) => onShip({ ...ship, [k]: v });
  const terminal = ship.type === 'terminal';
  const sections = shownForm(scheme, { type: ship.type, get });
  const noun = unit.toLowerCase();

  /** Everything the form asks for when registering; an existing ship only has to keep what the register needs. */
  const CORE = ['@name', '@ref', '@type', '@company'];
  const needed = (x: FormField) => !!x.req && (fresh || CORE.includes(x.key));
  const idOf = (x: FormField) => ({ '@name': 'sh-name', '@ref': 'sh-ref', '@type': 'sh-type', '@company': ship.companyId === 'new' ? 'sh-newco' : 'sh-co', '@owner': 'sh-owner', '@flag': 'sh-flag', '@homePort': 'sh-port', '@built': 'sh-built', '@invoiceEmails': 'sh-inv-0', '@engines': 'sh-eng' } as Record<string, string>)[x.key] ?? `sd-${x.key}`;
  const valueOf = (x: FormField) => {
    switch (x.key) {
      case '@name': return ship.name.trim(); case '@ref': return ship.ref.trim(); case '@type': return ship.type; case '@owner': return ship.owner.trim();
      case '@company': return ship.companyId === 'new' ? ship.newCompany.trim() : ship.companyId;
      case '@flag': return ship.flag.trim(); case '@homePort': return ship.homePort.trim(); case '@built': return ship.built; case '@invoiceEmails': return ship.invoiceEmails.map((e) => e.trim()).find(Boolean) ?? '';
      default: return get(x.key).trim();
    }
  };
  const problemOf = (x: FormField): string | undefined => {
    if (!tools && (x.key === '@owner' || x.key === '@invoiceEmails')) return undefined;
    const v = valueOf(x);
    if (!v) return needed(x) ? 'Fill in this field.' : undefined;
    if (x.key === '@ref') return refProblem;
    if ((x.key === '@name' || (x.key === '@company' && ship.companyId === 'new')) && v.length < 2) return 'Enter at least 2 characters.';
    if (x.key === '@built' && (Number(v) < 1850 || Number(v) > 2100)) return 'Enter a year, like 2012.';
    if (!x.key.startsWith('@') && details[x.key] === undefined) return undefined; // the company's, as it is on the register
    if (x.type === 'email' && !EMAIL.test(v)) return EMAIL_HELP;
    if (/Vat$/.test(x.key) && !VAT.test(v)) return VAT_HELP;
    return undefined;
  };
  const fields = sections.flatMap((s) => s.groups.flatMap((g) => g.fields));
  const badMail = ship.invoiceEmails.findIndex((e) => e.trim() && !EMAIL.test(e.trim()));
  const wrong = fields.filter(problemOf);
  const mailShown = fields.some((x) => x.key === '@invoiceEmails');

  const submit = () => {
    const first = wrong[0] ? idOf(wrong[0]) : mailShown && badMail >= 0 ? `sh-inv-${badMail}` : null;
    if (first) { setTried(true); setTimeout(() => { const el = document.getElementById(first); el?.focus(); el?.scrollIntoView({ block: 'center' }); }); return; }
    /* A field that is not asked for this ship type or answer is not saved. */
    const shown = new Set(fields.map((x) => x.key));
    onSave(Object.fromEntries(Object.entries(details).filter(([k]) => (/^eng\d/.test(k) ? shown.has('@engines') : shown.has(k) || !inForm(scheme, k)))));
  };

  const countrySelect = (id: string, value: string, onChange: (v: string) => void, useCodes: boolean, more: object) => {
    const cc = value ? codeOf(value) : null;
    return (
      <select className="input" id={id} value={cc ?? value} onChange={(e) => onChange(!e.target.value || useCodes ? e.target.value : countryName(e.target.value))} {...more}>
        <option value="">Select country</option>
        {value && !cc ? <option value={value}>{value}</option> : null}
        {allCountries().map((c) => <option key={c.cc} value={c.cc}>{c.name}</option>)}
      </select>
    );
  };

  const field = (x: FormField) => {
    if (!tools && (x.key === '@owner' || x.key === '@invoiceEmails')) return null;
    const id = idOf(x), req = needed(x), problem = tried ? problemOf(x) : undefined;
    const more = { required: req, 'aria-invalid': !!problem, 'aria-describedby': problem ? `${id}-error` : undefined };
    const error = problem ? <span className="pill bad" role="alert" id={`${id}-error`} style={{ justifySelf: 'start' }}>{problem}</span> : null;
    if (x.key === '@invoiceEmails') {
      return <div key={x.key}><EmailList id="sh-inv" label={x.label} required={req} values={ship.invoiceEmails} onChange={(l) => onShip({ ...ship, invoiceEmails: l })} tried={tried} />{problem && badMail < 0 ? error : null}</div>;
    }
    if (x.key === '@engines') return <EngineRows key={x.key} get={get} set={set} />;
    const label = x.key === '@ref' && terminal ? 'Site ID' : x.key === '@homePort' && terminal ? 'Place' : x.label;
    const cls = `field${x.wide ? ' sf-wide' : ''}`;
    if (x.type === 'choice') {
      return (
        <fieldset key={x.key} className={`${cls} sf-choice`} aria-describedby={more['aria-describedby']}>
          <legend>{label}{req ? <Req /> : null}{x.hint ? <InfoTip label={`About: ${label}`}>{x.hint}</InfoTip> : null}</legend>
          <div className="sf-options">{x.options!.map((o, i) => <label key={o}><input type="radio" id={i ? undefined : id} name={id} required={req} checked={get(x.key) === o} onChange={() => set(x.key, o)} /> {o}</label>)}</div>
          {error}
        </fieldset>
      );
    }
    const tip = x.key === '@ref' ? (terminal ? 'A terminal has no ENI number: use its Green Award reference, like TRM-0003.' : `${scheme === 'sea' ? 7 : 8} digits.${ship.id ? ' Change it only to correct a mistake.' : ''}`)
      : x.key === '@type' && ship.id ? `Changing the type changes which checklist new ${audits.toLowerCase()} use. ${audits} already planned keep theirs.` : x.hint;
    const v = get(x.key);
    const input = () => {
      switch (x.key) {
        case '@name': return <input className="input" id={id} value={ship.name} onChange={(e) => f('name', e.target.value)} {...more} />;
        case '@ref': return <input className="input mono" id={id} value={ship.ref} disabled={!!ship.id && !tools} onChange={(e) => f('ref', e.target.value)} {...more} />;
        case '@type': return <select className="input" id={id} value={ship.type} onChange={(e) => f('type', e.target.value)} {...more}><option value="">Select type</option>{shipTypes.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>;
        case '@company': return (
          <>
            <select className="input" id="sh-co" value={ship.companyId} onChange={(e) => f('companyId', e.target.value)} {...more}>
              <option value="">Select company</option><option value="new">New company…</option>{companies.map((c) => <option key={c.id} value={c.id}>{companyLabel(c)}</option>)}
            </select>
            {ship.companyId === 'new' ? <input className="input" id="sh-newco" aria-label="New company name" placeholder="Name of the new company" value={ship.newCompany} onChange={(e) => f('newCompany', e.target.value)} {...more} /> : null}
          </>
        );
        case '@owner': return <input className="input" id={id} value={ship.owner} onChange={(e) => f('owner', e.target.value)} {...more} />;
        case '@flag': return countrySelect(id, ship.flag, (c) => f('flag', c), codes, more);
        case '@homePort': return <input className="input" id={id} value={ship.homePort} onChange={(e) => f('homePort', e.target.value)} {...more} />;
        case '@built': return <input className="input" id={id} inputMode="numeric" value={ship.built} onChange={(e) => f('built', e.target.value.replace(/\D/g, '').slice(0, 4))} {...more} />;
      }
      if (x.type === 'country') return countrySelect(id, v, (c) => set(x.key, c), false, more);
      if (x.type === 'long') return <textarea className="input" id={id} rows={2} value={v} onChange={(e) => set(x.key, e.target.value)} {...more} />;
      if (x.type === 'select') return <select className="input" id={id} value={v} onChange={(e) => set(x.key, e.target.value)} {...more}><option value="">Select</option>{v && !x.options!.includes(v) ? <option value={v}>{v}</option> : null}{x.options!.map((o) => <option key={o} value={o}>{o}</option>)}</select>;
      return <input className="input" id={id} type={x.type === 'whole' || !x.type ? 'text' : x.type} inputMode={x.type === 'whole' ? 'numeric' : undefined} autoComplete="off" value={v} onChange={(e) => set(x.key, x.type === 'whole' ? e.target.value.replace(/\D/g, '') : e.target.value)} {...more} />;
    };
    return <div key={x.key} className={cls}><label htmlFor={x.key === '@company' ? 'sh-co' : id}>{label}{req ? <Req /> : null}</label>{input()}{error}{tip ? <FieldTip label={`About: ${label}`}>{tip}</FieldTip> : null}</div>;
  };

  return (
    <Modal title={ship.id ? `Edit ${ship.name || noun}` : `Register a ${noun}`} onClose={onClose}
      tip={<>The same fields as the application form on greenaward.org.<LocalOnly /></>}
      actions={<><button className="btn primary" disabled={busy} onClick={submit}>{ship.id ? 'Save changes' : `Register ${noun}`}</button>{tried && wrong.length ? <span className="hint sf-left" role="status">{wrong.length} {wrong.length === 1 ? 'field needs' : 'fields need'} attention.</span> : null}</>}>
      <div className="rg-form">
        {sections.map((s) => (
          <fieldset className="rg-set" key={s.title}>
            <legend>{s.title}{s.hint ? <InfoTip label={`About: ${s.title}`}>{s.hint}</InfoTip> : null}</legend>
            {s.groups.map((g, i) => (
              <Fragment key={g.title ?? i}>
                {g.title ? <h3 className="sf-sub">{g.title}</h3> : null}
                <div className={g.three ? 'rg-two sf-three' : 'rg-two'}>{g.fields.map(field)}</div>
              </Fragment>
            ))}
          </fieldset>
        ))}
        {ship.id && tools ? (
          <fieldset className="rg-set"><legend>Status</legend><div className="rg-two"><div className="field"><label htmlFor="sh-state">Status</label>
            <select className="input" id="sh-state" value={ship.active ? 'active' : 'inactive'} onChange={(e) => onShip({ ...ship, active: e.target.value === 'active' })}><option value="active">Active</option><option value="inactive">Inactive</option></select>
            <FieldTip>Inactive: no longer takes part. No {audits.toLowerCase()} can be planned.</FieldTip></div></div></fieldset>
        ) : null}
        {ship.id ? (
          <details>
            <summary><b>More {noun} data</b></summary>
            {moreGroups(scheme).map((g) => <section key={g.title} style={{ marginTop: 12 }}><h3 className="small">{g.title}</h3>
              <div className="rg-two" style={{ marginTop: 6 }}>
                {g.fields.map((fd) => (
                  <div className="field" key={fd.key}><label htmlFor={`sd-${fd.key}`}>{fd.label}</label>
                    {fd.type === 'long' ? <textarea className="input" id={`sd-${fd.key}`} rows={2} value={details[fd.key] ?? ''} onChange={(e) => set(fd.key, e.target.value)} />
                      : <input className="input" id={`sd-${fd.key}`} type={fd.type === 'date' ? 'date' : 'text'} inputMode={fd.numeric ? 'decimal' : undefined} value={details[fd.key] ?? ''} onChange={(e) => set(fd.key, fd.numeric ? e.target.value.replace(/[^\d.,]/g, '') : e.target.value)} />}
                    {fd.hint ? <FieldTip>{fd.hint}</FieldTip> : null}</div>
                ))}
              </div></section>)}
          </details>
        ) : null}
        {children}
      </div>
    </Modal>
  );
}

function EngineRows({ get, set }: { get: (k: string) => string; set: (k: string, v: string) => void }) {
  const whole = (v: string) => v.replace(/\D/g, '');
  return (
    <div className="tablewrap sf-wide" id="sh-eng">
      <table className="sf-engines">
        <thead><tr><th>Engine</th><th>Application</th><th>Power (kW)</th><th>Hours a year</th><th>kWh</th><th>Share</th></tr></thead>
        <tbody>{engineRows(get).map((r) => (
          <tr key={r.n}>
            <td>{r.n}</td>
            <td><select className="input" aria-label={`Application of engine ${r.n}`} value={r.use} onChange={(e) => set(`eng${r.n}Use`, e.target.value)}><option value="">Select</option>{ENGINE_USES.map((u) => <option key={u}>{u}</option>)}</select></td>
            <td><input className="input" inputMode="numeric" aria-label={`Power of engine ${r.n} in kW`} value={r.kw} onChange={(e) => set(`eng${r.n}Kw`, whole(e.target.value))} /></td>
            <td><input className="input" inputMode="numeric" aria-label={`Hours a year of engine ${r.n}`} value={r.hours} onChange={(e) => set(`eng${r.n}Hours`, whole(e.target.value))} /></td>
            <td className="num">{r.kwh ? r.kwh.toLocaleString('en-GB') : '–'}</td><td className="num">{r.share ? `${r.share}%` : '–'}</td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}
