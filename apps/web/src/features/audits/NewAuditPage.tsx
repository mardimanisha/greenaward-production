'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useRouter } from '@/lib/nav-progress';
import { useEffect, useRef, useState } from 'react';
import { api } from '@gaf/auth';
import { applies, type SchemeKey } from '@gaf/checklist-schema';
import { PageHead } from '@/components/PageHead';
import { useWorkspace } from '@/lib/platform';
import { can } from '@/lib/access';
import { routes } from '@/lib/routes';
import { atName, personFor, typeName } from '@/lib/schemes';
import { availabilityOn } from '@/lib/availability';
import { fmtDate, realToday, TODAY } from '@/lib/format';
import { engineScore } from '@gaf/scoring-engine';
import { checklistOn, inMatrix, upcoming } from '@/lib/assignments';
import { useOps } from '@/lib/ops-store';
import { applicationStatusLabel, underReview } from '@/lib/applications';
import { certification } from '@/lib/certified';
import { isActive, planAudit } from '@/lib/api-data';
import { dueList, portOf } from '@/lib/operations';
import { SurveyWindow, positionUrl } from '@/components/SurveyWindow';
import { findPort, formatPlace } from '@/lib/ports';
import { SharedCalendar } from './SharedCalendar';
import { PlaceField, type PlaceValue } from '@/components/PlaceField';

/** The register can hold thousands of ships: the list shows this many, the search finds the rest. */
const MAX_SHOWN = 48;
/** Audit type to the survey cycle code of the due list (I initial, A1/A2 annual, IM intermediate, R renewal, RI re-inspection). */
const CYCLE: Record<string, string> = { initial: 'I', annual1: 'A1', annual2: 'A2', intermediate: 'IM', renewal: 'R', reinsp: 'RI', interim: 'IN' };

export function NewAuditPage({ scheme }: { scheme: SchemeKey }) {
  const { S: base, sd, ix, user, update, toast, remote, auditors: loadedAuditors } = useWorkspace(scheme);
  // The list of surveyors is read again here, so someone who accepted their invitation after sign-in is offered too.
  const [fresh, setFresh] = useState<{ userId: string; name: string }[] | null>(null);
  useEffect(() => {
    if (!remote) return;
    let live = true;
    api<{ userId: string; name: string }[]>(`/${scheme}/auditors`).then((r) => { if (live) setFresh(r); }).catch(() => undefined);
    return () => { live = false; };
  }, [remote, scheme]);
  const auditors = fresh ?? loadedAuditors;
  const S = fresh ? { ...base, people: fresh.map((a) => a.name) } : base;
  const router = useRouter();
  const qs = useSearchParams();
  const pre = qs.get('vessel');
  const { ops, save } = useOps();
  const proposal = qs.get('proposal');
  const preVessel = pre && S.vessels.some((v) => v.id === pre) ? pre : null;
  const [step, setStep] = useState(preVessel ? 2 : 1);
  const [vid, setVid] = useState<string | null>(preVessel);
  const [at, setAt] = useState<string | null>(null);
  const [q, setQ] = useState('');
  /* Planning starts on today's date; a past date (also from a link) is never used. */
  const today = realToday();
  const [date, setDate] = useState(() => { const d = qs.get('date'); return d && d >= today ? d : today; });
  const past = !!date && date < today;
  const [picked, setPicked] = useState(qs.get('person') ?? '');
  const [notify, setNotify] = useState(true);
  const vessel = S.vessels.find((v) => v.id === vid);
  /* The place starts at the ship's usual port when it is known (not for an office audit), until someone changes it. */
  const [placeEdit, setPlaceEdit] = useState<PlaceValue | null>(null);
  const usual = vessel && at !== 'office' ? findPort(portOf(vessel.id), ops.places) : undefined;
  /* The survey or inspection the ship is due for, so the type to be performed is marked, with its window. */
  const dueRow = vessel ? dueList(S, sd, ops, 4000).find((r) => r.vessel.id === vessel.id) : undefined;
  const isDue = (atId: string) => !!dueRow && CYCLE[atId] === dueRow.code;
  /* A ship moves on to its survey only once certification has finished the initial review of its application. A ship
     that is certified already keeps its yearly surveys while a renewal application is being reviewed. */
  const cert = certification(S, sd, ops);
  const waiting = vessel ? underReview(sd.applications, vessel.ref) : undefined;
  const certified = !!vessel && cert.ship(vessel).yes;
  const blocked = (atId: string) => !!waiting && (!certified || ['initial', 'interim', 'renewal', 'reinsp'].includes(atId));
  const [team, setTeam] = useState<string[]>([]);
  const place = placeEdit ?? (usual ? { port: usual.name, cc: usual.cc } : { port: '', cc: '' });
  const placeText = formatPlace(place.port, place.cc);
  const placeOk = !place.cc || /^[A-Z]{2}$/.test(place.cc.trim().toUpperCase());

  /* The version in use on the chosen date. When the first one only starts later, that one with its start date. */
  const resolve = (atId: string) => {
    if (!vessel) return null;
    const key = `${vessel.type}|${atId}`;
    const on = date || today;
    const now = checklistOn(sd, key, on);
    const next = upcoming(sd, key, on)[0];
    const cl = sd.checklists.find((c) => c.id === (now ?? next?.checklistId));
    if (!cl) return null;
    const n = cl.items.filter((id) => { const x = ix.q.get(id); return !!x && applies(x, [vessel.type]); }).length;
    return { cl, n, startsLater: now ? undefined : next?.from, next: now ? next : undefined };
  };
  const res = at ? resolve(at) : null;
  /* Only people free on the chosen date can be picked; a choice that is no longer free falls back to the first free person. */
  /* Surveyors, inspectors and office auditors plan for themselves only; the certification team plans for anyone. */
  const selfOnly = !can(user, 'audits.viewAll');
  const days = (date ? availabilityOn(S, sd, date, ops.leave) : []).filter((d) => !selfOnly || d.name === user.name);
  const free = days.filter((d) => d.available);
  const person = free.some((d) => d.name === picked) ? picked : free[0]?.name ?? '';
  /* Someone else who also attends, such as a second auditor on an office audit. They see it in their own list too. */
  const others = (date ? availabilityOn(S, sd, date, ops.leave) : []).filter((d) => d.name !== person);
  const crew = team.filter((n) => n !== person);

  /* An office audit is done by an auditor, a ship survey by a surveyor. */
  const who = at ? personFor(S, at) : S.person;
  const planning = useRef(false);
  const create = async () => {
    if (!vessel || !at || !res || !person || !placeOk || past || res.startsLater || blocked(at) || planning.current) return;
    if (remote) {
      planning.current = true;
      // Saved in the Green Award API, which pins the checklist from the matrix and gives the reference.
      try {
        const audit = await planAudit(scheme, { vesselId: vessel.id, auditType: at, plannedDate: date, ...(placeText ? { place: placeText } : {}), auditorUserId: auditors.find((a) => a.name === person)?.userId, notifyClient: notify });
        update((d) => ({ ...d, audits: [{ ...audit, ...(crew.length ? { team: crew } : {}) }, ...d.audits] }));
        if (crew.length) save((o) => ({ ...o, auditPlan: { ...o.auditPlan, [audit.id]: { team: crew } } }));
        if (proposal) save((o) => ({ ...o, proposals: o.proposals.map((p) => (p.id === proposal ? { ...p, planned: true } : p)) }));
        toast(`Planned ${atName(S, at).toLowerCase()} for ${vessel.name} with ${res.cl.name} v${res.cl.version}.`);
        router.push(routes.auditSheet(scheme, audit.id));
      } catch (e) {
        toast(e instanceof Error ? e.message : `The ${S.audit.toLowerCase()} could not be planned.`, 'error');
        planning.current = false;
      }
      return;
    }
    const n = sd.seq + 1;
    const id = `${scheme === 'sea' ? 'A' : 'B'}${n}`;
    const prefix = scheme === 'sea' ? (at === 'office' ? 'OFF' : 'SUR') : 'INS';
    update((d) => ({ ...d, seq: n, audits: [{ id, ref: `${prefix}-2026-0${n}`, vesselId: vessel.id, auditType: at, checklistId: res.cl.id, person, date, ...(placeText ? { place: placeText } : {}), ...(crew.length ? { team: crew } : {}), status: 'Planned', answers: {}, engines: [] }, ...d.audits] }));
    if (proposal) save((o) => ({ ...o, proposals: o.proposals.map((p) => (p.id === proposal ? { ...p, planned: true } : p)) }));
    toast(`Planned ${atName(S, at).toLowerCase()} for ${vessel.name} with ${res.cl.name} v${res.cl.version}.`);
    router.push(routes.auditSheet(scheme, id));
  };

  const matches = S.vessels.filter((v) => isActive(v)).filter((v) => !q || `${v.name} ${v.company} ${typeName(S, v.type)} ${v.ref}`.toLowerCase().includes(q.toLowerCase()));
  const vessels = matches.slice(0, MAX_SHOWN);
  const stepPill = (n: number, label: string) => <span className={`step ${step === n ? 'on' : step > n ? 'done' : ''}`}><i>{step > n ? '✓' : n}</i>{label}</span>;

  return (
    <>
      <PageHead icon="plus" title={`Plan ${S.audit.toLowerCase()}`} sub={`Choose the ${S.unit.toLowerCase()} and the ${S.audit.toLowerCase()} type. The checklist for that combination is found for you, and its version stays the same for this ${S.audit.toLowerCase()}.`} />
      <div className="steps">{stepPill(1, `Choose ${S.unit.toLowerCase()}`)}{stepPill(2, `Choose ${S.audit.toLowerCase()} type`)}{stepPill(3, 'Plan and confirm')}</div>

      {step === 1 ? (
        <div style={{ display: 'grid', gap: 12 }}>
          {scheme === 'sea' ? <p className="hint">For an office audit, choose any ship of the company. The office audit is for its manager.</p> : null}
          <input className="input" id="vq" aria-label={`Search ${S.units.toLowerCase()}`} style={{ maxWidth: 420 }} placeholder={`Search by name, company, type or ${S.idLabel}`} value={q} onChange={(e) => setQ(e.target.value)} />
          {matches.length > MAX_SHOWN ? <p className="hint">Showing {MAX_SHOWN} of {matches.length} {S.units.toLowerCase()}. Search to find the one you need.</p> : null}
          <div className="pick">
            {vessels.map((v) => {
              const has = S.auditTypes.some((t) => inMatrix(sd, `${v.type}|${t.id}`));
              return (
                <button key={v.id} className={`opt${vid === v.id ? ' on' : ''}`} onClick={() => { setVid(v.id); setAt(null); setPlaceEdit(null); setTeam([]); setStep(2); }}>
                  <div className="row"><h3>{v.name}</h3><span className="tag">{typeName(S, v.type)}</span></div>
                  <div className="small muted">{v.company}</div>
                  <div className="small mono muted">{v.type === 'terminal' ? 'Site ID' : S.idLabel} {v.ref} · {v.flag}</div>
                  {underReview(sd.applications, v.ref) ? <div className="small" style={{ color: 'var(--warn)' }}>Initial review not completed yet</div> : null}
                  {has ? null : <div className="small" style={{ color: 'var(--warn)' }}>No checklist for this type yet</div>}
                </button>
              );
            })}
          </div>
          {!vessels.length ? <p className="empty card">{S.vessels.length ? `No ${S.units.toLowerCase()} match.` : `No ${S.units.toLowerCase()} on the register yet.`} If the {S.unit.toLowerCase()} is new, <Link href={routes.ships(scheme)}>register it first</Link>.</p> : null}
        </div>
      ) : null}

      {step === 2 && vessel ? (
        <div style={{ display: 'grid', gap: 12 }}>
          <div className="card" style={{ padding: '12px 16px', display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
            <div><b>{vessel.name}</b> <span className="muted">· {typeName(S, vessel.type)} · {vessel.company}</span></div>
            <button className="btn sm" onClick={() => setStep(1)}>Change {S.unit.toLowerCase()}</button>
          </div>
          {waiting ? (
            <div className="notice small" role="status">
              <b>Initial review not completed.</b> Application {waiting.ref} of {vessel.name} is still “{applicationStatusLabel(waiting.status)}”. {certified ? `Certification has to finish the review before the renewal can be planned.${scheme === 'sea' ? ' The yearly surveys go on as usual.' : ''}` : `No ${S.audit.toLowerCase()} can be planned until certification has finished the review and accepted the application.`}{' '}
              {can(user, 'applications.view') ? <Link href={routes.applications(scheme, waiting.id)}>Open the application</Link> : null}
            </div>
          ) : null}
          <div className="pick">
            {S.auditTypes.map((t) => {
              const r = resolve(t.id);
              return (
                <button key={t.id} className={`opt${at === t.id ? ' on' : ''}`} disabled={!r || blocked(t.id)} onClick={() => { setAt(t.id); setStep(3); }}>
                  <div className="row"><h3>{t.name}</h3>{isDue(t.id) ? <span className="pill status warn">To be performed</span> : null}</div>
                  <div className="small muted">{t.where}. {t.when}.</div>
                  {isDue(t.id) && dueRow ? <SurveyWindow from={dueRow.windowFrom} to={dueRow.windowTo} due={dueRow.due} on={TODAY} compact /> : null}
                  <div className="resolve">
                    {r ? <><span className="pill brand">Checklist</span><span>{r.cl.name} <span className="mono muted">v{r.cl.version}</span> · {r.n} requirements{r.startsLater ? ` · from ${fmtDate(r.startsLater)}` : ''}</span></>
                      : <><span className="pill warn">No checklist</span><span className="muted">Nothing assigned for {typeName(S, vessel.type)} and {t.name.toLowerCase()}.</span></>}
                  </div>
                </button>
              );
            })}
          </div>
          {S.auditTypes.some((t) => !resolve(t.id)) ? (
            <p className="hint">{user.perms.includes('checklists.manage') ? <>Assign the missing checklists in the <Link href={routes.matrix(scheme)}>assignment matrix</Link>.</> : 'Ask an administrator to assign the missing checklists.'}</p>
          ) : null}
        </div>
      ) : null}

      {step === 3 && vessel && at && res ? (<>
        <div className="grid2">
          <div className="card" style={{ padding: 18, display: 'grid', gap: 14, alignContent: 'start' }}>
            <h2>Plan</h2>
            {/* One field under the other, with the same space between each. */}
            <div style={{ display: 'grid', gap: 14 }}>
            <div className="field"><label htmlFor="dt">Date</label><input className="input" type="date" id="dt" min={today} value={date} onChange={(e) => setDate(e.target.value)} />
              {past ? <span className="hint" role="alert" style={{ color: 'var(--warn)' }}>This date is in the past. Choose today or a later date.</span> : res.startsLater ? <span className="hint" role="alert" style={{ color: 'var(--warn)' }}>This checklist starts on {fmtDate(res.startsLater)}. Choose that date or later.</span> : null}</div>
            {at !== 'office' && dueRow ? (
              <div className="field">
                <span className="small" style={{ fontWeight: 600 }}>{scheme === 'sea' ? 'Survey' : 'Inspection'} window for this date</span>
                {isDue(at) && date ? <SurveyWindow from={dueRow.windowFrom} to={dueRow.windowTo} due={dueRow.due} on={date} planned />
                  : <span className="hint" style={{ color: 'var(--warn)' }}>{vessel.name} is due for {dueRow.kind.toLowerCase()} ({dueRow.code}) on {fmtDate(dueRow.due)}, not for {atName(S, at).toLowerCase()}.</span>}
              </div>
            ) : null}
            <div className="field">
              <label htmlFor="per">{who}</label>
              <select className="input" id="per" value={person} disabled={!date || !free.length} onChange={(e) => setPicked(e.target.value)}>
                {!date ? <option value="">Choose a date first</option> : !free.length ? <option value="">No {who.toLowerCase()} available</option> : free.map((d) => <option key={d.name} value={d.name}>{d.name}</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="team">Also attends <span className="muted">(optional)</span></label>
              <select className="input" id="team" value="" disabled={!date} onChange={(e) => { const n = e.target.value; if (n) setTeam((t) => [...t.filter((x) => x !== n), n]); }}>
                <option value="">{at === 'office' ? 'Add a second auditor or surveyor' : `Add a second ${who.toLowerCase()}`}</option>
                {others.filter((d) => !crew.includes(d.name)).map((d) => <option key={d.name} value={d.name} disabled={!d.available}>{d.name}{d.available ? '' : ` (${d.reason})`}</option>)}
              </select>
              {crew.length ? <span className="chips" style={{ marginTop: 6 }}>{crew.map((n) => <span key={n} className="tag">{n} <button type="button" className="btn sm ghost" aria-label={`Remove ${n}`} onClick={() => setTeam((t) => t.filter((x) => x !== n))}>×</button></span>)}</span> : null}
              <span className="hint">Everyone added sees this {S.audit.toLowerCase()} under their own {S.audits.toLowerCase()} and in the calendar, and can open and fill it.{remote ? ' Signed in, this is kept in this browser until the Green Award service stores it.' : ''}</span>
            </div>
            <PlaceField id="place" cells value={place} onChange={setPlaceEdit} hint={at === 'office' ? "For an office audit, choose the country, then Other to type the manager's office in." : undefined} />
            </div>
            {remote ? (
              <label className={`af-check${notify ? ' on' : ''}`} style={{ marginBottom: 12 }}>
                <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} />
                <span><b>Email the date to the client</b><br /><span className="small muted">To the main contacts of the {S.unit.toLowerCase()} and its company, asking them to confirm.</span></span>
              </label>
            ) : null}
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}><button className="btn" onClick={() => setStep(2)}>Back</button><button className="btn primary" disabled={!person || !placeOk || past || !!res.startsLater} onClick={create}>{remote && notify ? 'Plan and email client' : `Plan ${S.audit.toLowerCase()}`}</button></div>
          </div>
          <div className="card" style={{ padding: 18, display: 'grid', gap: 10, alignContent: 'start' }}>
            <h2>Summary</h2>
            <div className="kv"><span className="muted">{S.unit}</span><b>{vessel.name}</b></div>
            <div className="kv"><span className="muted">{S.unit} type</span><span>{typeName(S, vessel.type)}</span></div>
            <div className="kv"><span className="muted">{S.audit} type</span><span>{atName(S, at)}</span></div>
            <div className="kv"><span className="muted">Checklist</span><span>{res.cl.name} <span className="mono muted">v{res.cl.version}</span></span></div>
            <div className="kv"><span className="muted">Requirements</span><span className="num">{res.n}</span></div>
            <div className="kv"><span className="muted">Date</span><span>{date ? fmtDate(date) : '–'}</span></div>
            <div className="kv"><span className="muted">Place</span><span>{placeText || '–'}</span></div>
            <div className="kv"><span className="muted">{who}</span><span>{person || '–'}</span></div>
            {crew.length ? <div className="kv"><span className="muted">Also attends</span><span>{crew.join(', ')}</span></div> : null}
            {at !== 'office' && vessel.ref ? <div className="kv"><span className="muted">Position</span><a href={positionUrl(vessel.ref, vessel.name)} target="_blank" rel="noopener noreferrer">Where is {vessel.name} now?</a></div> : null}
            {res.next ? <p className="hint">From {fmtDate(res.next.from)}, v{sd.checklists.find((c) => c.id === res.next!.checklistId)?.version} replaces it. The {S.audit.toLowerCase()} date decides which version is used.</p> : null}
            <p className="hint">If the checklist gets a new version later, this {S.audit.toLowerCase()} stays on v{res.cl.version}.</p>
            {(() => {
              /* Inland: the vessel's last engine table, so the inspector sees what was recorded before. */
              if (scheme !== 'inland' || !res.cl.engine) return null;
              const prev = sd.audits.filter((a) => a.vesselId === vessel.id && a.engines.length).sort((x, y) => y.date.localeCompare(x.date))[0];
              if (!prev) return <p className="hint">No earlier engine table on record for {vessel.name}.</p>;
              const sc = engineScore(prev.engines);
              return (
                <div style={{ display: 'grid', gap: 6, borderTop: '1px solid var(--line)', paddingTop: 10 }}>
                  <b>Previous engine table</b>
                  <span className="small muted">{prev.ref} · {fmtDate(prev.date)} · {sc.score} / {sc.max} points</span>
                  <div style={{ overflowX: 'auto' }}><table>
                    <thead><tr><th>Engine</th><th>Application</th><th>Fuel</th><th>NOx</th><th>PM</th><th>kW</th><th>h/year</th></tr></thead>
                    <tbody>{prev.engines.map((e, i) => <tr key={i}><td>{e.name}</td><td>{e.app}</td><td>{e.fuel}</td><td>{e.nox}</td><td>{e.pm}</td><td className="num">{e.kw}</td><td className="num">{e.hours}</td></tr>)}</tbody>
                  </table></div>
                  <span className="hint">On the inspection sheet you can copy it as a starting point.</span>
                </div>
              );
            })()}
          </div>
        </div>
        <SharedCalendar scheme={scheme} date={date || undefined} today={today} />
      </>) : null}
    </>
  );
}
