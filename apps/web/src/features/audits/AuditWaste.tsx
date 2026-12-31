'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ApiError } from '@gaf/auth';
import { mandatoryMet, WASTE_CRITERIA, wasteStep, type Audit, type Vessel, type WasteRecord } from '@gaf/checklist-schema';
import { InfoTip } from '@/components/InfoTip';
import { ResultForm } from '@/features/ship-waste/WasteDrawer';
import { attends, can, canOpen } from '@/lib/access';
import { loadShipWaste, sendWaste, startShipWaste } from '@/lib/api-data';
import { certification } from '@/lib/certified';
import { fmtDate, TODAY } from '@/lib/format';
import { useOps } from '@/lib/ops-store';
import { useWorkspace } from '@/lib/platform';
import { routes } from '@/lib/routes';
import { applyWaste, canVerify, isOpenWaste, newWaste, STEP_INFO, wasteRegister, type WasteAction } from '@/lib/ship-waste';
import { SAMPLE_WASTE } from '@/lib/ship-waste-sample';

/**
 * Ship surveys (Seagoing): the surveyor answers the ten ship waste criteria here, on the same visit. They are not part of
 * the checklist, its score or its print. Saving the result puts the ship on the Ship waste module page, where
 * certification assesses it and follows it up.
 */
export function AuditWaste({ audit, vessel }: { audit: Audit; vessel: Vessel }) {
  const { S, sd, user, remote, update, toast } = useWorkspace('sea');
  const { ops } = useOps();
  const [loaded, setLoaded] = useState<WasteRecord[] | null | undefined>(undefined);
  const [form, setForm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!remote) return;
    let live = true;
    loadShipWaste().then((j) => { if (live) setLoaded(j.ships); }).catch(() => { if (live) setLoaded(null); });
    return () => { live = false; };
  }, [remote]);
  const records = remote ? loaded : sd.waste ?? SAMPLE_WASTE;
  if (!records) return null; // still loading, or not available to this person
  const open = records.find((r) => r.imo === vessel.ref && isOpenWaste(r));
  const last = wasteRegister(records).find((r) => r.imo === vessel.ref);
  const step = open ? wasteStep(open) : null;
  const mine = attends(audit, user.name) && can(user, 'audits.fillOwn');
  const mayRecord = open ? step === 'verify' && (canVerify(user, open) || (mine && !open.verifier)) : mine || can(user, 'audits.fillAny') || can(user, 'applications.decide');
  const answered = open && step !== 'verify' ? open : null;

  const save = async (a: WasteAction) => {
    if (busy) return;
    setBusy(true); setError('');
    try {
      const c = certification(S, sd, ops).ship(vessel);
      let r = open ?? (remote ? await startShipWaste(vessel.id)
        : newWaste({ id: `sw-${vessel.id}-${records.length}`, imo: vessel.ref, name: vessel.name, type: vessel.type, company: vessel.company, vesselId: vessel.id, certificate: c.yes ? 'valid' : 'none' }, TODAY));
      r = remote ? await sendWaste(r.id, a) : applyWaste({ ...r, verifier: r.verifier ?? user.name }, a, user.name, TODAY);
      const ships = records.some((x) => x.id === r.id) ? records.map((x) => (x.id === r.id ? r : x)) : [...records, r];
      if (remote) setLoaded(ships); else update((d) => ({ ...d, waste: ships }));
      setForm(false);
      toast(`Ship waste result of ${vessel.name} saved. Certification can follow it up on the Ship waste module page.`);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'The result could not be saved. Try again.');
    } finally { setBusy(false); }
  };

  return (
    <section className="card" id="ship-waste" aria-label="Ship waste module" style={{ padding: 14, margin: '16px 0' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', alignItems: 'start' }}>
        <div>
          <h3 style={{ margin: 0 }} className="ph-title">Ship waste module <span className="pill neutral">Not part of the checklist</span> <InfoTip label="About the ship waste module">The ten criteria of Regulation (EU) 2022/91, checked on the same visit. They do not count for this survey&apos;s score or result. After saving, certification follows the ship up on the Ship waste module page.</InfoTip></h3>
        </div>
        {!form && mayRecord ? <button type="button" className="btn" onClick={() => setForm(true)}>Record ship waste criteria</button> : null}
      </div>
      {open?.returnNote && step === 'verify' ? <div className="notice small" style={{ marginTop: 10 }}><b>Sent back by certification:</b> {open.returnNote}</div> : null}
      {answered ? (
        <p className="small" style={{ margin: '10px 0 0' }}>
          <span className={`pill status ${mandatoryMet(answered) ? 'good' : 'bad'}`}>{answered.met.length} of {WASTE_CRITERIA.length} criteria met</span>{' '}
          Recorded {fmtDate(answered.verifiedOn!)}{answered.verifier ? ` by ${answered.verifier}` : ''}. Next step: {STEP_INFO[step!].label.toLowerCase()} ({STEP_INFO[step!].who.toLowerCase()}).{!mandatoryMet(answered) ? ' At least one mandatory criterion is not met, so no report can be issued.' : ''}
        </p>
      ) : !form ? (
        <p className="small muted" style={{ margin: '10px 0 0' }}>{open ? `A verification is open${open.verifier ? ` for ${open.verifier}` : ''}: no result yet.` : last ? `Last report: ${fmtDate(last.issued)}, valid to ${fmtDate(last.validUntil)}.` : 'Not recorded for this ship yet. Leave it if the ship does not take part.'}</p>
      ) : null}
      {canOpen(user, 'shipwaste') && (open || last) ? <p className="small" style={{ margin: '8px 0 0' }}><Link href={`${routes.shipWaste('sea')}?imo=${vessel.ref}`}>Open on the Ship waste module page</Link></p> : null}
      {form ? <div style={{ marginTop: 12 }}><ResultForm ship={open ?? newWaste({ id: 'new', imo: vessel.ref, name: vessel.name, type: vessel.type, company: vessel.company, certificate: 'none' }, TODAY)} criteria={WASTE_CRITERIA} busy={busy} onSave={(a) => void save(a)} onBack={() => { setForm(false); setError(''); }} /></div> : null}
      {error ? <div className="notice small" role="alert" style={{ marginTop: 10 }}>{error}</div> : null}
    </section>
  );
}
