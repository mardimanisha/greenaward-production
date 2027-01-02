'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '@/components/Icon';
import { InfoTip } from '@/components/InfoTip';
import { LocalOnly } from '@/components/LocalOnly';
import { Modal } from '@/components/Modal';
import { Req } from '@/components/Req';
import { fmtDate, TODAY } from '@/lib/format';
import { money } from '@/lib/operations';
import { newId, useOps, type ExpenseItem, type TravelCost } from '@/lib/ops-store';
import { receiptImage } from '@/lib/signatory';
import { downloadCsv } from '@/lib/vessel-report';

export interface ExpenseHeader { auditId: string; ref: string; unit: string; ship: string; shipRef: string; company: string; /** Audit or Inspection. */ auditWord: string; audit: string; date: string; place: string; person: string }

/** Costs entered before each expense had its own line show as one line. */
const itemsOf = (id: string, t?: TravelCost): ExpenseItem[] => t?.items ?? (t ? [{ id: `old-${id}`, date: t.on, what: t.note ?? 'Travel costs', amount: t.amount }] : []);
const cents = (n: number) => Math.round(n * 100) / 100;

/**
 * The surveyor's or inspector's expenses for one audit, each with a photo of its receipt. The total goes on the invoice of
 * the audit; the expense declaration can be downloaded per ship, as a table for Excel or printed with the receipts.
 */
export function TravelCosts({ head, by, editable }: { head: ExpenseHeader; by: string; editable: boolean }) {
  const { auditId } = head;
  const { ops, save } = useOps();
  const t = ops.travelCosts[auditId];
  const items = itemsOf(auditId, t);
  const onInvoice = Object.values(ops.invoiceExtras).some((x) => x.lines?.some((l) => l.id === `travel-${auditId}`));
  const open = editable && !onInvoice;
  const [date, setDate] = useState(TODAY);
  const [amount, setAmount] = useState('');
  const [what, setWhat] = useState('');
  const [receipt, setReceipt] = useState<string | undefined>();
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null);
  const [shown, setShown] = useState<ExpenseItem | null>(null);
  const [printing, setPrinting] = useState(false);
  useEffect(() => {
    if (!printing) return;
    const done = () => setPrinting(false);
    window.addEventListener('afterprint', done);
    const timer = window.setTimeout(() => window.print(), 300);
    return () => { window.removeEventListener('afterprint', done); window.clearTimeout(timer); };
  }, [printing]);

  const put = (list: ExpenseItem[]) => save((o) => {
    const all = { ...o.travelCosts };
    if (list.length) all[auditId] = { amount: cents(list.reduce((n, i) => n + i.amount, 0)), note: list.map((i) => i.what).join(', ').slice(0, 200), by: t?.by ?? by, on: TODAY, items: list };
    else delete all[auditId];
    return { ...o, travelCosts: all };
  });
  const NO_ROOM = 'This browser has no room left for more receipt photos. Download the expense declaration, then remove photos you no longer need here.';
  const add = () => {
    const n = Number(amount.trim().replace(',', '.'));
    if (!what.trim()) { setMsg({ text: 'Say what the expense was for.', bad: true }); return; }
    if (!/^\d+([.,]\d{1,2})?$/.test(amount.trim()) || n <= 0 || n > 100_000) { setMsg({ text: 'Enter the amount in euros, like 240 or 240.50.', bad: true }); return; }
    if (!put([...items, { id: newId(), date: date || TODAY, what: what.trim(), amount: n, receipt }])) { setMsg({ text: NO_ROOM, bad: true }); return; }
    setAmount(''); setWhat(''); setReceipt(undefined);
    setMsg({ text: 'Saved. Finance is notified and the total goes on the invoice for this visit.' });
  };
  const photo = async (file: File | undefined, then: (data: string) => void) => {
    if (!file) return;
    try { then(await receiptImage(file)); setMsg(null); } catch (e) { setMsg({ text: e instanceof Error ? e.message : 'The photo could not be read.', bad: true }); }
  };
  const total = cents(items.reduce((n, i) => n + i.amount, 0));
  const excel = () => downloadCsv(`expense-declaration-${head.ship.replace(/[^\w-]+/g, '-')}-${head.ref}.csv`, [
    ['Expense declaration'], [head.unit, head.ship], ['Number', head.shipRef], ['Company', head.company], [head.auditWord, `${head.ref} ${head.audit}`], ['Date', head.date], ['Place', head.place], ['Name', head.person], [],
    ['No.', 'Date', 'Description', 'Amount (EUR, without VAT)', 'Receipt'],
    ...items.map((i, k) => [k + 1, i.date, i.what, i.amount.toFixed(2), i.receipt ? 'yes' : 'no']), ['', '', 'Total', total.toFixed(2), ''],
  ]);

  return (
    <section className="card" id="travel-costs" aria-label="Travel costs" style={{ padding: 14, margin: '16px 0' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', alignItems: 'start' }}>
        <h3 style={{ margin: '0 0 10px' }} className="ph-title">Travel costs and receipts <InfoTip label="About travel costs">What the journey cost (tickets, hotel, taxi), without VAT, with a photo of each receipt or invoice. The total goes on the invoice for this visit.<LocalOnly /></InfoTip></h3>
        {items.length ? <div className="chips"><button className="btn sm" onClick={excel}><Icon n="download" s={14} />Expense declaration (Excel)</button><button className="btn sm" onClick={() => setPrinting(true)}>Print or PDF, with receipts</button></div> : null}
      </div>
      {items.length ? (
        <div className="tablewrap"><table>
          <thead><tr><th>Date</th><th>What for</th><th className="num">Amount</th><th>Receipt</th>{open ? <th><span className="sr-only">Remove</span></th> : null}</tr></thead>
          <tbody>
            {items.map((i) => (
              <tr key={i.id}>
                <td className="small">{fmtDate(i.date)}</td><td>{i.what}</td><td className="num">{money(i.amount)}</td>
                <td>{i.receipt ? <button type="button" className="btn sm ghost" onClick={() => setShown(i)}>View receipt</button>
                  : open ? <label className="btn sm">Add photo<input type="file" accept="image/*" className="sr-only" aria-label={`Receipt for ${i.what}`} onChange={(e) => void photo(e.target.files?.[0], (data) => { if (!put(items.map((x) => (x.id === i.id ? { ...x, receipt: data } : x)))) setMsg({ text: NO_ROOM, bad: true }); })} /></label>
                    : <span className="small muted">None</span>}</td>
                {open ? <td><button className="btn sm ghost" aria-label={`Remove ${i.what}`} onClick={() => put(items.filter((x) => x.id !== i.id))}>Remove</button></td> : null}
              </tr>
            ))}
            <tr><th colSpan={2}>Total{t ? <span className="small muted" style={{ fontWeight: 400 }}> · entered by {t.by}{onInvoice ? ' · on the invoice draft' : ''}</span> : null}</th><th className="num">{money(total)}</th><td colSpan={open ? 2 : 1} /></tr>
          </tbody>
        </table></div>
      ) : null}
      {open ? (
        <div className="tc-form">
          <div className="field"><label htmlFor="tc-date">Date</label><input className="input" type="date" id="tc-date" max={TODAY} value={date} onChange={(e) => setDate(e.target.value)} /></div>
          <div className="field"><label htmlFor="tc-note">What for<Req /></label><input className="input" id="tc-note" aria-required="true" placeholder="e.g. Flight Rotterdam–Gdansk" value={what} onChange={(e) => { setWhat(e.target.value); setMsg(null); }} /></div>
          <div className="field"><label htmlFor="tc-amt">Amount (€)<Req /></label><input className="input num" id="tc-amt" aria-required="true" inputMode="decimal" value={amount} onChange={(e) => { setAmount(e.target.value); setMsg(null); }} /></div>
          <div className="field"><span className="tc-lab">Receipt (photo)</span>
            <span className="tc-file">
              <label className="btn"><Icon n={receipt ? 'check' : 'plus'} s={14} />{receipt ? 'Photo added' : 'Add photo'}<input id="tc-photo" type="file" accept="image/*" className="sr-only" aria-label="Receipt (photo)" onChange={(e) => void photo(e.target.files?.[0], setReceipt)} /></label>
              {receipt ? <button type="button" className="btn sm ghost" onClick={() => setReceipt(undefined)}>Remove</button> : null}
            </span></div>
          <button className="btn primary" onClick={add}>Save</button>
        </div>
      ) : onInvoice ? <p className="small muted">Already on the invoice draft: ask Finance to change it there.</p> : !items.length ? <p className="small muted">No travel costs entered.</p> : null}
      {msg ? <p className={msg.bad ? 'notice small' : 'small'} role={msg.bad ? 'alert' : 'status'}>{msg.text}</p> : null}
      {shown ? <Modal title={`Receipt · ${shown.what}`} onClose={() => setShown(null)}>
        {/* eslint-disable-next-line @next/next/no-img-element -- a photo kept in this browser */}
        <img src={shown.receipt} alt={`Receipt for ${shown.what}, ${money(shown.amount)}`} style={{ display: 'block', maxWidth: '100%', margin: '0 auto' }} />
      </Modal> : null}
      {printing ? createPortal(<div id="print-root" className="print-doc">
        <h1>Expense declaration</h1>
        <table><tbody>
          <tr><th>{head.unit}</th><td>{head.ship} ({head.shipRef})</td><th>Company</th><td>{head.company}</td></tr>
          <tr><th>{head.auditWord}</th><td>{head.ref} · {head.audit}</td><th>Date and place</th><td>{fmtDate(head.date)}{head.place ? `, ${head.place}` : ''}</td></tr>
          <tr><th>Name</th><td>{head.person}</td><th>Total</th><td>{money(total)}</td></tr>
        </tbody></table>
        <h2>Expenses</h2>
        <table><thead><tr><th>No.</th><th>Date</th><th>Description</th><th>Amount (without VAT)</th><th>Receipt</th></tr></thead>
          <tbody>{items.map((i, k) => <tr key={i.id}><td>{k + 1}</td><td>{fmtDate(i.date)}</td><td>{i.what}</td><td>{money(i.amount)}</td><td>{i.receipt ? `Receipt ${k + 1}` : 'None'}</td></tr>)}</tbody></table>
        {items.map((i, k) => (i.receipt ? (
          <section key={i.id} style={{ breakInside: 'avoid', marginTop: 14 }}><h3>Receipt {k + 1} · {i.what} · {money(i.amount)}</h3>
            {/* eslint-disable-next-line @next/next/no-img-element -- a photo kept in this browser */}
            <img src={i.receipt} alt="" style={{ maxWidth: '100%', maxHeight: '220mm' }} /></section>) : null))}
      </div>, document.body) : null}
    </section>
  );
}
