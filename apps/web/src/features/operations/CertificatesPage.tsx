'use client';

import { Req } from '@/components/Req';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { apiDownload, ApiError } from '@gaf/auth';
import { INLAND_LEVELS, levelText, platinumText, type PlatinumLabel, type SchemeKey } from '@gaf/checklist-schema';
import { useSort } from '@/components/useSort';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Drawer } from '@/components/Drawer';
import { InfoTip } from '@/components/InfoTip';
import { ListToolbar, SearchField, Segments } from '@/components/ListToolbar';
import { RowMenu } from '@/components/RowMenu';
import { MoreRows, useMoreRows } from '@/features/register/Pager';
import { PageHead } from '@/components/PageHead';
import { can } from '@/lib/access';
import {
  issueCertificate, labelCertificate, markAmendmentsSent, reviewCertificate, revokeCertificate, sendCertificate,
} from '@/lib/api-data';
import { fmtDate, relDays, TODAY } from '@/lib/format';
import { amendments, awaitingLevel, certificates, certStatus, certStatusLabel, certTone, daysFrom, invoices, type Certificate } from '@/lib/operations';
import { incentiveProviders } from '@/lib/incentive-sample';
import { useOps } from '@/lib/ops-store';
import { useWorkspace } from '@/lib/platform';
import { routes } from '@/lib/routes';
import { downloadCsv } from '@/lib/vessel-report';
import { extensions } from '@/lib/extensions';
import { ExtendDrawer, ExtensionsTable } from './Extensions';
import { ghgToDo, seesGhg } from '@/lib/ghg';
import { GhgChip } from './GhgChip';
import { GhgDrawer } from './GhgDrawer';
import { GhgFollowUp } from './GhgFollowUp';
import { CertificateDoc, useCertPrint, type CertSheet } from './CertificateDoc';
import { certSheetOf } from './certSheet';

const monthName = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });

type Tab = 'all' | 'expiring' | 'extensions' | 'amendments' | 'ghg';
type Mode = 'revoke';
const MODE_TEXT: Record<Mode, { title: string; label: string; button: string }> = {
  revoke: { title: 'Withdraw certificate', label: 'Withdrawn on', button: 'Withdraw and email client' },
};
/** The level and the Platinum label are separate: a vessel can have a level only, or a level with one or both labels. */
interface LevelPick { level: string; platinum: PlatinumLabel[] }
const NO_PICK: LevelPick = { level: '', platinum: [] };
const PLATINUM_CHOICES: PlatinumLabel[][] = [[], ['Propulsion'], ['Operations'], ['Propulsion', 'Operations']];
/** Expiry tone (UX spec H2): amber within 90 days, red once expired. */
const expiryTone = (end: string) => { const d = daysFrom(end); return d < 0 ? 'bad' : d <= 90 ? 'warn' : ''; };

function LevelFields({ id, name, value, disabled, onChange }: { id: string; name: string; value: LevelPick; disabled?: boolean; onChange: (v: LevelPick) => void }) {
  return (
    <>
      <div className="field"><label htmlFor={`${id}-level`}>Level<Req /></label>
        <select id={`${id}-level`} aria-required="true" className="input" aria-label={`Level for ${name}`} value={value.level} disabled={disabled} onChange={(e) => onChange({ ...value, level: e.target.value })}>
          <option value="">Choose the level…</option>{INLAND_LEVELS.map((l) => <option key={l}>{l}</option>)}
        </select></div>
      <div className="field"><label htmlFor={`${id}-platinum`}>Platinum label</label>
        <select id={`${id}-platinum`} className="input" aria-label={`Platinum label for ${name}`} value={value.platinum.join()} disabled={disabled} onChange={(e) => onChange({ ...value, platinum: PLATINUM_CHOICES.find((x) => x.join() === e.target.value) ?? [] })}>
          {PLATINUM_CHOICES.map((x) => <option key={x.join()} value={x.join()}>{platinumText(x) || 'No Platinum label'}</option>)}
        </select></div>
    </>
  );
}

/**
 * Certificates with their validity and versions, and the monthly list Business Support sends to incentive providers.
 */
export function CertificatesPage({ scheme }: { scheme: SchemeKey }) {
  const { S, sd, user, toast, remote, setCertificates, companies } = useWorkspace(scheme);
  const { ops, save } = useOps();
  const issue = can(user, 'certificates.issue');
  /** Seagoing GHG label: certification staff and Research, who follow it up after certification. */
  const ghgEdit = seesGhg(user, S, remote);
  /** The ship whose yearly GHG label is open. */
  const [ghgShip, setGhgShip] = useState<string | null>(null);
  const sendAmend = can(user, 'invoices.manage') || issue;
  const certs = useMemo(() => certificates(S, ops, sd), [S, ops, sd]);
  const qs = useSearchParams();
  const [tab, setTab] = useState<Tab>(() => (scheme === 'sea' && can(user, 'certificates.ghg') && qs.get('tab') === 'ghg' ? 'ghg' : qs.get('tab') === 'amendments' ? 'amendments' : qs.get('tab') === 'expiring' ? 'expiring' : 'all'));
  const [act, setAct] = useState<{ c: Certificate; mode: Mode; date: string; note: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  /* Opened from a ship's documents: that certificate is shown straight away. */
  const [review, setReview] = useState<Certificate | null>(null);
  const [opened, setOpened] = useState(false);
  if (!opened && qs.get('open')) { const c = certs.find((x) => x.id === qs.get('open')); if (c) { setOpened(true); setReview(c); } }
  const [extending, setExtending] = useState<Certificate | null>(null);
  const exts = useMemo(() => extensions(S, sd, ops), [S, sd, ops]);
  /** Inland: the level picked for each waiting vessel. Nothing is created until the button is pressed. */
  const [levels, setLevels] = useState<Record<string, LevelPick>>({});
  /** Inland: the certificate whose level or Platinum label is being changed. */
  const [relabel, setRelabel] = useState<{ c: Certificate; pick: LevelPick } | null>(null);
  /** The monthly list: this month and the eleven before it. Opens on the last month that has changes. */
  const [pickedMonth, setPickedMonth] = useState<string | null>(null);
  const months = useMemo(() => Array.from({ length: 12 }, (_, n) => { const d = new Date(`${TODAY.slice(0, 7)}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() - n); const m = d.toISOString().slice(0, 7); return { m, rows: amendments(S, m, ops) }; }), [S, ops]);
  const { m: month, rows: am } = months.find((x) => x.m === pickedMonth) ?? months.find((x) => x.rows.length) ?? months[0]!;
  const certPrint = useCertPrint();
  const sheetOf = (c: Certificate): CertSheet => certSheetOf(scheme, S, sd, companies, c);
  const ownerOf = (c: Certificate) => (c.kind === 'Office' ? null : S.vessels.find((v) => v.id === c.vesselId)?.owner ?? null);
  /* The label can change while the certificate is open. */
  const reviewGhg = review ? (certs.find((x) => x.id === review.id) ?? review).ghg : undefined;
  const vesselName = (c: Certificate) => S.vessels.find((v) => v.id === c.vesselId)?.name ?? c.company;
  /* The list grows while scrolling; a search or another view starts from the top again. */
  const rows = useMoreRows();
  const [q, setQ] = useState('');
  const needle = q.trim().toLowerCase();
  const expiring = certs.filter((c) => ['Expiring', 'Expired', 'Extended'].includes(certStatus(c)));
  /* The search finds a ship's name or number, the certificate number and the company. */
  const hit = (c: Certificate) => !needle || [vesselName(c), S.vessels.find((v) => v.id === c.vesselId)?.ref, c.no, c.company].some((x) => x?.toLowerCase().includes(needle));
  const listed = (tab === 'expiring' ? expiring : certs).filter(hit);
  const sort = useSort<Certificate>();
  const amSort = useSort<(typeof am)[number]>();
  const [confirmWithdraw, setConfirmWithdraw] = useState(false);
  const sea = scheme === 'sea';
  const ghgOpen = ghgEdit ? ghgToDo(S, sd, ops) : 0;

  /** Runs an API change on one certificate and puts its new state into the lists. */
  const apply = async (job: () => Promise<Certificate>, done: (c: Certificate) => string, after?: () => void) => {
    setBusy(true); setError('');
    try {
      const saved = await job();
      setCertificates((r) => ({ ...r, certs: r.certs.some((x) => x.id === saved.id) ? r.certs.map((x) => (x.id === saved.id ? saved : x)) : [saved, ...r.certs] }));
      toast(done(saved));
      after?.();
    } catch (e) {
      /* The service can be older than this console: it then does not know the labels yet, or the rights of a certification officer. */
      const old = e instanceof ApiError && (/^Cannot POST/i.test(e.message) || /property platinum/i.test(e.message));
      const text = old ? 'This was not saved: it needs the next update of the Green Award service.'
        : e instanceof ApiError && e.status === 403 ? 'This was not saved: the Green Award service does not allow it for your role yet.'
          : e instanceof ApiError ? e.message : 'The certificate was not changed. Check the connection and try again.';
      setError(text);
      if (!act && !review && !relabel) toast(text, 'error');
    } finally { setBusy(false); }
  };
  const submitAct = () => {
    if (!act || !act.date || !act.note.trim()) return;
    if (remote) {
      const { c, date, note } = act;
      const job = () => revokeCertificate(c.id, date, note.trim());
      void apply(job, (x) => `Certificate ${x.no} withdrawn. Earlier versions stay on file.`, () => setAct(null));
      return;
    }
    save((o) => ({ ...o, certEvents: { ...o.certEvents, [act.c.id]: [...(o.certEvents[act.c.id] ?? []), { date: act.date, kind: 'Revoked', note: act.note }] } }));
    toast(`Certificate ${act.c.no} withdrawn. Earlier versions stay on file.`);
    setAct(null);
  };
  /* A review or send only counts for the version it was done on. */
  const dispatch = (c: Certificate) => (remote
    ? (c.reviewedOn ? { version: c.version, reviewed: c.reviewedOn, sent: c.sentOn } : undefined)
    : (ops.certDispatch[c.id]?.version === c.version ? ops.certDispatch[c.id] : undefined));
  const markReviewed = (c: Certificate) => {
    if (remote) { void apply(() => reviewCertificate(c.id), (x) => `${x.no} reviewed. It can now be sent to the client.`, () => setReview(null)); return; }
    save((o) => ({ ...o, certDispatch: { ...o.certDispatch, [c.id]: { version: c.version, reviewed: TODAY } } }));
    toast(`${c.no} reviewed. It can now be sent to the client.`);
    setReview(null);
  };
  const send = (c: Certificate) => {
    if (remote) { void apply(() => sendCertificate(c.id), (x) => `Certificate ${x.no} sent to the client, with the Green Award logo${!sea && x.kind === 'Ship' && x.level ? ' and level seal' : ''}.`); return; }
    save((o) => ({ ...o, certDispatch: { ...o.certDispatch, [c.id]: { ...o.certDispatch[c.id], sent: TODAY } } }));
    toast(`Certificate ${c.no} marked as sent to the client, with the Green Award logo${!sea && c.kind === 'Ship' && c.level ? ' and level seal' : ''}.`);
  };
  const saveLevel = () => {
    if (!relabel?.pick.level) return;
    const { c, pick } = relabel;
    const done = (x: Certificate) => `${x.no}: ${levelText(pick.level, pick.platinum)}. Review version ${x.version}, then send it to the client.`;
    if (remote) { void apply(() => labelCertificate(c.id, pick), done, () => setRelabel(null)); return; }
    save((o) => ({ ...o, certEvents: { ...o.certEvents, [c.id]: [...(o.certEvents[c.id] ?? []), { date: TODAY, on: TODAY, kind: 'Level change', note: `${levelText(c.level, c.platinum) || 'No level'} → ${levelText(pick.level, pick.platinum)}`, ...pick }] } }));
    toast(done({ ...c, version: c.version + 1 }));
    setRelabel(null);
  };
  /** The PDF of the current version, as the client receives it (GA-S-2026-0001-v1.pdf). Only with the API. */
  const download = (c: Certificate) => {
    apiDownload(`/certificates/${c.id}/pdf`, `${c.no}-v${c.version}.pdf`).catch((e: Error) => toast(e.message, 'error'));
  };
  const exportAmendments = () => downloadCsv(`gaf-${scheme}-amendments-${month}.csv`, [['Date', 'Certificate', S.unit, 'Company', 'Change', 'Expiry date'],
    ...am.map((r) => [r.date, r.cert.no, r.cert.vesselId ? vesselName(r.cert) : '', r.cert.company, r.change, r.cert.extendedTo ?? r.cert.expires])]);
  const sentOn = (S.amendmentsSent ?? ops.amendments)[month];
  const markSent = async () => {
    if (!remote) { save((o) => ({ ...o, amendments: { ...o.amendments, [month]: TODAY } })); toast('Recorded: the monthly list was sent to the incentive providers.'); return; }
    try {
      const r = await markAmendmentsSent(scheme, month);
      setCertificates((c) => ({ ...c, amendmentsSent: { ...c.amendmentsSent, [r.month]: r.sentOn } }));
      toast('Recorded: the monthly list was sent to the incentive providers.');
    } catch (e) { toast(e instanceof ApiError ? e.message : 'It was not recorded that the list was sent. Check the connection and try again.', 'error'); }
  };

  /* Certificates are generated automatically once the information is complete and the invoice is paid. Inland certificates
     also need their level: until it is recorded the ship waits here, and choosing the level completes the information. */
  const invs = useMemo(() => invoices(S, sd, ops), [S, sd, ops]);
  const paid = (a: { id: string; ref: string }) => {
    const mine = remote ? invs.filter((i) => i.what.startsWith(a.ref)) : invs.filter((i) => i.id === `inv-${a.id}`);
    return mine.length > 0 && mine.every((i) => i.status === 'Paid');
  };
  const waiting = useMemo(() => awaitingLevel(S, sd, certs, paid, (v) => !remote && !!ops.levels[v.id]),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [S, sd, certs, invs, ops.levels, remote]);
  const chooseLevel = (v: { id: string; name: string }, auditId: string, { level, platinum }: LevelPick) => {
    if (!level) return;
    if (remote) { void apply(() => issueCertificate(scheme, { scope: 'ship', vesselId: v.id, auditId, level, ...(platinum.length ? { platinum } : {}) }), (x) => `${x.no} created for ${v.name}. Review it, then send it to the client.`); return; }
    save((o) => ({ ...o, levels: { ...o.levels, [v.id]: level }, platinum: { ...o.platinum, [v.id]: platinum } }));
    toast(`Level recorded for ${v.name}. The certificate is created now.`);
  };

  return (
    <>
      <PageHead icon="award" title="Certificates" sub={`${sea ? 'Ship and office' : 'Vessel and terminal'} certificates: validity and version history. A certificate is created automatically once its information is complete and the invoice is paid.${issue ? ' Each change creates a new version; superseded versions stay on file.' : ''}`} />
      {issue && waiting.length ? (
        <section className="card" style={{ padding: 16, marginBottom: 14 }} aria-label="Waiting for information">
          <h2 className="ph-title">Waiting for information <InfoTip label="About waiting for information">These {S.units.toLowerCase()} are approved and paid for. Choose the level, and the Platinum label if the {S.unit.toLowerCase()} has one. Then create the certificate.</InfoTip></h2>
          <div className="list">
            {waiting.map(({ vessel, audit }) => (
              <div key={vessel.id} className="sched">
                <div><b>{vessel.name}</b><div className="small muted">{audit.ref} · {vessel.company}</div></div>
                <div className="chips" style={{ alignItems: 'flex-end' }}>
                  <LevelFields id={`w-${vessel.id}`} name={vessel.name} value={levels[vessel.id] ?? NO_PICK} disabled={busy} onChange={(v) => setLevels((l) => ({ ...l, [vessel.id]: v }))} />
                  <button className="btn primary" disabled={busy || !levels[vessel.id]?.level} aria-label={`Create certificate for ${vessel.name}`} onClick={() => chooseLevel(vessel, audit.id, levels[vessel.id] ?? NO_PICK)}>Create certificate</button>
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}
      <ListToolbar label="Certificates" count={tab === 'all' || tab === 'expiring' ? `${listed.length} certificate${listed.length === 1 ? '' : 's'}` : undefined} onClear={needle && (tab === 'all' || tab === 'expiring') ? () => { setQ(''); rows.reset(); } : undefined}>
        {tab === 'all' || tab === 'expiring' ? <SearchField value={q} onChange={(v) => { setQ(v); rows.reset(); }} placeholder={`Search ${S.unit.toLowerCase()} name, ${S.idLabel}, certificate number or company`} /> : null}
        <Segments<Tab> label="Certificates view" value={tab} onChange={(id) => { setTab(id); rows.reset(); }} options={[
          { id: 'all', label: 'All', count: certs.length }, { id: 'expiring', label: 'Expiring or expired', count: expiring.length },
          { id: 'extensions', label: 'Extensions', count: exts.length }, { id: 'amendments', label: 'Monthly list', count: am.length },
          ...(sea && can(user, 'certificates.ghg') ? [{ id: 'ghg' as const, label: 'GHG to follow up', count: ghgOpen }] : []),
        ]} />
        {tab === 'amendments' ? <Segments label="Month" value={month} onChange={setPickedMonth} options={months.map((x) => ({ id: x.m, label: monthName(x.m), count: x.rows.length }))} /> : null}
      </ListToolbar>

      {tab === 'ghg' ? <GhgFollowUp certs={certs} />
        : tab === 'extensions' ? <ExtensionsTable scheme={scheme} list={exts} billing={can(user, 'invoices.view')} /> : tab !== 'amendments' ? (
        <div className="tablewrap rl cert-list">
          <table>
            <thead><tr>{sort.th('Certificate', (c) => c.no)}{sort.th(`${S.unit} / company`, vesselName)}{sea ? null : <>{sort.th('Level', (c) => (c.interim ? 'Interim' : c.level))}{sort.th('Platinum label', (c) => platinumText(c.platinum))}</>}{sort.th('Expiry date', (c) => c.extendedTo ?? c.expires)}{sea ? sort.th('GHG label', (c) => c.ghg) : null}{sea ? sort.th('Intermediate', (c) => (c.kind === 'Office' ? null : c.intermediate ? 'Eligible' : 'Not eligible'), { title: 'Intermediate survey: it can replace annual surveys 1 and 2.' }) : null}{sort.th('Status', (c) => certStatusLabel(certStatus(c)))}{issue || remote || ghgEdit ? <th><span className="sr-only">Actions</span></th> : null}</tr></thead>
            <tbody>
              {sort.rows(listed).slice(0, rows.shown).map((c) => {
                const st = certStatus(c);
                const end = c.extendedTo ?? c.expires;
                const d = dispatch(c);
                const tone = st === 'Revoked' ? '' : expiryTone(end);
                return (
                  <tr key={c.id}>
                    <td data-label="Certificate" className="nowrap"><div className="mono" style={{ fontWeight: 600 }}>{c.no}</div><div className="small muted">Version {c.version}</div></td>
                    <td data-label={`${S.unit} / company`}><div className="cert-name">{c.vesselId ? <Link href={routes.vesselReport(scheme, c.vesselId, 'certification')} title="Certification record">{vesselName(c)}</Link> : vesselName(c)}{c.kind === 'Office' ? <span className="tag">Office</span> : null}</div>{c.vesselId ? <div className="small muted cert-co" title={ownerOf(c) ? `${S.unit} owner: ${ownerOf(c)}` : undefined}>{c.company}</div> : null}</td>
                    {sea ? null : <>
                      <td data-label="Level">{c.interim ? <span className="pill neutral">Interim</span> : c.level ? <span className={`level ${c.level.toLowerCase()}`}>{c.level}</span> : <span className="pill warn">Not chosen</span>}</td>
                      <td data-label="Platinum label">{c.platinum?.length ? <span className="plat-seal" title={platinumText(c.platinum)}>{c.platinum.map((p) => (
                        // eslint-disable-next-line @next/next/no-img-element -- a static SVG from /brand
                        <img key={p} src={`/brand/seal-platinum-${p.toLowerCase()}.svg`} alt="" />
                      ))}<span className="tag">{platinumText(c.platinum)}</span></span> : <span className="muted">–</span>}</td>
                    </>}
                    <td data-label="Expiry date" className="num small cert-expcell" title={`Issued ${fmtDate(c.issued)}`}><div className={tone ? `cert-exp ${tone}` : undefined}>{fmtDate(end)}</div>{c.extendedTo ? <div className="small muted">extended from {fmtDate(c.expires)}</div> : <div className={`small ${tone ? `cert-exp ${tone}` : 'muted'}`}>{relDays(end)}</div>}{c.dateChange ? <div className="small muted">date changed: {c.dateChange.reason}</div> : null}</td>
                    {sea ? <td data-label="GHG label">{c.kind === 'Office' ? <span className="muted">–</span> : c.ghg ? <GhgChip label={c.ghg} />
                      : ghgEdit && !c.revoked && c.vesselId ? <button className="set-btn" aria-label={`Set the GHG label of ${vesselName(c)}`} onClick={() => setGhgShip(c.vesselId!)}>+ Set</button> : <span className="muted">–</span>}</td> : null}
                    {sea ? <td data-label="Intermediate" className="small nowrap">{c.kind === 'Office' ? '–' : c.intermediate ? 'Eligible' : 'Not eligible'}</td> : null}
                    <td data-label="Status"><span className={`pill status ${certTone(st)}`}>{certStatusLabel(st)}</span>{d?.sent ? <div className="small muted">sent {fmtDate(d.sent)}</div> : null}</td>
                    {issue || remote || ghgEdit ? <td className="actions" data-label="Actions">
                      <button className="btn sm" onClick={() => { setError(''); setReview(c); }}>{issue && st !== 'Revoked' ? (d ? 'Reviewed' : 'Review') : 'View'}</button>
                      <RowMenu label={`More actions for ${c.no}`} items={[
                        issue && st !== 'Revoked' && { label: d?.sent ? `Sent to client ${fmtDate(d.sent)}` : 'Send certificate to client', onSelect: () => send(c), disabled: !d || !!d.sent, reason: d?.sent ? undefined : !d ? 'Review the certificate first' : undefined },
                        issue && st !== 'Revoked' && !sea && !c.interim && c.kind !== 'Office' && { label: 'Change level…', onSelect: () => { setError(''); setRelabel({ c, pick: { level: c.level, platinum: c.platinum ?? [] } }); } },
                        issue && st !== 'Revoked' && !c.interim && { label: 'Extend…', onSelect: () => setExtending(c) },
                        remote && { label: 'Download PDF', onSelect: () => download(c) },
                        c.vesselId ? { label: 'Version history', href: routes.vesselReport(scheme, c.vesselId, 'certification') } : null,
                        ghgEdit && c.kind === 'Ship' && !!c.vesselId && { label: 'GHG label…', onSelect: () => setGhgShip(c.vesselId!) },
                        issue && st !== 'Revoked' && { label: 'Withdraw certificate…', danger: true, onSelect: () => { setError(''); setAct({ c, mode: 'revoke', date: TODAY, note: '' }); } },
                      ]} />
                    </td> : null}
                  </tr>
                );
              })}
              {!listed.length ? <tr><td colSpan={11} className="empty">{needle ? `No certificates match “${q.trim()}”.` : certs.length ? 'No certificates in this view.' : 'No certificates yet.'}</td></tr> : null}
            </tbody>
          </table>
          <MoreRows total={listed.length} shown={rows.shown} onMore={rows.more} label="certificates" />
        </div>
      ) : (
        <div className="card">
          <div className="card-h">
            <div><h2 className="ph-title">Monthly list · {monthName(month)} <InfoTip label="About the monthly list">New, renewed, extended, expired and withdrawn certificates of one month. Incentive providers get this list once a month, so they know which certificates are valid.</InfoTip></h2>{!sentOn && sendAmend ? <p className="small muted">Recording it as sent does not send the list: export it and email it yourself first.</p> : null}{(() => { const to = incentiveProviders(S, ops, scheme, remote).filter((p) => p.active && p.amendments); return <p className="small muted">Send to: {to.length ? to.map((p) => p.email ? `${p.name} (${p.email})` : p.name).join(', ') : 'no incentive providers marked to get it yet'} · <Link href={routes.incentives(scheme)}>Incentive providers</Link></p>; })()}</div>
            <div className="chips">
              <button className="btn" disabled={!am.length} title={am.length ? undefined : 'No changes to export this month'} onClick={exportAmendments}>Export (CSV)</button>
              {sentOn ? <span className="pill status good">Sent {fmtDate(sentOn)}</span>
                : sendAmend ? <button className="btn primary" disabled={!am.length} onClick={() => void markSent()}>Record as sent</button> : null}
            </div>
          </div>
          <div className="tablewrap" style={{ border: 0, borderRadius: 0 }}>
            <table>
              <thead><tr>{amSort.th('Date', (r) => r.date)}{amSort.th('Certificate', (r) => r.cert.no)}{amSort.th(`${S.unit} / company`, (r) => vesselName(r.cert))}{amSort.th('Change', (r) => r.change)}</tr></thead>
              <tbody>
                {amSort.rows(am).map((r, i) => <tr key={i}><td className="num small">{fmtDate(r.date)}</td><td className="mono">{r.cert.no}</td><td>{vesselName(r.cert)}</td><td><span className="tag">{r.change}</span></td></tr>)}
                {!am.length ? <tr><td colSpan={4} className="empty">No changes this month.</td></tr> : null}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {review ? (
        <Drawer label="Review certificate" style={{ width: 'min(1040px, 100vw)', maxWidth: '100vw' }} onClose={() => setReview(null)}>
            <div className="drawer-head stay"><h2>Review certificate</h2><button type="button" className="btn sm" aria-label="Close panel" onClick={() => setReview(null)}>Close</button></div>
            <p className="small muted">{review.no} · {vesselName(review)}</p>
            <div className="cert-review">
              <div className="cert-side">
                <div className="cert-facts">{([
                  ['Company', review.company],
                  ...(ownerOf(review) ? [[`${S.unit} owner`, ownerOf(review)!]] : []),
                  ['Type', `${review.kind === 'Ship' ? S.unit : review.kind}${review.interim ? ' (interim)' : ''} · version ${review.version}`],
                  ...(sea ? [] : [
                    ['Level', review.interim ? `Interim, expected ${review.expectedLevel ?? 'Silver'}` : review.level || 'Not chosen yet'],
                    ...(review.interim ? [] : [['Platinum label', platinumText(review.platinum) || 'None']]),
                  ]),
                  ['Issue date', fmtDate(review.issued)],
                  ['Expiry date', fmtDate(review.extendedTo ?? review.expires)],
                  ...(sea && reviewGhg ? [['GHG label', reviewGhg]] : []),
                  ['Status', certStatusLabel(certStatus(review))],
                ] as [string, string][]).map(([label, value]) => <div key={label} className="field"><span className="small muted">{label}</span><b>{value}</b></div>)}</div>
                {sea && review.kind === 'Ship' && ghgEdit && !review.revoked && review.vesselId ? <div className="chips"><button type="button" className="btn sm" onClick={() => setGhgShip(review.vesselId!)}>{reviewGhg ? 'Open GHG label' : 'Set GHG label'}</button></div> : null}
                {error ? <div className="notice small" role="alert">{error}</div> : null}
                <div className="field">
                  <span className="small muted">Logo files sent with the certificate <InfoTip label="About the logo files">The client may use them while the certificate is valid. The email explains this.</InfoTip></span>
                  <div className="chips" style={{ alignItems: 'flex-end' }}>
                    {logoFilesOf(review, sea).map((f) => (
                      <a key={f.src} className="btn sm ghost" href={f.src} download={f.name} title={`Download ${f.name}`} style={{ display: 'grid', justifyItems: 'center', gap: 4, height: 'auto', padding: 6 }}>
                        {/* eslint-disable-next-line @next/next/no-img-element -- a static SVG from /brand */}
                        <img src={f.src} alt="" style={{ height: 48, width: 'auto' }} /><span className="small">{f.label}</span>
                      </a>
                    ))}
                  </div>
                </div>
                <div className="chips">
                  {dispatch(review) ? <span className="pill status good">Reviewed {fmtDate(dispatch(review)!.reviewed)}</span> : issue && certStatus(review) !== 'Revoked' ? <button className="btn primary" disabled={busy} onClick={() => markReviewed(review)}>Mark as reviewed</button> : null}
                  <button className="btn" onClick={() => certPrint.print(sheetOf(review))}>Print or save as PDF</button>
                  {remote ? <button className="btn" onClick={() => download(review)}>Download PDF</button> : null}
                  <button className="btn cancel" onClick={() => setReview(null)}>Cancel</button>
                </div>
              </div>
              <div className="cert-frame" aria-label="Certificate preview">
                <div style={{ width: 794 * 0.55, height: 1123 * 0.55 }}><div style={{ transform: 'scale(0.55)', transformOrigin: 'top left', width: 794 }}><CertificateDoc sheet={sheetOf(review)} preview /></div></div>
              </div>
            </div>
        </Drawer>
      ) : null}
      {certPrint.node()}
      {ghgShip ? <GhgDrawer vesselId={ghgShip} onClose={() => setGhgShip(null)} /> : null}
      {extending ? <ExtendDrawer scheme={scheme} cert={extending} holder={vesselName(extending)} onClose={() => setExtending(null)} /> : null}

      {relabel ? (
        <Drawer label="Change level or Platinum label" onClose={() => setRelabel(null)}>
            <div className="drawer-head stay"><h2 className="ph-title">Change level or Platinum label <InfoTip label="About changing the level">Both are shown on the certificate, so saving makes version {relabel.c.version + 1}. Review it and send it to the client again.</InfoTip></h2><button type="button" className="btn sm" aria-label="Close panel" onClick={() => setRelabel(null)}>Close</button></div>
            <p className="small muted">{relabel.c.no} · {vesselName(relabel.c)}</p>
            <LevelFields id="rl" name={vesselName(relabel.c)} value={relabel.pick} disabled={busy} onChange={(pick) => setRelabel({ ...relabel, pick })} />
            {error ? <div className="notice small" role="alert">{error}</div> : null}
            <div className="chips"><button className="btn primary" disabled={busy || !relabel.pick.level || levelText(relabel.pick.level, relabel.pick.platinum) === levelText(relabel.c.level, relabel.c.platinum)} onClick={saveLevel}>Save</button><button className="btn cancel" onClick={() => setRelabel(null)}>Cancel</button></div>
        </Drawer>
      ) : null}

      {act ? (
        <Drawer label={MODE_TEXT[act.mode].title} onClose={() => setAct(null)}>
            <div className="drawer-head stay"><h2>{MODE_TEXT[act.mode].title}</h2><button type="button" className="btn sm" aria-label="Close panel" onClick={() => setAct(null)}>Close</button></div>
            <p className="small muted">{act.c.no} · {vesselName(act.c)}</p>
            <p>The certificate is no longer valid from the date below. The main contacts of {vesselName(act.c)} get an email with the date and the reason. This cannot be undone here.</p>
            <div className="field"><label htmlFor="ce-d">{MODE_TEXT[act.mode].label}<Req /></label><input id="ce-d" aria-required="true" type="date" className="input" value={act.date} onChange={(e) => setAct({ ...act, date: e.target.value })} /></div>
            <div className="field"><label htmlFor="ce-n">Reason<Req /></label><input id="ce-n" aria-required="true" className="input" value={act.note} onChange={(e) => setAct({ ...act, note: e.target.value })} /></div>
            {error ? <div className="notice small" role="alert">{error}</div> : null}
            <div className="chips"><button className={act.mode === 'revoke' ? 'btn danger' : 'btn primary'} disabled={!act.date || !act.note.trim() || busy} onClick={() => setConfirmWithdraw(true)}>{MODE_TEXT[act.mode].button}</button><button className="btn cancel" onClick={() => setAct(null)}>Cancel</button></div>
        </Drawer>
      ) : null}
      {act && confirmWithdraw ? (
        <ConfirmDialog title={`Withdraw certificate ${act.c.no}?`} confirm={MODE_TEXT[act.mode].button} danger onConfirm={submitAct} onClose={() => setConfirmWithdraw(false)}>
          <p>{vesselName(act.c)} loses its certificate from {fmtDate(act.date)}. The main contacts get an email with the date and the reason. This cannot be undone here.</p>
        </ConfirmDialog>
      ) : null}
    </>
  );
}

/** The logo files the API emails with a certificate (apps/api/src/modules/certificates/brand-files.ts): the Green Award
 * logo, and for an Inland vessel the seal of its level and of each Platinum label. */
function logoFilesOf(c: Certificate, sea: boolean): { label: string; name: string; src: string }[] {
  const out = [{ label: 'Green Award logo', name: 'Green-Award-logo.svg', src: '/brand/green-award-logo.svg' }];
  if (!sea && c.kind === 'Ship' && !c.interim) {
    if (['Bronze', 'Silver', 'Gold'].includes(c.level)) out.push({ label: `${c.level} seal`, name: `Green-Award-${c.level}-seal.svg`, src: `/brand/seal-${c.level.toLowerCase()}.svg` });
    for (const p of c.platinum ?? []) out.push({ label: `Platinum ${p}`, name: `Green-Award-Platinum-${p}-seal.svg`, src: `/brand/seal-platinum-${p.toLowerCase()}.svg` });
  }
  return out;
}
