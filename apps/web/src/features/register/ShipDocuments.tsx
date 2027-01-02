'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { apiDownload } from '@gaf/auth';
import { ghgPercent, ghgShare, ghgStep, type SchemeKey, type Vessel } from '@gaf/checklist-schema';
import { scoreAudit } from '@gaf/scoring-engine';
import { useSort } from '@/components/useSort';
import { InfoTip } from '@/components/InfoTip';
import { Drawer } from '@/components/Drawer';
import { can, canOpen, seesAudit } from '@/lib/access';
import { useAuditDocuments } from '@/lib/audit-documents';
import { fmtDate, statusLabel, statusTone } from '@/lib/format';
import { certificates, certStatus, certStatusLabel, certTone, dueList, invoices, money } from '@/lib/operations';
import { useOps } from '@/lib/ops-store';
import { ghgBefore, ghgLabels, useGhg } from '@/lib/ghg';
import { GhgChip } from '@/features/operations/GhgChip';
import { GhgDrawer } from '@/features/operations/GhgDrawer';
import { GhgStepPill } from '@/features/operations/GhgFollowUp';
import { useWorkspace } from '@/lib/platform';
import { routes } from '@/lib/routes';
import { atName, typeName } from '@/lib/schemes';
import { formAnswers } from '@/lib/ship-form';
import { countryName } from '@/lib/countries';
import { SHIP_GROUPS, shipFieldText } from '@/lib/ship-details';
import type { RegisterVessel } from '@/lib/api-data';
import { billTo } from '@/features/operations/InvoiceDoc';
import { useInvoiceSheets } from '@/features/operations/useInvoiceSheets';
import { DocumentViewer, type OpenDocument } from './DocumentViewer';
import { DOC_KINDS, DOC_STATE_KEY, docDone, docName, docReady } from '@/features/operations/reportKinds';

/** A sent / not sent line: the date it went to the client, or why it has not gone yet. */
const Sent = ({ on, label = 'Sent', not = 'Not sent yet' }: { on?: string | null; label?: string; not?: string }) =>
  on ? <span className="pill status good" title={`${label} on ${fmtDate(on)}`}>{label} {fmtDate(on)}</span> : <span className="pill status neutral">{not}</span>;

/**
 * Everything issued for one ship, in one place: its applications, the checklists of its audits with their documents
 * (agenda, note, report, certification letter), its certificates and its invoices, each with whether and when it was
 * sent to the client. Opened by clicking the ship's name on the Ships page. Each section shows only what the
 * person's roles include.
 */
export function ShipDocuments({ scheme, vessel, onClose }: { scheme: SchemeKey; vessel: Vessel; onClose: () => void }) {
  const { S, sd, ix, user, remote, toast } = useWorkspace(scheme);
  const { ops } = useOps();
  /* A document opens here, on top of the ship's data, instead of leading to the page it is kept on. */
  const [doc, setDoc] = useState<OpenDocument | null>(null);
  const { stateOf } = useAuditDocuments(scheme);
  const { partyOf } = useInvoiceSheets(scheme);
  const audits = sd.audits.filter((a) => a.vesselId === vessel.id && seesAudit(user, a)).sort((a, b) => b.date.localeCompare(a.date));
  const certs = useMemo(() => (can(user, 'certificates.view') ? certificates(S, ops, sd).filter((c) => c.vesselId === vessel.id) : []), [S, ops, sd, user, vessel.id]);
  const invs = useMemo(() => (can(user, 'invoices.view') ? invoices(S, sd, ops).filter((i) => i.vesselId === vessel.id) : []), [S, sd, ops, user, vessel.id]);
  const apps = can(user, 'applications.view') ? sd.applications.filter((a) => a.ship?.number === vessel.ref) : [];
  const sentOf = (c: (typeof certs)[number]) => (remote ? c.sentOn : ops.certDispatch[c.id]?.version === c.version ? ops.certDispatch[c.id]?.sent : undefined);
  const pdf = (c: (typeof certs)[number]) => apiDownload(`/certificates/${c.id}/pdf`, `${c.no}-v${c.version}.pdf`).catch((e: Error) => toast(e.message, 'error'));
  /* Where the ship is in its certification cycle: the code of the next survey (I, A1, A2, IM, R or RI) and when it is due. */
  const cycle = useMemo(() => dueList(S, sd, ops, 100000).find((r) => r.vessel.id === vessel.id), [S, sd, ops, vessel.id]);
  const current = certs.find((c) => !c.revoked && !c.interim) ?? certs.find((c) => !c.revoked);
  const lastInvoice = invs.filter((i) => i.status !== 'To raise').sort((a, b) => b.date.localeCompare(a.date))[0];
  /* Moved here from the Ships list (UX spec H4): how many audits the ship has had, and the result of the last one. */
  const allAudits = sd.audits.filter((a) => a.vesselId === vessel.id);
  const lastAudit = allAudits.find((a) => a.status === 'Approved' || a.status === 'Submitted');
  const lastList = lastAudit ? sd.checklists.find((c) => c.id === lastAudit.checklistId) : undefined;
  const lastResult = lastAudit && lastList ? scoreAudit(scheme, ix, lastList, lastAudit, vessel) : null;
  const docCount = audits.reduce((n, a) => n + DOC_KINDS.filter((k) => stateOf(a)[DOC_STATE_KEY[k]]).length, 0);

  /* Seagoing: the label it has now, and for the staff who follow it up the record of each year. */
  const ghgNow = ghgLabels(certs).get(vessel.id);
  const ghg = useGhg();
  const ghgYears = ghg.sees ? ghg.records.filter((r) => r.vesselId === vessel.id).sort((a, b) => b.year - a.year) : [];
  const [ghgOpen, setGhgOpen] = useState<number | true | null>(null);

  const appSort = useSort<(typeof apps)[number]>();
  const auditSort = useSort<(typeof audits)[number]>();
  const certSort = useSort<(typeof certs)[number]>();
  const invSort = useSort<(typeof invs)[number]>();
  return (
    <Drawer label={`Documents of ${vessel.name}`} style={{ width: 'min(860px, 100vw)', maxWidth: '100vw' }} onClose={onClose}>
      <div className="drawer-head stay"><h2 className="ph-title">{vessel.name} <InfoTip label="About the documents">Documents are emailed to the client from the Green Award address. The dates show when each was sent.</InfoTip></h2><button type="button" className="btn sm" aria-label={`Close ${vessel.name}`} onClick={onClose}>Close</button></div>
      <p className="small muted">{S.idLabel} {vessel.ref} · {vessel.company} · {audits.length} {(audits.length === 1 ? S.audit : S.audits).toLowerCase()}, {docCount} document{docCount === 1 ? '' : 's'} done{certs.length ? `, ${certs.length} certificate${certs.length === 1 ? '' : 's'}` : ''}{invs.length ? `, ${invs.length} invoice${invs.length === 1 ? '' : 's'}` : ''}</p>
      {(() => {
        const rv = vessel as RegisterVessel;
        const more = ops.shipDetails?.[vessel.id] ?? {};
        const own = ops.shipBilling[vessel.id];
        const party = partyOf({ company: vessel.company, companyId: rv.companyId, vesselId: vessel.id });
        const bill = billTo(party, vessel.company);
        const from = (mine?: string) => (mine ? `from this ${S.unit.toLowerCase()}` : 'from the company');
        const groups: { title: string; rows: [string, string][] }[] = [
          { title: 'Register', rows: [
            ['Name', vessel.name], [vessel.type === 'terminal' ? 'Site ID' : S.idLabel, vessel.ref], ['Type', typeName(S, vessel.type)], ['Company', vessel.company], ['Owner', rv.owner || '–'],
            [scheme === 'sea' ? 'Flag' : 'Country', countryName(vessel.flag) || '–'], ['Year built', rv.built ? String(rv.built) : '–'], ...(scheme === 'inland' ? [['Home port', rv.homePort || '–'] as [string, string]] : []),
          ] },
          { title: 'Billing details', rows: [
            ['Invoice to', `${bill.name}\n(${from(own?.name)})`],
            ['Invoice address', bill.address.length ? `${bill.address.join('\n')}\n(${own?.address ? from(own.address) : party.company?.invoiceAddress ? "from the company's invoice address" : "the company's address"})` : '–'],
            ['VAT number', bill.vat ? `${bill.vat}\n(${from(own?.vat)})` : '–'], ['Invoice email', bill.emails.join('\n') || '–'],
          ] },
          ...SHIP_GROUPS[scheme].filter((g) => !g.title.startsWith('Other') || g.fields.some((f) => more[f.key])).map((g) => ({ title: g.title, rows: g.fields.map((f) => [f.label, shipFieldText(f, more[f.key])] as [string, string]) })),
          ...formAnswers(scheme, more, fmtDate),
        ];
        return (
          <section className="card" aria-label={`${S.unit} data`} style={{ padding: 12, margin: '8px 0 12px' }}>
            <h3 style={{ marginTop: 0 }}>{S.unit} data</h3>
            {groups.map((g) => (
              <div key={g.title} style={{ marginBottom: 12 }}>
                <h4 className="small" style={{ margin: '0 0 6px' }}>{g.title}</h4>
                <dl className="ship-facts" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '8px 16px', margin: 0 }}>
                  {g.rows.map(([k, v]) => <div key={k}><dt className="small muted">{k}</dt><dd style={{ margin: 0, overflowWrap: 'anywhere', whiteSpace: 'pre-line' }}>{v}</dd></div>)}
                </dl>
              </div>
            ))}
            <p className="small muted" style={{ margin: 0 }}>{more.updatedOn ? `Last changed by ${more.updatedBy}, ${fmtDate(more.updatedOn)}.` : `Fill in the empty fields with Edit on the ${S.units} page.`}</p>
          </section>
        );
      })()}
      <section className="card" aria-label="Numbers" style={{ padding: 12, margin: '8px 0 12px' }}>
        <h3 style={{ marginTop: 0 }} className="ph-title">Numbers <InfoTip label="About the numbers">Certificate and invoice numbers are given by the system in order (one series per year). The cycle code is the next {scheme === 'sea' ? 'survey' : 'inspection'}: {scheme === 'sea' ? 'I initial, A1 and A2 annual, IM intermediate, R renewal' : 'I initial inspection, RI re-inspection'}. Search for any of these numbers in the search bar at the top.</InfoTip></h3>
        <dl className="ship-facts" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '8px 16px', margin: 0 }}>
          <div><dt className="small muted">{S.idLabel}</dt><dd className="mono" style={{ margin: 0 }}>{vessel.ref}</dd></div>
          {can(user, 'certificates.view') ? <div><dt className="small muted">Green Award certificate number</dt><dd className="mono" style={{ margin: 0 }}>{current ? `${current.no} (version ${current.version})` : 'None yet'}</dd></div> : null}
          <div><dt className="small muted">Number of {S.audits.toLowerCase()}</dt><dd className="num" style={{ margin: 0 }}>{allAudits.length}</dd></div>
          <div><dt className="small muted">Last {S.audit.toLowerCase()} result</dt><dd style={{ margin: 0 }}>{lastResult ? <span className={`pill ${lastResult.tone}`}>{lastResult.result}</span> : <span className="muted">–</span>}</dd></div>
          <div><dt className="small muted">Cycle indication code</dt><dd style={{ margin: 0 }}>{cycle ? <><b className="mono">{cycle.code}</b> · {cycle.kind}<div className="small muted">due {fmtDate(cycle.due)}{cycle.planned ? ' · planned' : cycle.overdue ? ' · overdue' : ''}</div></> : <span className="muted">Nothing due</span>}</dd></div>
          {ops.reportMail?.[vessel.id] ? <div><dt className="small muted">Reports go to (own addresses)</dt><dd className="small" style={{ margin: 0 }}>{ops.reportMail[vessel.id].emails.join(', ')}{ops.reportMail[vessel.id].note ? <div className="muted">{ops.reportMail[vessel.id].note}</div> : null}</dd></div> : null}
          {can(user, 'invoices.view') ? <div><dt className="small muted">Latest invoice number</dt><dd className="mono" style={{ margin: 0 }}>{lastInvoice ? lastInvoice.no : 'None yet'}{invs.length > 1 ? <div className="small muted">{invs.length} invoices in all</div> : null}</dd></div> : null}
        </dl>
      </section>
      <div className="chips" style={{ margin: '8px 0 16px' }}>
        {canOpen(user, 'vessel') ? <Link className="btn sm" href={routes.vesselReport(scheme, vessel.id, 'history')}>Benchmark and history</Link> : null}
        {canOpen(user, 'vessel') && can(user, 'certificates.view') ? <Link className="btn sm" href={routes.vesselReport(scheme, vessel.id, 'certification')}>Certification record</Link> : null}
      </div>

      {apps.length ? (
        <section style={{ marginBottom: 18 }}>
          <h3>Applications</h3>
          <div className="tablewrap"><table>
            <thead><tr>{appSort.th('Application', (a) => a.ref)}{appSort.th('Received', (a) => a.received)}{appSort.th('Status', (a) => a.status)}<th><span className="sr-only">Open</span></th></tr></thead>
            <tbody>{appSort.rows(apps).map((a) => (
              <tr key={a.id}><td><button type="button" className="link-btn" onClick={() => setDoc({ type: 'application', app: a })}>{a.ref}</button><div className="small muted">{a.shipWaste ? 'Ship Waste module' : 'Certification'}</div></td><td className="num small">{fmtDate(a.received)}</td><td><span className="pill neutral">{a.status}</span></td>
                <td><button type="button" className="btn sm ghost" onClick={() => setDoc({ type: 'application', app: a })}>Open</button></td></tr>
            ))}</tbody>
          </table></div>
        </section>
      ) : null}

      <section style={{ marginBottom: 18 }}>
        <h3>{S.audits}: checklists and documents</h3>
        <div className="tablewrap"><table>
          <thead><tr>{auditSort.th(S.audit, (a) => a.date)}{auditSort.th('Checklist', (a) => sd.checklists.find((c) => c.id === a.checklistId)?.name)}{auditSort.th('Status', (a) => statusLabel(a.status))}<th>Documents</th></tr></thead>
          <tbody>
            {auditSort.rows(audits).map((a) => {
              const cl = sd.checklists.find((c) => c.id === a.checklistId);
              const st = stateOf(a);
              return (
                <tr key={a.id}>
                  <td><Link href={routes.auditSheet(scheme, a.id)}>{a.ref}</Link><div className="small muted">{atName(S, a.auditType)} · {fmtDate(a.date)}{a.person ? ` · ${a.person}` : ''}</div></td>
                  <td className="small">{cl ? <>{canOpen(user, 'audits') && seesAudit(user, a) ? <button type="button" className="link-btn" title="Open the checklist" onClick={() => setDoc({ type: 'checklist', auditId: a.id })}>{cl.name}</button> : cl.name}<div className="muted">version {cl.version}</div></> : '–'}</td>
                  <td><span className={`pill status ${statusTone(a.status)}`}>{statusLabel(a.status)}</span></td>
                  <td className="small" style={{ display: 'grid', gap: 4 }}>
                    {DOC_KINDS.map((k) => {
                      const ready = docReady(a, k);
                      const done = st[DOC_STATE_KEY[k]] as string | undefined;
                      return (
                        <div key={k} style={{ display: 'flex', gap: 6, alignItems: 'center', justifyContent: 'space-between' }}>
                          {ready.ok && canOpen(user, 'reports') ? <button type="button" className="link-btn" onClick={() => setDoc({ type: 'report', auditId: a.id, kind: k })}>{docName(S, a, k)}</button> : <span className="muted">{docName(S, a, k)}</span>}
                          {done ? <Sent on={done} label={k === 'note' ? 'Handed over' : 'Sent'} /> : <span className="pill status neutral" title={docDone(S, a, k)}>{ready.ok ? 'Not sent yet' : ready.why}</span>}
                        </div>
                      );
                    })}
                  </td>
                </tr>
              );
            })}
            {!audits.length ? <tr><td colSpan={4} className="empty">No {S.audits.toLowerCase()} yet.</td></tr> : null}
          </tbody>
        </table></div>
      </section>

      {can(user, 'certificates.view') ? (
        <section style={{ marginBottom: 18 }}>
          <h3>Certificates</h3>
          <div className="tablewrap"><table>
            <thead><tr>{certSort.th('Certificate', (c) => c.no)}{certSort.th('Valid', (c) => c.extendedTo ?? c.expires)}{certSort.th('Status', (c) => certStatusLabel(certStatus(c)))}{certSort.th('Sent to the client', (c) => sentOf(c))}<th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {certSort.rows(certs).map((c) => (
                <tr key={c.id}>
                  <td><button type="button" className="link-btn" onClick={() => setDoc({ type: 'certificate', cert: c })}>{c.no}</button><div className="small muted">version {c.version}{c.level && scheme === 'inland' ? ` · ${c.level}` : ''}{c.interim ? ' · interim' : ''}</div></td>
                  <td className="num small">{fmtDate(c.issued)} – {fmtDate(c.extendedTo ?? c.expires)}</td>
                  <td><span className={`pill status ${certTone(certStatus(c))}`}>{certStatusLabel(certStatus(c))}</span></td>
                  <td><Sent on={sentOf(c)} />{!sentOf(c) && (remote ? c.reviewedOn : ops.certDispatch[c.id]?.version === c.version) ? <div className="small muted">reviewed, ready to send</div> : null}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>{remote ? <button className="btn sm" onClick={() => pdf(c)}>PDF</button> : null} <button type="button" className="btn sm ghost" onClick={() => setDoc({ type: 'certificate', cert: c })}>Open</button></td>
                </tr>
              ))}
              {!certs.length ? <tr><td colSpan={5} className="empty">No certificates yet.</td></tr> : null}
            </tbody>
          </table></div>
        </section>
      ) : null}

      {scheme === 'sea' && can(user, 'certificates.view') ? (
        <section style={{ marginBottom: 18 }}>
          <h3>GHG label</h3>
          <p className="small">{ghgNow ? <>Current label: <GhgChip label={ghgNow} /></> : 'No GHG label.'}</p>
          {ghgYears.length ? <div className="tablewrap"><table>
            <thead><tr><th>Year</th><th>Low-carbon share</th><th>Label</th><th>Consent</th><th>Follow-up</th><th><span className="sr-only">Open</span></th></tr></thead>
            <tbody>{ghgYears.map((r) => { const before = ghgBefore(ghg.records, vessel.id, r.year); return (
              <tr key={r.year}><td className="num">{r.year}</td><td className="num">{ghgPercent(ghgShare(r).level)}</td><td>{r.label ? <GhgChip label={r.label} /> : <span className="muted">–</span>}</td><td className="small">{r.consent ?? '–'}</td>
                <td><GhgStepPill row={{ step: ghgStep(r, before), record: r, before }} /></td><td><button type="button" className="btn sm ghost" aria-label={`Open the GHG label of ${r.year}`} onClick={() => setGhgOpen(r.year)}>Open</button></td></tr>
            ); })}</tbody>
          </table></div> : null}
          {ghg.sees && certs.length ? <div className="chips" style={{ marginTop: 8 }}><button type="button" className="btn sm" onClick={() => setGhgOpen(true)}>Open this year&apos;s record</button></div> : null}
        </section>
      ) : null}

      {can(user, 'invoices.view') ? (
        <section style={{ marginBottom: 18 }}>
          <h3>Invoices</h3>
          <div className="tablewrap"><table>
            <thead><tr>{invSort.th('Invoice', (i) => (i.status === 'To raise' ? null : i.no))}{invSort.th('Date', (i) => i.date)}{invSort.th('Amount', (i) => i.net + i.vat)}{invSort.th('Status', (i) => i.status)}<th><span className="sr-only">Open</span></th></tr></thead>
            <tbody>
              {invSort.rows(invs).map((i) => (
                <tr key={i.id}>
                  <td>{i.status === 'To raise' ? <span className="muted">Not raised yet</span> : i.no}<div className="small muted">{i.what}</div></td>
                  <td className="num small">{fmtDate(i.date)}</td>
                  <td className="num">{money(i.net + i.vat)}</td>
                  <td><span className={`pill status ${i.status === 'Paid' ? 'good' : i.status === 'To raise' ? 'warn' : 'neutral'}`}>{i.status}</span>{i.remindedOn ? <div className="small muted">reminder sent {fmtDate(i.remindedOn)}</div> : null}</td>
                  <td><button type="button" className="btn sm ghost" onClick={() => setDoc({ type: 'invoice', invoice: i })}>Open</button></td>
                </tr>
              ))}
              {!invs.length ? <tr><td colSpan={5} className="empty">No invoices yet.</td></tr> : null}
            </tbody>
          </table></div>
        </section>
      ) : null}

      <div className="chips"><button className="btn cancel" onClick={onClose}>Cancel</button></div>
      {doc ? <DocumentViewer scheme={scheme} doc={doc} onClose={() => setDoc(null)} /> : null}
      {ghgOpen !== null ? <GhgDrawer vesselId={vessel.id} year={ghgOpen === true ? undefined : ghgOpen} onClose={() => setGhgOpen(null)} /> : null}
    </Drawer>
  );
}
