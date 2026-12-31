'use client';

import Link from 'next/link';
import { useMemo, type MouseEvent } from 'react';
import { useRouter } from '@/lib/nav-progress';
import { SEVERITIES, severityLabel, INLAND_LEVELS, PLATINUM_LABELS, type SchemeKey } from '@gaf/checklist-schema';
import { useSort } from '@/components/useSort';
import { Kpi } from '@/components/charts';
import { PageHead } from '@/components/PageHead';
import { openSection, SectionCard } from '@/components/SectionCard';
import { canOpen } from '@/lib/access';
import type { BenchResult, CompanyScore } from '@/lib/benchmark';
import { allFindings } from '@/lib/findings';
import { isActive } from '@/lib/api-data';
import { fmtDate, TODAY } from '@/lib/format';
import { certStatus, certStatusLabel } from '@/lib/operations';
import { useWorkspace } from '@/lib/platform';
import { routes, type PageId } from '@/lib/routes';
import { atName, typeName } from '@/lib/schemes';
import { downloadCsv } from '@/lib/vessel-report';
import { useBenchmark } from './BenchmarkReport';
import { Bars, FleetValue, StatisticsExplorer } from './StatisticsExplorer';

/** A click anywhere on a row opens it, except on a link or button inside the row. */
const rowClick = (go: () => void) => (e: MouseEvent) => { if (!(e.target as HTMLElement).closest('a, button')) go(); };

/**
 * Statistics and benchmarking (the SEA/INLAND STATS sheets and the Benchmarking report): register by type,
 * certificates by status and level, findings by severity, and each ship's and company's score against the fleet.
 * Every part is a section that opens and closes and has its own export.
 */
export function StatisticsPage({ scheme }: { scheme: SchemeKey }) {
  const { S, sd, ix, user } = useWorkspace(scheme);
  const router = useRouter();
  const { bench, certs } = useBenchmark(scheme);
  const findings = useMemo(() => allFindings(S, sd, ix), [S, sd, ix]);
  const { fleet, results, companies } = bench;
  const fleetAvg = fleet.avg;
  const fleetCsv = fleet.enough ? fleetAvg : '';
  /** "12 points above the fleet average", or nothing while there is not enough data. */
  const against = (pct: number) => (fleet.enough ? <>
    <div className="bench"><div className="bar"><i style={{ width: `${pct}%` }} /></div><span className="mark" style={{ left: `${fleetAvg}%` }} title={`Fleet ${fleetAvg}%`} /></div>
    <div className="small muted">{pct === fleetAvg ? 'At' : `${Math.abs(pct - fleetAvg)} point${Math.abs(pct - fleetAvg) === 1 ? '' : 's'} ${pct > fleetAvg ? 'above' : 'below'}`} the fleet average</div>
  </> : <><div className="bar"><i style={{ width: `${pct}%` }} /></div><div className="small muted">No fleet average yet</div></>);

  /** The list a number was counted from, for people who may open it. */
  const list = (page: PageId, href: string) => (canOpen(user, page) ? href : undefined);
  /** A card at the top: opens its list, or the section on this page that shows the same. */
  const card = (section: string, href?: string) => (href ? { href } : { href: `#${section}`, hover: { onClick: (e: MouseEvent) => { e.preventDefault(); openSection(section); } } });
  const shipsHref = list('ships', routes.ships(scheme)), certsHref = list('certificates', routes.certificates(scheme)), findingsHref = list('findings', routes.findings(scheme));
  type Row = [name: string, n: number, href?: string];
  const byType = S.shipTypes.map((t) => [t.name, S.vessels.filter((v) => isActive(v) && v.type === t.id).length, shipsHref && `${shipsHref}?type=${t.id}`] as Row).filter((r) => r[1]);
  const byStatus = ['Valid', 'Expiring', 'Extended', 'Expired', 'Revoked'].map((s) => [certStatusLabel(s), certs.filter((c) => certStatus(c) === s).length, certsHref && (s === 'Valid' || s === 'Revoked' ? certsHref : `${certsHref}?tab=expiring`)] as Row);
  /* Inland: the three levels, and the Platinum labels that come on top. Seagoing has no levels: ships and offices. */
  const count = (label: string, f: (c: (typeof certs)[number]) => boolean) => [label, certs.filter(f).length, certsHref] as Row;
  const byLevel = scheme === 'inland'
    ? [...INLAND_LEVELS.map((l) => count(l, (c) => c.level === l)), ...PLATINUM_LABELS.map((p) => count(`Platinum ${p}`, (c) => !!c.platinum?.includes(p)))]
    : [count('Ship', (c) => c.kind === 'Ship'), count('Office', (c) => c.kind === 'Office')];
  const bySev = SEVERITIES.map((s) => [severityLabel(s), findings.filter((f) => f.severity === s).length, findingsHref && `${findingsHref}?severity=${s}`] as Row);

  const sort = useSort<BenchResult>();
  const coSort = useSort<CompanyScore>();
  const save = (name: string, rows: unknown[][]) => downloadCsv(`gaf-${scheme}-${name}-${TODAY}.csv`, rows);
  const exportShips = () => save('benchmarking-ships', [[S.unit, S.idLabel, 'Company', 'Type', S.audit, 'Date', 'Result', 'Score %', 'Fleet average %'], ...results.map((x) => [x.vessel.name, x.vessel.ref, x.vessel.company, typeName(S, x.vessel.type), x.ref, x.date, x.result, x.pct, fleetCsv])]);
  const exportCompanies = () => save('benchmarking-companies', [['Company', `Certified ${S.units.toLowerCase()}`, 'Average score %', 'Fleet average %', S.units], ...companies.map((c) => [c.company, c.ships.length, c.avg, fleetCsv, c.ships.map((x) => `${x.vessel.name} ${x.pct}%`).join('; ')])]);
  const small = (id: string, title: string, rows: Row[], file: string) => (
    <SectionCard id={id} title={title} onExport={rows.length ? () => save(file, [[title, 'Number'], ...rows.map((r) => [r[0], r[1]])]) : null}><Bars rows={rows} /></SectionCard>
  );

  return (
    <>
      <PageHead icon="chart" title="Reporting" sub={`Register, certificates, findings and benchmarking for the ${scheme === 'sea' ? 'seagoing' : 'inland'} scheme. Click a section's title to close or open it; each section has its own export.`} />
      <div className="kpis">
        <Kpi label={`${S.units} on the register`} icon="ship" value={S.vessels.filter(isActive).length} {...card('sec-types', shipsHref)} />
        <Kpi label="Certificates in force, including expiring" icon="layers" value={certs.filter((c) => ['Valid', 'Expiring', 'Extended'].includes(certStatus(c))).length} of={`of ${certs.length}`} {...card('sec-certificates', certsHref)} />
        <Kpi label="Open findings" icon="alert" tone={findings.length ? 'bad' : ''} value={findings.length} {...card('sec-severity', findingsHref)} />
        <Kpi label="Fleet average score" icon="grid" value={fleet.enough ? <FleetValue fleet={fleet} unit={S.unit} /> : 'Not enough data'} of={`${fleet.ships} scored ${S.unit.toLowerCase()}${fleet.ships === 1 ? '' : 's'}`} {...card('sec-benchmarking')} />
      </div>
      <div className="dash" style={{ marginTop: 16 }}>
        <StatisticsExplorer scheme={scheme} fleet={fleet} />
        <SectionCard id="sec-benchmarking" title={`${S.unit} benchmarking`} wide onExport={results.length ? exportShips : null}
          tip={<>The score of each certified {S.unit.toLowerCase()} against the fleet average ({fleet.enough ? `${fleetAvg}%` : 'not enough data yet'}). Only completed {S.audits.toLowerCase()} count, those where the certificate has been issued. Click a {S.unit.toLowerCase()} for its benchmark report, to print, save or share with the client.</>}>
          <div className="tablewrap" style={{ border: 0 }}>
            <table>
              <thead><tr>{sort.th(S.unit, (x) => x.vessel.name)}{sort.th(S.audit, (x) => x.date)}{sort.th('Result', (x) => x.result)}{sort.th('Score', (x) => x.pct)}<th style={{ width: '35%' }}>Against fleet</th></tr></thead>
              <tbody>
                {sort.rows(results).map((x) => (
                  <tr key={x.id} className="ux-click" onClick={rowClick(() => router.push(routes.vesselReport(scheme, x.vessel.id)))}>
                    <td><Link href={routes.vesselReport(scheme, x.vessel.id)} style={{ fontWeight: 600 }}>{x.vessel.name}</Link><div className="small muted">{typeName(S, x.vessel.type)} · <Link href={routes.vesselReport(scheme, x.vessel.id, 'history')}>History</Link></div></td>
                    <td className="small">{x.ref} · {atName(S, x.auditType)}<div className="small muted">{fmtDate(x.date)}</div></td>
                    <td><span className={`pill ${x.tone}`}>{x.result}</span></td>
                    <td className="num">{x.pct}%</td>
                    <td>{against(x.pct)}</td>
                  </tr>
                ))}
                {!results.length ? <tr><td colSpan={5} className="empty">No completed {S.audits.toLowerCase()} with an issued certificate yet.</td></tr> : null}
              </tbody>
            </table>
          </div>
        </SectionCard>
        <SectionCard id="sec-company-benchmarking" title="Company benchmarking" wide onExport={companies.length ? exportCompanies : null}
          tip={<>The average latest score of each company&apos;s certified {S.units.toLowerCase()}, against the fleet average ({fleet.enough ? `${fleetAvg}%` : 'not enough data yet'}). Completed {S.audits.toLowerCase()} only. Click a company for its benchmark report, to print or save.</>}>
          <div className="tablewrap" style={{ border: 0 }}>
            <table>
              <thead><tr>{coSort.th('Company', (c) => c.company)}{coSort.th(`Certified ${S.units.toLowerCase()}`, (c) => c.ships.length)}{coSort.th('Average score', (c) => c.avg)}<th style={{ width: '35%' }}>Against fleet</th></tr></thead>
              <tbody>
                {coSort.rows(companies).map((c) => (
                  <tr key={c.company} className="ux-click" onClick={rowClick(() => router.push(routes.companyReport(scheme, c.company)))}>
                    <td><Link href={routes.companyReport(scheme, c.company)} style={{ fontWeight: 600 }}>{c.company}</Link></td>
                    <td className="small">{c.ships.map((x) => <div key={x.vessel.id}><Link href={routes.vesselReport(scheme, x.vessel.id)}>{x.vessel.name}</Link> <span className="muted">{x.pct}%</span></div>)}</td>
                    <td className="num">{c.avg}%</td>
                    <td>{against(c.avg)}</td>
                  </tr>
                ))}
                {!companies.length ? <tr><td colSpan={4} className="empty">No company has a completed {S.audit.toLowerCase()} with an issued certificate yet.</td></tr> : null}
              </tbody>
            </table>
          </div>
        </SectionCard>
        <div className="sec-pairs">
          {small('sec-types', `${S.units} by type`, byType, 'by-type')}
          {small('sec-severity', 'Open findings by severity', bySev, 'open-findings')}
          {small('sec-certificates', 'Certificates by status', byStatus, 'certificates-by-status')}
          {small('sec-levels', scheme === 'inland' ? 'Certificates by level and Platinum label' : 'Certificates for ships and offices', byLevel, 'certificates')}
        </div>
      </div>
    </>
  );
}
