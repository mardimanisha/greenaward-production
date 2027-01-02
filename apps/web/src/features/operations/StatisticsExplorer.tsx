'use client';

import Link from 'next/link';
import { Fragment, useMemo, useState, type ReactNode } from 'react';
import { SEVERITIES, severityLabel, questionIn, wasteStep, type SchemeKey, type Severity } from '@gaf/checklist-schema';
import { scoreAudit } from '@gaf/scoring-engine';
import { useSort, type SortValue } from '@/components/useSort';
import { InfoTip } from '@/components/InfoTip';
import { SectionCard } from '@/components/SectionCard';
import { FLEET_MIN_SHIPS, type FleetAverage } from '@/lib/benchmark';
import { BarChart } from '@/components/charts';
import { Donut, LineChart } from '@/components/statcharts';
import { FilterChip, ListToolbar } from '@/components/ListToolbar';
import { fmtDate } from '@/lib/format';
import { certificates, certStatus } from '@/lib/operations';
import { useOps } from '@/lib/ops-store';
import { useWorkspace } from '@/lib/platform';
import { routes } from '@/lib/routes';
import { atName, typeName } from '@/lib/schemes';
import { STEP_INFO } from '@/lib/ship-waste';
import { SAMPLE_WASTE } from '@/lib/ship-waste-sample';
import { downloadCsv } from '@/lib/vessel-report';
import { stateOf, VALIDITY } from '../ship-waste/WasteDrawer';
import { ghgOutcome } from '@gaf/checklist-schema';
import { ghgRecords, ghgRows, ghgYear, seesGhg } from '@/lib/ghg';

type View = 'table' | 'chart';
type Found = { qid: string; code: string; text: string; severity: Severity };

/** Bars by name. A row with an address opens the list it counts. */
export function Bars({ rows, unit = '' }: { rows: [name: string, n: number, href?: string][]; unit?: string }) {
  const max = Math.max(1, ...rows.map((r) => r[1]));
  if (!rows.length) return <p className="empty">Nothing in this selection.</p>;
  return (
    <div className="bars">
      {rows.map(([k, n, href]) => {
        const row = <><span className="small">{k}</span><div className="bar"><i style={{ width: `${(n / max) * 100}%` }} /></div><span className="num small">{n}{unit}</span></>;
        return href && n ? <Link key={k} className="hbar" href={href}>{row}</Link> : <div key={k} className="hbar">{row}</div>;
      })}
    </div>
  );
}

/** "86 %", or "Not enough data" with the reason behind an (i). */
export function FleetValue({ fleet, unit = 'ship' }: { fleet: FleetAverage; unit?: string }) {
  if (fleet.enough) return <>{fleet.avg}%</>;
  return (
    <span className="stat-nodata">Not enough data <InfoTip label="Why there is no fleet average">
      The fleet average is shown from {FLEET_MIN_SHIPS} scored {unit.toLowerCase()}s: the latest approved score of each certified {unit.toLowerCase()}. There {fleet.ships === 1 ? 'is' : 'are'} {fleet.ships} now.
    </InfoTip></span>
  );
}

const uniq = <T,>(xs: T[]) => [...new Set(xs)];
const by = <T,>(xs: T[], key: (x: T) => string) => {
  const m = new Map<string, T[]>();
  for (const x of xs) m.set(key(x), [...(m.get(key(x)) ?? []), x]);
  return m;
};

function Section({ title, sub, view, onView, onExport, children, tools }: { title: string; sub: string; view: View; onView: (v: View) => void; onExport: (() => void) | null; children: ReactNode; tools?: ReactNode }) {
  return (
    <SectionCard id={`sec-${title.toLowerCase().replace(/[^a-z]+/g, '-')}`} title={title} tip={sub} wide onExport={onExport} tools={<>
      {tools}
      <div className="seg" role="group" aria-label={`${title}: view`}>
        <button type="button" className={view === 'table' ? 'on' : ''} aria-pressed={view === 'table'} onClick={() => onView('table')}>Table</button>
        <button type="button" className={view === 'chart' ? 'on' : ''} aria-pressed={view === 'chart'} onClick={() => onView('chart')}>Chart</button>
      </div>
    </>}>{children}</SectionCard>
  );
}

/** A table whose columns sort: each heading with the value to sort by. */
function SortedTable<T>({ cols, rows, row }: { cols: [string, (r: T) => SortValue][]; rows: T[]; row: (r: T) => ReactNode }) {
  const sort = useSort<T>();
  return (
    <div className="tablewrap" style={{ border: 0 }}>
      <table>
        <thead><tr>{cols.map(([h, get]) => <Fragment key={h}>{sort.th(h, get)}</Fragment>)}</tr></thead>
        <tbody>{sort.rows(rows).map(row)}{!rows.length ? <tr><td colSpan={cols.length} className="empty">Nothing in this selection.</td></tr> : null}</tbody>
      </table>
    </div>
  );
}
/** Counts per name, such as ships per GHG label. */
const CountTable = ({ of, unit, rows }: { of: string; unit: string; rows: [string, number][] }) => (
  <SortedTable cols={[[of, (r) => r[0]], [unit, (r) => r[1]]]} rows={rows} row={([k, n]) => <tr key={k}><td>{k}</td><td className="num">{n}</td></tr>} />
);

/**
 * Statistics to select and compare: audits by ship type, year, checklist version, audit type, score, ship and
 * certificate holder; findings by question, ship or type; how a ship's findings changed over the years; GHG labels
 * and the Ship Waste module. Each part shows as a table or a chart and exports to a file that opens in Excel.
 */
export type ReportPart = 'audits' | 'findings' | 'years' | 'evo' | 'ghg' | 'waste';
/** The parts that follow the selection. */
const SELECTED: ReportPart[] = ['audits', 'findings', 'years', 'evo'];

export function StatisticsExplorer({ scheme, fleet, part }: { scheme: SchemeKey; fleet: FleetAverage; /** The report that is open. */ part: ReportPart }) {
  const { S, sd, ix, user, remote } = useWorkspace(scheme);
  const { ops } = useOps();
  const [f, setF] = useState({ type: '', year: '', version: '', auditType: '', company: '', ship: '', min: '', max: '' });
  const set = (k: keyof typeof f, v: string) => setF((x) => ({ ...x, [k]: v }));
  const [views, setViews] = useState<Record<string, View>>({});
  const view = (k: string): View => views[k] ?? 'table';
  const setView = (k: string) => (v: View) => setViews((x) => ({ ...x, [k]: v }));
  const [group, setGroup] = useState<'question' | 'ship' | 'type' | 'company' | 'year'>('question');
  const [evoShip, setEvoShip] = useState('');

  /* Every audit with a result: submitted or approved. */
  const all = useMemo(() => sd.audits.filter((a) => a.status === 'Approved' || a.status === 'Submitted').flatMap((a) => {
    const v = S.vessels.find((x) => x.id === a.vesselId);
    const cl = sd.checklists.find((c) => c.id === a.checklistId);
    if (!v || !cl) return [];
    const r = scoreAudit(scheme, ix, cl, a, v);
    const found: Found[] = Object.entries(a.answers ?? {}).filter(([, x]) => x?.finding).map(([qid, x]) => {
      const q = questionIn(ix, cl, qid);
      return { qid, code: q?.code ?? qid, text: q?.text ?? qid, severity: x!.finding as Severity };
    });
    return [{ a, v, cl, r, found, pct: r.max ? Math.round((r.score / r.max) * 100) : 0, year: a.date.slice(0, 4), answered: new Set(Object.keys(a.answers ?? {})) }];
  }), [S, sd, ix, scheme]);
  type Row = (typeof all)[number];

  const rows = all.filter((x) => (!f.type || x.v.type === f.type) && (!f.year || x.year === f.year) && (!f.version || x.cl.version === f.version)
    && (!f.auditType || x.a.auditType === f.auditType) && (!f.company || x.v.company === f.company) && (!f.ship || x.v.id === f.ship)
    && (!f.min || x.pct >= Number(f.min)) && (!f.max || x.pct <= Number(f.max)));
  const filtered = Object.values(f).some(Boolean);
  const avg = (xs: Row[]) => (xs.length ? Math.round(xs.reduce((n, x) => n + x.pct, 0) / xs.length) : 0);
  const name = (prefix: string) => `gaf-${scheme}-${prefix}-${new Date().toISOString().slice(0, 10)}.csv`;
  const selection = [f.type && typeName(S, f.type), f.year, f.version && `checklist ${f.version}`, f.auditType && atName(S, f.auditType), f.company, f.ship && S.vessels.find((v) => v.id === f.ship)?.name, (f.min || f.max) && `score ${f.min || 0}–${f.max || 100}%`].filter(Boolean).join(' · ');

  /* Findings grouped. */
  const keyOf = (x: Row, g: Found) => (group === 'question' ? `${g.code} ${g.text}` : group === 'ship' ? x.v.name : group === 'type' ? typeName(S, x.v.type) : group === 'company' ? x.v.company : x.year);
  const rowKey = rows.map((x) => x.a.id).join();
  const findingRows = useMemo(() => {
    const m = new Map<string, Record<Severity, number>>();
    for (const x of rows) for (const g of x.found) {
      const k = keyOf(x, g);
      const c = m.get(k) ?? (Object.fromEntries(SEVERITIES.map((s) => [s, 0])) as Record<Severity, number>);
      c[g.severity] += 1;
      m.set(k, c);
    }
    return [...m.entries()].map(([k, c]) => ({ k, c, total: SEVERITIES.reduce((n, s) => n + c[s], 0) })).sort((a, b) => b.total - a.total || a.k.localeCompare(b.k));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rowKey, group]);

  /* Compliance over the years, for the selection and for the whole fleet. */
  const years = uniq(all.map((x) => x.year)).sort();
  const perYear = (xs: Row[], y: string) => { const ys = xs.filter((x) => x.year === y); const n = ys.reduce((s, x) => s + x.found.length, 0); return { audits: ys.length, findings: n, per: ys.length ? Math.round((n / ys.length) * 10) / 10 : 0 }; };
  /* A finding counts as fixed when the ship's next audit answered the question without a finding. */
  const fixedShare = (xs: Row[], y: string) => {
    let had = 0, fixed = 0;
    for (const x of xs.filter((r) => r.year === y)) {
      const later = all.filter((r) => r.v.id === x.v.id && r.a.date > x.a.date).sort((a, b) => a.a.date.localeCompare(b.a.date));
      for (const g of x.found) {
        const next = later.find((r) => r.answered.has(g.qid));
        if (!next) continue;
        had += 1;
        if (!next.found.some((n) => n.qid === g.qid)) fixed += 1;
      }
    }
    return had ? `${Math.round((fixed / had) * 100)}%` : '–';
  };

  /* One ship's findings over the years. */
  const shipsWithHistory = uniq(rows.map((x) => x.v.id)).map((id) => S.vessels.find((v) => v.id === id)!).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name));
  const evoId = evoShip && shipsWithHistory.some((v) => v.id === evoShip) ? evoShip : shipsWithHistory.find((v) => all.filter((x) => x.v.id === v.id).length > 1)?.id ?? shipsWithHistory[0]?.id ?? '';
  const evoAudits = all.filter((x) => x.v.id === evoId).sort((a, b) => a.a.date.localeCompare(b.a.date));
  const evoQuestions = uniq(evoAudits.flatMap((x) => x.found.map((g) => g.qid))).map((qid) => evoAudits.flatMap((x) => x.found).find((g) => g.qid === qid)!).sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));
  const cell = (x: Row, qid: string) => { const g = x.found.find((y) => y.qid === qid); return g ? severityLabel(g.severity) : x.answered.has(qid) ? 'No finding' : 'Not checked'; };
  /* Only the audits that checked the question count: an office audit does not check a ship requirement. */
  const outcome = (qid: string) => {
    const checked = evoAudits.filter((x) => x.answered.has(qid));
    const hits = checked.map((x) => x.found.some((g) => g.qid === qid));
    const last = checked[checked.length - 1];
    if (checked.length < 2) return { t: 'Not checked again yet', tone: hits[0] ? 'warn' : '' };
    if (hits[hits.length - 1]) return !hits[hits.length - 2] ? { t: `New in ${last.year}`, tone: 'bad' } : { t: 'Still open', tone: 'bad' };
    const fixedAt = checked.findIndex((x, i) => i > 0 && hits[i - 1] && !hits[i]);
    return { t: `Fixed in ${checked[fixedAt].year}`, tone: 'ok' };
  };

  /* GHG labels and follow-up. */
  const certs = useMemo(() => certificates(S, ops, sd).filter((c) => c.kind === 'Ship' && !c.revoked && ['Valid', 'Expiring', 'Extended'].includes(certStatus(c))), [S, ops, sd]);
  const labelRows = (() => {
    const m = new Map<string, number>();
    for (const c of certs) for (const l of (c.ghg ?? '').split(';').map((s) => s.trim()).filter(Boolean)) m.set(l, (m.get(l) ?? 0) + 1);
    return [...[...m.entries()].sort((a, b) => a[0].localeCompare(b[0])), ['No GHG label', certs.filter((c) => !c.ghg).length] as [string, number]];
  })();
  const stepRows = !seesGhg(user, S, remote) ? [] : [...by(ghgRows(S, ghgRecords(S, ops), certs, ghgYear()), (r) => ghgOutcome(r.record, r.before) || r.step).entries()].map(([k, xs]) => [k, xs.length] as [string, number]);

  /* Ship Waste module. */
  const waste = sd.waste ?? (remote ? [] : SAMPLE_WASTE);
  const wasteState = (r: (typeof waste)[number]) => (r.closedOn ? 'Stopped without a report' : r.issued && r.validUntil ? `Report ${VALIDITY[stateOf(r.validUntil)].toLowerCase()}` : wasteStep(r) ? `In progress: ${STEP_INFO[wasteStep(r)!].label.toLowerCase()}` : 'Not started');
  const wasteRows = [...by(waste, wasteState).entries()].map(([k, xs]) => [k, xs.length] as [string, number]).sort((a, b) => b[1] - a[1]);
  const consentRows: [string, number][] = [['Client agrees to publication', waste.filter((r) => r.issued && r.clientAgrees === true).length], ['Client refused', waste.filter((r) => r.issued && r.clientAgrees === false).length], ['No answer yet', waste.filter((r) => r.issued && r.clientAgrees === null).length]];
  const wasteTypeRows = [...by(waste, (r) => (r.type ? typeName(S, r.type) : 'Unknown type')).entries()].map(([k, xs]) => [k, xs.length] as [string, number]).sort((a, b) => b[1] - a[1]);
  const metAvg = (() => { const issued = waste.filter((r) => r.issued); return issued.length ? Math.round((issued.reduce((n, r) => n + r.met.length, 0) / issued.length) * 10) / 10 : 0; })();

  return (
    <>
      {SELECTED.includes(part) ? <div className="stat-pick">
        <ListToolbar label="Select statistics" onClear={filtered ? () => setF({ type: '', year: '', version: '', auditType: '', company: '', ship: '', min: '', max: '' }) : undefined}>
          <FilterChip label={`${S.unit} type`} value={f.type} onChange={(v) => set('type', v)} options={uniq(all.map((x) => x.v.type)).map((t) => ({ value: t, label: typeName(S, t) }))} />
          <FilterChip label="Year" value={f.year} onChange={(v) => set('year', v)} options={years.map((y) => ({ value: y, label: y }))} />
          <FilterChip label="Checklist version" value={f.version} onChange={(v) => set('version', v)} options={uniq(all.map((x) => x.cl.version)).sort().map((v) => ({ value: v, label: v }))} />
          <FilterChip label={`${S.audit} type`} value={f.auditType} onChange={(v) => set('auditType', v)} options={uniq(all.map((x) => x.a.auditType)).map((t) => ({ value: t, label: atName(S, t) }))} />
          <FilterChip label="Certificate holder" value={f.company} onChange={(v) => set('company', v)} options={uniq(all.map((x) => x.v.company)).sort().map((c) => ({ value: c, label: c }))} />
          <FilterChip label={S.unit} value={f.ship} onChange={(v) => set('ship', v)} options={uniq(all.map((x) => x.v.id)).map((id) => ({ value: id, label: S.vessels.find((v) => v.id === id)?.name ?? id })).sort((a, b) => a.label.localeCompare(b.label))} />
          <span className={`fchip stat-score${f.min || f.max ? ' on' : ''}`}>
            Score:
            <input type="number" min={0} max={100} aria-label="Score from (%)" placeholder="0" value={f.min} onChange={(e) => set('min', e.target.value)} />–
            <input type="number" min={0} max={100} aria-label="Score to (%)" placeholder="100" value={f.max} onChange={(e) => set('max', e.target.value)} /> %
          </span>
        </ListToolbar>
        <p className="small muted stat-sum">{rows.length} of {all.length} {S.audits.toLowerCase()} with a result{selection ? `: ${selection}` : ', the whole fleet'} · average score {rows.length ? `${avg(rows)}%` : '–'} (fleet <FleetValue fleet={fleet} unit={S.unit} />) · {rows.reduce((n, x) => n + x.found.length, 0)} findings</p>
      </div> : null}

      {part === 'audits' ? <Section title={`${S.audits} in the selection`} sub={`Each ${S.audit.toLowerCase()} with its checklist version, score and number of findings.`} view={view('audits')} onView={setView('audits')}
        onExport={() => downloadCsv(name('audits'), [[S.unit, 'IMO / ENI', 'Company', 'Type', S.audit, `${S.audit} type`, 'Date', 'Checklist', 'Version', 'Result', 'Score %', 'Findings', ...SEVERITIES.map(severityLabel)], ...rows.map((x) => [x.v.name, x.v.ref, x.v.company, typeName(S, x.v.type), x.a.ref, atName(S, x.a.auditType), x.a.date, x.cl.name, x.cl.version, x.r.result, x.pct, x.found.length, ...SEVERITIES.map((s) => x.found.filter((g) => g.severity === s).length)])])}>
        {view('audits') === 'chart'
          ? <div className="stat-charts"><div><h3>Average score by year</h3><LineChart label="Average score by year" unit="%" labels={years.filter((y) => rows.some((x) => x.year === y))} series={[{ name: 'Average score', values: years.filter((y) => rows.some((x) => x.year === y)).map((y) => avg(rows.filter((x) => x.year === y))) }]} /></div><div><h3>Average score by {S.unit.toLowerCase()} type</h3><Bars unit="%" rows={[...by(rows, (x) => typeName(S, x.v.type)).entries()].map(([k, xs]) => [k, avg(xs)] as [string, number]).sort((a, b) => b[1] - a[1])} /></div></div>
          : <SortedTable cols={[[S.unit, (x) => x.v.name], [S.audit, (x) => x.a.date], ['Checklist version', (x) => x.cl.version], ['Result', (x) => x.r.result], ['Score', (x) => x.pct], ['Findings', (x) => x.found.length]]} rows={rows} row={(x) => (
            <tr key={x.a.id}>
              <td><Link href={`${routes.vesselReport(scheme, x.v.id)}&from=audits`} style={{ fontWeight: 600 }}>{x.v.name}</Link><div className="small muted">{typeName(S, x.v.type)} · {x.v.company}</div></td>
              <td className="small" style={{ minWidth: 200 }}><span style={{ whiteSpace: 'nowrap' }}>{x.a.ref}</span> · {atName(S, x.a.auditType)}<div className="muted">{fmtDate(x.a.date)}</div></td>
              <td className="small">{x.cl.version}</td>
              <td><span className={`pill ${x.r.tone}`}>{x.r.result}</span></td>
              <td className="num">{x.pct}%</td>
              <td className="num">{x.found.length}</td>
            </tr>
          )} />}
      </Section> : null}

      {part === 'findings' ? <Section title="Findings" sub="How often each finding was raised in the selection, by severity." view={view('findings')} onView={setView('findings')}
        tools={<FilterChip label="Group by" allLabel="Question" value={group === 'question' ? '' : group} onChange={(v) => setGroup((v || 'question') as typeof group)} options={[{ value: 'ship', label: S.unit }, { value: 'type', label: `${S.unit} type` }, { value: 'company', label: 'Certificate holder' }, { value: 'year', label: 'Year' }]} />}
        onExport={() => downloadCsv(name(`findings-by-${group}`), [[group === 'question' ? 'Question' : group === 'ship' ? S.unit : group === 'type' ? 'Type' : group === 'company' ? 'Certificate holder' : 'Year', ...SEVERITIES.map(severityLabel), 'Total'], ...findingRows.map((r) => [r.k, ...SEVERITIES.map((s) => r.c[s]), r.total])])}>
        {view('findings') === 'chart'
          ? <div className="stat-charts"><div><h3>By severity</h3><Donut label="Findings by severity" rows={SEVERITIES.map((sv) => [severityLabel(sv), findingRows.reduce((n, r) => n + (r.c[sv] || 0), 0)] as [string, number])} /></div><div><h3>Most frequent, by {group === 'question' ? 'question' : group === 'ship' ? S.unit.toLowerCase() : group === 'type' ? 'type' : group === 'company' ? 'certificate holder' : 'year'}</h3><Bars rows={[...findingRows].sort((a, b) => b.total - a.total).slice(0, 10).map((r) => [r.k.length > 60 ? `${r.k.slice(0, 58)}…` : r.k, r.total])} /></div></div>
          : <SortedTable cols={[[group === 'question' ? 'Question' : group === 'ship' ? S.unit : group === 'type' ? 'Type' : group === 'company' ? 'Certificate holder' : 'Year', (r) => r.k], ...SEVERITIES.map((s): [string, (r: (typeof findingRows)[number]) => SortValue] => [severityLabel(s), (r) => r.c[s]]), ['Total', (r) => r.total]]} rows={findingRows} row={(r) => (
            <tr key={r.k}><td className="small">{r.k}</td>{SEVERITIES.map((s) => <td key={s} className="num">{r.c[s] || ''}</td>)}<td className="num" style={{ fontWeight: 600 }}>{r.total}</td></tr>
          )} />}
      </Section> : null}

      {part === 'years' ? <Section title="Compliance over the years" sub={`Findings per ${S.audit.toLowerCase()} each year, and the share of findings that were fixed by the next ${S.audit.toLowerCase()} of the same ${S.unit.toLowerCase()}: the selection against the whole Green Award fleet.`} view={view('years')} onView={setView('years')}
        onExport={() => downloadCsv(name('compliance-by-year'), [['Year', `${S.audits} (selection)`, 'Findings (selection)', `Findings per ${S.audit.toLowerCase()} (selection)`, `Fixed by the next ${S.audit.toLowerCase()} (selection)`, `${S.audits} (fleet)`, `Findings per ${S.audit.toLowerCase()} (fleet)`, `Fixed by the next ${S.audit.toLowerCase()} (fleet)`], ...years.map((y) => { const s = perYear(rows, y), a = perYear(all, y); return [y, s.audits, s.findings, s.per, fixedShare(rows, y), a.audits, a.per, fixedShare(all, y)]; })])}>
        {view('years') === 'chart'
          ? <div className="stat-charts"><div><h3>Findings per {S.audit.toLowerCase()}</h3><LineChart label={`Findings per ${S.audit.toLowerCase()}`} labels={years} series={[...(selection ? [{ name: 'Selection', values: years.map((y) => (perYear(rows, y).audits ? perYear(rows, y).per : null)) }] : []), { name: 'Whole fleet', values: years.map((y) => (perYear(all, y).audits ? perYear(all, y).per : null)) }]} /></div></div>
          : <SortedTable cols={[['Year', (y) => y], [S.audits, (y) => perYear(rows, y).audits], ['Findings', (y) => perYear(rows, y).findings], [`Per ${S.audit.toLowerCase()}`, (y) => perYear(rows, y).per], [`Fixed by next ${S.audit.toLowerCase()}`, (y) => parseInt(fixedShare(rows, y))], [`Fleet: per ${S.audit.toLowerCase()}`, (y) => perYear(all, y).per], ['Fleet: fixed', (y) => parseInt(fixedShare(all, y))]]} rows={years} row={(y) => { const s = perYear(rows, y), a = perYear(all, y); return (
            <tr key={y}><td style={{ fontWeight: 600 }}>{y}</td><td className="num">{s.audits}</td><td className="num">{s.findings}</td><td className="num">{s.per}</td><td className="num">{fixedShare(rows, y)}</td><td className="num muted">{a.per}</td><td className="num muted">{fixedShare(all, y)}</td></tr>
          ); }} />}
      </Section> : null}

      {part === 'evo' ? <Section title={`Evolution of one ${S.unit.toLowerCase()}`} sub={`Each finding the ${S.unit.toLowerCase()} had, ${S.audit.toLowerCase()} by ${S.audit.toLowerCase()}: for example a minor finding on a question in one year that was fixed the next.`} view={view('evo')} onView={setView('evo')}
        tools={<select className="input" aria-label={`${S.unit} for the evolution`} value={evoId} onChange={(e) => setEvoShip(e.target.value)} style={{ width: 'auto' }}>{shipsWithHistory.map((v) => <option key={v.id} value={v.id}>{v.name} ({all.filter((x) => x.v.id === v.id).length})</option>)}</select>}
        onExport={evoAudits.length ? () => downloadCsv(name(`evolution-${S.vessels.find((v) => v.id === evoId)?.name ?? evoId}`), [['Code', 'Question', ...evoAudits.map((x) => `${x.year} ${atName(S, x.a.auditType)}`), 'Outcome'], ...evoQuestions.map((g) => [g.code, g.text, ...evoAudits.map((x) => cell(x, g.qid)), outcome(g.qid).t])]) : null}>
        {!evoAudits.length ? <p className="empty">No {S.unit.toLowerCase()} in this selection has a result yet.</p>
          : view('evo') === 'chart'
            ? <div style={{ padding: '12px 16px', maxWidth: 720 }}><h3 className="small muted" style={{ margin: '0 0 6px' }}>Findings per {S.audit.toLowerCase()}</h3><BarChart label="Findings" data={evoAudits.map((x) => x.found.length)} labels={evoAudits.map((x) => `${x.year} ${atName(S, x.a.auditType).replace(/ (ship )?survey| audit| inspection/i, '')}`)} tip={(i) => <><b>{fmtDate(evoAudits[i].a.date)}</b><br />{atName(S, evoAudits[i].a.auditType)} · {evoAudits[i].pct}%<br />{evoAudits[i].found.length} findings</>} /></div>
            : <SortedTable cols={[['Question', (g) => g.code], ...evoAudits.map((x): [string, (g: Found) => SortValue] => [`${x.year} · ${atName(S, x.a.auditType)} (${x.pct}%)`, (g) => cell(x, g.qid)]), ['Outcome', (g) => outcome(g.qid).t]]} rows={evoQuestions} row={(g) => { const o = outcome(g.qid); return (
              <tr key={g.qid}><td className="small"><b>{g.code}</b> {g.text}</td>{evoAudits.map((x) => <td key={x.a.id} className="small">{cell(x, g.qid)}</td>)}<td><span className={`pill ${o.tone}`}>{o.t}</span></td></tr>
            ); }} />}
      </Section> : null}

      {/* Inland certificates have a level and a Platinum label instead. */}
      {scheme === 'sea' && part === 'ghg' ? <Section title="GHG labels" sub={`The GHG labels on the ${S.units.toLowerCase()} certificates in force${stepRows.length ? `, and where each ship stands in the GHG follow-up of ${ghgYear()}` : ''}.`} view={view('ghg')} onView={setView('ghg')}
        onExport={() => downloadCsv(name('ghg-labels'), [['GHG label', `${S.units}`], ...labelRows, ...(stepRows.length ? [[], ['GHG follow-up', `${S.units}`], ...stepRows] : [])])}>
        {view('ghg') === 'chart'
          ? <div className="stat-charts"><div><h3>Labels</h3><Donut label="GHG labels" rows={labelRows} /></div>{stepRows.length ? <div><h3>Follow-up</h3><Donut label="GHG follow-up" rows={stepRows} /></div> : null}</div>
          : <div className="dash"><CountTable of="GHG label" unit={S.units} rows={labelRows} />{stepRows.length ? <CountTable of="GHG follow-up" unit={S.units} rows={stepRows} /> : null}</div>}
      </Section> : null}

      {scheme === 'sea' && part === 'waste' ? (
        <Section title="Ship Waste module" sub={`${waste.length} ships in the module. Issued reports meet on average ${metAvg} of the ten criteria.`} view={view('waste')} onView={setView('waste')}
          onExport={() => downloadCsv(name('ship-waste'), [['Where it stands', 'Ships'], ...wasteRows, [], ['Publication', 'Ships'], ...consentRows, [], ['Ship type', 'Ships'], ...wasteTypeRows])}>
          {view('waste') === 'chart'
            ? <div className="stat-charts"><div><h3>Where it stands</h3><Donut label="Where it stands" rows={wasteRows} /></div><div><h3>Publication</h3><Donut label="Publication" rows={consentRows} /></div><div><h3>Ship type</h3><Bars rows={wasteTypeRows} /></div></div>
            : <div className="dash"><CountTable of="Where it stands" unit="Ships" rows={wasteRows} /><CountTable of="Publication" unit="Ships" rows={consentRows} /><CountTable of="Ship type" unit="Ships" rows={wasteTypeRows} /></div>}
        </Section>
      ) : null}
    </>
  );
}
