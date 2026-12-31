'use client';

import { useState } from 'react';
import { useSort } from '@/components/useSort';
import { InfoTip } from '@/components/InfoTip';
import { ListToolbar, Segments } from '@/components/ListToolbar';
import { GHG_LABELS, type SchemeKey } from '@gaf/checklist-schema';
import { fmtDate, TODAY } from '@/lib/format';
import { certStatus, type Certificate } from '@/lib/operations';
import { GHG_STEPS, useOps, type GhgStep, type OpsState } from '@/lib/ops-store';
import { usePlatform, useWorkspace } from '@/lib/platform';
import { downloadCsv } from '@/lib/vessel-report';

const TONE: Record<GhgStep, string> = { 'To assess': 'warn', 'Eligible, in progress': 'brand', 'Label given': 'good', 'Not eligible': 'neutral' };

/** Where the GHG follow-up of a certificate stands: as recorded, else "Label given" when it has a label, else "To assess". */
export const ghgStepOf = (c: Certificate, ops: OpsState): GhgStep => ops.ghgFollow[c.id]?.step ?? (c.ghg ? 'Label given' : 'To assess');

/** The GHG label as a coloured chip (UX spec H2): one shade per CO2 level, with CH4 marked. */
export function GhgChip({ label }: { label: string }) {
  const tone = /level 2/i.test(label) ? 'l2' : /level 1/i.test(label) ? 'l1' : 'other';
  return <span className={`ghg-chip ${tone}`} title={`GHG label: ${label}`}>{label.replace(/;\s*/g, ' + ')}</span>;
}

/**
 * Sets the GHG label of one certificate (in the certificate drawer). Giving a label also moves the follow-up on to
 * "Label given", as on the GHG follow-up list.
 */
export function GhgLabelField({ cert: c, busy, vesselName, onLabel }: { cert: Certificate; busy: boolean; vesselName: (c: Certificate) => string; onLabel: (c: Certificate, ghg: string) => void }) {
  const { user } = usePlatform();
  const { ops, save } = useOps();
  const pick = (ghg: string) => {
    onLabel(c, ghg);
    if (ghg && ghgStepOf(c, ops) !== 'Label given') save((o) => ({ ...o, ghgFollow: { ...o.ghgFollow, [c.id]: { step: 'Label given', note: o.ghgFollow[c.id]?.note, on: TODAY, by: user.name } } }));
  };
  return (
    <div className="field">
      <label htmlFor={`ghg-${c.id}`} className="small muted">GHG label</label>
      <select id={`ghg-${c.id}`} className="input" style={{ maxWidth: 260 }} aria-label={`GHG label of ${vesselName(c)}`} value={c.ghg ?? ''} disabled={busy} onChange={(e) => pick(e.target.value)}>
        <option value="">No GHG label</option>{GHG_LABELS.map((g) => <option key={g}>{g}</option>)}
        {c.ghg && !(GHG_LABELS as readonly string[]).includes(c.ghg) ? <option>{c.ghg}</option> : null}
      </select>
    </div>
  );
}

/**
 * The GHG label follow-up after certification, like the GHG label Excel list Research keeps: every certified Seagoing
 * ship appears here as "To assess" as soon as it has a certificate, and Research records whether it is eligible, gives
 * the label and keeps a note. The label itself is saved with the certificate; the follow-up step and note are kept in
 * this browser until the Green Award service stores them.
 */
export function GhgFollowUp({ scheme, certs, edit, busy, vesselName, onLabel }: {
  scheme: SchemeKey; certs: Certificate[]; edit: boolean; busy: boolean; vesselName: (c: Certificate) => string; onLabel: (c: Certificate, ghg: string) => void;
}) {
  const { S, user, toast } = useWorkspace(scheme);
  const { ops, save } = useOps();
  const [show, setShow] = useState<'open' | 'all' | GhgStep>('open');
  const [notes, setNotes] = useState<Record<string, string>>({});
  const ships = certs.filter((c) => c.kind === 'Ship' && !c.revoked).sort((a, b) => b.issued.localeCompare(a.issued));
  const open = (c: Certificate) => ['To assess', 'Eligible, in progress'].includes(ghgStepOf(c, ops));
  const shown = ships.filter((c) => show === 'all' || (show === 'open' ? open(c) : ghgStepOf(c, ops) === show));
  const sort = useSort<Certificate>();
  const record = (c: Certificate, patch: { step?: GhgStep; note?: string }) => {
    save((o) => ({ ...o, ghgFollow: { ...o.ghgFollow, [c.id]: { step: patch.step ?? ghgStepOf(c, o), note: patch.note ?? o.ghgFollow[c.id]?.note, on: TODAY, by: user.name } } }));
    toast(patch.step ? `${vesselName(c)}: GHG follow-up set to “${patch.step}”.` : `Note saved for ${vesselName(c)}.`);
  };
  /* Giving a label also moves the follow-up on, so the list stays in step with the certificate. */
  const label = (c: Certificate, ghg: string) => {
    onLabel(c, ghg);
    if (ghg && ghgStepOf(c, ops) !== 'Label given') record(c, { step: 'Label given' });
  };
  const exportCsv = () => downloadCsv(`gaf-ghg-labels-${TODAY}.csv`, [
    [S.unit, S.idLabel, 'Company', 'Certificate', 'Certified on', 'Certificate status', 'GHG label', 'Follow-up', 'Note', 'Updated on', 'Updated by'],
    ...shown.map((c) => { const v = S.vessels.find((x) => x.id === c.vesselId); const f = ops.ghgFollow[c.id]; return [vesselName(c), v?.ref ?? '', c.company, c.no, c.issued, certStatus(c), c.ghg ?? '', ghgStepOf(c, ops), f?.note ?? '', f?.on ?? '', f?.by ?? '']; }),
  ]);
  const count = (s: GhgStep) => ships.filter((c) => ghgStepOf(c, ops) === s).length;

  return (
    <>
      <ListToolbar label="GHG follow-up" count={`${shown.length} ship${shown.length === 1 ? '' : 's'}`}>
        <Segments<typeof show> label="GHG follow-up" value={show} onChange={setShow} options={[
          { id: 'all', label: 'All', count: ships.length }, { id: 'open', label: 'To follow up', count: ships.filter(open).length },
          ...GHG_STEPS.map((s) => ({ id: s, label: s, count: count(s) })),
        ]} />
        <InfoTip label="About the GHG follow-up">Every certified ship appears here as “To assess”. Research checks whether it is eligible, gives the GHG label and keeps a note. The label is saved with the certificate.</InfoTip>
        <button className="btn sm" onClick={exportCsv} disabled={!shown.length}>Export to Excel (CSV)</button>
      </ListToolbar>
      <div className="tablewrap">
        <table>
          <thead><tr>{sort.th(S.unit, vesselName)}{sort.th('Certificate', (c) => c.no)}{sort.th('Certified on', (c) => c.issued)}{sort.th('GHG label', (c) => c.ghg)}{sort.th('Follow-up', (c) => GHG_STEPS.indexOf(ghgStepOf(c, ops)), { steps: GHG_STEPS })}{sort.th('Note', (c) => ops.ghgFollow[c.id]?.note)}</tr></thead>
          <tbody>
            {sort.rows(shown).map((c) => {
              const f = ops.ghgFollow[c.id];
              const step = ghgStepOf(c, ops);
              const draft = notes[c.id] ?? f?.note ?? '';
              return (
                <tr key={c.id}>
                  <td><b>{vesselName(c)}</b><div className="small muted">{c.company}</div></td>
                  <td className="small">{c.no}<div className="muted">version {c.version}</div></td>
                  <td className="num small">{fmtDate(c.issued)}</td>
                  <td>{edit ? (
                    <select className="input" style={{ width: 'auto', minWidth: 165, padding: '4px 8px' }} aria-label={`GHG label of ${vesselName(c)}`} value={c.ghg ?? ''} disabled={busy} onChange={(e) => label(c, e.target.value)}>
                      <option value="">No GHG label</option>{GHG_LABELS.map((g) => <option key={g}>{g}</option>)}
                      {c.ghg && !(GHG_LABELS as readonly string[]).includes(c.ghg) ? <option>{c.ghg}</option> : null}
                    </select>
                  ) : c.ghg ? <GhgChip label={c.ghg} /> : <span className="muted">–</span>}</td>
                  <td>{edit ? (
                    <select className="input" style={{ width: 'auto', padding: '4px 8px' }} aria-label={`GHG follow-up of ${vesselName(c)}`} value={step} onChange={(e) => record(c, { step: e.target.value as GhgStep })}>
                      {GHG_STEPS.map((s) => <option key={s}>{s}</option>)}
                    </select>
                  ) : <span className={`pill status ${TONE[step]}`}>{step}</span>}
                    {f ? <div className="small muted">{fmtDate(f.on)} · {f.by}</div> : null}</td>
                  <td style={{ minWidth: 220 }}>{edit ? (
                    <div style={{ display: 'flex', gap: 6 }}>
                      <input className="input" style={{ padding: '4px 8px' }} aria-label={`GHG note for ${vesselName(c)}`} placeholder="e.g. waiting for fuel data" value={draft} onChange={(e) => setNotes((n) => ({ ...n, [c.id]: e.target.value }))} />
                      <button className="btn sm" disabled={draft === (f?.note ?? '')} onClick={() => record(c, { note: draft })}>Save</button>
                    </div>
                  ) : <span className="small">{f?.note ?? '–'}</span>}</td>
                </tr>
              );
            })}
            {!shown.length ? <tr><td colSpan={6} className="empty">{ships.length ? 'Nothing in this view.' : 'No certified ships yet.'}</td></tr> : null}
          </tbody>
        </table>
      </div>
    </>
  );
}
