'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, type MouseEvent } from 'react';
import { useRouter } from '@/lib/nav-progress';
import { INLAND_LEVELS, PLATINUM_LABELS, type SchemeKey } from '@gaf/checklist-schema';
import { useSort } from '@/components/useSort';
import { Kpi } from '@/components/charts';
import { PageHead } from '@/components/PageHead';
import { SectionCard } from '@/components/SectionCard';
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
import { FindingsReport } from './FindingsReport';
import { Bars, FleetValue, StatisticsExplorer } from './StatisticsExplorer';

/** A click anywhere on a row opens it, except on a link or button inside the row. */
const rowClick = (go: () => void) => (e: MouseEvent) => { if (!(e.target as HTMLElement).closest('a, button')) go(); };

type Tab = 'audits' | 'findings' | 'benchmarking' | 'certificates' | 'ghg' | 'waste';
/** The parts of a report, the first one opens first. */
const VIEWS: Partial<Record<Tab, string[]>> = { findings: ['report', 'question', 'years', 'one'], benchmarking: ['ships', 'companies'] };

/**
 * Statistics and benchmarking (the SEA/INLAND STATS sheets and the Benchmarking report): register by type,
 * certificates by status and level, findings by severity, and each ship's and company's score against the fleet.
 * Every report is a tab with its own export; the address keeps the open one, so a report opened from it leads back to it.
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
  /* The open report is in the address: a benchmark report leads back to the same table and row. */
  const qs = useSearchParams();
  const tabs: [Tab, string][] = [['audits', S.audits], ['findings', 'Findings'], ['benchmarking', 'Benchmarking'], ['certificates', `Certificates and ${S.units.toLowerCase()}`], ...(scheme === 'sea' ? [['ghg', 'GHG labels'], ['waste', 'Ship waste']] as [Tab, string][] : [])];
  const tab = tabs.find(([t]) => t === qs.get('tab'))?.[0] ?? 'audits';
  const view = VIEWS[tab]?.find((v) => v === qs.get('view')) ?? VIEWS[tab]?.[0];
  const at = qs.get('at');
  const go = (t: Tab, v?: string) => window.history.replaceState(null, '', routes.statistics(scheme, t, v));
  useEffect(() => { if (at) document.querySelector('tr.at')?.scrollIntoView({ block: 'center' }); }, [at, tab, view]);
  /** A tile at the top opens its report on this page. */
  const card = (t: Tab) => ({ href: routes.statistics(scheme, t), on: tab === t, hover: { onClick: (e: MouseEvent) => { e.preventDefault(); go(t); } } });
  const views = (label: string, names: string[]) => (
    <div className="seg rep-sub" role="group" aria-label={label}>
      {VIEWS[tab]!.map((v, i) => <button key={v} type="button" className={view === v ? 'on' : ''} aria-pressed={view === v} onClick={() => go(tab, v)}>{names[i]}</button>)}
    </div>
  );
  const shipsHref = list('ships', routes.ships(scheme)), certsHref = list('certificates', routes.certificates(scheme));
  type Row = [name: string, n: number, href?: string];
  const byType = S.shipTypes.map((t) => [t.name, S.vessels.filter((v) => isActive(v) && v.type === t.id).length, shipsHref && `${shipsHref}?type=${t.id}`] as Row).filter((r) => r[1]);
  const byStatus = ['Valid', 'Expiring', 'Extended', 'Expired', 'Revoked'].map((s) => [certStatusLabel(s), certs.filter((c) => certStatus(c) === s).length, certsHref && (s === 'Valid' || s === 'Revoked' ? certsHref : `${certsHref}?tab=expiring`)] as Row);
  /* Inland: the three levels, and the Platinum labels that come on top. Seagoing has no levels: ships and offices. */
  const count = (label: string, f: (c: (typeof certs)[number]) => boolean) => [label, certs.filter(f).length, certsHref] as Row;
  const byLevel = scheme === 'inland'
    ? [...INLAND_LEVELS.map((l) => count(l, (c) => c.level === l)), ...PLATINUM_LABELS.map((p) => count(`Platinum ${p}`, (c) => !!c.platinum?.includes(p)))]
    : [count('Ship', (c) => c.kind === 'Ship'), count('Office', (c) => c.kind === 'Office')];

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
      <PageHead icon="chart" title="Reporting" sub={`Register, certificates, findings and benchmarking for the ${scheme === 'sea' ? 'seagoing' : 'inland'} scheme. Choose a report; each one has its own export.`} />
      <div className="kpis">
        <Kpi label={`${S.audits} with a result`} icon="clipboard" value={sd.audits.filter((a) => a.status === 'Approved' || a.status === 'Submitted').length} {...card('audits')} />
        <Kpi label="Open findings" icon="alert" tone={findings.length ? 'bad' : ''} value={findings.length} {...card('findings')} />
        <Kpi label="Fleet average score" icon="chart" value={fleet.enough ? <FleetValue fleet={fleet} unit={S.unit} /> : 'Not enough data'} of={`${fleet.ships} scored ${S.unit.toLowerCase()}${fleet.ships === 1 ? '' : 's'}`} {...card('benchmarking')} />
        <Kpi label="Certificates in force, including expiring" icon="award" tone="good" value={certs.filter((c) => ['Valid', 'Expiring', 'Extended'].includes(certStatus(c))).length} of={`of ${certs.length}`} {...card('certificates')} />
      </div>
      <h2 className="rep-h">Select statistics</h2>
      <nav className="sheet-tabs page-tabs" aria-label="Reports">
        {tabs.map(([t, label]) => <button key={t} type="button" className={tab === t ? 'on' : ''} aria-current={tab === t ? 'page' : undefined} onClick={() => go(t)}>{label}</button>)}
      </nav>
      <div className="dash">
        {tab === 'findings' ? views('Findings', ['Report', 'By question', 'Over the years', `One ${S.unit.toLowerCase()}`]) : tab === 'benchmarking' ? views('Benchmarking', [S.units, 'Companies']) : null}
        {tab === 'findings' && view === 'report' ? <FindingsReport scheme={scheme} /> : null}
        {tab !== 'benchmarking' && tab !== 'certificates' && view !== 'report' ? <StatisticsExplorer scheme={scheme} fleet={fleet} part={view === 'question' ? 'findings' : view === 'years' ? 'years' : view === 'one' ? 'evo' : tab as 'audits' | 'ghg' | 'waste'} /> : null}
        {view === 'ships' ? <SectionCard id="sec-benchmarking" title={`${S.unit} benchmarking`} wide onExport={results.length ? exportShips : null}
          tip={<>The score of each certified {S.unit.toLowerCase()} against the fleet average ({fleet.enough ? `${fleetAvg}%` : 'not enough data yet'}). Only completed {S.audits.toLowerCase()} count, those where the certificate has been issued. Click a {S.unit.toLowerCase()} for its benchmark report, to print, save or share with the client.</>}>
          <div className="tablewrap" style={{ border: 0 }}>
            <table>
              <thead><tr>{sort.th(S.unit, (x) => x.vessel.name)}{sort.th(S.audit, (x) => x.date)}{sort.th('Result', (x) => x.result)}{sort.th('Score', (x) => x.pct)}<th style={{ width: '35%' }}>Against fleet</th></tr></thead>
              <tbody>
                {sort.rows(results).map((x) => (
                  <tr key={x.id} className={`ux-click${at === x.vessel.id ? ' at' : ''}`} onClick={rowClick(() => router.push(routes.vesselReport(scheme, x.vessel.id)))}>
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
        </SectionCard> : null}
        {view === 'companies' ? <SectionCard id="sec-company-benchmarking" title="Company benchmarking" wide onExport={companies.length ? exportCompanies : null}
          tip={<>The average latest score of each company&apos;s certified {S.units.toLowerCase()}, against the fleet average ({fleet.enough ? `${fleetAvg}%` : 'not enough data yet'}). Completed {S.audits.toLowerCase()} only. Click a company for its benchmark report, to print or save.</>}>
          <div className="tablewrap" style={{ border: 0 }}>
            <table>
              <thead><tr>{coSort.th('Company', (c) => c.company)}{coSort.th(`Certified ${S.units.toLowerCase()}`, (c) => c.ships.length)}{coSort.th('Average score', (c) => c.avg)}<th style={{ width: '35%' }}>Against fleet</th></tr></thead>
              <tbody>
                {coSort.rows(companies).map((c) => (
                  <tr key={c.company} className={`ux-click${at === c.company ? ' at' : ''}`} onClick={rowClick(() => router.push(routes.companyReport(scheme, c.company)))}>
                    <td><Link href={routes.companyReport(scheme, c.company)} style={{ fontWeight: 600 }}>{c.company}</Link></td>
                    <td className="small">{c.ships.map((x) => <div key={x.vessel.id}><Link href={`${routes.vesselReport(scheme, x.vessel.id)}&from=companies&at=${encodeURIComponent(c.company)}`}>{x.vessel.name}</Link> <span className="muted">{x.pct}%</span></div>)}</td>
                    <td className="num">{c.avg}%</td>
                    <td>{against(c.avg)}</td>
                  </tr>
                ))}
                {!companies.length ? <tr><td colSpan={4} className="empty">No company has a completed {S.audit.toLowerCase()} with an issued certificate yet.</td></tr> : null}
              </tbody>
            </table>
          </div>
        </SectionCard> : null}
        {tab === 'certificates' ? <div className="sec-pairs">
          {small('sec-types', `${S.units} by type`, byType, 'by-type')}
          {small('sec-certificates', 'Certificates by status', byStatus, 'certificates-by-status')}
          {small('sec-levels', scheme === 'inland' ? 'Certificates by level and Platinum label' : 'Certificates for ships and offices', byLevel, 'certificates')}
        </div> : null}
      </div>
    </>
  );
}
