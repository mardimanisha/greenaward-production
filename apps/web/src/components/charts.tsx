import Link from 'next/link';
import type { HTMLAttributes, ReactNode } from 'react';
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

export function BarChart({ data, labels, label }: { data: number[]; labels: string[]; label: string }) {
  const W = 640, H = 230, pl = 30, pr = 8, pt = 12, pb = 28;
  const max = Math.max(1, ...data), step = max <= 4 ? 1 : Math.ceil(max / 4), ymax = Math.max(2, step * Math.ceil(max / step));
  const ticks: number[] = [];
  for (let t = 0; t <= ymax; t += step) ticks.push(t);
  const ch = H - pt - pb, bw = (W - pl - pr) / data.length, y = (v: number) => pt + ch - (v / ymax) * ch;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
      {ticks.map((t) => (
        <g key={`t${t}`}>
          <line x1={pl} x2={W - pr} y1={y(t)} y2={y(t)} stroke="var(--line)" strokeWidth={1} />
          <text x={pl - 8} y={y(t) + 4} textAnchor="end" fontSize={11} fill="var(--muted)">{t}</text>
        </g>
      ))}
      {data.map((v, i) => {
        const w = bw * 0.5, x = pl + i * bw + (bw - w) / 2;
        return (
          <g key={i}>
            {v > 0 ? <rect x={x} y={y(v)} width={w} height={y(0) - y(v)} rx={3} fill="var(--brand)"><title>{`${labels[i]}: ${v}`}</title></rect> : null}
            <text x={x + w / 2} y={H - 8} textAnchor="middle" fontSize={11} fill="var(--muted)">{labels[i]}</text>
          </g>
        );
      })}
    </svg>
  );
}

/** With `href` the whole tile is a link; `hover` carries the handlers that highlight its menu item. */
export function Kpi({ label, icon, tone, value, of, children, href, hover }: { label: string; icon: IconName; tone?: string; value: ReactNode; of?: string; children?: ReactNode; href?: string; hover?: HTMLAttributes<HTMLElement> }) {
  const body = (
    <>
      <div className="h"><span>{label}</span><span className={`ico ${tone ?? ''}`}><Icon n={icon} s={18} /></span></div>
      <div className="foot"><div className="v num">{value}{of ? <small>{of}</small> : null}</div>{children ?? null}</div>
    </>
  );
  return href
    ? <Link className="card kpi kpi-link" href={href} {...hover}>{body}<span className="kpi-go" aria-hidden="true">View <Icon n="chevR" s={14} /></span></Link>
    : <div className="card kpi">{body}</div>;
}
