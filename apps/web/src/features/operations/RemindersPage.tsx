'use client';

import Link from 'next/link';
import { useState } from 'react';
import { severityLabel, type SchemeKey } from '@gaf/checklist-schema';
import { useSort } from '@/components/useSort';
import { LocalOnly } from '@/components/LocalOnly';
import { PageHead } from '@/components/PageHead';
import { InfoTip } from '@/components/InfoTip';
import { FilterChip, ListToolbar, SearchField, Segments } from '@/components/ListToolbar';
import { can } from '@/lib/access';
import { allFindings } from '@/lib/findings';
import { fmtDate, TODAY } from '@/lib/format';
import { addDays, certificates, certStatus } from '@/lib/operations';
import { DEFAULT_REMINDERS, useOps, type ReminderRules } from '@/lib/ops-store';
import { useWorkspace } from '@/lib/platform';
import { useLocalRegister } from '@/lib/register-local';
import { routes } from '@/lib/routes';
import { notesOf } from '../findings/FindingNotes';

type Kind = 'certificate' | 'finding';
type Tab = 'all' | 'now' | 'soon' | 'sent';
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
  const [tab, setTab] = useState<Tab>('now');
  const [q, setQ] = useState('');
  const [kind, setKind] = useState<'' | Kind>('');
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
  /* One list: what to send now, what comes up, and what was sent (newest first), each row with its group. */
  type Row = { key: string; group: Exclude<Tab, 'all'>; r?: Reminder; sent?: (typeof done)[number] };
  const needle = q.trim().toLowerCase();
  const rows = ([
    ...now.map((r) => ({ key: r.key, group: 'now' as const, r })),
    ...soon.map((r) => ({ key: r.key, group: 'soon' as const, r })),
    ...done.map((d) => ({ key: d.key, group: 'sent' as const, r: d.r, sent: d })),
  ] as Row[]).filter((x) => (!kind || (x.r?.kind ?? x.key.split('|')[0]) === kind)
    && (!needle || [x.r?.what, x.r?.ship, x.r?.company, x.sent?.to, x.key].filter(Boolean).join(' ').toLowerCase().includes(needle)));
  /* What was sent today stays in the list to send, marked as sent, so nobody wonders where it went. */
  const shown = rows.filter((x) => tab === 'all' || x.group === tab || (tab === 'now' && x.sent?.on === TODAY));
  const sort = useSort<Row>();
  const filtered = !!needle || !!kind || tab !== 'now';

  const mark = (r: Reminder) => {
    save((o) => ({ ...o, remindersSent: { ...o.remindersSent, [r.key]: { on: TODAY, by: user.name, to: emailOf(r.company) || r.company } } }));
    toast(`Reminder to ${r.company} marked as sent.`);
  };
  const undo = (key: string) => {
    save((o) => { const { [key]: _gone, ...rest } = o.remindersSent ?? {}; void _gone; return { ...o, remindersSent: rest }; });
    toast('Set back to not sent.');
  };
  /* Red: the certificate expires within 30 days, or the deadline of a finding has passed. */
  const isUrgent = (r: Reminder) => (r.kind === 'certificate' ? r.date <= addDays(TODAY, 30) : r.milestone === 'Deadline passed');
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
      <div className="card info-bar" style={{ marginBottom: 16 }}>
        <div className="card-h">
          <div><h2 className="ux-h-tip">When reminders go out <InfoTip label="About sending reminders">Reminders are not sent by themselves: <b>Email</b> opens a ready message to the client&apos;s addresses in your mail program.<LocalOnly /></InfoTip></h2><p className="small muted">{rules.certOn ? `Certificates: ${[...rules.certDays].sort((a, b) => b - a).join(', ')} days before they expire.` : 'Certificates: no reminders.'} {rules.findingOn ? `Findings: ${rules.findingDays} days before the corrective action is due.` : 'Findings: no reminder before the deadline.'} {rules.overdueOn ? 'And once the deadline has passed.' : ''}</p></div>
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
      </div>

      <ListToolbar count={`${shown.length} reminder${shown.length === 1 ? '' : 's'}`} onClear={filtered ? () => { setQ(''); setKind(''); setTab('now'); } : undefined}>
        <SearchField value={q} onChange={setQ} label="Search reminders" placeholder={`Search ${S.unit.toLowerCase()}, client or certificate`} />
        <Segments label="Reminders" value={tab} onChange={setTab} options={([['all', 'All'], ['now', 'To send now'], ['soon', 'Coming up'], ['sent', 'Sent']] as [Tab, string][]).map(([id, label]) => ({ id, label, count: id === 'all' ? rows.length : rows.filter((x) => x.group === id).length }))} />
        <FilterChip label="About" value={kind} onChange={(v) => setKind(v as '' | Kind)} options={[{ value: 'certificate', label: 'Certificates' }, { value: 'finding', label: 'Findings' }]} />
      </ListToolbar>

      <div className="tablewrap">
        <table>
          <thead><tr>{sort.th('Reminder', (x) => x.r?.what ?? x.key)}{sort.th('Client', (x) => x.r?.company ?? x.sent?.to)}{sort.th('Why', (x) => x.r?.label)}{sort.th('When', (x) => x.sent?.on ?? (x.r ? addDays(TODAY, x.r.days) : null), { label: tab === 'soon' ? 'Goes out' : 'Status' })}<th><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>
            {sort.rows(shown).map(({ key, r, sent: d }) => (
              <tr key={key}>
                <td>{r ? <><Link href={r.href} style={{ fontWeight: 600 }}>{r.what}</Link><div className="small muted">{r.ship}</div></> : <span className="small">{key.split('|').slice(0, 2).join(' ')}</span>}</td>
                <td className="small">{r?.company ?? ''}<div className="muted">{d ? `To ${d.to}` : r ? emailOf(r.company) || 'No email address on the register' : ''}</div></td>
                <td className="small">{r ? <>{r.label}<div className="muted">{r.milestone}</div></> : null}</td>
                <td className="small nowrap">{d ? <><span className="pill status good">Sent {fmtDate(d.on)}</span><div className="muted">by {d.by}</div></>
                  : r!.days <= 0 ? <span className={`pill status ${isUrgent(r!) ? 'bad' : 'warn'}`}>To send</span>
                  : <><span className="pill status neutral">Coming up</span><div className="muted">{fmtDate(new Date(Date.parse(TODAY) + r!.days * 864e5).toISOString().slice(0, 10))}</div></>}</td>
                <td className="actions">
                  {r && !d ? <div className="inv-act">
                    <a className="btn sm" href={mail(r)}>Email</a>
                    {edit ? <button type="button" className="btn sm primary" aria-label={`Mark ${r.what} as sent`} onClick={() => mark(r)}>Mark as sent</button> : null}
                  </div> : d && edit ? <button type="button" className="btn sm ghost" aria-label={`Undo ${r?.what ?? key}`} onClick={() => undo(key)}>Undo</button> : null}
                </td>
              </tr>
            ))}
            {!shown.length ? <tr><td colSpan={5} className="empty">{filtered && (needle || kind) ? 'No reminders match these filters.' : tab === 'now' ? 'No reminder to send today.' : tab === 'soon' ? 'No reminder in the next 60 days.' : tab === 'sent' ? 'No reminder marked as sent yet.' : 'No reminders.'}</td></tr> : null}
          </tbody>
        </table>
      </div>
    </>
  );
}
