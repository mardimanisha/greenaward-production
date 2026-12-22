'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import type { SchemeKey } from '@gaf/checklist-schema';
import { Modal } from '@/components/Modal';
import { CertificateDoc, useCertPrint } from '@/features/operations/CertificateDoc';
import { certSheetOf } from '@/features/operations/certSheet';
import { InvoicePreview } from '@/features/operations/InvoiceDoc';
import { ReportDoc } from '@/features/operations/ReportDocPage';
import { docName, type DocKind } from '@/features/operations/reportKinds';
import { useInvoiceSheets } from '@/features/operations/useInvoiceSheets';
import { auditPrintJob, PrintDocument, usePrintJob } from '@/features/audits/ChecklistPrint';
import { canOpen } from '@/lib/access';
import { applicationStatusLabel, applicationTitle, type Application } from '@/lib/applications';
import { fmtDate } from '@/lib/format';
import type { Certificate, Invoice } from '@/lib/operations';
import { useWorkspace } from '@/lib/platform';
import { routes } from '@/lib/routes';
import { typeName } from '@/lib/schemes';

export type OpenDocument =
  | { type: 'checklist'; auditId: string } | { type: 'report'; auditId: string; kind: DocKind }
  | { type: 'certificate'; cert: Certificate } | { type: 'invoice'; invoice: Invoice } | { type: 'application'; app: Application };

/** Shows one document of a ship itself, on top of the page it was chosen on, with a button to print it or save it as PDF. */
export function DocumentViewer({ scheme, doc, onClose }: { scheme: SchemeKey; doc: OpenDocument; onClose: () => void }) {
  if (doc.type === 'invoice') return <InvoiceView scheme={scheme} invoice={doc.invoice} onClose={onClose} />;
  if (doc.type === 'certificate') return <CertificateView scheme={scheme} cert={doc.cert} onClose={onClose} />;
  if (doc.type === 'application') return <ApplicationView scheme={scheme} app={doc.app} onClose={onClose} />;
  return doc.type === 'report' ? <ReportView scheme={scheme} id={doc.auditId} kind={doc.kind} onClose={onClose} /> : <ChecklistView scheme={scheme} id={doc.auditId} onClose={onClose} />;
}

function InvoiceView({ scheme, invoice, onClose }: { scheme: SchemeKey; invoice: Invoice; onClose: () => void }) {
  const { partyOf, sheetOf } = useInvoiceSheets(scheme);
  return <InvoicePreview sheet={sheetOf(invoice)} party={partyOf(invoice)} scheme={scheme} onClose={onClose} />;
}

function CertificateView({ scheme, cert, onClose }: { scheme: SchemeKey; cert: Certificate; onClose: () => void }) {
  const { S, sd, companies } = useWorkspace(scheme);
  const print = useCertPrint();
  const sheet = certSheetOf(scheme, S, sd, companies, cert);
  const scale = 0.8;
  return (
    <Modal wide title={`Certificate ${cert.no}`} onClose={onClose}>
      <div className="chips"><button className="btn primary" onClick={() => print.print(sheet)}>Print or save as PDF</button></div>
      <div className="cert-frame" style={{ justifyContent: 'safe center' }}>
        <div style={{ width: 794 * scale, height: 1123 * scale, flex: 'none' }}><div style={{ transform: `scale(${scale})`, transformOrigin: 'top left', width: 794 }}><CertificateDoc sheet={sheet} preview /></div></div>
      </div>
      {print.node()}
    </Modal>
  );
}

function ReportView({ scheme, id, kind, onClose }: { scheme: SchemeKey; id: string; kind: DocKind; onClose: () => void }) {
  const { S, sd } = useWorkspace(scheme);
  const audit = sd.audits.find((a) => a.id === id);
  const [printing, setPrinting] = useState(false);
  useEffect(() => {
    if (!printing) return;
    const done = () => setPrinting(false);
    window.addEventListener('afterprint', done);
    const t = window.setTimeout(() => window.print(), 150);
    return () => { window.removeEventListener('afterprint', done); window.clearTimeout(t); };
  }, [printing]);
  if (!audit) return null;
  return (
    <Modal wide title={`${docName(S, audit, kind)} · ${audit.ref}`} onClose={onClose}>
      <div className="chips"><button className="btn primary" onClick={() => setPrinting(true)}>Print or save as PDF</button><Link className="btn" href={routes.reportDoc(scheme, id, kind)}>Prepare or send it</Link></div>
      <div><ReportDoc viewer scheme={scheme} id={id} kind={kind} /></div>
      {printing ? createPortal(<div id="print-root" className="print-only"><ReportDoc viewer scheme={scheme} id={id} kind={kind} /></div>, document.body) : null}
    </Modal>
  );
}

function ChecklistView({ scheme, id, onClose }: { scheme: SchemeKey; id: string; onClose: () => void }) {
  const { S, sd, ix } = useWorkspace(scheme);
  const pdf = usePrintJob();
  const audit = sd.audits.find((a) => a.id === id);
  const vessel = S.vessels.find((v) => v.id === audit?.vesselId);
  if (!audit || !vessel) return null;
  const job = auditPrintJob(S, ix, sd.checklists.find((c) => c.id === audit.checklistId), audit, vessel, false);
  return (
    <Modal wide title={`Checklist · ${audit.ref}`} onClose={onClose}>
      <div className="chips"><button className="btn primary" onClick={() => pdf.print(job)}>Print or save as PDF</button><Link className="btn" href={routes.auditSheet(scheme, id)}>Fill in or review</Link></div>
      <PrintDocument screen S={S} ix={ix} job={job} />
      {pdf.node(S, ix)}
    </Modal>
  );
}

function ApplicationView({ scheme, app: a, onClose }: { scheme: SchemeKey; app: Application; onClose: () => void }) {
  const { S, user } = useWorkspace(scheme);
  const form = a.form?.length ? a.form : [{ title: 'Application', rows: [
    ...(a.ship ? [[`${S.unit} name`, a.ship.name], [S.idLabel, a.ship.number], ['Type', typeName(S, a.ship.type)], ['Flag', a.ship.flag]] : []),
    ['Company', a.company], ['Contact person', a.contact], ['Email', a.email], ['Sent through', a.source],
  ] as [string, string][] }];
  return (
    <Modal wide title={`Application ${a.ref} · ${applicationTitle(a)}`} onClose={onClose}>
      <div className="chips"><span className="pill neutral">{applicationStatusLabel(a.status)}</span><span className="small muted">received {fmtDate(a.received)}</span>{canOpen(user, 'applications') ? <Link className="btn sm" href={routes.applications(scheme, a.id)}>Review it</Link> : null}</div>
      <article className="doc" style={{ margin: 0, maxWidth: 'none' }}>
        {form.map((s) => (
          <section key={s.title}><h3>{s.title}</h3><table className="doc-kv"><tbody>{s.rows.map(([k, v]) => <tr key={k}><th>{k}</th><td>{v || '–'}</td></tr>)}</tbody></table></section>
        ))}
        {a.files?.length ? <section><h3>Documents sent with it</h3><ul>{a.files.map((f) => <li key={f.id}>{f.name}</li>)}</ul></section> : null}
      </article>
    </Modal>
  );
}
