'use client';

import { Req } from '@/components/Req';
import { useMemo, useState } from 'react';
import { useSort } from '@/components/useSort';
import { InfoTip } from '@/components/InfoTip';
import { LocalOnly } from '@/components/LocalOnly';
import { allCountries } from '@/lib/countries';
import { PORTS, countriesWith, portsWith } from '@/lib/ports';
import { useOps } from '@/lib/ops-store';

const NEW = '__new';
/** Names compared without capitals, accents and extra spaces: "koln" is Köln. */
const plain = (v: string) => v.trim().replace(/\s+/g, ' ').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/**
 * Ports and countries offered when planning an audit. The built-in list cannot be removed; an administrator adds
 * the ports and countries that are missing, and can remove the ones they added. Kept in this browser until the
 * service stores the list.
 */
export function PlacesCard({ toast }: { toast: (m: string, tone?: 'error') => void }) {
  const { ops, save } = useOps();
  const extra = useMemo(() => ops.places ?? { ports: [], countries: {} }, [ops.places]);
  const names = useMemo(() => countriesWith(extra), [extra]);
  const [code, setCode] = useState('');
  /** The port chosen from the list, or NEW while a name is typed. */
  const [pick, setPick] = useState('');
  const [typed, setTyped] = useState('');
  const [error, setError] = useState('');
  const countries = useMemo(() => {
    const m = new Map(allCountries().map((c) => [c.cc, c.name]));
    for (const [c, n] of Object.entries(names)) m.set(c, n);
    return [...m].map(([cc, name]) => ({ cc, name })).sort((a, b) => a.name.localeCompare(b.name));
  }, [names]);
  const byCode = useMemo(() => [...countries].sort((a, b) => a.cc.localeCompare(b.cc)), [countries]);
  const country = countries.find((c) => c.cc === code)?.name ?? '';
  const ports = useMemo(() => portsWith(extra).filter((p) => p.cc === code).sort((a, b) => a.name.localeCompare(b.name)), [extra, code]);
  const known = ports.length > 0 || code in extra.countries;
  const typing = pick === NEW;
  const port = typing ? typed.trim().replace(/\s+/g, ' ') : pick;
  const same = port ? ports.find((p) => plain(p.name) === plain(port)) : undefined;
  const duplicate = same ? `${same.name}, ${country} is already in the list.` : '';
  const chooseCountry = (c: string) => { setCode(c); setPick(''); setTyped(''); setError(''); };
  const [q, setQ] = useState('');
  const all = useMemo(() => [...PORTS.map((p) => ({ ...p, added: false })), ...extra.ports.map((p) => ({ ...p, added: true }))]
    .filter((p) => !q || `${p.name} ${p.cc} ${names[p.cc] ?? ''}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => (names[a.cc] ?? a.cc).localeCompare(names[b.cc] ?? b.cc) || a.name.localeCompare(b.name)), [extra, names, q]);

  const add = () => {
    if (!code) return setError('Choose a country first.');
    if (same) return;
    if (typing && !port) return setError('Type the name of the port.');
    if (!port && known) return setError(`${country} is already in the list. Choose “Add a new port” to add a port there.`);
    save((o) => ({ ...o, places: {
      ports: port ? [...(o.places?.ports ?? []), { name: port, cc: code }] : (o.places?.ports ?? []),
      countries: { ...(o.places?.countries ?? {}), ...(names[code] ? {} : { [code]: country }) },
    } }));
    toast(port ? `Added ${port}, ${country}. It is offered when planning.` : `Added the country ${country} (${code}).`);
    chooseCountry('');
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

  const sort = useSort<(typeof all)[number]>();
  return (
    <section className="card" id="places" style={{ padding: 18, display: 'grid', gap: 12 }} aria-label="Ports and countries">
      <div>
        <h2 className="ph-title">Ports and countries <InfoTip label="About ports and countries">Offered in the Country and Port boxes when planning. Choose a country to see its ports, or add one that is missing. Ports you added can be removed again.<LocalOnly /></InfoTip></h2>
      </div>
      <form className="pl-form" onSubmit={(e) => { e.preventDefault(); add(); }} aria-label="Add a port or country">
        <div className="field pl-code"><label htmlFor="pl-cc">Country code<Req /></label>
          <select id="pl-cc" className="input" aria-required="true" value={code} onChange={(e) => chooseCountry(e.target.value)}>
            <option value="">Code</option>
            {byCode.map((c) => <option key={c.cc} value={c.cc}>{c.cc}</option>)}
          </select></div>
        <div className="field"><label htmlFor="pl-country">Country<Req /></label>
          <select id="pl-country" className="input" aria-required="true" value={code} onChange={(e) => chooseCountry(e.target.value)}>
            <option value="">Choose a country</option>
            {countries.map((c) => <option key={c.cc} value={c.cc}>{c.name}</option>)}
          </select></div>
        <div className="field"><label htmlFor="pl-port">Port</label>
          <select id="pl-port" className="input" disabled={!code} value={pick} aria-describedby={duplicate || error ? 'pl-msg' : undefined} onChange={(e) => { setPick(e.target.value); setTyped(''); setError(''); }}>
            <option value="">{!code ? 'Choose a country first' : ports.length ? 'Choose a port' : 'No ports in the list yet'}</option>
            {ports.map((p) => <option key={p.name} value={p.name}>{p.name}</option>)}
            {code ? <option value={NEW}>+ Add a new port</option> : null}
          </select></div>
        {typing ? (
          <div className="field"><label htmlFor="pl-new">Name of the new port<Req /></label>
            <input id="pl-new" className="input" autoFocus aria-required="true" aria-invalid={!!duplicate} aria-describedby={duplicate || error ? 'pl-msg' : undefined} maxLength={120} value={typed} onChange={(e) => { setTyped(e.target.value); setError(''); }} /></div>
        ) : null}
        <button type="submit" className="btn primary" disabled={!!duplicate}>Add</button>
      </form>
      {duplicate || error ? <span className="pill bad" role="alert" id="pl-msg" style={{ justifySelf: 'start', whiteSpace: 'normal', height: 'auto' }}>{duplicate || error}</span> : null}
      {Object.keys(extra.countries).length ? (
        <div className="chips" aria-label="Countries you added">
          {Object.entries(extra.countries).map(([c, n]) => <span key={c} className="tag">{n} ({c}) <button type="button" className="btn sm ghost" aria-label={`Remove ${n}`} onClick={() => removeCountry(c)}>×</button></span>)}
        </div>
      ) : null}
      <input className="input" aria-label="Search ports" placeholder="Search ports or countries" value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: 320 }} />
      <div className="tablewrap" style={{ maxHeight: 320, overflow: 'auto' }}>
        <table>
          <thead><tr>{sort.th('Country', (p) => names[p.cc] ?? p.cc)}{sort.th('Port', (p) => p.name)}<th><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>
            {sort.rows(all).map((p) => (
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
