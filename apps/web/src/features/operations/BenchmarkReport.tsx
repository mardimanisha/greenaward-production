/** @jsxImportSource react */
// Goes to the client: stays in English whatever language the console has.
'use client';
/* eslint-disable @next/next/no-img-element -- the logo is a small file of our own, printed as it is */

import { useMemo, type ReactNode } from 'react';
import type { SchemeKey } from '@gaf/checklist-schema';
import { average, benchmarkData, FLEET_MIN_SHIPS, positionOf, topicsFor, type Bench, type BenchResult } from '@/lib/benchmark';
import { isActive } from '@/lib/api-data';
import { fmtDate, TODAY } from '@/lib/format';
import { certificates, certStatus, type Certificate } from '@/lib/operations';
import { useOps } from '@/lib/ops-store';
import { useWorkspace } from '@/lib/platform';
import { atName, typeName } from '@/lib/schemes';
import { wasteRegister } from '@/lib/ship-waste';
import { SAMPLE_WASTE } from '@/lib/ship-waste-sample';
import { downloadCsv } from '@/lib/vessel-report';
import { levelText } from '@gaf/checklist-schema';

/** The benchmark numbers of a scheme, the same ones for the Reporting page and the reports. */
export function useBenchmark(scheme: SchemeKey) {
  const { S, sd, ix, remote } = useWorkspace(scheme);
  const { ops } = useOps();
  const certs = useMemo(() => certificates(S, ops, sd), [S, ops, sd]);
  const bench = useMemo(() => benchmarkData(scheme, S, sd, ix, certs, !remote), [scheme, S, sd, ix, certs, remote]);
  return { bench, certs };
}

const IN_FORCE = ['Valid', 'Expiring', 'Extended'];
const inForce = (c: Certificate) => IN_FORCE.includes(certStatus(c));
const GOALS: Record<number, [name: string, colour: string]> = {
  3: ['Good health and well-being', '#4C9F38'], 6: ['Clean water and sanitation', '#1A87A5'], 8: ['Decent work and economic growth', '#A21942'],
  9: ['Industry, innovation and infrastructure', '#C2501B'], 12: ['Responsible consumption and production', '#8F6A1F'], 13: ['Climate action', '#3F7E44'], 14: ['Life below water', '#0A78B0'],
};

/** The goals and the ESG parts a subject belongs to. */
const Goals = ({ sdg, esg }: { sdg: number[]; esg: string }) => (sdg.length ? (
  <span className="bm-goals">
    {sdg.map((n) => <span key={n} className="bm-goal" style={{ background: GOALS[n]?.[1] }} title={`Sustainable Development Goal ${n}: ${GOALS[n]?.[0]}`}><small>SDG</small>{n}</span>)}
    <span className="bm-esg" role="img" aria-label={`ESG: ${esg.split('').join(', ')}`}>{'ESG'.split('').map((l) => <i key={l} className={esg.includes(l) ? 'on' : ''}>{l}</i>)}</span>
  </span>
) : null);

/** All companies or ships as equal slices, from the best score clockwise; the own one stands out. No other client is named. */
function PositionWheel({ scores, own, label }: { scores: number[]; own: number; label: string }) {
  const n = scores.length, R = 96, C = 100;
  const at = (i: number) => { const a = (i / n) * Math.PI * 2 - Math.PI / 2; return `${C + R * Math.cos(a)} ${C + R * Math.sin(a)}`; };
  return (
    <svg className="bm-wheel" viewBox="0 0 200 200" role="img" aria-label={label}>
      {n === 1 ? <circle cx={C} cy={C} r={R} className="own" /> : scores.map((_, i) => (
        <path key={i} d={`M ${C} ${C} L ${at(i)} A ${R} ${R} 0 0 1 ${at(i + 1)} Z`} className={i === own ? 'own' : ''} style={i === own ? undefined : { fill: `color-mix(in srgb, #003768 ${Math.round(100 - (i / Math.max(1, n - 1)) * 82)}%, #fff)` }} />
      ))}
    </svg>
  );
}

interface Dot { at: number; label: string; value?: string; own?: boolean }
/** A line with marks on it. Own marks have their label above the line, Green Award's below, so the two never cover each other. */
function ScoreLine({ dots, from = 0, to = 100, ends, min, label }: { dots: Dot[]; from?: number; to?: number; ends: [string, string]; min?: number; label: string }) {
  const x = (v: number) => (to > from ? Math.max(0, Math.min(100, ((v - from) / (to - from)) * 100)) : 100);
  /* Marks close to each other share one label. */
  const groups: { own: boolean; dots: Dot[] }[] = [];
  for (const d of [...dots].sort((a, b) => x(a.at) - x(b.at))) {
    const g = [...groups].reverse().find((y) => y.own === !!d.own);
    if (g && x(d.at) - x(g.dots[0]!.at) < 24) g.dots.push(d); else groups.push({ own: !!d.own, dots: [d] });
  }
  const middle = (g: { dots: Dot[] }) => g.dots.reduce((n, d) => n + x(d.at), 0) / g.dots.length;
  /* On a phone a label close to the one before it goes one line higher. */
  const up = new Set<number>();
  groups.forEach((g, i) => { const before = groups.slice(0, i).map((y) => y.own).lastIndexOf(g.own); if (before >= 0 && !up.has(before) && middle(g) - middle(groups[before]!) < 50) up.add(i); });
  return (
    <div className="bm-line" role="img" aria-label={`${label}: ${dots.map((d) => `${d.label} ${d.value ?? `${d.at}%`}`).join(', ')}`}>
      <span className="bm-end">{ends[0]}</span>
      <div className="bm-track">
        {min !== undefined ? <span className="bm-min" style={{ left: `${x(min)}%` }}><small>min {min}%</small></span> : null}
        {groups.map((g, i) => {
          const mid = middle(g);
          return <span key={i} className={`bm-lab${g.own ? ' own' : ''}${up.has(i) ? ' up' : ''}${mid < 14 ? ' l' : mid > 86 ? ' r' : ''}`} style={{ left: `${mid}%` }}>{g.dots.map((d) => `${d.label}${d.value ? ` ${d.value}` : ''}`).join(', ')}</span>;
        })}
        {dots.map((d, i) => <i key={i} className={d.own ? 'own' : ''} style={{ left: `${x(d.at)}%` }} />)}
      </div>
      <span className="bm-end">{ends[1]}</span>
    </div>
  );
}

const Bar = ({ name, value, max, text, mark, note }: { name: ReactNode; value: number; max: number; text: string; mark?: number; note?: string }) => (
  <div className="bm-bar"><span>{name}{note ? <small>{note}</small> : null}</span><div><i style={{ width: `${max ? (value / max) * 100 : 0}%` }} />{mark !== undefined ? <em style={{ left: `${mark}%` }} /> : null}</div><b>{text}</b></div>
);

export interface BenchSubject { company: string; /** Set for the report of one ship. */ shipId?: string }

const NotEnough = ({ what }: { what: string }) => <p className="bm-none">Comparisons are shown from {FLEET_MIN_SHIPS} scored {what}, so no single client&apos;s score can be read from them.</p>;

/**
 * The benchmark report, after the one Green Award sends to its clients (Office + ship benchmarking): the position among all
 * certified companies or ships, the score against the average and the highest, the selected topics, and Green Award in numbers.
 * One layout for a company and for one ship; other clients are never named.
 */
export function BenchmarkReport({ scheme, bench, certs, subject }: { scheme: SchemeKey; bench: Bench; certs: Certificate[]; subject: BenchSubject }) {
  const { S, sd, ix, remote } = useWorkspace(scheme);
  const sea = scheme === 'sea';
  const unit = S.unit.toLowerCase(), units = S.units.toLowerCase(), survey = sea ? 'survey' : 'inspection';
  const company = bench.companies.find((c) => c.company === subject.company);
  const ship = subject.shipId ? bench.ships.find((x) => x.vessel.id === subject.shipId) : undefined;
  const own: BenchResult[] = ship ? [ship] : company?.ships ?? [];
  if (!own.length || !company) return null;
  const name = ship ? ship.vessel.name : company.company;
  const { fleet } = bench;
  const of = (id: string) => own.some((x) => x.vessel.id === id);

  const pool = ship ? bench.ships.map((x) => x.pct) : bench.companies.map((c) => c.avg);
  const ownPct = ship ? ship.pct : company.avg;
  const ownAt = ship ? bench.ships.indexOf(ship) : bench.companies.indexOf(company);
  const office = bench.offices.find((o) => o.company === company.company);
  const officePcts = bench.offices.map((o) => o.pct), officeAvg = average(officePcts);

  const line = (pcts: number[], avg: { avg: number; enough: boolean }, mine: number, label: string, who = name) => (
    <ScoreLine label={label} ends={['0%', '100%']} min={sea ? 50 : undefined} dots={[
      ...(avg.enough ? [{ at: avg.avg, label: 'average', value: `${avg.avg}%` }, { at: Math.max(...pcts), label: 'highest', value: `${Math.max(...pcts)}%` }] : []),
      { at: mine, label: who, value: `${mine}%`, own: true }]} />
  );
  const history = ship ? bench.results.filter((r) => r.vessel.id === ship.vessel.id) : [];
  const ownCerts = certs.filter((c) => c.kind === 'Ship' && c.vesselId && of(c.vesselId) && inForce(c));
  const labelled = (re: RegExp) => ownCerts.filter((c) => re.test(c.ghg ?? ''));
  const vesselName = (id?: string) => S.vessels.find((v) => v.id === id)?.name ?? '–';

  const topics = topicsFor(scheme, ix);
  const shipCerts = certs.filter((c) => c.kind === 'Ship' && inForce(c));
  const ghgCerts = shipCerts.filter((c) => c.ghg);
  const buckets: [string, (p: number) => boolean][] = [['below 65%', (p) => p < 65], ['65–70%', (p) => p >= 65 && p < 70], ['70–75%', (p) => p >= 70 && p < 75], ['75–80%', (p) => p >= 75 && p < 80], ['80% and more', (p) => p >= 80]];
  const spread = buckets.map(([k, f]) => [k, bench.ships.filter((x) => f(x.pct)).length] as const);
  const waste = sea ? wasteRegister(sd.waste ?? (remote ? [] : SAMPLE_WASTE)).filter((r) => r.validUntil >= TODAY) : [];
  const flags = new Set(shipCerts.map((c) => S.vessels.find((v) => v.id === c.vesselId && isActive(v))?.flag).filter(Boolean));
  const foot = (n: number) => <footer>{name}<span>{n}</span></footer>;
  const head = (title: string) => <header className="bm-top"><h2>{title}</h2><img src="/brand/green-award-logo.svg" alt="Green Award" /></header>;

  return (
    <article className="bm-doc" aria-label={`Benchmark report of ${name}`}>
      <section className="bm-page">
        <header className="bm-band">
          <div>
            <h2>{ship ? name : `${name}${sea && office ? `, office and ${units}` : ''}`}</h2>
            <p>Performance during the latest Green Award certification cycle (as of {fmtDate(TODAY)})</p>
            <p className="r">{ship ? `${typeName(S, ship.vessel.type)} · ${S.idLabel} ${ship.vessel.ref} · ${company.company}` : `${own.length} certified ${own.length === 1 ? unit : units}`}</p>
          </div>
          <img src="/brand/green-award-logo.svg" alt="Green Award" />
        </header>
        <div className={`bm-two${sea ? '' : ' one'}`}>
          {sea ? (
            <div>
              <h3 className="bm-h"><b>Office audit</b> result{office ? <span>Position {positionOf(office.pct, officePcts)} out of {officePcts.length} companies; compliance score {office.pct}%</span> : <span>No completed office audit yet</span>}</h3>
              {office ? <PositionWheel scores={officePcts} own={bench.offices.indexOf(office)} label={`Position ${positionOf(office.pct, officePcts)} out of ${officePcts.length} companies`} /> : null}
            </div>
          ) : null}
          <div>
            <h3 className="bm-h"><b>{S.unit} {survey}</b> result<span>Position {positionOf(ownPct, pool)} out of {pool.length} {ship ? units : 'companies'}; {ship ? '' : 'average '}compliance score {ownPct}%</span></h3>
            <PositionWheel scores={pool} own={ownAt} label={`Position ${positionOf(ownPct, pool)} out of ${pool.length} ${ship ? units : 'companies'}`} />
          </div>
        </div>
        <p className="bm-scale"><span>high score</span><i /><span>low score</span></p>
        <h3 className="bm-h slim">Compared with all Green Award {sea ? 'companies and ships' : units}</h3>
        <div className="bm-lines">
          {office ? <><b>Office audits</b>{line(officePcts, officeAvg, office.pct, 'Office audits', company.company)}</> : null}
          <b>{S.unit} {survey}s</b>{line(bench.ships.map((x) => x.pct), fleet, ownPct, `${S.unit} ${survey}s`)}
        </div>
        <p className="bm-key"><span><i className="own" />{name}</span><span><i />Green Award</span></p>
        {!fleet.enough ? <NotEnough what={units} /> : null}
        <div className="bm-two">
          <div>
            <h3 className="bm-h green">{ship ? 'Scores over time' : `${own[0]!.vessel.name}: highest score, ${own[0]!.pct}%`}</h3>
            {ship ? history.map((r) => <Bar key={r.id} name={fmtDate(r.date)} note={atName(S, r.auditType)} value={r.pct} max={100} text={`${r.pct}%`} mark={fleet.enough ? fleet.avg : undefined} />)
              : own.map((r) => <Bar key={r.id} name={r.vessel.name} note={fmtDate(r.date)} value={r.pct} max={100} text={`${r.pct}%`} mark={fleet.enough ? fleet.avg : undefined} />)}
            {fleet.enough ? <p className="bm-note"><em />Average of all {units}: {fleet.avg}%</p> : null}
          </div>
          <div>
            {sea ? <>
              <h3 className="bm-h green">GHG labels (CO₂ and CH₄)</h3>
              <Goals sdg={[13]} esg="E" />
              <div className="bm-labels">
                {([['CO₂ label (carbon dioxide)', /CO2/], ['CH₄ label (methane)', /CH4/]] as const).map(([t, re]) => (
                  <div key={t}><b>{t}</b>{labelled(re).length ? <ul>{labelled(re).map((c) => <li key={c.id}>{ship ? 'Yes' : vesselName(c.vesselId)}{/CO2/.test(t) || !/CO2/.test(re.source) ? '' : `, ${(c.ghg ?? '').match(/Level \d/)?.[0] ?? ''}`}</li>)}</ul> : <p>None</p>}</div>
                ))}
              </div>
            </> : <>
              <h3 className="bm-h green">Certificate level</h3>
              <div className="bm-labels one"><div><ul>{ownCerts.map((c) => <li key={c.id}>{ship ? '' : `${vesselName(c.vesselId)}: `}{levelText(c.level, c.platinum) || 'Not recorded'}</li>)}</ul>{!ownCerts.length ? <p>No certificate in force</p> : null}</div></div>
            </>}
          </div>
        </div>
        {foot(1)}
      </section>

      <section className="bm-page">
        {head('Benchmarking on selected topics')}
        {!fleet.enough ? <NotEnough what={units} /> : topics.map((t) => {
          const all = bench.ships.flatMap((x) => (t.code in x.topics ? [x.topics[t.code]!] : []));
          const mine = own.filter((x) => t.code in x.topics);
          const a = average(all);
          return (
            <div className="bm-topic" key={t.code}>
              <div className="bm-topic-h"><h3>{t.name} <small>{sea ? `R${t.code}` : t.code}</small></h3><Goals sdg={t.sdg} esg={t.esg} /></div>
              {!mine.length || !a.enough ? <p className="bm-none">{mine.length ? 'Not enough data' : `Not part of the ${unit}'s ${survey}`}</p>
                : <ScoreLine label={t.name} from={Math.min(...all)} to={Math.max(...all)} ends={['Lowest score', 'Highest score']} dots={[{ at: a.avg, label: 'average', value: `${a.avg}%` }, ...mine.map((x) => ({ at: x.topics[t.code]!, label: x.vessel.name, value: `${x.topics[t.code]}%`, own: true }))]} />}
            </div>
          );
        })}
        {foot(2)}
      </section>

      <section className="bm-page">
        {head('Did you know?')}
        <div className="bm-two">
          <div>
            <h3 className="bm-h">{S.units} per score category</h3>
            {fleet.enough ? spread.map(([k, n]) => <Bar key={k} name={k} value={n} max={Math.max(...spread.map((s) => s[1]))} text={`${Math.round((n / bench.ships.length) * 100)}%`} />) : <NotEnough what={units} />}
          </div>
          <div>
            {sea ? <>
              <h3 className="bm-h">Ships with a GHG label and their companies</h3>
              {([['Ships', ghgCerts.length], ['Companies', new Set(ghgCerts.map((c) => c.company)).size]] as const).map(([k, n]) => <Bar key={k} name={k} value={n} max={Math.max(1, ghgCerts.length)} text={String(n)} />)}
            </> : <>
              <h3 className="bm-h">Certificates per level</h3>
              {['Bronze', 'Silver', 'Gold'].map((l) => <Bar key={l} name={l} value={shipCerts.filter((c) => c.level === l).length} max={Math.max(1, ...['Bronze', 'Silver', 'Gold'].map((k) => shipCerts.filter((c) => c.level === k).length))} text={String(shipCerts.filter((c) => c.level === l).length)} />)}
            </>}
          </div>
        </div>
        {sea ? <>
          <h3 className="bm-h">Ship Waste module (EU Regulation 2022/91): {waste.length} verified ships</h3>
          <Goals sdg={[3, 6, 12, 14]} esg="E" />
          <div className="bm-waste">{WASTE_SHORT.map(([n, t]) => { const met = waste.filter((r) => r.met.includes(n)).length; return <Bar key={n} name={`${n}. ${t}`} value={met} max={Math.max(1, waste.length)} text={String(met)} />; })}</div>
        </> : null}
        <div className="bm-facts">
          {([[shipCerts.length, `certified ${units}`], [new Set(shipCerts.map((c) => c.company)).size, sea ? 'shipping companies' : 'companies'], [flags.size, 'flag states']] as const).map(([n, t]) => <div key={t}><b>{n}</b>{t}</div>)}
        </div>
        <h3 className="bm-h slim">How to read this report</h3>
        <ul className="bm-guide">
          <li>In the circles every slice is one {ship && !sea ? unit : ship ? 'ship or company' : 'company'}, from the best score clockwise. Green is {name}{ship && sea ? ` (or ${company.company})` : ''}; other clients are not named.</li>
          <li>{sea ? 'The dashed line at 50% is the lowest score Green Award accepts. Green Award asks more than the international standards.' : `A score is the share of the points a ${unit} can earn in List B.`}</li>
          <li>On the topic lines the left end is the lowest scoring {unit} and the right end the highest.</li>
          {sea ? <li>The numbered squares are the UN Sustainable Development Goals a topic works towards. E, S and G stand for environment, social and governance.</li> : null}
        </ul>
        {foot(3)}
      </section>
    </article>
  );
}

/** The ten criteria in a few words. */
const WASTE_SHORT: [number, string][] = [[1, 'Waste segregated and delivered'], [2, 'Sustainable purchasing'], [3, 'Alternative fuels or energy'], [4, 'White Box System'], [5, 'Oily water separator below 5 ppm'], [6, 'Separator with alarm and stop'], [7, 'Oily waste to port facilities'], [8, 'Sewage treatment plant'], [9, 'Sewage to port facilities'], [10, 'Reuse and recycling on board']];

/** The numbers of a report as a file that opens in Excel. */
export function exportBenchmark(o: { scheme: SchemeKey; S: ReturnType<typeof useWorkspace>['S']; ix: ReturnType<typeof useWorkspace>['ix']; bench: Bench; subject: BenchSubject }) {
  const { scheme, S, ix, bench, subject } = o;
  const company = bench.companies.find((c) => c.company === subject.company);
  const ship = subject.shipId ? bench.ships.find((x) => x.vessel.id === subject.shipId) : undefined;
  const own = ship ? [ship] : company?.ships ?? [];
  const office = bench.offices.find((x) => x.company === subject.company);
  const avg = bench.fleet.enough ? bench.fleet.avg : '';
  const officeAvg = average(bench.offices.map((x) => x.pct));
  downloadCsv(`benchmark-${ship ? ship.vessel.ref : subject.company.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${TODAY}.csv`, [
    ['Green Award benchmark', ship ? ship.vessel.name : subject.company], ['As of', TODAY], [],
    ['', 'Score %', 'Position', 'Out of', 'Green Award average %'],
    ...(office ? [['Office audit', office.pct, positionOf(office.pct, bench.offices.map((x) => x.pct)), bench.offices.length, officeAvg.enough ? officeAvg.avg : '']] : []),
    ship ? [`${S.unit}`, ship.pct, positionOf(ship.pct, bench.ships.map((x) => x.pct)), bench.ships.length, avg]
      : [`${S.units}, average`, company?.avg ?? '', company ? positionOf(company.avg, bench.companies.map((x) => x.avg)) : '', bench.companies.length, avg], [],
    [S.unit, S.idLabel, 'Type', S.audit, 'Date', 'Result', 'Score %'],
    ...(ship ? bench.results.filter((r) => r.vessel.id === ship.vessel.id) : own).map((r) => [r.vessel.name, r.vessel.ref, typeName(S, r.vessel.type), r.ref, r.date, r.result, r.pct]), [],
    ['Topic', ...own.map((x) => `${x.vessel.name} %`), 'Green Award average %'],
    ...topicsFor(scheme, ix).map((t) => { const a = average(bench.ships.flatMap((x) => (t.code in x.topics ? [x.topics[t.code]!] : []))); return [`${t.name} ${t.code}`, ...own.map((x) => x.topics[t.code] ?? ''), a.enough ? a.avg : '']; }),
  ]);
}
