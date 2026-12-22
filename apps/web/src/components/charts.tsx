'use client';

import Link from 'next/link';
import { useState, type HTMLAttributes, type ReactNode } from 'react';
import { useRouter } from '@/lib/nav-progress';
import { Icon, type IconName } from './Icon';

export function Ring({ pct, size = 74, label }: { pct: number; size?: number; label?: ReactNode }) {
  const r = (size - 10) / 2, c = 2 * Math.PI * r, off = c * (1 - Math.max(0, Math.min(100, pct)) / 100);
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--line-2)" strokeWidth={8} />
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--brand)" strokeWidth={8} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={off} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      <text x="50%" y="54%" textAnchor="middle" dominantBaseline="middle" fill="var(--ink)" fontSize={15} fontWeight={650} fontFamily="var(--f-display)">{label ?? `${Math.round(pct)}%`}</text>
    </svg>
  );
}

export function Spark({ data }: { data: number[] }) {
  const W = 92, H = 30, max = Math.max(1, ...data);
  const pts = data.map((v, i) => [2 + (i / (data.length - 1)) * (W - 4), H - 3 - (v / max) * (H - 6)]);
  const last = pts[pts.length - 1];
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
      <polyline points={pts.map((p) => p.join(',')).join(' ')} fill="none" stroke="var(--brand)" strokeWidth={1.8} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={last[0]} cy={last[1]} r={2.6} fill="var(--brand)" />
    </svg>
  );
}

/** One stacked part of the bars: the first series is drawn at the bottom. `light` draws it in the paler shade. */
export interface BarSeries { name: string; data: number[]; light?: boolean }

/**
 * Bars per month with the number above each bar (UX spec C3). Optional: stacked `series` (with a legend), a dashed
 * `average` line, and per bar a `tip` (shown on hover or keyboard focus) and an `href` opened on click or Enter.
 */
export function BarChart({ data, labels, label, series, average, tip, href }: {
  data: number[]; labels: string[]; label: string;
  series?: BarSeries[]; average?: boolean;
  tip?: (i: number) => ReactNode; href?: (i: number) => string | undefined;
}) {
  const router = useRouter();
  const [hot, setHot] = useState<number | null>(null);
  const W = 640, H = 230, pl = 12, pr = average ? 58 : 12, pt = 22, pb = 28;
  const max = Math.max(1, ...data), ymax = Math.max(2, max);
  const ch = H - pt - pb, bw = (W - pl - pr) / data.length, y = (v: number) => pt + ch - (v / ymax) * ch;
  const avg = data.length ? data.reduce((a, b) => a + b, 0) / data.length : 0;
  const parts: BarSeries[] = series?.length ? series : [{ name: label, data }];
  const go = (i: number) => { const h = href?.(i); if (h) router.push(h); };
  return (
    <div className="bc">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${label}: ${labels.map((l, i) => `${l} ${data[i]}`).join(', ')}`}>
        <line x1={pl} x2={W - pr} y1={y(0)} y2={y(0)} stroke="var(--line)" strokeWidth={1} />
        {data.map((v, i) => {
          const w = bw * 0.56, x = pl + i * bw + (bw - w) / 2;
          let base = 0;
          const link = !!href?.(i);
          return (
            <g key={i} className={`bc-bar${link ? ' link' : ''}${hot === i ? ' hot' : ''}`} tabIndex={tip || link ? 0 : undefined} role={link ? 'link' : undefined}
              aria-label={`${labels[i]}: ${v}${parts.length > 1 ? ` (${parts.map((p) => `${p.data[i] ?? 0} ${p.name.toLowerCase()}`).join(', ')})` : ''}`}
              onMouseEnter={() => setHot(i)} onMouseLeave={() => setHot(null)} onFocus={() => setHot(i)} onBlur={() => setHot(null)}
              onClick={() => go(i)} onKeyDown={(e) => { if (e.key === 'Enter') go(i); }}>
              {/* A wide transparent area so the whole column reacts, also a month with no audits. */}
              <rect x={pl + i * bw} y={pt - 18} width={bw} height={ch + 18} fill="transparent" />
              {parts.map((p, k) => {
                const n = p.data[i] ?? 0;
                if (!n) return null;
                const top = y(base + n), bottom = y(base);
                base += n;
                return <rect key={k} x={x} y={top} width={w} height={Math.max(0, bottom - top)} rx={3} fill="var(--brand)" fillOpacity={p.light ? 0.42 : 1} />;
              })}
              <text x={x + w / 2} y={y(v) - 6} textAnchor="middle" fontSize={12} fontWeight={650} fill="var(--ink)">{v}</text>
              <text x={x + w / 2} y={H - 8} textAnchor="middle" fontSize={11} fill="var(--muted)">{labels[i]}</text>
            </g>
          );
        })}
        {average && avg ? (
          <g aria-hidden="true">
            <line x1={pl} x2={W - pr} y1={y(avg)} y2={y(avg)} stroke="var(--warn)" strokeWidth={1.2} strokeDasharray="5 4" />
            <text x={W - pr + 6} y={y(avg) - 2} fontSize={11} fill="var(--warn)"><tspan>avg {Math.round(avg * 10) / 10}</tspan><tspan x={W - pr + 6} dy={13}>a month</tspan></text>
          </g>
        ) : null}
      </svg>
      {hot !== null && tip ? (
        <div className="bc-tip" role="tooltip" style={{ left: `${Math.min(84, Math.max(16, ((pl + hot * bw + bw / 2) / W) * 100))}%`, top: `${(y(data[hot]) / H) * 100}%` }}>{tip(hot)}</div>
      ) : null}
      {parts.length > 1 ? (
        <div className="bc-legend small muted">{[...parts].reverse().map((p) => <span key={p.name}><i style={{ background: 'var(--brand)', opacity: p.light ? 0.42 : 1 }} />{p.name}</span>)}</div>
      ) : null}
    </div>
  );
}

/**
 * A KPI tile. With `href` the whole tile is a link; `hover` carries the handlers that highlight its menu item.
 * `context` gives the compact dashboard tile (UX spec C1): a coloured left edge for `tone` (bad, warn, brand, good,
 * or none for neutral), the number, and one line of context such as the oldest waiting item. The icon is then not drawn.
 */
export function Kpi({ label, icon, tone, value, of, children, href, hover, context }: {
  label: string; icon?: IconName; tone?: string; value: ReactNode; of?: string; children?: ReactNode; href?: string; hover?: HTMLAttributes<HTMLElement>;
  context?: ReactNode;
}) {
  if (context !== undefined) {
    const body = (
      <>
        <span className="kpi-l">{label}</span>
        <span className="v num">{value}{of ? <small>{of}</small> : null}</span>
        {context ? <span className="kpi-ctx" title={typeof context === 'string' ? context : undefined}>{context}</span> : null}
        {href ? <span className="kpi-chev" aria-hidden="true"><Icon n="chevR" s={16} /></span> : null}
      </>
    );
    const cls = `card kpi kpi-c edge-${tone || 'neutral'}`;
    return href ? <Link className={`${cls} kpi-link`} href={href} {...hover}>{body}</Link> : <div className={cls}>{body}</div>;
  }
  const body = (
    <>
      <div className="h"><span>{label}</span>{icon ? <span className={`ico ${tone ?? ''}`}><Icon n={icon} s={18} /></span> : null}</div>
      <div className="foot"><div className="v num">{value}{of ? <small>{of}</small> : null}</div>{children ?? null}</div>
    </>
  );
  return href
    ? <Link className="card kpi kpi-link" href={href} {...hover}>{body}<span className="kpi-go" aria-hidden="true">View <Icon n="chevR" s={14} /></span></Link>
    : <div className="card kpi">{body}</div>;
}
