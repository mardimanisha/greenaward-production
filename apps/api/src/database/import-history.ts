import { randomUUID } from 'node:crypto';
import type { Prisma } from '../generated/prisma/client';

type Tx = Prisma.TransactionClient;
type Add = (what: string, n: number) => void;
type Scheme = 'sea' | 'inland';
type Text = string | null;

/** Surveys, office audits, findings, incidents and applications from the Access databases. A part that is missing is skipped. Dates are yyyy-mm-dd. `company` is the company's id in the register files. */
export interface HistoryFile {
  audits?: {
    id: string; scheme: Scheme; scope: 'ship' | 'office'; kind: Text; kindNote: Text; company: Text; companyName: Text; shipName: Text; shipRef: Text;
    startedOn: Text; finishedOn: Text; auditor: Text; secondAuditor: Text; port: Text; country: Text; decision: Text; points: number | null; completed: boolean;
    reportOn: Text; reportSentOn: Text; verifiedOn: Text; verifiedBy: Text; certificateSentOn: Text; note: Text; source: Record<string, unknown> | null;
  }[];
  findings?: {
    id: string; scheme: Scheme; audit: Text; kind: string; itemNumber: Text; item: Text; text: Text; rootCause: Text; correctiveAction: Text; auditee: Text; timeLimit: Text;
    actionReceivedOn: Text; actionApprovedOn: Text; verifiedOn: Text; closed: boolean; closedOn: Text; remarks: Text; source: Record<string, unknown> | null;
  }[];
  incidents?: {
    id: string; scheme: Scheme; shipName: Text; shipRef: Text; happenedOn: Text; summary: Text; details: Text; severity: Text; rootCause: Text; responsible: Text;
    reportedBy: Text; reportedOn: Text; followUp: Text; closed: boolean; closedOn: Text; closedNote: Text; source: Record<string, unknown> | null;
  }[];
  applications?: {
    id: string; scheme: Scheme; kind: string; gaCode: Text; company: Text; companyName: Text; shipName: Text; shipRef: Text; preliminaryOn: Text; appliedOn: Text;
    documentsReceivedOn: Text; documentsCheckedOn: Text; documentsCheckedBy: Text; documentsChecked: boolean; invoiceOn: Text; invoiceNumber: Text; certifiedOn: Text;
    remark: Text; source: Record<string, unknown> | null;
  }[];
}

const day = (s: Text) => (s ? new Date(`${s}T00:00:00Z`) : null);
const json = (o: Record<string, unknown> | null) => (o ? { source: o as Prisma.InputJsonValue } : {});
/** PostgreSQL takes at most 65,535 values in one statement. */
async function inParts<T>(rows: T[], insert: (part: T[]) => Promise<{ count: number }>): Promise<number> {
  let n = 0;
  for (let i = 0; i < rows.length; i += 1000) n += (await insert(rows.slice(i, i + 1000))).count;
  return n;
}
const key = (scheme: string, id: string) => `${scheme}|${id}`;

/**
 * Adds what is not there yet; returns how many records were. Ships are linked by their number, also for records from an
 * earlier run, so a ship added to the register later still gets its history.
 */
export async function importHistory(tx: Tx, file: HistoryFile, add: Add, check: (what: string, ref: string) => void): Promise<number> {
  const h = { audits: file.audits ?? [], findings: file.findings ?? [], incidents: file.incidents ?? [], applications: file.applications ?? [] };
  const companies = new Map((await tx.company.findMany({ where: { externalRef: { not: null } }, select: { id: true, scheme: true, externalRef: true } })).map((c) => [key(c.scheme, c.externalRef!), c.id]));
  const audits = new Map((await tx.pastAudit.findMany({ select: { id: true, scheme: true, externalRef: true } })).map((a) => [key(a.scheme, a.externalRef), a.id]));
  const findings = new Set((await tx.pastFinding.findMany({ select: { scheme: true, externalRef: true } })).map((f) => key(f.scheme, f.externalRef)));
  const incidents = new Set((await tx.incident.findMany({ select: { scheme: true, externalRef: true } })).map((i) => key(i.scheme, i.externalRef)));

  const applications = new Set((await tx.pastApplication.findMany({ select: { scheme: true, externalRef: true } })).map((a) => key(a.scheme, a.externalRef)));

  const newAudits = h.audits.filter((a) => !audits.has(key(a.scheme, a.id)));
  const newFindings = h.findings.filter((f) => !findings.has(key(f.scheme, f.id)));
  const newIncidents = h.incidents.filter((i) => !incidents.has(key(i.scheme, i.id)));
  const newApplications = h.applications.filter((a) => !applications.has(key(a.scheme, a.id)));
  for (const a of newAudits) audits.set(key(a.scheme, a.id), randomUUID());

  const auditRows = newAudits.map(({ id, company, source, startedOn, finishedOn, reportOn, reportSentOn, verifiedOn, certificateSentOn, ...a }) => ({
    ...a, id: audits.get(key(a.scheme, id))!, externalRef: id, companyId: company ? companies.get(key(a.scheme, company)) ?? null : null,
    startedOn: day(startedOn), finishedOn: day(finishedOn), reportOn: day(reportOn), reportSentOn: day(reportSentOn), verifiedOn: day(verifiedOn), certificateSentOn: day(certificateSentOn), ...json(source),
  }));
  for (const scope of ['ship', 'office'] as const) add(scope === 'ship' ? 'pastSurveys' : 'pastOfficeAudits', await inParts(auditRows.filter((a) => a.scope === scope), (data) => tx.pastAudit.createMany({ data })));

  add('pastFindings', await inParts(newFindings.map(({ id, audit, source, actionReceivedOn, actionApprovedOn, verifiedOn, closedOn, ...f }) => {
    const pastAuditId = audit ? audits.get(key(f.scheme, audit)) ?? null : null;
    if (!pastAuditId) check('Finding whose survey or audit is not in the source (imported without a link)', id);
    return { ...f, externalRef: id, pastAuditId, actionReceivedOn: day(actionReceivedOn), actionApprovedOn: day(actionApprovedOn), verifiedOn: day(verifiedOn), closedOn: day(closedOn), ...json(source) };
  }), (data) => tx.pastFinding.createMany({ data })));

  add('incidents', await inParts(newIncidents.map(({ id, source, happenedOn, reportedOn, closedOn, ...i }) => ({
    ...i, externalRef: id, happenedOn: day(happenedOn), reportedOn: day(reportedOn), closedOn: day(closedOn), ...json(source),
  })), (data) => tx.incident.createMany({ data })));

  add('pastApplications', await inParts(newApplications.map(({ id, company, source, preliminaryOn, appliedOn, documentsReceivedOn, documentsCheckedOn, invoiceOn, certifiedOn, ...a }) => ({
    ...a, externalRef: id, companyId: company ? companies.get(key(a.scheme, company)) ?? null : null, preliminaryOn: day(preliminaryOn), appliedOn: day(appliedOn),
    documentsReceivedOn: day(documentsReceivedOn), documentsCheckedOn: day(documentsCheckedOn), invoiceOn: day(invoiceOn), certifiedOn: day(certifiedOn), ...json(source),
  })), (data) => tx.pastApplication.createMany({ data })));

  add('auditsLinkedToShips', await tx.$executeRaw`UPDATE gaf.past_audits p SET vessel_id = v.id FROM gaf.vessels v WHERE p.vessel_id IS NULL AND v.scheme = p.scheme AND v.ref = p.ship_ref`);
  add('incidentsLinkedToShips', await tx.$executeRaw`UPDATE gaf.incidents p SET vessel_id = v.id FROM gaf.vessels v WHERE p.vessel_id IS NULL AND v.scheme = p.scheme AND v.ref = p.ship_ref`);
  add('applicationsLinkedToShips', await tx.$executeRaw`UPDATE gaf.past_applications p SET vessel_id = v.id FROM gaf.vessels v WHERE p.vessel_id IS NULL AND v.scheme = p.scheme AND v.ref = p.ship_ref`);
  return h.audits.length + h.findings.length + h.incidents.length + h.applications.length - newAudits.length - newFindings.length - newIncidents.length - newApplications.length;
}
