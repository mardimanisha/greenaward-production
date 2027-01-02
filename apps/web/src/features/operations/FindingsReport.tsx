'use client';

import { useMemo } from 'react';
import type { SchemeKey } from '@gaf/checklist-schema';
import { SectionCard } from '@/components/SectionCard';
import { useSort } from '@/components/useSort';
import { isActive } from '@/lib/api-data';
import { allFindings } from '@/lib/findings';
import { TODAY } from '@/lib/format';
import { useWorkspace } from '@/lib/platform';
import { downloadCsv } from '@/lib/vessel-report';

interface YearRow { year: string; issued: number; closed: number; withdrawn: number; open: number }
interface ElementRow { code: string; name: string; total: number; years: Record<string, number> }
interface HolderRow { company: string; open: number; elements: string }

/**
 * The findings report as Green Award made it in Excel ("Report on findings statistics"): findings issued per year and how many
 * of them are closed, the elements with the most findings, and what is still open per certificate holder.
 */
export function FindingsReport({ scheme }: { scheme: SchemeKey }) {
  const { S, sd, ix } = useWorkspace(scheme);
  const { years, byYear, elements, holders } = useMemo(() => {
    /* Ranking elements below their minimum are left out: the report counts what a surveyor raised. */
    const rows = allFindings(S, sd, ix, { closed: true }).filter((f) => f.qid).map((f) => {
      const later = sd.audits.filter((a) => a.vesselId === f.vessel.id && a.date > f.audit.date && f.qid && a.answers?.[f.qid]).sort((a, b) => a.date.localeCompare(b.date))[0];
      const closed = f.stored?.status === 'Closed' || (!!later && !later.answers[f.qid!]?.finding);
      const el = f.code.split('.')[0] ?? '';
      return { year: f.audit.date.slice(0, 4), company: f.vessel.company, el, state: closed ? 'closed' as const : isActive(f.vessel) ? 'open' as const : 'withdrawn' as const };
    });
    const ys = [...new Set(rows.map((r) => r.year))].sort();
    const n = (list: typeof rows, s: string) => list.filter((r) => r.state === s).length;
    const nameOf = (code: string) => [...ix.el.values()].find((e) => e.code === code)?.name ?? 'No longer in the checklist';
    const group = <K extends 'el' | 'company'>(k: K) => [...new Set(rows.map((r) => r[k]))].map((v) => ({ v, list: rows.filter((r) => r[k] === v) }));
    return {
      years: ys,
      byYear: ys.map((y): YearRow => { const l = rows.filter((r) => r.year === y); return { year: y, issued: l.length, closed: n(l, 'closed'), withdrawn: n(l, 'withdrawn'), open: n(l, 'open') }; }),
      elements: group('el').map(({ v, list }): ElementRow => ({ code: v, name: nameOf(v), total: list.length, years: Object.fromEntries(ys.map((y) => [y, list.filter((r) => r.year === y).length])) })).sort((a, b) => b.total - a.total || a.code.localeCompare(b.code, undefined, { numeric: true })),
      holders: group('company').map(({ v, list }): HolderRow => {
        const o = list.filter((r) => r.state === 'open');
        const count = [...new Set(o.map((r) => r.el))].map((e) => [e, o.filter((r) => r.el === e).length] as const).sort((a, b) => b[1] - a[1]);
        return { company: v, open: o.length, elements: count.map(([e, k]) => `${k}× ${e}`).join(', ') };
      }).filter((h) => h.open).sort((a, b) => b.open - a.open),
    };
  }, [S, sd, ix]);
  const ySort = useSort<YearRow>(), eSort = useSort<ElementRow>(), hSort = useSort<HolderRow>();
  const top = elements.slice(0, 10);
  const exportAll = () => downloadCsv(`gaf-${scheme}-findings-report-${TODAY}.csv`, [
    ['Findings report', TODAY], [], ['Year', 'Issued', 'Closed', 'Withdrawn ships', 'Open'], ...byYear.map((r) => [r.year, r.issued, r.closed, r.withdrawn, r.open]), [],
    ['Element', 'Description', ...years, 'Total'], ...elements.map((e) => [e.code, e.name, ...years.map((y) => e.years[y]), e.total]), [],
    ['Certificate holder', 'Open', 'Elements'], ...holders.map((h) => [h.company, h.open, h.elements]),
  ]);
  return (
    <SectionCard id="sec-findings-report" title="Findings report" wide onExport={byYear.length ? exportAll : null}
      tip={<>The findings raised by surveyors, per year of the {S.audit.toLowerCase()}. A finding is closed once it is accepted, or when the next {S.audit.toLowerCase()} of the same {S.unit.toLowerCase()} had no finding on that question.</>}>
      <div className="fr-two">
        <div className="tablewrap fr-sum" style={{ border: 0 }}><table>
          <thead><tr>{ySort.th('Year', (r) => r.year)}{ySort.th('Issued', (r) => r.issued)}{ySort.th('Closed', (r) => r.closed)}{ySort.th(`Withdrawn ${S.units.toLowerCase()}`, (r) => r.withdrawn)}{ySort.th('Open', (r) => r.open)}</tr></thead>
          <tbody>{ySort.rows(byYear).map((r) => <tr key={r.year}><td><b>{r.year}</b></td><td className="num">{r.issued}</td><td className="num">{r.closed}</td><td className="num">{r.withdrawn}</td><td className="num"><b>{r.open}</b></td></tr>)}
            {!byYear.length ? <tr><td colSpan={5} className="empty">No findings yet.</td></tr> : null}</tbody>
        </table></div>
        <div className="tablewrap" style={{ border: 0 }}><table>
          <thead><tr>{hSort.th('Certificate holder', (h) => h.company)}{hSort.th('Open', (h) => h.open)}<th>Elements</th></tr></thead>
          <tbody>{hSort.rows(holders).map((h) => <tr key={h.company}><td>{h.company}</td><td className="num">{h.open}</td><td className="small">{h.elements.split(', ').slice(0, 4).join(', ')}{h.elements.split(', ').length > 4 ? ` +${h.elements.split(', ').length - 4}` : ''}</td></tr>)}
            {!holders.length ? <tr><td colSpan={3} className="empty">Nothing open.</td></tr> : null}</tbody>
        </table></div>
      </div>
      <div className="tablewrap" style={{ border: 0 }}><table>
        <thead><tr>{eSort.th('Elements with the most findings', (e) => e.code)}{years.map((y) => <th key={y} className="num">{y}</th>)}{eSort.th('Total', (e) => e.total)}</tr></thead>
        <tbody>{eSort.rows(top).map((e) => <tr key={e.code}><td><b>{e.code}</b> {e.name}</td>{years.map((y) => <td key={y} className="num">{e.years[y] || ''}</td>)}<td className="num"><b>{e.total}</b></td></tr>)}</tbody>
      </table></div>
    </SectionCard>
  );
}
