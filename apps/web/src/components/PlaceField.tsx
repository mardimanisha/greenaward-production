'use client';

import { useMemo, useState } from 'react';
import { FieldTip } from './InfoTip';
import { countriesWith, portsWith } from '@/lib/ports';
import { useOps } from '@/lib/ops-store';
import { usePlatform } from '@/lib/platform';
import { can } from '@/lib/access';

export interface PlaceValue { port: string; cc: string }

const OTHER = '__other';

/**
 * Place of an audit as two fields, Country then Port: the port list shows only the ports of the chosen country.
 * Both have an "Other" choice to type the value in, for a country or port that is not on the list (or an office).
 * Renders the two fields side by side, or as two cells when `cells` is set, so a parent grid can place them.
 */
export function PlaceField({ id, value, onChange, hint, cells }: { id: string; value: PlaceValue; onChange: (v: PlaceValue) => void; hint?: string; cells?: boolean }) {
  const cc = value.cc.trim().toUpperCase();
  const { ops, save } = useOps();
  const { user } = usePlatform();
  /* An administrator can add a typed port or country to the list, so it is offered next time. */
  const admin = can(user, 'checklists.manage');
  const PORTS = useMemo(() => portsWith(ops.places), [ops.places]);
  const COUNTRIES = useMemo(() => countriesWith(ops.places), [ops.places]);
  const countries = useMemo(
    () => [...new Set([...PORTS.map((p) => p.cc), ...Object.keys(ops.places?.countries ?? {})])].map((c) => ({ cc: c, name: COUNTRIES[c] ?? c })).sort((a, b) => a.name.localeCompare(b.name)),
    [PORTS, COUNTRIES, ops.places],
  );
  const listedCountry = countries.some((c) => c.cc === cc);
  const ports = useMemo(() => PORTS.filter((p) => p.cc === cc).sort((a, b) => a.name.localeCompare(b.name)), [cc, PORTS]);
  const [countryName, setCountryName] = useState('');
  const addToList = () => {
    const port = value.port.trim();
    if (!/^[A-Z]{2}$/.test(cc) || !port) return;
    save((o) => ({ ...o, places: {
      ports: [...(o.places?.ports ?? []), { name: port, cc }],
      countries: { ...(o.places?.countries ?? {}), ...(!COUNTRIES[cc] || countryName.trim() ? { [cc]: countryName.trim() || cc } : {}) },
    } }));
    setCountryManual(false);
    setPortManual(false);
  };
  const listedPort = ports.some((p) => p.name === value.port);
  const [countryManual, setCountryManual] = useState(!!cc && !listedCountry);
  const [portManual, setPortManual] = useState(!!value.port && !listedPort);
  const typedPort = countryManual || portManual;
  const badCode = !!cc && !/^[A-Z]{2}$/.test(cc);

  const country = (
    <div className="field">
      <label htmlFor={`${id}-country`}>Country</label>
      <select
        className="input" id={`${id}-country`}
        value={countryManual ? OTHER : listedCountry ? cc : ''}
        onChange={(e) => {
          const v = e.target.value;
          const manual = v === OTHER;
          setCountryManual(manual);
          setPortManual(manual);
          // A new country clears the port: it belonged to the country before.
          onChange({ port: '', cc: manual ? '' : v });
        }}
      >
        <option value="">Not decided yet</option>
        {countries.map((c) => <option key={c.cc} value={c.cc}>{c.name} ({c.cc})</option>)}
        <option value={OTHER}>Other: type the country code in</option>
      </select>
      {countryManual ? (
        <input
          className="input mono" id={`${id}-cc`} aria-label="Country code" value={value.cc} maxLength={2} placeholder="Two letters, for example NL"
          aria-invalid={badCode} style={{ textTransform: 'uppercase', marginTop: 8 }} autoFocus
          onChange={(e) => onChange({ ...value, cc: e.target.value.replace(/[^A-Za-z]/g, '').toUpperCase() })}
        />
      ) : null}
      {countryManual ? <span className="hint">{badCode ? 'The country code is two letters, for example NL or DE.' : cc && COUNTRIES[cc] ? `${COUNTRIES[cc]}.` : 'ISO 3166 country code.'}</span> : null}
    </div>
  );

  const port = (
    <div className="field">
      <label htmlFor={`${id}-port`}>Port</label>
      {countryManual ? null : (
        <select
          className="input" id={`${id}-port`} disabled={!cc}
          value={portManual ? OTHER : listedPort ? value.port : ''}
          onChange={(e) => {
            const v = e.target.value;
            setPortManual(v === OTHER);
            onChange({ ...value, port: v === OTHER ? '' : v });
          }}
        >
          <option value="">{cc ? 'Choose a port' : 'Choose a country first'}</option>
          {ports.map((p) => <option key={p.name} value={p.name}>{p.name}</option>)}
          {cc ? <option value={OTHER}>Other: type the port in</option> : null}
        </select>
      )}
      {typedPort ? (
        <input
          className="input" id={countryManual ? `${id}-port` : `${id}-port-text`} aria-label="Port name" value={value.port} maxLength={180}
          placeholder="Port, berth or office" style={countryManual ? undefined : { marginTop: 8 }} autoFocus={portManual && !countryManual}
          onChange={(e) => onChange({ ...value, port: e.target.value })}
        />
      ) : null}
      {typedPort && admin && value.port.trim() && /^[A-Z]{2}$/.test(cc) && !ports.some((p) => p.name.toLowerCase() === value.port.trim().toLowerCase()) ? (
        <span style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          {!COUNTRIES[cc] ? <input className="input" id={`${id}-cname`} aria-label="Country name" placeholder="Country name" value={countryName} onChange={(e) => setCountryName(e.target.value)} style={{ maxWidth: 200 }} /> : null}
          <button type="button" className="btn sm" onClick={addToList}>Add {value.port.trim()} to the list</button>
        </span>
      ) : null}
      {hint ? <FieldTip>{hint}</FieldTip> : null}
    </div>
  );

  return cells ? <>{country}{port}</> : <div className="grid-pair">{country}{port}</div>;
}
