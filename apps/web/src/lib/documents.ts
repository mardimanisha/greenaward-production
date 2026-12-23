import type { Audit, SchemeKey } from '@gaf/checklist-schema';
import type { DocKind } from '@/features/operations/reportKinds';
import { sampleDay } from './sample-date';

/*
 * Green Award's own documents, each shown where it is used rather than on a page of its own:
 * the template behind each audit document, the work instruction for the certification review, the reader's guide
 * next to the checklist, the CO₂ calculation on the CO₂ page, and the scheme rules in Settings.
 * Blank checklists are the checklists themselves: Settings › Checklists prints a blank copy of any version.
 * A document gets a `file` (a PDF or Excel URL) once it is uploaded; until then it says "Not uploaded yet".
 */
export interface DocRef { name: string; version?: string; use: string; file?: string }

/** The Green Award template an audit document is made from. */
export function docTemplate(scheme: SchemeKey, a: Pick<Audit, 'auditType'>, k: DocKind): DocRef | undefined {
  if (scheme === 'inland') return k === 'letter' ? { name: 'Inland ship inspection letter (SLT)', use: 'Letter to the client after certification' } : undefined;
  const office = a.auditType === 'office';
  if (k === 'agenda') return office ? { name: 'Agenda office audit', use: 'Sent to the office before the audit' } : { name: 'Agenda initial survey ship', use: 'Sent to the company before the ship survey' };
  if (k === 'note') return office ? { name: '01 Office Audit Note', version: '2.5', use: 'Findings handed over at the end of the office audit' } : { name: '02 Ship Survey Note', version: '2.6', use: 'Findings handed to the master at the end of the survey' };
  if (k === 'report') return office ? { name: '01 Office Audit Report', version: '2.5', use: 'Report sent to the client after the office audit' } : { name: '02 Ship Survey Report', version: '2.6', use: 'Report sent to the client after the survey' };
  return undefined;
}

/** What the certification team checks when it reviews a submitted audit (Seagoing). */
export function workInstruction(scheme: SchemeKey, a: Pick<Audit, 'auditType'>): DocRef | undefined {
  if (scheme !== 'sea') return undefined;
  return a.auditType === 'office'
    ? { name: 'Office audit mini work instruction (miniWI)', use: 'Certification checks after an office audit' }
    : { name: 'Ship survey mini work instruction (miniWI)', use: 'Certification checks after a ship survey' };
}

/** How the checklist is read and scored, for the kind of vessel inspected (Inland). */
export function readersGuide(scheme: SchemeKey, vesselType?: string): DocRef | undefined {
  if (scheme !== 'inland' || vesselType === 'terminal') return undefined;
  return vesselType === 'cruise'
    ? { name: "Reader's Guide · GA River Cruise Vessels", version: '2023', use: 'How the river cruise checklist is read and scored' }
    : { name: "Reader's Guide · GA Inland Navigation", version: '2023', use: 'How the inland checklist is read and scored' };
}

/** The calculation sheets behind the CO₂ registrations (Inland). */
export function co2Documents(scheme: SchemeKey): DocRef[] {
  if (scheme !== 'inland') return [];
  return [
    { name: 'CO₂ Calculation GA Inland Navigation', version: '2025 v1.0', use: 'CO₂ registration from the checklist CO₂ question' },
    { name: 'CO₂ Calculation GA River Cruise Vessels', version: '2025', use: 'CO₂ registration for river cruise vessels' },
  ];
}

/** The scheme's rules and forms: not tied to one task, so they sit in Settings for every role. */
export function schemeDocuments(scheme: SchemeKey): DocRef[] {
  if (scheme === 'sea') return [
    { name: 'Seacure for Operations · Regulations and flowchart', version: sampleDay('2026-04-10'), use: 'Scheme rules' },
    { name: 'Info on Application Certification Procedure', use: 'From application to certificate' },
    { name: 'Seagoing Application Form', use: 'Blank application form, also on greenaward.org' },
  ];
  return [
    { name: 'Annex 4 · Inland Regulations', version: '2011', use: 'Scheme rules (English translation)' },
    { name: 'Office checks · certification for inland shipping', use: 'Service offering for the office review' },
  ];
}
