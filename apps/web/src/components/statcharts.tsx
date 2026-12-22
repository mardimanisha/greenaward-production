'use client';

import { useState } from 'react';

/* Charts for the Statistics page: a donut for one whole split into a few parts, and a line for change over the years.
   Series colours come from --series-1 … --series-6 (fixed order, never cycled); a 7th part folds into "Other". */

const MAX_PARTS = 6;
const colour = (i: number) => `var(--series-${(i % MAX_PARTS) + 1})`;

/** Folds the smallest parts into "Other" so a donut never has more than six slices. */
function fold(rows: [string, number][]): [string, number][] {
  const kept = rows.filter((r) => r[1] > 0);
  if (kept.length <= MAX_PARTS) return kept;
  const sorted = [...kept].sort((a, b) => b[1] - a[1]);
  const head = sorted.slice(0, MAX_PARTS - 1);
  return [...head, ['Other', sorted.slice(MAX_PARTS - 1).reduce((n, r) => n + r[1], 0)]];
}

/** A donut with the total in the middle and a legend that gives each part's number and share. */
export function Donut({ rows, label, unit = '' }: { rows: [string, number][]; label: string; unit?: string }) {
  const [hot, setHot] = useState<number | null>(null);
  const parts = fold(rows);
  const total = parts.reduce((n, r) => n + r[1], 0);
  if (!total) return <p className="empty">Nothing in this selection.</p>;
  const R = 70, r = 46, C = 90, gap = parts.length > 1 ? 0.012 : 0;
  let at = -Math.PI / 2;
  const arc = (a0: number, a1: number) => {
    const p = (rad: number, a: number) => `${C + rad * Math.cos(a)} ${C + rad * Math.sin(a)}`;
    const big = a1 - a0 > Math.PI ? 1 : 0;
    return `M ${p(R, a0)} A ${R} ${R} 0 ${big} 1 ${p(R, a1)} L ${p(r, a1)} A ${r} ${r} 0 ${big} 0 ${p(r, a0)} Z`;
  };
  const pct = (n: number) => Math.round((n / total) * 100);
  const shown = hot === null ? null : parts[hot];
  return (
    <div className="donut">
      <svg viewBox="0 0 180 180" role="img" aria-label={`${label}: ${parts.map(([k, n]) => `${k} ${n}${unit}`).join(', ')}`}>
        {parts.length === 1
          ? <circle cx={C} cy={C} r={(R + r) / 2} fill="none" stroke={colour(0)} strokeWidth={R - r} />
          : parts.map(([k, n], i) => {
            const a0 = at, a1 = at + (n / total) * Math.PI * 2;
            at = a1;
            return <path key={k} d={arc(a0 + gap, a1 - gap)} fill={colour(i)} className={hot !== null && hot !== i ? 'dim' : ''}
              onMouseEnter={() => setHot(i)} onMouseLeave={() => setHot(null)}><title>{`${k}: ${n}${unit} (${pct(n)} %)`}</title></path>;
          })}
        <text x={C} y={C - 2} textAnchor="middle" className="donut-n">{shown ? shown[1] : total}</text>
        <text x={C} y={C + 16} textAnchor="middle" className="donut-l">{shown ? `${pct(shown[1])} %` : 'total'}</text>
      </svg>
      <ul className="donut-legend">
        {parts.map(([k, n], i) => (
          <li key={k} className={hot === i ? 'hot' : ''} tabIndex={0} onMouseEnter={() => setHot(i)} onMouseLeave={() => setHot(null)} onFocus={() => setHot(i)} onBlur={() => setHot(null)}>
            <i style={{ background: colour(i) }} /><span>{k}</span><b className="num">{n}{unit}</b><span className="muted num">{pct(n)} %</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export interface LineSeries { name: string; values: (number | null)[] }

/** A line per series over the same labels (years), one y axis, a value on the last point, a tooltip per point. */
export function LineChart({ labels, series, label, unit = '' }: { labels: string[]; series: LineSeries[]; label: string; unit?: string }) {
  const [hot, setHot] = useState<number | null>(null);
  const vals = series.flatMap((s) => s.values.filter((v): v is number => v !== null));
  if (!labels.length || !vals.length) return <p className="empty">Nothing in this selection.</p>;
  const W = 520, H = 220, pl = 40, pr = 56, pt = 16, pb = 28;
  const top = Math.max(...vals), bottom = Math.min(0, ...vals);
  const step = niceStep((top - bottom) / 4 || 1);
  const ymax = Math.ceil(top / step) * step || step;
  const ticks = Array.from({ length: Math.round(ymax / step) + 1 }, (_, i) => i * step);
  const x = (i: number) => pl + (labels.length === 1 ? (W - pl - pr) / 2 : (i * (W - pl - pr)) / (labels.length - 1));
  const y = (v: number) => pt + (H - pt - pb) * (1 - v / ymax);
  const fmt = (v: number) => `${Math.round(v * 10) / 10}${unit}`;
  return (
    <div className="linec">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${label}: ${series.map((s) => `${s.name} ${labels.map((l, i) => `${l} ${s.values[i] ?? '–'}`).join(', ')}`).join('; ')}`}>
        {ticks.map((t) => (
          <g key={t}><line x1={pl} x2={W - pr} y1={y(t)} y2={y(t)} className="linec-grid" /><text x={pl - 6} y={y(t) + 4} textAnchor="end" className="linec-ax">{fmt(t)}</text></g>
        ))}
        {labels.map((l, i) => <text key={l} x={x(i)} y={H - 8} textAnchor="middle" className="linec-ax">{l}</text>)}
        {hot !== null ? <line x1={x(hot)} x2={x(hot)} y1={pt} y2={H - pb} className="linec-cross" /> : null}
        {series.map((s, si) => {
          const pts = s.values.map((v, i) => (v === null ? null : [x(i), y(v)] as const)).filter((p): p is readonly [number, number] => !!p);
          const lastI = s.values.reduce<number>((li, v, i) => (v === null ? li : i), -1);
          return (
            <g key={s.name}>
              <polyline points={pts.map((p) => p.join(',')).join(' ')} fill="none" stroke={colour(si)} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
              {s.values.map((v, i) => (v === null ? null : <circle key={i} cx={x(i)} cy={y(v)} r={hot === i ? 5 : 4} fill={colour(si)} stroke="var(--surface)" strokeWidth={2} />))}
              {lastI >= 0 ? <text x={x(lastI) + 9} y={y(s.values[lastI]!) + 4} className="linec-val">{fmt(s.values[lastI]!)}</text> : null}
            </g>
          );
        })}
        {labels.map((l, i) => (
          <rect key={l} x={x(i) - (W - pl - pr) / Math.max(1, labels.length - 1) / 2} y={pt} width={(W - pl - pr) / Math.max(1, labels.length - 1)} height={H - pt - pb}
            fill="transparent" tabIndex={0} onMouseEnter={() => setHot(i)} onMouseLeave={() => setHot(null)} onFocus={() => setHot(i)} onBlur={() => setHot(null)}>
            <title>{`${l}: ${series.map((s) => `${s.name} ${s.values[i] === null ? '–' : fmt(s.values[i]!)}`).join(', ')}`}</title>
          </rect>
        ))}
      </svg>
      {hot !== null ? (
        <div className="linec-tip" style={{ left: `${(x(hot) / W) * 100}%` }}>
          <b>{labels[hot]}</b>{series.map((s, si) => <div key={s.name}><i style={{ background: colour(si) }} />{s.name}: <b>{s.values[hot] === null ? '–' : fmt(s.values[hot]!)}</b></div>)}
        </div>
      ) : null}
      {series.length > 1 ? <div className="linec-legend">{series.map((s, si) => <span key={s.name}><i style={{ background: colour(si) }} />{s.name}</span>)}</div> : null}
    </div>
  );
}

function niceStep(raw: number): number {
  const p = 10 ** Math.floor(Math.log10(raw));
  const m = raw / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p;
}
