'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { apiDownload } from '@gaf/auth';
import { severityLabel, type SchemeKey } from '@gaf/checklist-schema';
import { PageHead } from '@/components/PageHead';
import { ShareDialog } from '@/components/ShareDialog';
import { can } from '@/lib/access';
import { fmtDate, statusLabel, statusTone, TODAY } from '@/lib/format';
import { certificates, certStatusLabel } from '@/lib/operations';
import { useOps } from '@/lib/ops-store';
import { useWorkspace } from '@/lib/platform';
import { routes } from '@/lib/routes';
import {
  downloadCsv, fetchBenchmark, fetchHistory, fetchRecord, localBenchmark, localHistory, localRecord, REPORT_LABEL,
  type Benchmark, type CertRecord, type History, type ReportKind,
} from '@/lib/vessel-report';

type Tab = ReportKind;
const TABS: Tab[] = ['benchmark', 'history', 'certification'];
const TONE = { ok: 'good', warn: 'warn', bad: 'bad', muted: '' } as const;
const CERT_TONE: Record<string, string> = { Valid: 'good', Expiring: 'warn', Expired: 'bad', Withdrawn: 'bad', 'Not yet valid': '' };
const pct = (n: number | null | undefined) => (n === null || n === undefined ? '–' : `${n}%`);

/**
 * One vessel's benchmark (its score against its ship type and the whole fleet) and its history (audits, findings,
 * certificates) and its certification record (level, validity, every certificate and its changes). Each can be
 * exported, printed to PDF and emailed to the client's contacts.
 */
/** The console has one "today" (lib/format.ts): a report is never shown as generated after it. */
const asOf = (d: string) => (d > TODAY ? TODAY : d);

export function VesselReportPage({ scheme }: { scheme: SchemeKey }) {
  const qs = useSearchParams();
  const id = qs.get('id') ?? '';
  const { S, sd, ix, user, toast, remote } = useWorkspace(scheme);
  /** Benchmark and history need results or all audits; a role with certificates only sees the certification record. */
  const results = can(user, 'results.view') || can(user, 'audits.viewAll');
  const tabs = results ? TABS : (['certification'] as Tab[]);
  const [chosen, setTab] = useState<Tab>(TABS.find((t) => t === qs.get('tab')) ?? 'benchmark');
  const tab = tabs.includes(chosen) ? chosen : tabs[0]!;
  const { ops } = useOps();
  const [server, setServer] = useState<{ id: string; b: Benchmark | null; h: History | null; r: CertRecord | null; error?: string } | null>(null);
  const [sharing, setSharing] = useState(false);

  const local = useMemo(() => (remote ? null : {
    b: localBenchmark({ scheme, S, sd, ix }, id),
    h: localHistory({ scheme, S, sd, ix }, certificates(S, ops, sd), id),
    r: localRecord({ scheme, S, sd, ix }, certificates(S, ops, sd), id),
  }), [remote, scheme, S, sd, ix, ops, id]);

  useEffect(() => {
    if (!remote || !id) return;
    let live = true;
    Promise.all([results ? fetchBenchmark(id) : null, results ? fetchHistory(id) : null, fetchRecord(id)])
      .then(([b, h, r]) => { if (live) setServer({ id, b, h, r }); })
      .catch((e: Error) => { if (live) setServer({ id, b: null, h: null, r: null, error: e.message }); });
    return () => { live = false; };
  }, [remote, id, results]);

  const back = results ? { href: routes.statistics(scheme), label: 'statistics' } : { href: routes.certificates(scheme), label: 'certificates' };
  const data = remote ? (server?.id === id ? server : null) : local;
  if (!can(user, 'results.view') && !can(user, 'audits.viewAll') && !can(user, 'certificates.view')) return <div className="card empty">Your role does not include {S.unit.toLowerCase()} reports. <Link href={routes.dashboard(scheme)}>Go to the dashboard</Link></div>;
  if (remote && !data) return <div className="card empty" role="status">Loading the report…</div>;
  const failed = remote && server?.id === id ? server.error : undefined;
  if (failed) return <div className="card empty" role="alert">The report could not be loaded. Reload the page to try again. <Link href={back.href}>Back to {back.label}</Link><div className="small">{failed}</div></div>;
  const b = data?.b ?? null;
  const h = data?.h ?? null;
  const r = data?.r ?? null;
  if (!r || (results && (!b || !h))) return <div className="card empty">This {S.unit.toLowerCase()} does not exist. <Link href={back.href}>Back to {back.label}</Link></div>;

  const exportCsv = () => {
    if (remote) { apiDownload(`/vessels/${id}/${tab}/export`, `${tab}-${r.vessel.ref}.csv`).catch((e: Error) => toast(e.message, 'error')); return; }
    if (tab === 'benchmark' && b) {
      downloadCsv(`benchmark-${b.vessel.ref}-${b.generated}.csv`, [
        ['Green Award benchmark', b.vessel.name, b.vessel.ref, b.vessel.type, b.vessel.company], ['Generated', asOf(b.generated)],
        ['Fleet average %', b.fleet.average, `${b.fleet.vessels} vessels`], [`${b.vessel.type} average %`, b.sameType.average, `${b.sameType.vessels} vessels`],
        ['Rank in the fleet', b.rank ? `${b.rank} of ${b.fleet.vessels}` : ''], [],
        ['Audit', 'Type', 'Date', 'Status', 'Result', 'Score %', 'Fleet average %', 'Difference'],
        ...b.audits.map((a) => [a.ref, a.type, a.date, a.status, a.result, a.pct, b.fleet.average, b.fleet.average === null ? '' : a.pct - b.fleet.average]),
      ]);
    } else if (tab === 'certification') {
      downloadCsv(`certification-${r.vessel.ref}-${r.generated}.csv`, [
        ['Green Award certification record', r.vessel.name, r.vessel.ref, r.vessel.type, r.vessel.company], ['Generated', asOf(r.generated)], ['Status', r.status.label, r.status.detail], [],
        ['Certificate', 'Level', 'Issued', 'Expires', 'Extended to', 'Valid until', 'Status', 'Version', 'Withdrawn'],
        ...r.certificates.map((c) => [c.number, c.level, c.issued, c.expires, c.extendedTo, c.validUntil, c.status, c.version, c.withdrawn]),
      ]);
    } else if (h) {
      downloadCsv(`history-${h.vessel.ref}-${h.generated}.csv`, [
        ['Green Award history', h.vessel.name, h.vessel.ref, h.vessel.type, h.vessel.company], ['Generated', asOf(h.generated)], [],
        ['Audit', 'Type', 'Date', 'Status', 'Result', 'Score %', 'Findings'],
        ...h.audits.map((a) => [a.ref, a.type, a.date, a.status, a.result, a.pct, a.findings.length]), [],
        ['Certificate', 'Level', 'Issued', 'Expires', 'Extended to', 'Withdrawn'],
        ...h.certificates.map((c) => [c.number, c.level, c.issued, c.expires, c.extendedTo, c.revoked]),
      ]);
    }
  };

  const diff = b?.latest && b.fleet.average !== null ? b.latest.pct - b.fleet.average : null;
  return (
    <>
      <PageHead back={back} icon="chart" title={r.vessel.name} sub={`${r.vessel.type} · ${S.idLabel} ${r.vessel.ref} · ${r.vessel.company}`}>
        <button className="btn" onClick={exportCsv}>Export (CSV)</button>
        <button className="btn" onClick={() => window.print()}>Print or save as PDF</button>
        <button className="btn primary" onClick={() => (remote ? setSharing(true) : toast('The preview has no client contacts to email. Sharing works after you sign in.'))}>Share with client</button>
      </PageHead>
      <div className="toolbar">
        <div className="seg" role="tablist" aria-label="Report">
          {tabs.map((t) => (
            <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{t === 'certification' ? 'Certification' : t === 'history' ? 'History' : 'Benchmark'}</button>
          ))}
        </div>
        <span className="small muted">Generated {fmtDate(asOf(r.generated))}</span>
      </div>

      {tab === 'certification' || !b || !h ? (
        <>
          <div className="card" style={{ padding: 16, display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
            <span className={`pill ${TONE[r.status.tone]}`}>{r.status.label}</span>
            <span>{r.status.detail}</span>
          </div>
          <div className="card" style={{ marginTop: 16 }}>
            <div className="card-h"><h2>Certificates</h2></div>
            <div className="tablewrap" style={{ border: 0 }}>
              <table>
                <thead><tr><th>Certificate</th><th>Level</th><th>Issue date</th><th>Expiry date</th><th>Next survey</th><th>Status</th><th>Changes</th></tr></thead>
                <tbody>
                  {r.certificates.map((c) => (
                    <tr key={c.id}>
                      <td>{c.number}<div className="small muted">Version {c.version}{c.audit ? ` · issued on ${c.audit}` : ''}</div></td>
                      <td>{c.level ?? '–'}{c.ghgLabel ? <div className="small muted">GHG label {c.ghgLabel}</div> : null}{c.intermediate ? <div className="small muted">Intermediate survey</div> : null}</td>
                      <td>{fmtDate(c.issued)}</td>
                      <td>{fmtDate(c.validUntil)}{c.extendedTo ? <div className="small muted">Extended from {fmtDate(c.expires)}</div> : null}</td>
                      <td>{c.nextSurvey ? fmtDate(c.nextSurvey) : '–'}</td>
                      <td><span className={`pill ${CERT_TONE[c.status] ?? ''}`}>{certStatusLabel(c.status)}</span>{c.withdrawn ? <div className="small muted">{fmtDate(c.withdrawn)}{c.withdrawnNote ? ` · ${c.withdrawnNote}` : ''}</div> : null}</td>
                      <td className="small">
                        {c.events.length ? c.events.map((e, i) => <div key={i}><b>{certStatusLabel(e.kind)}</b> {fmtDate(e.date)}{e.from && e.to ? ` · ${fmtDate(e.from)} → ${fmtDate(e.to)}` : ''}{e.note ? <span className="muted"> · {e.note}</span> : null}</div>) : <span className="muted">None</span>}
                      </td>
                    </tr>
                  ))}
                  {!r.certificates.length ? <tr><td colSpan={7} className="empty">No certificates yet.</td></tr> : null}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : tab === 'benchmark' ? (
        <>
          <div className="kpis">
            <div className="card kpi"><span className="small muted">Latest score</span><b style={{ fontSize: 26 }}>{pct(b.latest?.pct)}</b><span className="small muted">{b.latest ? `${b.latest.ref} · ${b.latest.result}` : `No scored ${S.audit.toLowerCase()} yet`}</span></div>
            <div className="card kpi"><span className="small muted">{b.vessel.type} average</span><b style={{ fontSize: 26 }}>{pct(b.sameType.average)}</b><span className="small muted">{b.sameType.vessels} {S.units.toLowerCase()}</span></div>
            <div className="card kpi"><span className="small muted">Fleet average</span><b style={{ fontSize: 26 }}>{pct(b.fleet.average)}</b><span className="small muted">{diff === null ? '–' : diff === 0 ? 'At the average' : `${Math.abs(diff)} points ${diff > 0 ? 'above' : 'below'}`}</span></div>
            <div className="card kpi"><span className="small muted">Rank in the fleet</span><b style={{ fontSize: 26 }}>{b.rank ?? '–'}</b><span className="small muted">of {b.fleet.vessels}</span></div>
          </div>
          <div className="card" style={{ marginTop: 16 }}>
            <div className="card-h"><h2>Scores over time</h2></div>
            <div className="tablewrap" style={{ border: 0 }}>
              <table>
                <thead><tr><th>{S.audit}</th><th>Date</th><th>Result</th><th>Score</th><th style={{ width: '35%' }}>Against the fleet ({pct(b.fleet.average)})</th></tr></thead>
                <tbody>
                  {b.audits.map((a) => (
                    <tr key={a.ref}>
                      <td>{a.ref}<div className="small muted">{a.type}</div></td>
                      <td>{fmtDate(a.date)}</td>
                      <td>{a.result}</td>
                      <td className="num">{a.pct}%</td>
                      <td><div className="bench"><div className="bar"><i style={{ width: `${a.pct}%` }} /></div>{b.fleet.average !== null ? <span className="mark" style={{ left: `${b.fleet.average}%` }} /> : null}</div></td>
                    </tr>
                  ))}
                  {!b.audits.length ? <tr><td colSpan={5} className="empty">No scored {S.audits.toLowerCase()} yet.</td></tr> : null}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : (
        <>
          <div className="card">
            <div className="card-h"><h2>{S.audits}</h2></div>
            <div className="tablewrap" style={{ border: 0 }}>
              <table>
                <thead><tr><th>{S.audit}</th><th>Date</th><th>Status</th><th>Result</th><th>Score</th><th>Findings</th></tr></thead>
                <tbody>
                  {h.audits.map((a) => (
                    <tr key={a.ref}>
                      <td>{a.ref}<div className="small muted">{a.type}{a.place ? ` · ${a.place}` : ''}</div></td>
                      <td>{fmtDate(a.date)}</td>
                      <td><span className={`pill status ${statusTone((a.status === 'InProgress' ? 'In progress' : a.status) as Parameters<typeof statusTone>[0])}`}>{statusLabel((a.status === 'InProgress' ? 'In progress' : a.status) as Parameters<typeof statusTone>[0])}</span></td>
                      <td>{a.result ?? '–'}</td>
                      <td className="num">{pct(a.pct)}</td>
                      <td className="small">
                        {a.findings.length ? a.findings.map((f, i) => <div key={i}><b>{severityLabel(f.severity)}</b> · {f.text} <span className="muted">({f.status}{f.due ? `, due ${fmtDate(f.due)}` : ''})</span></div>) : <span className="muted">None</span>}
                      </td>
                    </tr>
                  ))}
                  {!h.audits.length ? <tr><td colSpan={6} className="empty">No {S.audits.toLowerCase()} yet.</td></tr> : null}
                </tbody>
              </table>
            </div>
          </div>
          <div className="card" style={{ marginTop: 16 }}>
            <div className="card-h"><h2>Certificates</h2></div>
            <div className="tablewrap" style={{ border: 0 }}>
              <table>
                <thead><tr><th>Certificate</th><th>Level</th><th>Issue date</th><th>Expiry date</th><th>Status</th></tr></thead>
                <tbody>
                  {h.certificates.map((c) => (
                    <tr key={`${c.number}-${c.version}`}>
                      <td>{c.number}<div className="small muted">Version {c.version}</div></td>
                      <td>{c.level ?? '–'}</td>
                      <td>{c.issued ? fmtDate(c.issued) : '–'}</td>
                      <td>{fmtDate((c.extendedTo && c.expires && c.extendedTo > c.expires ? c.extendedTo : c.expires) ?? '')}</td>
                      <td>{c.revoked ? <span className="pill bad">Withdrawn {fmtDate(c.revoked)}</span> : <span className="pill good">Issued</span>}</td>
                    </tr>
                  ))}
                  {!h.certificates.length ? <tr><td colSpan={5} className="empty">No certificates yet.</td></tr> : null}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {sharing ? (
        <ShareDialog vesselId={id} vesselName={r.vessel.name} what={tab} onClose={() => setSharing(false)}
          onSent={(to) => { setSharing(false); toast(`The ${REPORT_LABEL[tab]} was emailed to ${to.join(', ')}.`); }} />
      ) : null}
    </>
  );
}
