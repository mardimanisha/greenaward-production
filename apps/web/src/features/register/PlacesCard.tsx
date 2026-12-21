'use client';

import { useMemo, useState } from 'react';
import { COUNTRIES, PORTS, countriesWith } from '@/lib/ports';
import { useOps } from '@/lib/ops-store';

/**
 * Ports and countries offered when planning an audit. The built-in list cannot be removed; an administrator adds
 * the ports and countries that are missing, and can remove the ones they added. Kept in this browser until the
 * service stores the list.
 */
export function PlacesCard({ remote, toast }: { remote: boolean; toast: (m: string, tone?: 'error') => void }) {
  const { ops, save } = useOps();
  const extra = useMemo(() => ops.places ?? { ports: [], countries: {} }, [ops.places]);
  const names = useMemo(() => countriesWith(extra), [extra]);
  const [cc, setCc] = useState('');
  const [country, setCountry] = useState('');
  const [port, setPort] = useState('');
  const code = cc.trim().toUpperCase();
  const known = !!names[code];
  const [q, setQ] = useState('');
  const all = useMemo(() => [...PORTS.map((p) => ({ ...p, added: false })), ...extra.ports.map((p) => ({ ...p, added: true }))]
    .filter((p) => !q || `${p.name} ${p.cc} ${names[p.cc] ?? ''}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => (names[a.cc] ?? a.cc).localeCompare(names[b.cc] ?? b.cc) || a.name.localeCompare(b.name)), [extra, names, q]);

  const add = () => {
    if (!/^[A-Z]{2}$/.test(code)) { toast('The country code is two letters, for example NL.', 'error'); return; }
    if (!known && !country.trim()) { toast(`${code} is a new country: give its name too.`, 'error'); return; }
    const p = port.trim();
    if (p && [...PORTS, ...extra.ports].some((x) => x.cc === code && x.name.toLowerCase() === p.toLowerCase())) { toast(`${p} is already on the list.`, 'error'); return; }
    save((o) => ({ ...o, places: {
      ports: p ? [...(o.places?.ports ?? []), { name: p, cc: code }] : (o.places?.ports ?? []),
      countries: { ...(o.places?.countries ?? {}), ...(country.trim() && (!COUNTRIES[code] || !known) ? { [code]: country.trim() } : {}) },
    } }));
    toast(p ? `Added ${p}, ${code}. It is offered when planning.` : `Added the country ${country.trim()} (${code}).`);
    setPort(''); setCountry(''); setCc('');
  };
  const remove = (name: string, c: string) => {
    save((o) => ({ ...o, places: { ...o.places, ports: o.places.ports.filter((x) => !(x.cc === c && x.name === name)) } }));
    toast(`Removed ${name} from the list. Audits already planned there keep their place.`);
  };
  const removeCountry = (c: string) => {
    save((o) => {
      const { [c]: _gone, ...rest } = o.places.countries;
      void _gone;
      return { ...o, places: { ports: o.places.ports.filter((x) => x.cc !== c), countries: rest } };
    });
    toast(`Removed the country ${c} and its added ports.`);
  };

  return (
    <section className="card" id="places" style={{ padding: 18, display: 'grid', gap: 12 }} aria-label="Ports and countries">
      <div>
        <h2>Ports and countries</h2>
        <p className="small muted">Offered in the Country and Port boxes when planning. Add a port or country that is missing; ports you added can be removed again.{remote ? ' Kept in this browser for now: other people see the additions once the Green Award service stores them.' : ''}</p>
      </div>
      <form style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'end' }} onSubmit={(e) => { e.preventDefault(); add(); }} aria-label="Add a port or country">
        <div className="field"><label htmlFor="pl-cc">Country code</label><input id="pl-cc" className="input mono" maxLength={2} style={{ width: 90, textTransform: 'uppercase' }} placeholder="NL" value={cc} onChange={(e) => setCc(e.target.value.replace(/[^A-Za-z]/g, ''))} /></div>
        <div className="field"><label htmlFor="pl-country">Country name{known ? '' : ' (new country)'}</label><input id="pl-country" className="input" placeholder={known ? names[code] : 'e.g. Estonia'} value={country} disabled={known && !!COUNTRIES[code]} onChange={(e) => setCountry(e.target.value)} /></div>
        <div className="field"><label htmlFor="pl-port">Port (optional)</label><input id="pl-port" className="input" placeholder="e.g. Tallinn" value={port} onChange={(e) => setPort(e.target.value)} /></div>
        <button type="submit" className="btn primary">Add</button>
      </form>
      {Object.keys(extra.countries).length ? (
        <div className="chips" aria-label="Countries you added">
          {Object.entries(extra.countries).map(([c, n]) => <span key={c} className="tag">{n} ({c}) <button type="button" className="btn sm ghost" aria-label={`Remove ${n}`} onClick={() => removeCountry(c)}>×</button></span>)}
        </div>
      ) : null}
      <input className="input" aria-label="Search ports" placeholder="Search ports or countries" value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: 320 }} />
      <div className="tablewrap" style={{ maxHeight: 320, overflow: 'auto' }}>
        <table>
          <thead><tr><th>Country</th><th>Port</th><th><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>
            {all.map((p) => (
              <tr key={`${p.cc}-${p.name}`}>
                <td className="small">{names[p.cc] ?? p.cc} <span className="mono muted">{p.cc}</span></td>
                <td>{p.name}{p.added ? <span className="pill brand" style={{ marginLeft: 6 }}>Added</span> : null}</td>
                <td>{p.added ? <button type="button" className="btn sm ghost" onClick={() => remove(p.name, p.cc)}>Remove</button> : null}</td>
              </tr>
            ))}
            {!all.length ? <tr><td colSpan={3} className="empty">No port matches.</td></tr> : null}
          </tbody>
        </table>
      </div>
    </section>
  );
}
