'use client';

import { useMemo, useState } from 'react';
import type { Audit, SchemeKey, Vessel } from '@gaf/checklist-schema';
import { FieldTip, InfoTip } from '@/components/InfoTip';
import type { RegisterVessel } from '@/lib/api-data';
import { can } from '@/lib/access';
import { fmtDate, realToday } from '@/lib/format';
import { useOps } from '@/lib/ops-store';
import { useWorkspace } from '@/lib/platform';
import { useLocalRegister } from '@/lib/register-local';
import type { DocKind } from './reportKinds';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Who sends each document, so everyone sees the same rule on the page. */
export const SENDER: Record<DocKind, string> = {
  agenda: 'The surveyor, inspector or auditor, before the visit',
  note: 'The surveyor, inspector or auditor, at the end of the visit',
  report: 'The certification team, after they approved the audit',
  letter: 'The certification team (whoever issues certificates)',
};

/** The same in the words of the scheme. */
const senderOf = (kind: DocKind, scheme: string) => (scheme === 'sea' ? SENDER[kind] : SENDER[kind].replace('surveyor, inspector or auditor', 'inspector').replace('approved the audit', 'approved the inspection'));

/**
 * Who a document goes to. Usually the main contacts of the ship and its company; for some ships (for example the
 * Qatar ships) reports go to other addresses, which are kept per ship here and then replace the usual ones.
 */
export function ReportMail({ scheme, audit, vessel, kind, title }: { scheme: SchemeKey; audit: Audit; vessel: Vessel; kind: DocKind; title: string }) {
  const { S, user, toast, remote, companies } = useWorkspace(scheme);
  const local = useLocalRegister(scheme, S.vessels);
  const { ops, save } = useOps();
  const own = ops.reportMail?.[vessel.id];
  const mayEdit = can(user, 'register.manage') || can(user, 'certificates.issue') || can(user, 'audits.review');
  const office = audit.auditType === 'office';

  const usual = useMemo(() => {
    const rv = vessel as RegisterVessel;
    const shipPeople = remote ? rv.contacts ?? [] : local.shipContacts(vessel);
    const cid = remote ? rv.companyId : local.companyIdOf(rv);
    const co = (remote ? companies : local.companies).find((c) => c.id === cid || c.name === vessel.company);
    const coPeople = (co?.contacts ?? []).filter((c) => c.allVessels !== false || c.vesselIds?.includes(vessel.id));
    const list = [...(office ? [] : shipPeople.filter((c) => c.main)), ...coPeople.filter((c) => c.main)].filter((c) => c.email).map((c) => ({ email: c.email.toLowerCase(), who: c.name }));
    if (!list.length && co?.email) list.push({ email: co.email.toLowerCase(), who: `${co.name} (company address)` });
    return list.filter((x, i) => list.findIndex((y) => y.email === x.email) === i);
  }, [vessel, remote, local, companies, office]);

  const to = own?.emails.length ? own.emails : usual.map((u) => u.email);
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState('');
  const [note, setNote] = useState('');
  const open = () => { setText((own?.emails ?? []).join(', ')); setNote(own?.note ?? ''); setEditing(true); };
  const store = () => {
    const emails = text.split(/[\s,;]+/).map((e) => e.trim().toLowerCase()).filter(Boolean);
    const bad = emails.find((e) => !EMAIL.test(e));
    if (bad) { toast(`${bad} is not an email address.`, 'error'); return; }
    save((o) => {
      const rest = { ...o.reportMail };
      if (emails.length) rest[vessel.id] = { emails, note: note.trim() || undefined, by: user.name, on: realToday() };
      else delete rest[vessel.id];
      return { ...o, reportMail: rest };
    });
    setEditing(false);
    toast(emails.length ? `Reports for ${vessel.name} now go to ${emails.join(', ')}.` : `Reports for ${vessel.name} go to the usual main contacts again.`);
  };
  const mailto = `mailto:${to.join(',')}?subject=${encodeURIComponent(`${title} · ${vessel.name} · ${audit.ref}`)}&body=${encodeURIComponent(`Dear Sir or Madam,\n\nPlease find attached the ${title.toLowerCase()} for ${office ? vessel.company : vessel.name} (${audit.ref}).\n\nKind regards,\n${user.name}\n${S.team}`)}`;

  return (
    <section className="card no-print" style={{ padding: '12px 16px', display: 'grid', gap: 8, marginBottom: 12 }} aria-label="Who gets this document">
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <div>
          <b>Send to</b> <InfoTip label="About these addresses">
            {own ? `Used for this ${S.unit.toLowerCase()} instead of the usual main contacts. ${own.note ? `${own.note} · ` : ''}Set by ${own.by}, ${fmtDate(own.on)}.` : `The main contacts of ${office ? 'the company' : `the ${S.unit.toLowerCase()} and its company`}.`} Sent by: {senderOf(kind, S.key)}.
          </InfoTip> {own ? <span className="pill brand">Changed for this {S.unit.toLowerCase()}</span> : null}
          <div className="small">{to.length ? to.join(', ') : <span style={{ color: 'var(--warn)' }}>No email address on record. Add a main contact in the register, or add addresses here.</span>}</div>
        </div>
        <span style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {mayEdit && !editing ? <button className="btn sm" onClick={open}>Change addresses</button> : null}
          {to.length ? <a className="btn sm" href={mailto}>Email</a> : null}
        </span>
      </div>
      {editing ? (
        <div style={{ display: 'grid', gap: 8 }}>
          <div className="field"><label htmlFor="rm-emails">Report addresses for {vessel.name}</label>
            <textarea id="rm-emails" className="input" rows={2} placeholder="e.g. fleet.reports@example.qa, master.ship@example.qa" value={text} onChange={(e) => setText(e.target.value)} />
            <FieldTip>Separate with commas. All reports and documents for this {S.unit.toLowerCase()} then go to these addresses instead of the main contacts. Leave empty to go back to the main contacts.{remote ? ' Saved on this computer only: the approval email still goes to the main contacts.' : ''}</FieldTip></div>
          <div className="field"><label htmlFor="rm-note">Why (optional)</label><input id="rm-note" className="input" placeholder="e.g. Qatar ships: reports to the charterer's office" value={note} onChange={(e) => setNote(e.target.value)} /></div>
          <span style={{ display: 'flex', gap: 8 }}><button className="btn sm" onClick={() => setEditing(false)}>Cancel</button><button className="btn sm primary" onClick={store}>Save addresses</button></span>
        </div>
      ) : null}
    </section>
  );
}
