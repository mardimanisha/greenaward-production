'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import { inEnglish } from '@gaf/translations/console';
import { severityLabel, levelText, type SchemeKey } from '@gaf/checklist-schema';
import { scoreAudit } from '@gaf/scoring-engine';
import { Icon } from '@/components/Icon';
import { PageHead } from '@/components/PageHead';
import { InfoTip } from '@/components/InfoTip';
import { can, canFill, seesAudit } from '@/lib/access';
import { useAuditDocuments } from '@/lib/audit-documents';
import { allFindings } from '@/lib/findings';
import { fmtDate, TODAY } from '@/lib/format';
import { certFor } from '@/lib/operations';
import { useOps } from '@/lib/ops-store';
import { useWorkspace } from '@/lib/platform';
import { routes } from '@/lib/routes';
import { atName, personFor, typeName } from '@/lib/schemes';
import { docTemplate } from '@/lib/documents';
import { placeOf } from '../audits/ChecklistPrint';
import { LockIcon } from './LockIcon';
import { ReportMail, SENDER } from './ReportMail';
import { briefName, DOC_STATE_KEY, docCanFinish, docDone, docName, docReady, type DocKind } from './reportKinds';

const AGENDA: Record<'ship' | 'office' | 'inland', [string, string][]> = {
  ship: [['08:00', 'Opening meeting with the master and chief engineer'], ['08:30', 'Bridge: navigation equipment, passage planning, records'], ['10:00', 'Engine room: machinery, fuel and emissions records'], ['11:30', 'Deck, cargo and mooring areas; safety equipment'], ['13:00', 'Documents: certificates, management system records, crew interviews'], ['15:00', 'Surveyor prepares the survey note'], ['15:30', 'Closing meeting: findings and the survey note handed to the master']],
  office: [['09:00', 'Opening meeting with the DPA and management'], ['09:30', 'Management system and procedures'], ['11:00', 'Crewing, training and fleet performance records'], ['13:00', 'Environmental and safety programmes; sample of ship records'], ['15:00', 'Auditor prepares the office audit note'], ['15:30', 'Closing meeting: findings and the audit note handed over']],
  inland: [['08:30', 'Opening with the skipper or terminal manager'], ['09:00', 'Engine room: engine data for List A (power, fuel, after-treatment, hours)'], ['10:30', 'On board or on site: measures for List B'], ['12:00', 'CO₂ data for the CO₂ registration'], ['13:00', 'Inspector prepares the inspection note'], ['13:30', 'Closing: findings and the note handed over']],
};

/** Where the report is: draft, approval by certification, sent to the client, and who acts next (UX spec G2). */
function ReportSteps({ step, next }: { step: number; next: string }) {
  const steps = ['Draft written', 'Approval by certification', 'Sent to client'];
  return (
    <div className={`ux-rsteps no-print${step >= 3 ? ' done' : ''}`} role="status">
      <ol aria-label="Report status">
        {steps.map((l, i) => (
          <li key={l} className={i < step ? 'done' : i === step ? 'on' : ''} aria-current={i === step ? 'step' : undefined}>
            <span className="ux-rs-dot" aria-hidden>{i < step ? '✓' : ''}</span>{l}
          </li>
        ))}
      </ol>
      <span className="ux-rs-next">{next}</span>
    </div>
  );
}

export function ReportDocPage({ scheme }: { scheme: SchemeKey }) {
  const qs = useSearchParams();
  return <ReportDoc scheme={scheme} id={qs.get('id') ?? ''} kind={(qs.get('kind') ?? 'agenda') as DocKind} />;
}

/** One document of an audit. `viewer`: only the document itself, for the viewer of a ship's documents. */
export function ReportDoc({ scheme, id, kind, viewer }: { scheme: SchemeKey; id: string; kind: DocKind; viewer?: boolean }) {
  const { S, sd, ix, user, toast } = useWorkspace(scheme);
  const { ops } = useOps();
  const { stateOf, change } = useAuditDocuments(scheme);
  const audit = sd.audits.find((a) => a.id === id);
  const vessel = audit ? S.vessels.find((v) => v.id === audit.vesselId) : undefined;
  /* A master's signature is not needed on the report (to be confirmed with BGA): it can be added for printing. */
  const [sign, setSign] = useState(false);
  const findings = useMemo(() => (audit ? allFindings(S, sd, ix).filter((f) => f.audit.id === audit.id) : []), [S, sd, ix, audit]);

  if (!audit || !vessel) return <div className="card empty">This {S.audit.toLowerCase()} does not exist. <Link href={routes.reports(scheme)}>Back to reports</Link></div>;
  if (!seesAudit(user, audit)) return <div className="card empty">This {S.audit.toLowerCase()} is not assigned to you.</div>;
  const ready = docReady(audit, kind);
  if (!ready.ok) return <div className="card empty">{docName(S, audit, kind)} can be prepared {ready.why?.toLowerCase()}. <Link href={routes.reports(scheme)}>Back to reports</Link></div>;

  const cl = sd.checklists.find((c) => c.id === audit.checklistId);
  const r = cl ? scoreAudit(scheme, ix, cl, audit, vessel) : null;
  const cert = certFor(S, vessel.id, ops);
  /* Only Inland certificates have a level. */
  const certLevel = cert && scheme === 'inland' && levelText(cert.level, cert.platinum) ? ` (${levelText(cert.level, cert.platinum)})` : '';
  const office = audit.auditType === 'office';
  const done = stateOf(audit)[DOC_STATE_KEY[kind]];
  const mayFinish = kind === 'letter' ? can(user, 'certificates.issue') : canFill(user, audit) || can(user, 'audits.fillAny');
  const doneText = docDone(S, audit, kind);
  const canFinish = docCanFinish(audit, kind);
  const finish = () => {
    change(audit, { done: kind }).then(() => toast(`${docName(S, audit, kind)} marked as ${doneText.toLowerCase()}.`))
      .catch((e: unknown) => toast(e instanceof Error ? e.message : 'This was not saved. Try again.', 'error'));
  };
  const title = docName(S, audit, kind);
  const template = docTemplate(scheme, audit, kind);
  /* As on the audit sheet: until it is submitted, only reviewers see the score, so it cannot bias the auditor. */
  const showScore = audit.status !== 'In progress' || can(user, 'audits.review');

  return (
    <>
      {viewer ? null : <>
      <PageHead back={{ href: routes.reports(scheme), label: `${S.audit.toLowerCase()} reports` }} icon="file" title={title}
        sub={template ? <>Made from Green Award&apos;s template <b>{template.name}</b>{template.version ? ` · ${template.version}` : ''}.{template.file ? '' : ' The template file is not uploaded yet.'}</> : undefined}
        status={<>{audit.ref} · {vessel.name} · {fmtDate(audit.date)} · <Link href={routes.brief(scheme, audit.id)}>{briefName(S, audit)}</Link></>}>
        <button className="btn" onClick={() => window.print()}>Print or save as PDF</button>
        {done ? <span className="pill status good">{doneText} · {fmtDate(done)}</span>
          : mayFinish ? (canFinish ? <><button className="btn primary" onClick={finish}>Mark as {doneText.toLowerCase()}</button><InfoTip label="About this step" align="end"><b>Marking it does not send the document.</b> Save it as a PDF and send it yourself, then mark it here.</InfoTip></> : (
            <span className="ux-locked-act">
              <button className="btn ux-locked" disabled aria-describedby="doc-lock-why"><LockIcon />Mark as {doneText.toLowerCase()}</button>
              <span id="doc-lock-why" className="small muted">Available after the {S.audit.toLowerCase()} is approved</span>
            </span>
          )) : null}
      </PageHead>
      {template?.file ? <p className="small no-print docref-line"><Icon n="file" s={14} /><a href={template.file} download>Download the template</a></p> : null}
      <ReportMail scheme={scheme} audit={audit} vessel={vessel} kind={kind} title={title} />
      {kind === 'note' || kind === 'report' ? (
        <label className="small no-print" style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 10 }}>
          <input type="checkbox" checked={sign} onChange={(e) => setSign(e.target.checked)} />
          Add signature lines ({office ? 'company representative' : scheme === 'inland' ? 'skipper' : 'master'} and {personFor(S, audit.auditType).toLowerCase()}) when printing
          <InfoTip label="About signature lines">Not needed by default.</InfoTip>
        </label>
      ) : null}
      {kind === 'report' ? <ReportSteps step={done ? 3 : audit.status === 'Approved' ? 2 : audit.status === 'Submitted' ? 1 : 0}
        next={done ? `Sent to the client on ${fmtDate(done)}` : audit.status === 'Approved' ? `Next: ${SENDER.report.split(',')[0].toLowerCase()} sends it to the client` : audit.status === 'Submitted' ? `Next: the certification team approves the ${S.audit.toLowerCase()}` : `Next: ${audit.person} submits the ${S.audit.toLowerCase()}`} /> : null}
      </>}
      {viewer && kind === 'report' && audit.status !== 'Approved' ? <div className="status-banner warn" role="status"><span className="sb-ico"><i>!</i></span><span className="sb-msg"><b>Draft.</b> The report goes to the client after the certification team approves the {S.audit.toLowerCase()}.</span></div> : null}

      {inEnglish(() => <article className="doc">
        <header className="doc-h">
          <div><div className="doc-org">Green Award Foundation</div><div className="small muted">{S.team}</div></div>
          <div style={{ textAlign: 'right' }}><div className="doc-t">{title}</div><div className="small muted mono">{audit.ref}</div></div>
        </header>
        <table className="doc-kv"><tbody>
          <tr><th>{office ? 'Company' : S.unit}</th><td>{office ? vessel.company : `${vessel.name} (${typeName(S, vessel.type)}, ${S.idLabel} ${vessel.ref}, flag ${vessel.flag})`}</td></tr>
          {!office ? <tr><th>Owner / manager</th><td>{vessel.company}</td></tr> : null}
          <tr><th>{S.audit} type</th><td>{atName(S, audit.auditType)}</td></tr>
          <tr><th>Date and place</th><td>{fmtDate(audit.date)} · {placeOf(audit) || (office ? "Ship manager's office" : '–')}</td></tr>
          <tr><th>{personFor(S, audit.auditType)}</th><td>{audit.person}</td></tr>
          {cl ? <tr><th>Checklist</th><td>{cl.name} v{cl.version}</td></tr> : null}
        </tbody></table>

        {kind === 'agenda' ? (
          <>
            <h3>Programme</h3>
            <table className="doc-tbl"><tbody>{AGENDA[scheme === 'inland' ? 'inland' : office ? 'office' : 'ship'].map(([t, w]) => <tr key={t}><td className="mono" style={{ width: 70 }}>{t}</td><td>{w}</td></tr>)}</tbody></table>
            <p>Please make sure the {office ? 'DPA and the people responsible for each area are' : scheme === 'inland' ? 'skipper is' : 'master and chief engineer are'} available, and that the records listed in the checklist can be shown on the day.</p>
          </>
        ) : null}

        {kind === 'note' || kind === 'report' ? (
          <>
            {kind === 'report' && r ? (
              <>
                <h3>Result</h3>
                <table className="doc-tbl"><tbody>
                  <tr><td>Outcome</td><td>{showScore ? <b>{r.result}</b> : `Shown once the ${S.audit.toLowerCase()} is submitted`}</td></tr>
                  {!showScore ? null : scheme === 'sea' ? <tr><td>Ranking points</td><td>{r.score} of {r.max}</td></tr> : <tr><td>List A · List B</td><td>{r.engine?.score ?? 0} · {r.score}</td></tr>}
                  <tr><td>Requirements answered</td><td>{r.answered} of {r.total}</td></tr>
                  {showScore && r.below.length ? <tr><td>Elements below minimum</td><td>{r.below.map((b) => b.code).join(', ')}</td></tr> : null}
                </tbody></table>
              </>
            ) : null}
            <h3>Findings ({findings.length})</h3>
            {findings.length ? (
              <table className="doc-tbl">
                <thead><tr><th>No.</th><th>Requirement</th><th>Finding</th><th>Severity</th></tr></thead>
                <tbody>{findings.map((f, i) => <tr key={i}><td>{i + 1}</td><td className="mono">{f.code}</td><td>{f.title}</td><td>{severityLabel(f.severity)}</td></tr>)}</tbody>
              </table>
            ) : <p>No findings were raised.</p>}
            {kind === 'note'
              ? <p>This note lists the findings raised during the {S.audit.toLowerCase()}. Corrective actions for Major findings are due within 3 months. The final result follows in the report after review by the certification team.</p>
              : <p>Corrective actions for the findings above are to be sent to Green Award within 3 months of this report. {cert ? `Current certificate ${cert.no}${certLevel}.` : ''}</p>}
          </>
        ) : null}

        {kind === 'letter' ? (
          <>
            <p>Dear {vessel.company},</p>
            <p>We are pleased to inform you that {office ? 'your office' : `${vessel.name}`} has been certified under the Green Award {scheme === 'sea' ? 'seagoing' : 'inland'} scheme following the {atName(S, audit.auditType).toLowerCase()} of {fmtDate(audit.date)}.</p>
            {cert ? <p>Certificate {cert.no}{certLevel} is valid until {fmtDate(cert.extendedTo ?? cert.expires)}.{cert.intermediate ? ' The ship is eligible for one intermediate survey instead of two annual surveys; the survey window will be sent in advance.' : ''}</p> : <p>The certificate is enclosed.</p>}
            <p>Kind regards,<br />{S.team}</p>
          </>
        ) : null}

        {sign && (kind === 'note' || kind === 'report') ? (
          <div className="doc-sign"><div className="small">{office ? 'Company representative' : scheme === 'inland' ? 'Skipper' : 'Master'}: name, date and signature</div><div className="small">{personFor(S, audit.auditType)}: {audit.person}, date and signature</div></div>
        ) : null}
        <footer className="doc-f small muted">Generated {fmtDate(TODAY)} · Green Award Foundation · Rotterdam</footer>
      </article>)}
    </>
  );
}
