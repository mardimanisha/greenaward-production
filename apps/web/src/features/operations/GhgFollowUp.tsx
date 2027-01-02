'use client';

import { useState } from 'react';
import { GHG_FUELS, GHG_STEPS, ghgOutcome, ghgPercent, ghgShare, suggestGhg, type GhgStep } from '@gaf/checklist-schema';
import { useSort } from '@/components/useSort';
import { InfoTip } from '@/components/InfoTip';
import { ListToolbar, SearchField, Segments } from '@/components/ListToolbar';
import { Modal } from '@/components/Modal';
import { MoreRows, useMoreRows } from '@/features/register/Pager';
import { fmtDate, TODAY } from '@/lib/format';
import { ghgRows, ghgYear, useGhg, type GhgRow } from '@/lib/ghg';
import type { Certificate } from '@/lib/operations';
import { useWorkspace } from '@/lib/platform';
import { downloadCsv } from '@/lib/vessel-report';
import { GhgChip } from './GhgChip';
import { GhgDrawer } from './GhgDrawer';

const TONE: Record<GhgStep, string> = { 'Request data': 'warn', 'Waiting for data': 'neutral', Assess: 'warn', 'Inform client': 'brand', 'Ask consent': 'brand', 'Waiting for consent': 'neutral', Publish: 'brand', Closed: 'good' };
/** Where a ship stands, as a pill: the next step, or how it ended. */
export function GhgStepPill({ row }: { row: Pick<GhgRow, 'step' | 'record' | 'before'> }) {
  const out = ghgOutcome(row.record, row.before);
  return <span className={`pill status ${out && out !== 'Published' ? 'neutral' : TONE[row.step]}`}>{out || row.step}</span>;
}

/**
 * The yearly GHG labels, like the GHG Label Excel that Research keeps: every certified Seagoing ship, with the fuel data of
 * the year before, the label that follows from it, last year's label and the steps with the client.
 */
export function GhgFollowUp({ certs }: { certs: Certificate[] }) {
  const { S, toast } = useWorkspace('sea');
  const ghg = useGhg();
  const [year, setYear] = useState(ghgYear);
  const [show, setShow] = useState<'all' | 'open' | GhgStep>('open');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [limit, setLimit] = useState<string | null>(null);
  const [error, setError] = useState('');
  const more = useMoreRows();
  const sort = useSort<GhgRow>();
  const all = ghgRows(S, ghg.records, certs, year);
  const needle = q.trim().toLowerCase();
  const found = all.filter((r) => !needle || [r.name, r.ref, r.company, r.cert?.no].some((x) => x?.toLowerCase().includes(needle)));
  const shown = found.filter((r) => show === 'all' || (show === 'open' ? r.step !== 'Closed' : r.step === show));
  const years = [...new Set([ghgYear(), ...ghg.records.map((r) => r.year)])].sort((a, b) => b - a);
  const share = (r: GhgRow) => (r.record ? ghgShare(r.record).level : null);
  /** The decided label, else what the data suggests. */
  const label = (r: GhgRow) => (r.record?.assessedOn ? r.record.label : r.record ? suggestGhg(r.record, ghg.level2From).label : '') ?? '';

  /* The columns of the Excel list, in its order. */
  const exportCsv = () => downloadCsv(`gaf-ghg-labels-${year}-${TODAY}.csv`, [
    [S.unit, S.idLabel, 'Certificate holder', 'Certificate', 'Engine type', 'New ship', 'Data requested', 'Data received', ...GHG_FUELS.map((f) => `${f.label} (t)`), 'Method', 'Class/flag', 'Period from', 'Period to', 'CII',
      'Other energy source', 'Other share (%)', 'Low-carbon fuel (%)', 'Share for the level (%)', 'Low methane-slip technology', 'Suggested label', 'Final label', 'Reason', 'Previous label', 'Client informed', 'Consent asked', 'Consent', 'Consent on', 'Published', 'Step', 'Note', 'Updated on', 'Updated by'],
    ...sort.rows(shown).map((r) => {
      const x = r.record, s = x ? ghgShare(x) : null, pct = (n?: number | null) => (n === null || n === undefined ? '' : ghgPercent(n).replace('%', ''));
      return [r.name, r.ref, r.company, r.cert?.no, x?.engine, x?.newShip ? 'Yes' : '', x?.requestedOn, x?.receivedOn, ...GHG_FUELS.map((f) => x?.fuels?.[f.key]), x?.method, x?.verifier, x?.from, x?.to, x?.cii,
        x?.otherSource, x?.otherShare, pct(s?.fuel), pct(s?.level), x?.methane, x?.assessedOn ? x.suggested : x ? suggestGhg(x, ghg.level2From).label : '', x?.assessedOn ? x.label ?? 'No label' : '', x?.reason, r.previous, x?.informedOn, x?.consentAskedOn, x?.consent, x?.consentOn, x?.publishedOn,
        ghgOutcome(x, r.before) || r.step, x?.note, x?.updatedOn, x?.updatedBy];
    }),
  ]);
  const saveLimit = async () => {
    const n = Number((limit ?? '').trim().replace(',', '.'));
    if (!(n >= 1 && n <= 100 && Math.abs(n * 100 - Math.round(n * 100)) < 1e-6)) { setError('Enter a percentage from 1 to 100, with at most two decimals.'); return; }
    const wrong = await ghg.setLevel2From(n);
    if (wrong) { setError(wrong); return; }
    setLimit(null); toast(`CO2 Level 2 now starts at ${n}%. Labels that were already decided stay as they are.`);
  };

  if (!ghg.sees) return <div className="notice">The yearly GHG labels need the next update of the Green Award service.</div>;
  return (
    <>
      <ListToolbar label="GHG labels" count={`${shown.length} ship${shown.length === 1 ? '' : 's'}`} onClear={needle ? () => { setQ(''); more.reset(); } : undefined}>
        <SearchField value={q} onChange={(v) => { setQ(v); more.reset(); }} placeholder={`Search ship, ${S.idLabel}, certificate or company`} />
        <Segments label="Label year" value={String(year)} onChange={(v) => { const y = Number(v); setYear(y); setShow(y === ghgYear() ? 'open' : 'all'); more.reset(); }} options={years.map((y) => ({ id: String(y), label: String(y) }))} />
        <Segments<typeof show> label="Follow-up" value={show} onChange={(v) => { setShow(v); more.reset(); }} options={[
          { id: 'all', label: 'All', count: found.length }, { id: 'open', label: 'To follow up', count: found.filter((r) => r.step !== 'Closed').length },
          ...GHG_STEPS.map((s) => ({ id: s, label: s, count: found.filter((r) => r.step === s).length })),
        ]} />
        <button type="button" className="btn sm" onClick={() => { setError(''); setLimit(String(ghg.level2From)); }}>Level 2 from {ghg.level2From}%</button>
        <button type="button" className="btn sm" onClick={exportCsv} disabled={!shown.length}>Export to Excel (CSV)</button>
        <InfoTip label="About the GHG labels">Every certified ship gets a new record each year, about the fuel it used the year before. Green Award asks for the data between 1 May and 15 June. Open a ship to enter its data, decide on the label and record the steps with the client.</InfoTip>
      </ListToolbar>
      <div className="tablewrap rl">
        <table>
          <thead><tr>{sort.th(S.unit, (r) => r.name)}{sort.th('Follow-up', (r) => GHG_STEPS.indexOf(r.step), { steps: GHG_STEPS })}{sort.th('Low-carbon share', share)}{sort.th(`Label ${year}`, label)}{sort.th('Previous label', (r) => r.previous)}{sort.th('Consent', (r) => r.record?.consent)}</tr></thead>
          <tbody>
            {sort.rows(shown).slice(0, more.shown).map((r) => {
              const x = r.record;
              return (
                <tr key={r.vesselId} className="ux-click" onClick={() => setOpen(r.vesselId)}>
                  <td data-label={S.unit}><button type="button" className="ux-rowlink" onClick={(e) => { e.stopPropagation(); setOpen(r.vesselId); }}>{r.name}</button><div className="small muted">{r.company}</div></td>
                  <td data-label="Follow-up"><GhgStepPill row={r} />{x?.note ? <div className="small muted ghg-note" title={x.note}>{x.note}</div> : null}</td>
                  <td data-label="Low-carbon share"><span className="num">{ghgPercent(share(r))}</span>{x?.engine ? <div className="small muted">{x.engine}</div> : null}</td>
                  <td data-label={`Label ${year}`}>{label(r) ? <GhgChip label={label(r)} /> : <span className="muted">{x?.assessedOn ? 'No label' : '–'}</span>}{label(r) && !x?.assessedOn ? <div className="small muted">suggested</div> : x?.reason ? <div className="small muted" title={x.reason}>decided with a reason</div> : null}</td>
                  <td data-label="Previous label">{r.previous ? <GhgChip label={r.previous} /> : <span className="muted">–</span>}</td>
                  <td data-label="Consent" className="small">{x?.consent ? <>{x.consent}{x.consentOn ? <div className="muted">{fmtDate(x.consentOn)}</div> : null}</> : <span className="muted">–</span>}</td>
                </tr>
              );
            })}
            {!shown.length ? <tr><td colSpan={6} className="empty">{needle ? `No ships match “${q.trim()}”.` : all.length ? 'Nothing in this view.' : 'No certified ships yet.'}</td></tr> : null}
          </tbody>
        </table>
        <MoreRows total={shown.length} shown={more.shown} onMore={more.more} label="ships" />
      </div>
      {open ? <GhgDrawer vesselId={open} year={year} onClose={() => setOpen(null)} /> : null}
      {limit !== null ? (
        <Modal title="Start of CO2 Level 2" onClose={() => setLimit(null)} actions={<button type="button" className="btn primary" onClick={() => void saveLimit()}>Save</button>}>
          <div className="field"><label htmlFor="ghg-limit">Low-carbon share for Level 2 (%)</label><input id="ghg-limit" className="input num" inputMode="decimal" value={limit} onChange={(e) => setLimit(e.target.value)} /></div>
          <p className="small muted">Counts for new suggestions. Labels that were already decided stay as they are.</p>
          {error ? <div className="notice" role="alert">{error}</div> : null}
        </Modal>
      ) : null}
    </>
  );
}
