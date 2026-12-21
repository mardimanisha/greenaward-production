'use client';

import Link from 'next/link';
import { useState } from 'react';
import { severityLabel, type SchemeKey } from '@gaf/checklist-schema';
import { PageHead } from '@/components/PageHead';
import { can } from '@/lib/access';
import { allFindings } from '@/lib/findings';
import { fmtDate, TODAY } from '@/lib/format';
import { certificates, certStatus } from '@/lib/operations';
import { DEFAULT_REMINDERS, useOps, type ReminderRules } from '@/lib/ops-store';
import { useWorkspace } from '@/lib/platform';
import { useLocalRegister } from '@/lib/register-local';
import { routes } from '@/lib/routes';
import { notesOf } from '../findings/FindingNotes';

type Kind = 'certificate' | 'finding';
interface Reminder { key: string; kind: Kind; what: string; ship: string; company: string; date: string; days: number; milestone: string; label: string; href: string; subject: string; body: string }

const daysTo = (d: string) => Math.round((Date.parse(d) - Date.parse(TODAY)) / 864e5);
const inDays = (n: number) => (n < 0 ? `${-n} day${n === -1 ? '' : 's'} ago` : n === 0 ? 'today' : `in ${n} day${n === 1 ? '' : 's'}`);

/**
 * The reminders Green Award sends clients: before a certificate expires, and before (or after) the deadline of the
 * corrective action for a finding. Staff set when they go out, see which are due, email them and mark them sent.
 */
export function RemindersPage({ scheme }: { scheme: SchemeKey }) {
  const { S, sd, ix, user, companies, remote, toast } = useWorkspace(scheme);
  const local = useLocalRegister(scheme, S.vessels);
  const { ops, save } = useOps();
  const rules: ReminderRules = { ...DEFAULT_REMINDERS, ...ops.reminderRules };
  const sent = ops.remindersSent ?? {};
  const edit = can(user, 'certificates.issue');
  const [tab, setTab] = useState<'now' | 'soon' | 'sent'>('now');
  const [draft, setDraft] = useState<ReminderRules | null>(null);

  const emailOf = (company: string) => {
    /* The company's main contacts; without them the company's own addresses. */
    const c = (remote ? companies : local.companies).find((x) => x.name === company);
    const main = (c?.contacts ?? []).filter((p) => p.main && p.email).map((p) => p.email);
    return [...new Set((main.length ? main : [c?.email, ...(c?.moreEmails ?? [])]).filter(Boolean).map((e) => e!.toLowerCase()))].join(',');
  };

  /* Every reminder with its moment: the first milestone the certificate or finding has reached and not yet had. */
  const all = (() => {
    const out: Reminder[] = [];
    const days = [...rules.certDays].sort((a, b) => b - a);
    if (rules.certOn) {
      for (const c of certificates(S, ops, sd)) {
        if (c.revoked || !['Valid', 'Expiring', 'Extended'].includes(certStatus(c))) continue;
        const until = c.extendedTo ?? c.expires;
        const left = daysTo(until);
        const ship = c.vesselId ? S.vessels.find((v) => v.id === c.vesselId)?.name ?? '' : 'Office';
        /* The latest milestone reached (an earlier one it passed is no longer worth sending), and the next one to come. */
        const reached = days.filter((d) => left <= d);
        const next = days.find((d) => left > d);
        const moments = [...(reached.length ? [reached[reached.length - 1]] : []), ...(next !== undefined ? [next] : [])];
        for (const m of moments) {
        const at = left <= m ? TODAY : new Date(Date.parse(until) - m * 864e5).toISOString().slice(0, 10);
        if (daysTo(at) > 60) continue;
        out.push({
          key: `certificate|${c.id}|${m}`, kind: 'certificate', what: `Certificate ${c.no}`, ship, company: c.company, date: until, days: daysTo(at), milestone: `${m} days before expiry`,
          label: `Expires ${fmtDate(until)} (${inDays(left)})`, href: routes.certificates(scheme, c.id),
          subject: `Your Green Award certificate ${c.no} expires on ${fmtDate(until)}`,
          body: `Dear client,\n\nThe Green Award certificate ${c.no}${c.vesselId ? ` for ${ship}` : ''} expires on ${fmtDate(until)}.\n\nTo keep the certificate, the next ${S.audit.toLowerCase()} has to take place before that date. Please let us know when and where it can be planned.\n\nKind regards,\n${user.name}\nGreen Award Foundation`,
        });
        }
      }
    }
    if (rules.findingOn || rules.overdueOn) {
      for (const f of allFindings(S, sd, ix)) {
        const n = notesOf(ops, f.audit.id, f.qid, f.elKey);
        if (!n?.deadline || f.stored?.status === 'Closed') continue;
        const left = daysTo(n.deadline);
        const over = left < 0;
        if (over ? !rules.overdueOn : !rules.findingOn) continue;
        const at = over || left <= rules.findingDays ? TODAY : new Date(Date.parse(n.deadline) - rules.findingDays * 864e5).toISOString().slice(0, 10);
        if (!over && daysTo(at) > 60) continue;
        const id = `${f.audit.id}|${f.qid ?? f.elKey}`;
        out.push({
          key: `finding|${id}|${over ? 'overdue' : rules.findingDays}`, kind: 'finding', what: `${severityLabel(f.severity)} finding ${f.code}`.trim(), ship: f.vessel.name, company: f.vessel.company, date: n.deadline, days: daysTo(at),
          milestone: over ? 'Deadline passed' : `${rules.findingDays} days before the deadline`, label: `Corrective action due ${fmtDate(n.deadline)} (${inDays(left)})`, href: routes.findings(scheme),
          subject: `${over ? 'Overdue: ' : ''}corrective action for the finding on ${f.vessel.name}`,
          body: `Dear client,\n\n${over ? 'The deadline for the corrective action of this finding has passed' : `The corrective action for this finding is due on ${fmtDate(n.deadline)}`}:\n\n${f.vessel.name}, ${f.audit.ref}\n${f.code ? `${f.code} ` : ''}${f.title}\n${n.action ? `Agreed action: ${n.action}\n` : ''}\nPlease send us the evidence that it has been put right${over ? ' as soon as possible' : ''}.\n\nKind regards,\n${user.name}\nGreen Award Foundation`,
        });
      }
    }
    return out.sort((a, b) => a.days - b.days || a.date.localeCompare(b.date));
  })();

  const now = all.filter((r) => r.days <= 0 && !sent[r.key]);
  const soon = all.filter((r) => r.days > 0 && !sent[r.key]);
  const done = Object.entries(sent).map(([key, s]) => ({ key, ...s, r: all.find((x) => x.key === key) })).sort((a, b) => b.on.localeCompare(a.on));
  const shown = tab === 'now' ? now : soon;

  const mark = (r: Reminder) => {
    save((o) => ({ ...o, remindersSent: { ...o.remindersSent, [r.key]: { on: TODAY, by: user.name, to: emailOf(r.company) || r.company } } }));
    toast(`Reminder to ${r.company} marked as sent.`);
  };
  const mail = (r: Reminder) => `mailto:${emailOf(r.company)}?subject=${encodeURIComponent(r.subject)}&body=${encodeURIComponent(r.body)}`;
  const saveRules = () => {
    if (!draft) return;
    const certDays = draft.certDays.filter((d) => Number.isFinite(d) && d > 0);
    save((o) => ({ ...o, reminderRules: { ...draft, certDays: certDays.length ? certDays : DEFAULT_REMINDERS.certDays } }));
    setDraft(null);
    toast('Reminder settings saved.');
  };

  return (
    <>
      <PageHead icon="bell" title="Client reminders" sub={`The reminders clients get about their expiring certificates and the findings that are due. Set when they go out, then email each one and mark it sent.`} />
      <div className="card" style={{ marginBottom: 16 }}>
        <div className="card-h">
          <div><h2>When reminders go out</h2><p className="small muted">{rules.certOn ? `Certificates: ${[...rules.certDays].sort((a, b) => b - a).join(', ')} days before they expire.` : 'Certificates: no reminders.'} {rules.findingOn ? `Findings: ${rules.findingDays} days before the corrective action is due.` : 'Findings: no reminder before the deadline.'} {rules.overdueOn ? 'And once the deadline has passed.' : ''}</p></div>
          {edit && !draft ? <button type="button" className="btn sm" onClick={() => setDraft(rules)}>Change</button> : null}
        </div>
        {draft ? (
          <div className="stat-filters" style={{ paddingBottom: 16 }}>
            <label className="row" style={{ gap: 6, display: 'flex' }}><input type="checkbox" checked={draft.certOn} onChange={(e) => setDraft({ ...draft, certOn: e.target.checked })} /> Remind about expiring certificates</label>
            <label>Days before expiry (comma separated)<input className="input" value={draft.certDays.join(', ')} onChange={(e) => setDraft({ ...draft, certDays: e.target.value.split(/[,\s]+/).filter(Boolean).map(Number) })} /></label>
            <label className="row" style={{ gap: 6, display: 'flex' }}><input type="checkbox" checked={draft.findingOn} onChange={(e) => setDraft({ ...draft, findingOn: e.target.checked })} /> Remind before a finding is due</label>
            <label>Days before the deadline<input className="input" type="number" min={1} value={draft.findingDays} onChange={(e) => setDraft({ ...draft, findingDays: Number(e.target.value) || 1 })} /></label>
            <label className="row" style={{ gap: 6, display: 'flex' }}><input type="checkbox" checked={draft.overdueOn} onChange={(e) => setDraft({ ...draft, overdueOn: e.target.checked })} /> Remind when a finding is overdue</label>
            <div className="row" style={{ gap: 8, alignItems: 'end', display: 'flex' }}><button type="button" className="btn primary sm" onClick={saveRules}>Save</button><button type="button" className="btn sm" onClick={() => setDraft(null)}>Cancel</button></div>
          </div>
        ) : null}
        <p className="hint" style={{ margin: '0 20px 16px' }}>The system does not email these by itself yet: <b>Email</b> opens a ready message to the client&apos;s addresses in your mail program. Settings and what was sent are kept in this browser until the Green Award service stores them.</p>
      </div>

      <div className="seg" role="group" aria-label="Reminders" style={{ marginBottom: 12 }}>
        <button type="button" className={tab === 'now' ? 'on' : ''} aria-pressed={tab === 'now'} onClick={() => setTab('now')}>To send now ({now.length})</button>
        <button type="button" className={tab === 'soon' ? 'on' : ''} aria-pressed={tab === 'soon'} onClick={() => setTab('soon')}>Coming up ({soon.length})</button>
        <button type="button" className={tab === 'sent' ? 'on' : ''} aria-pressed={tab === 'sent'} onClick={() => setTab('sent')}>Sent ({done.length})</button>
      </div>

      <div className="tablewrap">
        {tab === 'sent' ? (
          <table>
            <thead><tr><th>Reminder</th><th>Client</th><th>Sent</th><th>To</th></tr></thead>
            <tbody>
              {done.map((d) => (
                <tr key={d.key}><td>{d.r ? <><Link href={d.r.href} style={{ fontWeight: 600 }}>{d.r.what}</Link><div className="small muted">{d.r.ship} · {d.r.milestone}</div></> : <span className="small">{d.key.split('|').slice(0, 2).join(' ')}</span>}</td><td className="small">{d.r?.company ?? ''}</td><td className="small">{fmtDate(d.on)}<div className="muted">by {d.by}</div></td><td className="small">{d.to}</td></tr>
              ))}
              {!done.length ? <tr><td colSpan={4} className="empty">No reminder marked as sent yet.</td></tr> : null}
            </tbody>
          </table>
        ) : (
          <table>
            <thead><tr><th>Reminder</th><th>Client</th><th>Why</th><th>{tab === 'now' ? 'Due' : 'Goes out'}</th><th /></tr></thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.key}>
                  <td><Link href={r.href} style={{ fontWeight: 600 }}>{r.what}</Link><div className="small muted">{r.ship}</div></td>
                  <td className="small">{r.company}<div className="muted">{emailOf(r.company) || 'No email address on the register'}</div></td>
                  <td className="small">{r.label}<div className="muted">{r.milestone}</div></td>
                  <td className="small">{r.days <= 0 ? <span className={`pill ${r.kind === 'finding' && r.milestone === 'Deadline passed' ? 'bad' : 'warn'}`}>Now</span> : fmtDate(new Date(Date.parse(TODAY) + r.days * 864e5).toISOString().slice(0, 10))}</td>
                  <td style={{ whiteSpace: 'nowrap', textAlign: 'right' }}>
                    <a className="btn sm" href={mail(r)}>Email</a>{' '}
                    {edit ? <button type="button" className="btn sm" onClick={() => mark(r)}>Mark as sent</button> : null}
                  </td>
                </tr>
              ))}
              {!shown.length ? <tr><td colSpan={5} className="empty">{tab === 'now' ? 'No reminder to send today.' : 'No reminder in the next 60 days.'}</td></tr> : null}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
