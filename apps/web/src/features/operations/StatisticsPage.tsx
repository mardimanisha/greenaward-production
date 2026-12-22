'use client';

import Link from 'next/link';
import { useMemo } from 'react';
import { SEVERITIES, severityLabel, INLAND_LEVELS, PLATINUM_LABELS, type SchemeKey } from '@gaf/checklist-schema';
import { scoreAudit } from '@gaf/scoring-engine';
import { Kpi } from '@/components/charts';
import { InfoTip } from '@/components/InfoTip';
import { PageHead } from '@/components/PageHead';
import { allFindings } from '@/lib/findings';
import { isActive } from '@/lib/api-data';
import { fmtDate } from '@/lib/format';
import { certificates, certStatus, certStatusLabel } from '@/lib/operations';
import { useOps } from '@/lib/ops-store';
import { useWorkspace } from '@/lib/platform';
import { routes } from '@/lib/routes';
import { atName, typeName } from '@/lib/schemes';
import { fleetAverage, FleetValue, StatisticsExplorer } from './StatisticsExplorer';


function Bars({ rows }: { rows: [string, number][] }) {
  const max = Math.max(1, ...rows.map((r) => r[1]));
  return (
    <div className="bars">
      {rows.map(([k, n]) => (
        <div key={k} className="hbar"><span className="small">{k}</span><div className="bar"><i style={{ width: `${(n / max) * 100}%` }} /></div><span className="num small">{n}</span></div>
      ))}
    </div>
  );
}

/**
 * Statistics and benchmarking (the SEA/INLAND STATS sheets and the Benchmarking report): register by type,
 * certificates by status and level, findings by severity, and each ship's score against its fleet.
 */
export function StatisticsPage({ scheme }: { scheme: SchemeKey }) {
  const { S, sd, ix } = useWorkspace(scheme);
  const { ops } = useOps();
  const certs = useMemo(() => certificates(S, ops, sd), [S, ops, sd]);
  const findings = useMemo(() => allFindings(S, sd, ix), [S, sd, ix]);
  /* Benchmarking reports cover completed surveys only: the ship has been through its audit and a certificate is issued. */
  const certified = useMemo(() => new Set(certs.filter((c) => c.vesselId && !c.revoked).map((c) => c.vesselId as string)), [certs]);
  const scored = useMemo(() => sd.audits.filter((a) => a.status === 'Approved' && certified.has(a.vesselId)).map((a) => {
    const v = S.vessels.find((x) => x.id === a.vesselId)!;
    const cl = sd.checklists.find((c) => c.id === a.checklistId);
    const r = cl ? scoreAudit(scheme, ix, cl, a, v) : null;
    return { a, v, r, pct: r && r.max ? Math.round((r.score / r.max) * 100) : 0 };
  }).filter((x) => x.r), [S, sd, ix, scheme, certified]);
  /* The same fleet average as in the selection below: the latest score of each certified ship (UX spec I1). */
  const fleet = fleetAverage(scored.map((x) => ({ shipId: x.v.id, date: x.a.date, pct: x.pct })));
  const fleetAvg = fleet.avg;
  const fleetCsv = fleet.enough ? fleetAvg : '';
  /** "12 points above the fleet average", or nothing while there is not enough data. */
  const against = (pct: number) => (fleet.enough ? <>
    <div className="bench"><div className="bar"><i style={{ width: `${pct}%` }} /></div><span className="mark" style={{ left: `${fleetAvg}%` }} title={`Fleet ${fleetAvg}%`} /></div>
    <div className="small muted">{pct === fleetAvg ? 'At' : `${Math.abs(pct - fleetAvg)} point${Math.abs(pct - fleetAvg) === 1 ? '' : 's'} ${pct > fleetAvg ? 'above' : 'below'}`} the fleet average</div>
  </> : <><div className="bar"><i style={{ width: `${pct}%` }} /></div><div className="small muted">No fleet average yet</div></>);

  const byType = S.shipTypes.map((t) => [t.name, S.vessels.filter((v) => isActive(v) && v.type === t.id).length] as [string, number]).filter((r) => r[1]);
  const byStatus = ['Valid', 'Expiring', 'Extended', 'Expired', 'Revoked'].map((s) => [certStatusLabel(s), certs.filter((c) => certStatus(c) === s).length] as [string, number]);
  /* Inland: the three levels, and the Platinum labels that come on top. Seagoing has no levels: ships and offices. */
  const count = (label: string, f: (c: (typeof certs)[number]) => boolean) => [label, certs.filter(f).length] as [string, number];
  const byLevel = scheme === 'inland'
    ? [...INLAND_LEVELS.map((l) => count(l, (c) => c.level === l)), ...PLATINUM_LABELS.map((p) => count(`Platinum ${p}`, (c) => !!c.platinum?.includes(p)))]
    : [count('Ship', (c) => c.kind === 'Ship'), count('Office', (c) => c.kind === 'Office')];
  const bySev = SEVERITIES.map((s) => [severityLabel(s), findings.filter((f) => f.severity === s).length] as [string, number]);

  /* Company level: each company's certified ships, their latest scores and how the company compares with the fleet. */
  const byCompany = useMemo(() => {
    const latest = new Map<string, (typeof scored)[number]>();
    for (const x of [...scored].sort((a, b) => b.a.date.localeCompare(a.a.date))) if (!latest.has(x.v.id)) latest.set(x.v.id, x);
    const groups = new Map<string, (typeof scored)[number][]>();
    for (const x of latest.values()) groups.set(x.v.company, [...(groups.get(x.v.company) ?? []), x]);
    return [...groups.entries()].map(([company, xs]) => ({ company, ships: xs, avg: Math.round(xs.reduce((n, x) => n + x.pct, 0) / xs.length) })).sort((a, b) => b.avg - a.avg);
  }, [scored]);

  const csvOf = (rows: (string | number)[][], name: string) => {
    const csv = rows.map((r) => r.map((x) => `"${String(x).replace(/"/g, '""')}"`).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = `gaf-${scheme}-${name}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const exportCsv = () => csvOf([[S.unit, 'Company', 'Type', S.audit, 'Date', 'Result', 'Score %', 'Fleet average %'], ...scored.map((x) => [x.v.name, x.v.company, typeName(S, x.v.type), x.a.ref, x.a.date, x.r!.result, x.pct, fleetCsv])], 'benchmarking-ships');
  const exportCompanyCsv = () => csvOf([['Company', `Certified ${S.units.toLowerCase()}`, 'Average score %', 'Fleet average %', S.units], ...byCompany.map((c) => [c.company, c.ships.length, c.avg, fleetCsv, c.ships.map((x) => `${x.v.name} ${x.pct}%`).join('; ')])], 'benchmarking-companies');

  return (
    <>
      <PageHead icon="chart" title="Statistics" sub={`Register, certificates, findings and benchmarking for the ${scheme === 'sea' ? 'seagoing' : 'inland'} scheme. Benchmarking compares each ${S.unit.toLowerCase()}'s score with the fleet.`}>
        <button className="btn" onClick={exportCsv} disabled={!scored.length} title={scored.length ? undefined : 'Nothing to export yet'}>Export {S.unit.toLowerCase()} benchmarking (Excel)</button>
        <button className="btn" onClick={exportCompanyCsv} disabled={!byCompany.length} title={byCompany.length ? undefined : 'Nothing to export yet'}>Export company benchmarking (Excel)</button>
      </PageHead>
      <div className="kpis">
        <Kpi label={`${S.units} on the register`} icon="ship" value={S.vessels.filter(isActive).length} />
        <Kpi label="Certificates in force, including expiring" icon="layers" value={certs.filter((c) => ['Valid', 'Expiring', 'Extended'].includes(certStatus(c))).length} of={`of ${certs.length}`} />
        <Kpi label="Open findings" icon="alert" tone={findings.length ? 'bad' : ''} value={findings.length} />
        <Kpi label="Fleet average score" icon="grid" value={<FleetValue fleet={fleet} unit={S.unit} />} of={`${fleet.ships} scored ${S.unit.toLowerCase()}${fleet.ships === 1 ? '' : 's'}`} />
      </div>
      <div className="dash" style={{ marginTop: 16 }}>
        <StatisticsExplorer scheme={scheme} />
        <div className="card" style={{ gridColumn: '1 / -1' }}>
          <div className="card-h"><h2 className="ph-title">Benchmarking <InfoTip label="About benchmarking">{S.unit}-level report: the score of each certified {S.unit.toLowerCase()} against the fleet average ({fleet.enough ? `${fleetAvg}%` : 'not enough data yet'}). Only completed {S.audits.toLowerCase()} count, those where the certificate has been issued. Open a {S.unit.toLowerCase()} for its benchmark and history, to export or share with the client by email.</InfoTip></h2></div>
          <div className="tablewrap" style={{ border: 0 }}>
            <table>
              <thead><tr><th>{S.unit}</th><th>{S.audit}</th><th>Result</th><th>Score</th><th style={{ width: '35%' }}>Against fleet</th></tr></thead>
              <tbody>
                {scored.map((x) => (
                  <tr key={x.a.id}>
                    <td><Link href={routes.vesselReport(scheme, x.v.id)} style={{ fontWeight: 600 }}>{x.v.name}</Link><div className="small muted">{typeName(S, x.v.type)} · <Link href={routes.vesselReport(scheme, x.v.id, 'history')}>History</Link></div></td>
                    <td className="small">{x.a.ref} · {atName(S, x.a.auditType)}<div className="small muted">{fmtDate(x.a.date)}</div></td>
                    <td><span className={`pill ${x.r!.tone}`}>{x.r!.result}</span></td>
                    <td className="num">{x.pct}%</td>
                    <td>{against(x.pct)}</td>
                  </tr>
                ))}
                {!scored.length ? <tr><td colSpan={5} className="empty">No completed {S.audits.toLowerCase()} with an issued certificate yet.</td></tr> : null}
              </tbody>
            </table>
          </div>
        </div>
        <div className="card" style={{ gridColumn: '1 / -1' }}>
          <div className="card-h"><h2 className="ph-title">Company benchmarking <InfoTip label="About company benchmarking">Company-level report: the average latest score of each company&apos;s certified {S.units.toLowerCase()}, against the fleet average ({fleet.enough ? `${fleetAvg}%` : 'not enough data yet'}). Completed {S.audits.toLowerCase()} only.</InfoTip></h2></div>
          <div className="tablewrap" style={{ border: 0 }}>
            <table>
              <thead><tr><th>Company</th><th>Certified {S.units.toLowerCase()}</th><th>Average score</th><th style={{ width: '35%' }}>Against fleet</th></tr></thead>
              <tbody>
                {byCompany.map((c) => (
                  <tr key={c.company}>
                    <td style={{ fontWeight: 600 }}>{c.company}</td>
                    <td className="small">{c.ships.map((x) => <div key={x.v.id}><Link href={routes.vesselReport(scheme, x.v.id)}>{x.v.name}</Link> <span className="muted">{x.pct}%</span></div>)}</td>
                    <td className="num">{c.avg}%</td>
                    <td>{against(c.avg)}</td>
                  </tr>
                ))}
                {!byCompany.length ? <tr><td colSpan={4} className="empty">No company has a completed {S.audit.toLowerCase()} with an issued certificate yet.</td></tr> : null}
              </tbody>
            </table>
          </div>
        </div>
        <div className="card"><div className="card-h"><h2>{S.units} by type</h2></div><Bars rows={byType} /></div>
        <div className="card"><div className="card-h"><h2>Open findings by severity</h2></div><Bars rows={bySev} /></div>
        <div className="card"><div className="card-h"><h2>Certificates by status</h2></div><Bars rows={byStatus} /></div>
        <div className="card"><div className="card-h"><h2>{scheme === 'inland' ? 'Certificates by level and Platinum label' : 'Certificates for ships and offices'}</h2></div><Bars rows={byLevel} /></div>
      </div>
    </>
  );
}
