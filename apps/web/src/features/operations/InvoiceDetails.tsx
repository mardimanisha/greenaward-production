'use client';

import { Req } from '@/components/Req';
import { useState } from 'react';
import type { SchemeKey } from '@gaf/checklist-schema';
import { LocalOnly } from '@/components/LocalOnly';
import { InfoTip, FieldTip } from '@/components/InfoTip';
import { Drawer } from '@/components/Drawer';
import { can } from '@/lib/access';
import { fmtDate, TODAY } from '@/lib/format';
import { certFor, invoiceTotals, money, ruleFor, tariffsOf, travelLine, type Invoice } from '@/lib/operations';
import { useOps, type CreditNote, type InvoiceExtra, type InvoiceLine, type OpsState, type ShipBilling } from '@/lib/ops-store';
import { useWorkspace } from '@/lib/platform';
import { billTo, type InvoiceParty } from './InvoiceDoc';

export type Stage = 'To raise' | 'Draft' | 'Raised' | 'Paid';
export const stageOf = (i: Invoice, ops: OpsState): Stage => (i.status === 'To raise' && ops.invoiceExtras[i.id]?.draftOn ? 'Draft' : i.status);

/** Who may do what with an invoice. Finance approves; the certification team and Finance prepare and send. */
export function invoiceRights(user: Parameters<typeof can>[0]) {
  const prepare = can(user, 'invoices.manage') || can(user, 'certificates.issue');
  return { prepare, approve: can(user, 'invoices.approve'), send: prepare, credit: can(user, 'invoices.manage'), billing: prepare || can(user, 'register.manage') };
}

/**
 * What making a draft records: the date, who made it, the purchase order number and the lines as they stand (the
 * travel costs entered for the audit are copied in). Used for one invoice here and for several at once on the list.
 */
export const draftOf = (i: Invoice, ops: OpsState, by: string, po?: string): Partial<InvoiceExtra> => {
  const x = ops.invoiceExtras[i.id] ?? {};
  const travel = travelLine(i, ops);
  return { draftOn: TODAY, draftBy: by, po, lines: x.lines ?? (travel ? [travel] : []) };
};

/** A new id for a line or credit note (called from event handlers). */
const newId = (prefix: string) => `${prefix}-${Date.now().toString(36)}`;
const amountOf = (raw: string) => { const n = Number(raw.trim().replace(',', '.')); return /^-?\d+([.,]\d{1,2})?$/.test(raw.trim()) && n !== 0 && Math.abs(n) <= 1_000_000 ? n : null; };

/**
 * One invoice: who it goes to (the ship's billing details, or else the company's invoice details), the purchase order
 * number, its lines (fee, travel costs, other tariffs), and the steps: draft, send the draft to the client, approval by
 * Finance (which raises it and gives it its number), sending, and a credit note when it has to be corrected.
 */
export function InvoiceDetails({ scheme, invoice: i, party, busy, onPreview, onApprove, onClose }: {
  scheme: SchemeKey; invoice: Invoice; party: InvoiceParty; busy: boolean;
  onPreview: () => void; onApprove: () => void; onClose: () => void;
}) {
  const { S, user, toast } = useWorkspace(scheme);
  const unit = S.unit.toLowerCase();
  const { ops, save } = useOps();
  const r = invoiceRights(user);
  const x: InvoiceExtra = ops.invoiceExtras[i.id] ?? {};
  const stage = stageOf(i, ops);
  const open = stage === 'To raise' || stage === 'Draft';
  const t = invoiceTotals(i, ops);
  const to = billTo(party, i.company);
  const vessel = S.vessels.find((v) => v.id === i.vesselId);
  const patch = (p: Partial<InvoiceExtra>) => save((o) => ({ ...o, invoiceExtras: { ...o.invoiceExtras, [i.id]: { ...o.invoiceExtras[i.id], ...p } } }));
  /** The lines as they stand: once a line is changed the travel costs shown are copied in, so they are not lost. */
  const current = (): InvoiceLine[] => x.lines ?? t.lines.filter((l) => l.id !== 'fee') as InvoiceLine[];

  const [po, setPo] = useState(x.po ?? '');
  const [lineText, setLineText] = useState('');
  const [lineAmount, setLineAmount] = useState('');
  const [pick, setPick] = useState('');
  const [bill, setBill] = useState<ShipBilling | null>(null);
  const [credit, setCredit] = useState<{ reason: string; amount: string } | null>(null);

  const extras = [
    ...tariffsOf(scheme, ops).filter((tf) => tf.amount).map((tf) => ({ key: `t:${tf.key}`, name: tf.name, amount: tf.amount! })),
    ...(ops.tariffRules[scheme] ?? []).map((rl) => ({ key: `r:${rl.key}`, name: rl.name, amount: rl.amount })),
  ];
  const addLine = () => {
    const p = extras.find((e) => e.key === pick);
    const text = (lineText.trim() || p?.name || '').trim();
    const amount = lineAmount.trim() ? amountOf(lineAmount) : p?.amount ?? null;
    if (!text) { toast('Give the line a description, or choose a tariff.', 'error'); return; }
    if (amount === null) { toast('Enter an amount in euros, like 240 or 240.50.', 'error'); return; }
    patch({ lines: [...current(), { id: newId('l'), text, amount, by: user.name, on: TODAY, travel: /travel/i.test(text) }] });
    setLineText(''); setLineAmount(''); setPick('');
  };
  const removeLine = (id: string) => patch({ lines: current().filter((l) => l.id !== id) });

  const makeDraft = () => {
    patch(draftOf(i, ops, user.name, po.trim() || undefined));
    toast(`Draft made. ${r.approve ? 'Someone else in Finance approves it.' : 'Finance is notified to approve it.'}`);
  };
  const sameAsDrafter = !!x.draftBy && x.draftBy === user.name;

  const send = (draft: boolean) => {
    if (!to.emails.length) { toast('There is no invoice email address for this ship or company. Add one under the billing details first.', 'error'); return; }
    patch(draft ? { draftSentOn: TODAY } : { sentOn: TODAY, sentBy: user.name, sentTo: to.emails });
    toast(`${draft ? 'Draft' : `Invoice ${i.no}`} recorded as sent to ${to.emails.join(', ')}. Save it as PDF from the preview and attach it: the system does not email invoices itself yet.`);
  };

  const saveBilling = () => {
    if (!bill || !i.vesselId) return;
    const clean: ShipBilling = { ...bill, name: bill.name?.trim() || undefined, address: bill.address?.trim() || undefined, vat: bill.vat?.trim().toUpperCase() || undefined,
      emails: (bill.emails ?? []).map((e) => e.trim()).filter(Boolean), updatedOn: TODAY, updatedBy: user.name };
    if (clean.emails!.some((e) => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e))) { toast('One of the email addresses is not valid.', 'error'); return; }
    save((o) => ({ ...o, shipBilling: { ...o.shipBilling, [i.vesselId!]: clean } }));
    setBill(null);
    toast(`Billing details of ${vessel?.name ?? 'the ship'} saved. Its invoices use them from now on.`);
  };

  const makeCredit = () => {
    if (!credit) return;
    const raw = credit.amount.trim() ? amountOf(credit.amount) : t.net;
    if (!credit.reason.trim()) { toast('Give the reason for the credit note.', 'error'); return; }
    if (raw === null || Math.abs(raw) > t.net) { toast(`Enter an amount up to ${money(t.net)} (without VAT).`, 'error'); return; }
    const net = -Math.abs(raw), vat = Math.round(net * t.rate * 100) / 100;
    const year = TODAY.slice(0, 4);
    const no = `CN-${year}-${String(ops.creditNotes.filter((c) => c.date.startsWith(year)).length + 1).padStart(3, '0')}`;
    const cn: CreditNote = { id: newId('cn'), no, invoiceId: i.id, invoiceNo: i.no, company: i.company, vesselId: i.vesselId, reason: credit.reason.trim(), net, vat, date: TODAY, by: user.name, status: 'Raised' };
    save((o) => ({ ...o, creditNotes: [...o.creditNotes, cn] }));
    setCredit(null);
    toast(`Credit note ${no} made for ${money(Math.abs(net + vat))}.`);
  };
  const credits = ops.creditNotes.filter((c) => c.invoiceId === i.id);

  const reminded = i.remindedOn ?? ops.invoiceReminders[i.id];
  const extendedTo = i.vesselId ? certFor(S, i.vesselId, ops)?.extendedTo : undefined;
  /** What has happened to this invoice so far. */
  const steps = [
    x.draftOn ? `Draft made ${fmtDate(x.draftOn)} by ${x.draftBy}${x.draftSentOn ? `, sent to the client ${fmtDate(x.draftSentOn)}` : ''}` : '',
    x.approvedOn ? `Approved ${fmtDate(x.approvedOn)} by ${x.approvedBy}` : '',
    x.sentOn ? `Sent to the client ${fmtDate(x.sentOn)} by ${x.sentBy}` : stage === 'Raised' ? 'Not sent to the client yet' : '',
    reminded ? `Payment reminder sent ${fmtDate(reminded)}` : '',
    extendedTo && open ? `The certificate is extended to ${fmtDate(extendedTo)}` : '',
  ].filter(Boolean);

  return (
    <Drawer label={`Invoice ${i.no === '–' ? i.company : i.no}`} style={{ width: 'min(720px, 100vw)', maxWidth: '100vw' }} onClose={onClose}>
      <div className="drawer-head"><h2>{stage === 'Draft' ? 'Draft invoice' : i.no === '–' ? 'Invoice to raise' : `Invoice ${i.no}`}</h2><button type="button" className="btn sm" aria-label="Close invoice" onClick={onClose}>Close</button></div>
      <p className="small muted">{i.company}{vessel ? ` · ${vessel.name}` : ''} · {fmtDate(i.date)} · <span className="pill status neutral">{stage}</span></p>

      {steps.length ? <ul className="inv-steps small">{steps.map((s) => <li key={s}>{s}</li>)}</ul> : null}

      <section className="card" style={{ padding: 12, marginBottom: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'start' }}>
          <div>
            <h3 className="ph-title" style={{ margin: 0 }}>Invoice to <InfoTip label="About the invoice address">{to.from === 'ship' ? `From the billing details of ${vessel?.name ?? `the ${unit}`}.` : `From the company's invoice details: the ${unit} has no billing details of its own.`}</InfoTip></h3>
            <div style={{ marginTop: 4 }}><b>{to.name}</b>{to.address.map((l) => <div key={l} className="small">{l}</div>)}</div>
            <div className="small">VAT number: {to.vat || <span className="muted">none</span>}</div>
            <div className="small">Email: {to.emails.join(', ') || <span className="muted">none</span>}</div>
          </div>
          {r.billing && i.vesselId && !bill ? <button className="btn sm" onClick={() => setBill(ops.shipBilling[i.vesselId!] ?? { updatedOn: TODAY, updatedBy: user.name })}>{scheme === 'sea' ? 'Ship' : 'Vessel'} billing details</button> : null}
        </div>
        {bill ? (
          <div style={{ display: 'grid', gap: 8, marginTop: 10 }}>
            <InfoTip label={`About ${unit} billing details`}>Used on every invoice for {vessel?.name}. Leave a field empty to use the company&apos;s invoice details for it.</InfoTip>
            <div className="field"><label htmlFor="sb-name">Company name on the invoice</label><input className="input" id="sb-name" value={bill.name ?? ''} placeholder={i.company} onChange={(e) => setBill({ ...bill, name: e.target.value })} /></div>
            <div className="field"><label htmlFor="sb-addr">Invoice address</label><textarea className="input" id="sb-addr" rows={3} value={bill.address ?? ''} onChange={(e) => setBill({ ...bill, address: e.target.value })} /></div>
            <div style={{ display: 'grid', gridTemplateColumns: scheme === 'sea' ? '1fr 1fr' : '1fr', gap: 8 }}>
              <div className="field"><label htmlFor="sb-vat">VAT number</label><input className="input" id="sb-vat" value={bill.vat ?? ''} onChange={(e) => setBill({ ...bill, vat: e.target.value })} /></div>
              {scheme === 'sea' ? <div className="field"><label htmlFor="sb-gt">Gross tonnage (for tariff rules)</label><input className="input" id="sb-gt" inputMode="numeric" value={bill.gt ?? ''} onChange={(e) => setBill({ ...bill, gt: e.target.value.trim() ? Number(e.target.value.replace(/\D/g, '')) : undefined })} /></div> : null}
            </div>
            <div className="field"><label htmlFor="sb-mail">Invoice emails (comma between them)</label><input className="input" id="sb-mail" value={(bill.emails ?? []).join(', ')} onChange={(e) => setBill({ ...bill, emails: e.target.value.split(',') })} /></div>
            <div className="chips"><button className="btn primary sm" onClick={saveBilling}>Save billing details</button><button className="btn sm cancel" onClick={() => setBill(null)}>Cancel</button></div>
          </div>
        ) : null}
      </section>

      <section style={{ marginBottom: 12 }}>
        <h3>Lines</h3>
        <div className="tablewrap"><table className="inv-lines">
          <tbody>
            {t.lines.map((l) => (
              <tr key={l.id}><td>{l.text}{'by' in l && l.by ? <div className="small muted">added by {l.by}{l.on ? ` on ${fmtDate(l.on)}` : ''}</div> : null}{l.id === 'fee' && i.rule ? <div className="small muted">tariff rule: {i.rule}</div> : null}</td>
                <td className="num" style={{ textAlign: 'right' }}>{money(l.amount)}</td>
                <td>{open && r.prepare && l.id !== 'fee' ? <button className="btn sm ghost" aria-label={`Remove ${l.text}`} onClick={() => removeLine(l.id)}>Remove</button> : null}</td></tr>
            ))}
            <tr><td>VAT{t.vat ? ` ${Math.round(t.rate * 100)} %` : ''}</td><td className="num" style={{ textAlign: 'right' }}>{money(t.vat)}</td><td /></tr>
            <tr className="total"><th>Total</th><th className="num" style={{ textAlign: 'right' }}>{money(t.total)}</th><td /></tr>
          </tbody>
        </table></div>
        {open && r.prepare ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1.3fr) minmax(0,1fr) 110px auto', gap: 8, alignItems: 'end', marginTop: 8 }}>
            <div className="field"><label htmlFor="il-pick">Tariff</label><select className="input" id="il-pick" value={pick} onChange={(e) => setPick(e.target.value)}><option value="">Other (type it)</option>{extras.map((e) => <option key={e.key} value={e.key}>{e.name} · {money(e.amount)}</option>)}</select></div>
            <div className="field"><label htmlFor="il-text">Description<Req /></label><input className="input" id="il-text" aria-required="true" placeholder="e.g. Travel costs" value={lineText} onChange={(e) => setLineText(e.target.value)} /></div>
            <div className="field"><label htmlFor="il-amt">Amount (€)<Req /></label><input className="input num" id="il-amt" aria-required="true" inputMode="decimal" value={lineAmount} onChange={(e) => setLineAmount(e.target.value)} /></div>
            <button className="btn sm" onClick={addLine}>Add line</button>
          </div>
        ) : null}
        {scheme === 'sea' && vessel && !ops.shipBilling[vessel.id]?.gt && (ops.tariffRules[scheme] ?? []).some((rl) => rl.gtFrom !== undefined || rl.gtTo !== undefined) && open && !ruleFor(scheme, ops, 'survey', vessel)
          ? <p className="small muted">Tariff rules by gross tonnage need the ship&apos;s gross tonnage: add it under Ship billing details.</p> : null}
      </section>

      <section style={{ marginBottom: 12 }}>
        <div className="field" style={{ maxWidth: 360 }}>
          <label htmlFor="inv-po">Purchase order number</label>
          <div style={{ display: 'flex', gap: 8 }}>
            <input className="input" id="inv-po" value={po} disabled={!r.prepare || stage === 'Paid'} onChange={(e) => setPo(e.target.value)} />
            {r.prepare && po.trim() !== (x.po ?? '') ? <button className="btn sm" onClick={() => { patch({ po: po.trim() || undefined }); toast('Purchase order number saved.'); }}>Save</button> : null}
          </div>
          <FieldTip>Printed on the invoice.<LocalOnly /></FieldTip>
        </div>
      </section>

      {credits.length ? (
        <section style={{ marginBottom: 12 }}>
          <h3>Credit notes</h3>
          {credits.map((c) => <div key={c.id} className="small">{c.no} · {fmtDate(c.date)} · {money(c.net + c.vat)} · {c.reason} · {c.by}</div>)}
        </section>
      ) : null}

      {credit ? (
        <section className="card" style={{ padding: 12, marginBottom: 12, display: 'grid', gap: 8 }}>
          <h3 style={{ margin: 0 }}>Credit note for {i.no}</h3>
          <div className="field"><label htmlFor="cn-reason">Reason<Req /></label><input className="input" id="cn-reason" aria-required="true" value={credit.reason} onChange={(e) => setCredit({ ...credit, reason: e.target.value })} placeholder="e.g. Wrong company invoiced" /></div>
          <div className="field" style={{ maxWidth: 240 }}><label htmlFor="cn-amt">Amount without VAT (€)</label><input className="input num" id="cn-amt" inputMode="decimal" placeholder={`${t.net} (all of it)`} value={credit.amount} onChange={(e) => setCredit({ ...credit, amount: e.target.value })} /></div>
          <div className="chips"><button className="btn primary sm" onClick={makeCredit}>Make credit note</button><button className="btn sm cancel" onClick={() => setCredit(null)}>Cancel</button></div>
        </section>
      ) : null}

      <div className="chips">
        <button className="btn" onClick={onPreview}>{open ? 'Preview draft (PDF)' : 'Preview (PDF)'}</button>
        {stage === 'To raise' && r.prepare ? <button className="btn primary" onClick={makeDraft}>Make draft</button> : null}
        {stage === 'Draft' && r.send ? <button className="btn" onClick={() => send(true)}>{x.draftSentOn ? 'Record draft sent again' : 'Send draft to client'}</button> : null}
        {stage === 'Draft' && r.approve ? <button className="btn primary" disabled={busy || sameAsDrafter} title={sameAsDrafter ? `You made this draft: someone else approves it.` : undefined} onClick={onApprove}>Approve and raise</button> : null}
        {stage === 'Raised' && r.send ? <button className="btn primary" onClick={() => send(false)}>{x.sentOn ? 'Record sent again' : 'Send to client'}</button> : null}
        {stage !== 'To raise' && stage !== 'Draft' && r.credit && !credit ? <button className="btn" onClick={() => setCredit({ reason: '', amount: '' })}>Credit note</button> : null}
        <button className="btn cancel" onClick={onClose}>Cancel</button>
      </div>
      {stage === 'Draft' && sameAsDrafter && r.approve ? <p className="small muted">You made this draft, so someone else in Finance approves it.</p> : null}
      {stage === 'Draft' && !r.approve ? <InfoTip label="About approving">Finance approves the draft. That raises it and gives it its number.</InfoTip> : null}
    </Drawer>
  );
}
