'use client';

import { useState } from 'react';
import { usePortal } from '@/components/PortalShell';
import { Icon } from '@/components/Icon';
import { Empty, Modal, PageHead, Pill } from '@/components/ui';
import { addCo2Report, LIVE, fmtDate, fmtMoney, invoiceOverdue, resetSampleData, updateOrganisation, vesselName, type Contact, type Invoice } from '@/lib/data';

export function Invoices() {
  const { W, d, all } = usePortal();
  const [show, setShow] = useState<'open' | 'paid'>('open');
  const [view, setView] = useState<Invoice | null>(null);
  const list = d.invoices.filter((i) => i.status === show).sort((a, b) => b.date.localeCompare(a.date));
  const openTotal = d.invoices.filter((i) => i.status === 'open').reduce((s, i) => s + i.amount, 0);

  return (
    <>
      <PageHead title="Invoices" sub={`Fees for applications, ${W.audits.toLowerCase()} and annual certification. Tariffs are published each year on greenaward.org.`} />
      <div className="pp-toolbar">
        <div className="seg" role="group" aria-label="Show">
          <button className={show === 'open' ? 'on' : ''} aria-pressed={show === 'open'} onClick={() => setShow('open')}>Open <span className="num muted">{d.invoices.filter((i) => i.status === 'open').length}</span></button>
          <button className={show === 'paid' ? 'on' : ''} aria-pressed={show === 'paid'} onClick={() => setShow('paid')}>Paid <span className="num muted">{d.invoices.filter((i) => i.status === 'paid').length}</span></button>
        </div>
        <span className="small muted">Open total <b className="num">{fmtMoney(openTotal)}</b></span>
      </div>
      <div className="card tablewrap">
        <table className="pp-table">
          <thead><tr><th>Invoice</th><th>Date</th><th>For</th><th>{W.unit}</th><th className="r">Amount</th><th>{show === 'open' ? 'Due' : 'Paid'}</th><th><span className="sr-only">Action</span></th></tr></thead>
          <tbody>
            {list.map((i) => (
              <tr key={i.id}>
                <td className="mono">{i.number}</td><td>{fmtDate(i.date)}</td><td>{i.text}</td><td>{vesselName(d, i.vesselId)}</td>
                <td className="r num">{fmtMoney(i.amount)}</td>
                <td>{i.status === 'paid' ? fmtDate(i.paid ?? i.due) : invoiceOverdue(i) ? <Pill tone="bad">Overdue since {fmtDate(i.due)}</Pill> : fmtDate(i.due)}</td>
                <td className="pp-td-act"><button className="btn sm" onClick={() => setView(i)}>View</button></td>
              </tr>
            ))}
          </tbody>
        </table>
        {list.length ? null : <Empty icon="coin" title={show === 'open' ? 'No open invoices' : 'No paid invoices yet'} />}
      </div>

      {view ? (
        <Modal title={`Invoice ${view.number}`} onClose={() => setView(null)} footer={<><button className="btn" onClick={() => setView(null)}>Close</button><button className="btn primary" onClick={() => window.print()}><Icon n="file" s={15} />Print or save as PDF</button></>}>
          <div className="pp-kvs">
            <div><span>Billed to</span><b>{all.organisation.name}</b></div>
            <div><span>Date</span><b>{fmtDate(view.date)}</b></div>
            <div><span>For</span><b>{view.text} · {vesselName(d, view.vesselId)}</b></div>
            <div><span>Amount</span><b className="num">{fmtMoney(view.amount)}</b></div>
            <div><span>Due</span><b>{fmtDate(view.due)}</b></div>
            <div><span>Status</span><b>{view.status === 'paid' ? `Paid ${fmtDate(view.paid ?? view.due)}` : invoiceOverdue(view) ? 'Overdue' : 'Open'}</b></div>
          </div>
          {view.status === 'open' ? <p className="small muted">This is a summary. For the invoice with the payment details, email <a href={`mailto:${W.email}?subject=${encodeURIComponent(`Invoice ${view.number}`)}`}>{W.email}</a>. Quote the invoice number {view.number} when you pay.</p> : null}
        </Modal>
      ) : null}
    </>
  );
}

export function Co2() {
  const { W, d } = usePortal();
  const sea = W.key === 'sea';
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ vesselId: '', period: '', fuel: '', tonnes: '', distance: '' });
  const [err, setErr] = useState('');
  const certified = d.vessels.filter((v) => v.status === 'certified');
  const factor = (fuel: string) => (/hvo/i.test(fuel) ? 0.54 : /lng/i.test(fuel) ? 2.75 : sea ? 3.15 : 3.2);

  const save = () => {
    const t = Number(form.tonnes); const km = Number(form.distance);
    if (!form.vesselId || !form.period.trim() || !form.fuel.trim()) { setErr(`Choose the ${W.unit.toLowerCase()} and fill in the period and fuel.`); return; }
    if (!(t > 0) || !(km > 0)) { setErr('Enter the fuel used and the distance as numbers above zero.'); return; }
    addCo2Report(W.key, { vesselId: form.vesselId, period: form.period.trim(), fuel: form.fuel.trim(), tonnes: t, distance: km, co2: Math.round(t * factor(form.fuel)) });
    setAdding(false);
  };

  return (
    <>
      <PageHead title={sea ? 'GHG reporting' : 'CO₂ reporting'}
        sub={sea ? 'Report yearly fuel use per ship for the Green Award GHG labels (CO₂ and CH₄). Green Award verifies the data and issues the label.' : 'Report fuel use per vessel each quarter. This feeds the Green Award CO₂ registration for inland shipping.'}
        actions={<button className="btn primary" onClick={() => { setAdding(true); setErr(''); setForm({ vesselId: certified[0]?.id ?? '', period: sea ? String(new Date().getFullYear() - 1) : '', fuel: '', tonnes: '', distance: '' }); }}><Icon n="plus" s={16} />Add report</button>} />
      <div className="card tablewrap">
        <table className="pp-table">
          <thead><tr><th>{W.unit}</th><th>Period</th><th>Fuel</th><th className="r">Fuel (t)</th><th className="r">Distance ({sea ? 'nm' : 'km'})</th><th className="r">CO₂ (t)</th>{sea ? <th>Label</th> : null}<th>Status</th></tr></thead>
          <tbody>
            {d.co2.map((r) => (
              <tr key={r.id}>
                <td><b>{vesselName(d, r.vesselId)}</b></td><td>{r.period}</td><td>{r.fuel}</td>
                <td className="r num">{r.tonnes.toLocaleString('en-GB')}</td><td className="r num">{r.distance.toLocaleString('en-GB')}</td><td className="r num">{r.co2.toLocaleString('en-GB')}</td>
                {sea ? <td>{r.label ? <span className={`pp-label l${r.label}`}>{r.label}</span> : <span className="muted">—</span>}</td> : null}
                <td>{r.status === 'verified' ? <Pill tone="good">Verified</Pill> : <Pill tone="brand">Submitted</Pill>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {d.co2.length ? null : <Empty icon="leaf" title="No reports yet" />}
      </div>
      <p className="small muted">CO₂ is estimated from the fuel with standard emission factors; Green Award checks the figures when it verifies the report.</p>

      {adding ? (
        <Modal title="Add a report" onClose={() => setAdding(false)} footer={<><button className="btn" onClick={() => setAdding(false)}>Cancel</button><button className="btn primary" onClick={save}>Submit report</button></>}>
          {err ? <div className="af-alert bad" role="alert">{err}</div> : null}
          <div className="af-field"><label htmlFor="cv">{W.unit}</label>
            <select id="cv" className="input" value={form.vesselId} onChange={(e) => setForm({ ...form, vesselId: e.target.value })}>{certified.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></div>
          <div className="auth-row">
            <div className="af-field"><label htmlFor="cp">Period</label><input id="cp" className="input" placeholder={sea ? '2026' : 'Q4 2026'} value={form.period} onChange={(e) => setForm({ ...form, period: e.target.value })} /></div>
            <div className="af-field"><label htmlFor="cf">Fuel type</label><input id="cf" className="input" placeholder={sea ? 'VLSFO, MGO' : 'EN 590 diesel or HVO'} value={form.fuel} onChange={(e) => setForm({ ...form, fuel: e.target.value })} /></div>
          </div>
          <div className="auth-row">
            <div className="af-field"><label htmlFor="ct">Fuel used (tonnes)</label><input id="ct" className="input" inputMode="decimal" value={form.tonnes} onChange={(e) => setForm({ ...form, tonnes: e.target.value })} /></div>
            <div className="af-field"><label htmlFor="cd">Distance ({sea ? 'nautical miles' : 'km'})</label><input id="cd" className="input" inputMode="decimal" value={form.distance} onChange={(e) => setForm({ ...form, distance: e.target.value })} /></div>
          </div>
        </Modal>
      ) : null}
    </>
  );
}

export function Resources() {
  const { W } = usePortal();
  return (
    <>
      <PageHead title="Requirements and help" sub={`Forms, requirements and tariffs for ${W.name.toLowerCase()} are kept up to date on greenaward.org.`} />
      <div className="pp-res">
        {W.docs.map((r) => (
          <a key={r.title} className="card pp-res-item" href={r.href} target="_blank" rel="noopener noreferrer">
            <span className="pp-stat-ico"><Icon n="book" /></span>
            <span><b>{r.title}</b><span className="small muted">{r.text}</span></span>
            <Icon n="external" s={16} />
          </a>
        ))}
      </div>
      <section className="card pp-card" aria-labelledby="how-t">
        <h2 id="how-t">How certification works</h2>
        <ol className="pp-howto">{W.steps.map((s) => <li key={s.title}><b>{s.title}</b><span className="small muted">{s.text}</span></li>)}</ol>
        <p className="small muted">{W.validity}</p>
      </section>
      <section className="card pp-card" aria-labelledby="ct-t">
        <h2 id="ct-t">Contact Green Award</h2>
        <p className="small">Green Award Foundation · Westerkade 7b, 3016 CL Rotterdam, the Netherlands</p>
        <p className="small">Email <a href={`mailto:${W.email}`}>{W.email}</a> · Phone +31 10 21 70 200</p>
      </section>
    </>
  );
}

export function OrganisationPage() {
  const { W, all } = usePortal();
  const org = all.organisation;
  const [adding, setAdding] = useState(false);
  const [c, setC] = useState<Contact>({ name: '', role: '', email: '', phone: '' });
  const [err, setErr] = useState('');

  const add = () => {
    if (!c.name.trim() || !c.role.trim()) { setErr('Enter a name and role.'); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.email.trim())) { setErr('Enter a valid email address.'); return; }
    updateOrganisation({ ...org, contacts: [...org.contacts, { ...c, name: c.name.trim(), role: c.role.trim(), email: c.email.trim() }] }, W.key);
    setAdding(false);
  };

  return (
    <>
      <PageHead title="Organisation" sub="Your organisation’s details and the people Green Award contacts. To change the legal details, email Green Award." />
      <section className="card pp-card" aria-labelledby="org-t">
        <h2 id="org-t">{org.name}</h2>
        <div className="pp-kvs">
          <div><span>Country</span><b>{org.country}</b></div>
          <div><span>Address</span><b>{org.address}</b></div>
          <div><span>Company</span><b>{org.doc}</b></div>
          <div><span>Scheme</span><b>{W.name}</b></div>
        </div>
        <p className="small muted">Wrong details? Email <a href={`mailto:${W.email}`}>{W.email}</a>.</p>
      </section>
      <section className="card pp-card" aria-labelledby="ppl-t">
        <div className="pp-card-head"><h2 id="ppl-t">Contacts</h2><button className="btn sm" onClick={() => { setAdding(true); setErr(''); setC({ name: '', role: '', email: '', phone: '' }); }}><Icon n="plus" s={15} />Add contact</button></div>
        <ul className="pp-list">
          {org.contacts.map((p) => (
            <li key={p.email}>
              <span className="pp-avatar" aria-hidden="true">{p.name.split(' ').map((s) => s[0]).join('').slice(0, 2)}</span>
              <div><b>{p.name}</b><span className="small muted">{p.role} · {p.email}{p.phone ? ` · ${p.phone}` : ''}</span></div>
              {p.main ? <Pill tone="brand">Main contact</Pill> : null}
            </li>
          ))}
        </ul>
      </section>
      {LIVE ? null : <section className="card pp-card" aria-labelledby="demo-t">
        <h2 id="demo-t">Sample data</h2>
        <p className="small muted">Until the portal is connected to Green Award’s system, the records here are samples kept in this browser. Reset them to start over.</p>
        <div><button className="btn sm" onClick={() => { if (confirm('Reset all sample records in this browser?')) resetSampleData(); }}><Icon n="reset" s={15} />Reset sample data</button></div>
      </section>}

      {adding ? (
        <Modal title="Add a contact" onClose={() => setAdding(false)} footer={<><button className="btn" onClick={() => setAdding(false)}>Cancel</button><button className="btn primary" onClick={add}>Add contact</button></>}>
          {err ? <div className="af-alert bad" role="alert">{err}</div> : null}
          <div className="auth-row">
            <div className="af-field"><label htmlFor="pn">Name</label><input id="pn" className="input" value={c.name} onChange={(e) => setC({ ...c, name: e.target.value })} /></div>
            <div className="af-field"><label htmlFor="pr">Role</label><input id="pr" className="input" placeholder="e.g. Technical superintendent" value={c.role} onChange={(e) => setC({ ...c, role: e.target.value })} /></div>
          </div>
          <div className="auth-row">
            <div className="af-field"><label htmlFor="pe">Email</label><input id="pe" type="email" className="input" value={c.email} onChange={(e) => setC({ ...c, email: e.target.value })} /></div>
            <div className="af-field"><label htmlFor="pp">Phone <span className="af-optional">(optional)</span></label><input id="pp" type="tel" className="input" value={c.phone} onChange={(e) => setC({ ...c, phone: e.target.value })} /></div>
          </div>
        </Modal>
      ) : null}
    </>
  );
}
