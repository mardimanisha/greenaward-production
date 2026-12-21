import { isShipWaste, SHIP_WASTE } from '../modules/applications/programmes';
import { severityLabel, type SchemeKey } from '@gaf/checklist-schema';
import type { MailAttachment, MailMessage } from './mail.types';

/*
 * The emails the API sends. Short, plain and in English for now. Every template returns the text and an HTML
 * version of the same words in the Green Award layout (coloured band with the workspace, footer with the address).
 * Values from people (names, notes, findings) are escaped in the HTML.
 *
 * Client emails do not link to the Client Portal: for now clients are kept informed by email only, and they reply
 * to the email. Replies go to the workspace's team address (MAIL_REPLY_TO_SEA / MAIL_REPLY_TO_INLAND), or to the
 * staff member who shared a report.
 */

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

type Cell = string | number | null | undefined;
/** A block of an email: a paragraph, or a table with a header row. */
type Block = string | { table: Cell[][]; title?: string };

const show = (c: Cell) => (c === null || c === undefined || c === '' ? '–' : String(c));

/** Workspace colours and names, as in the console (packages/ui tokens.css). */
const BAND: Record<SchemeKey | 'staff', { bg: string; ink: string; label: string }> = {
  sea: { bg: '#0081C6', ink: '#FFFFFF', label: 'Seagoing' },
  inland: { bg: '#9DAD20', ink: '#1D2305', label: 'Inland' },
  staff: { bg: '#10263A', ink: '#FFFFFF', label: 'Staff console' },
};
const SIGN = 'Green Award Foundation';
const ADDRESS = 'Westerkade 7b, 3016 CL Rotterdam, the Netherlands · +31 10 21 70 200 · www.greenaward.org';

interface BuildOpts {
  link?: { label: string; url: string };
  attachments?: MailAttachment[];
  /** The workspace a client email is about: its colour and name in the band, and where replies go. Leave out for staff emails. */
  scheme?: SchemeKey;
}

function build(kind: string, to: string | string[], subject: string, blocks: Block[], opts: BuildOpts = {}): MailMessage {
  const band = BAND[opts.scheme ?? 'staff'];
  const textOf = (b: Block) => (typeof b === 'string' ? b
    : [...(b.title ? [b.title] : []), ...b.table.filter((r, i) => i > 0 || r.some((c) => c)).map((r) => r.map(show).join(' | '))].join('\n'));
  const htmlOf = (b: Block) => {
    if (typeof b === 'string') return `<p style="margin:0 0 14px">${esc(b)}</p>`;
    const [head, ...rows] = b.table;
    const td = 'padding:7px 10px;border-bottom:1px solid #DCE4EA;text-align:left;vertical-align:top';
    // A table whose header row is empty is a list of label / value pairs: the first column is the label.
    const pairs = head!.every((h) => !h);
    return [
      ...(b.title ? [`<h3 style="font-size:15px;margin:18px 0 6px">${esc(b.title)}</h3>`] : []),
      '<table role="presentation" style="border-collapse:collapse;font-size:14px;width:100%;margin:0 0 16px">',
      ...(pairs ? [] : [`<tr>${head!.map((h) => `<th style="${td};background:#EEF4F8">${esc(show(h))}</th>`).join('')}</tr>`]),
      ...rows.map((r) => `<tr>${r.map((c, i) => `<td style="${td}${pairs && i === 0 ? ';color:#55697A;width:38%' : ''}">${esc(show(c))}</td>`).join('')}</tr>`),
      '</table>',
    ].join('');
  };
  const text = [`GREEN AWARD · ${band.label.toUpperCase()}`, ...blocks.map(textOf), ...(opts.link ? [`${opts.link.label}: ${opts.link.url}`] : []), '', `${SIGN}\n${ADDRESS}`].join('\n\n');
  const html = [
    '<div style="background:#F3F7FA;padding:24px 12px">',
    '<div style="max-width:640px;margin:0 auto;background:#FFFFFF;border:1px solid #DCE4EA;border-radius:8px;overflow:hidden;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#10263A">',
    `<div style="background:${band.bg};color:${band.ink};padding:14px 24px"><b style="font-size:18px">Green Award</b><span style="font-size:13px;margin-left:8px">· ${band.label}</span></div>`,
    '<div style="padding:22px 24px 8px">',
    ...blocks.map(htmlOf),
    ...(opts.link ? [`<p style="margin:0 0 18px"><a href="${esc(opts.link.url)}" style="display:inline-block;background:${band.bg};color:${band.ink};padding:10px 16px;border-radius:6px;text-decoration:none;font-weight:bold">${esc(opts.link.label)}</a></p>`] : []),
    `<p style="margin:0 0 14px">${SIGN}</p>`,
    '</div>',
    `<div style="background:#F3F7FA;border-top:1px solid #DCE4EA;color:#55697A;font-size:12px;padding:12px 24px">${SIGN} · ${esc(ADDRESS)}</div>`,
    '</div></div>',
  ].join('');
  return { kind, to, subject, text, html, ...(opts.scheme ? { scheme: opts.scheme } : {}), ...(opts.attachments ? { attachments: opts.attachments } : {}) };
}

/** The first line of a client email: by name when it goes to one known person. */
const dear = (name?: string) => `Dear ${name ?? 'client'},`;
const isOffice = (type: string) => /office/i.test(type);
/** Who carries it out: an auditor at the office, a surveyor on board, an inspector for Inland. */
const personWord = (scheme: SchemeKey | undefined, type: string) => (isOffice(type) ? 'Auditor' : scheme === 'inland' ? 'Inspector' : 'Surveyor');
const unitWord = (scheme?: SchemeKey) => (scheme === 'inland' ? 'Vessel' : 'Ship');
const REPLY = 'If you have questions, reply to this email.';
const pct = (n: number | null | undefined) => (n === null || n === undefined ? '–' : `${n}%`);
/** Programme names as on greenaward.org (the portal's workspaces.ts). */
const PROGRAMME: Record<string, string> = {
  ship: 'Green Award ship certification', [SHIP_WASTE]: 'Ship Waste module (Regulation (EU) 2022/91)', cargo: 'Green Award for inland shipping', cruise: 'Green Award for river cruise ships', terminal: 'Green Award for river cruise terminals',
};
/** What happens after the application, per workspace (the steps on greenaward.org). */
const NEXT_STEPS: Record<SchemeKey, (officeNeeded: boolean) => [string, string][]> = {
  sea: (office) => [
    ['Initial review', 'The Certification Department checks your application at its desk (allow at least 2 weeks). We email you if anything is missing.'],
    ...(office ? [['Office audit', 'Two auditors visit the DOC holder\'s office for 2 days. We email you to agree the date.'] as [string, string]] : []),
    ['Ship survey', 'A surveyor inspects the ship on board for 1 day. We email you to agree the date.'],
    ['Result and certificate', 'You receive the result by email, then the certificate.'],
  ],
  inland: () => [
    ['First checks', 'The Certification Department checks your application. We email you if anything is missing.'],
    ['Inspection', 'An inspector carries out the inspection on board or on site. We email you to agree the date and place.'],
    ['Result and certificate', 'You receive the result by email, then the certificate (valid for 3 years).'],
  ],
};
const SHIP_WASTE_STEPS: [string, string][] = [
  ['Review and documents', 'The Certification Department checks your application and asks the ISM manager, or you on their behalf, for additional documents.'],
  ['Onboard verification', 'Green Award attends on board to verify the criteria of the module. We contact you to agree the date and port.'],
  ['Verification report', 'The ISM manager receives the signed verification report, valid for 3 years.'],
];
const nextSteps = (scheme: SchemeKey, programme: string, officeNeeded: boolean) => (isShipWaste(programme) ? SHIP_WASTE_STEPS : NEXT_STEPS[scheme](officeNeeded));
/** The step after an application is accepted, for the acceptance email. */
export const nextStepAfterAccept = (scheme: SchemeKey, programme: string, officeNeeded: boolean) => (isShipWaste(programme) ? 'onboard verification' : scheme === 'sea' ? (officeNeeded ? 'office audit' : 'ship survey') : 'inspection');

/* ---------- staff ---------- */

/** Whether staff use an authenticator app (STAFF_TWO_FACTOR, see access.guard.ts). */
const TWO_STEP = () => process.env.STAFF_TWO_FACTOR === 'on';

export const staffInvite = (p: { to: string; name: string; inviter: string; url: string; days: number }) =>
  build('staff.invite', p.to, 'Your invitation to the Green Award staff console', [
    `Hello ${p.name},`,
    `${p.inviter} has invited you to the Green Award staff console. Open the link below to set your password${TWO_STEP() ? ' and an authenticator app' : ''}.`,
    `The link works for ${p.days} days. If it has expired, ask the administrator to send a new one.`,
  ], { link: { label: 'Accept the invitation', url: p.url } });

export const staffApproved = (p: { to: string; name: string; url: string }) =>
  build('staff.approve', p.to, 'Your Green Award staff account is approved', [
    `Hello ${p.name},`,
    'Your request for a staff account has been approved. You can now sign in with your email and password' + (TWO_STEP() ? ', and a code from your authenticator app.' : '.'),
  ], { link: { label: 'Sign in', url: p.url } });

export const staffDeclined = (p: { to: string; name: string }) =>
  build('staff.decline', p.to, 'Your Green Award staff account request', [
    `Hello ${p.name},`,
    'Your request for a staff account was not approved. If you think this is a mistake, contact the Green Award administrator.',
  ]);

/** A new application arrived from the portal: to the staff who decide applications in that workspace. */
export const applicationNew = (p: { to: string[]; scheme: SchemeKey; ref: string; ship: string; shipRef: string; company: string; contact: string; email: string; newCompany: boolean; unverified: boolean; url: string; programme: string }) =>
  build('staff.application-new', p.to, `New application ${p.ref}: ${p.ship} (${p.company})`, [
    `A new ${BAND[p.scheme].label.toLowerCase()} application has arrived ${p.newCompany || p.unverified ? 'through the registration form' : 'from a client'} and is waiting for the initial review.`,
    { table: [['', ''], ['Reference', p.ref], [unitWord(p.scheme), `${p.ship} (${p.shipRef})`], ['Programme', PROGRAMME[p.programme] ?? p.programme], ['Company', `${p.company}${p.newCompany ? ' (new to Green Award)' : ''}`], ['Contact', `${p.contact}, ${p.email}`]] },
    ...(p.unverified ? ['The company was already registered, so this person is not yet a contact with access to its records. Check with the company that they belong to it.'] : []),
  ], { link: { label: 'Open Applications', url: p.url } });

/* ---------- clients ---------- */

/** Right after the registration form or a new application: what Green Award received and what happens next. */
export const applicationReceived = (p: {
  to: string; scheme: SchemeKey; name: string; ref: string; ship: string; shipRef: string; company: string; programme: string; received: string;
  officeNeeded: boolean; files: number; newAccount: boolean; accessRequested: boolean;
}) =>
  build('application.received', p.to, `Application ${p.ref} received: ${p.ship}`, [
    `Dear ${p.name},`,
    `Thank you for your application. Green Award has received it and the Certification Department will start the ${p.scheme === 'sea' ? 'initial review' : 'first checks'}.`,
    { table: [['', ''], ['Reference', p.ref], [p.scheme === 'sea' ? 'Ship' : 'Vessel', p.ship], [p.scheme === 'sea' ? 'IMO number' : 'ENI number', p.shipRef],
      ['Company', p.company], ['Programme', PROGRAMME[p.programme] ?? p.programme], ['Received', p.received], ['Documents', p.files ? `${p.files} attached` : 'None yet']] },
    { title: 'What happens next', table: [['Step', 'What happens'], ...nextSteps(p.scheme, p.programme, p.officeNeeded).map(([t, d], i) => [`${i + 1}. ${t}`, d])] },
    ...(p.newAccount ? ['You will also receive a separate email from our sign-in service to confirm your email address. Please open the link in it.'] : []),
    ...(p.accessRequested ? [`${p.company} is already registered with Green Award, so we first check with the company that you belong to it. Until then the company's main contact receives our emails about this application.`] : []),
    `Please quote ${p.ref} when you contact us. ${REPLY}`,
  ], { scheme: p.scheme });

const DECISION_TEXT: Record<'accept' | 'ask' | 'decline', { subject: string; body: string }> = {
  accept: { subject: 'accepted', body: 'Green Award has accepted your application after the initial review. We will email you to plan the next step.' },
  ask: { subject: 'more information needed', body: 'Green Award needs more information before your application can continue. Please reply to this email with the information or documents.' },
  decline: { subject: 'not accepted', body: 'Green Award could not accept your application.' },
};

export const applicationDecision = (p: { to: string | string[]; scheme?: SchemeKey; name: string; ref: string; ship?: string; decision: 'accept' | 'ask' | 'decline'; note?: string; next?: string }) =>
  build(`application.${p.decision}`, p.to, `Application ${p.ref}${p.ship ? ` (${p.ship})` : ''}: ${DECISION_TEXT[p.decision].subject}`, [
    `Dear ${p.name},`,
    DECISION_TEXT[p.decision].body,
    ...(p.decision === 'accept' && p.next ? [`The next step is the ${p.next}.`] : []),
    ...(p.note ? [{ table: [['', ''], [p.decision === 'ask' ? 'What we need' : 'Reason', p.note]] } as Block] : []),
    `Please quote ${p.ref} when you reply. ${REPLY}`,
  ], { scheme: p.scheme });

export interface AuditNotice { ref: string; vessel: string; type: string; date: string; days: number; place?: string | null; auditor?: string | null }

export const auditPlanned = (p: { to: string[]; name?: string; scheme?: SchemeKey; a: AuditNotice; changed?: boolean }) =>
  build(p.changed ? 'audit.changed' : 'audit.planned', p.to, `${p.a.vessel}: ${p.a.type} ${p.changed ? 'changed' : 'planned'} for ${p.a.date}`, [
    dear(p.name),
    p.changed ? `The ${p.a.type.toLowerCase()} of ${p.a.vessel} has been changed. The new details are below.` : `Green Award has planned the ${p.a.type.toLowerCase()} of ${p.a.vessel}.`,
    { table: [['', ''], ['Reference', p.a.ref], ['Date', p.a.date], ['Days', p.a.days], ['Place', p.a.place ?? 'To be agreed'], [personWord(p.scheme, p.a.type), p.a.auditor ?? 'To be confirmed']] },
    'Please reply to confirm the date, or to propose another one.',
  ], { scheme: p.scheme });

export interface AuditResultFinding { severity: string; text: string; due: string | null }

export const auditResult = (p: { to: string[]; name?: string; scheme?: SchemeKey; ref: string; vessel: string; type: string; date: string; result: string; pct: number; findings: AuditResultFinding[] }) =>
  build('audit.result', p.to, `${p.vessel}: result of ${p.type.toLowerCase()} ${p.ref}`, [
    dear(p.name),
    `The ${p.type.toLowerCase()} of ${p.vessel} on ${p.date} has been reviewed and approved by Green Award.`,
    { table: [['', ''], ['Result', p.result], ['Score', `${p.pct}%`], ['Findings', p.findings.length]] },
    ...(p.findings.length ? [
      { title: 'Findings to address', table: [['Severity', 'Finding', 'Due'], ...p.findings.map((f) => [severityLabel(f.severity), f.text, f.due ?? `Before the next ${p.scheme === 'inland' ? 'inspection' : 'survey'}`])] } as Block,
      'Please reply to this email with the corrective actions and evidence (photos, records) for each finding before its due date.',
    ] : ['There are no findings to address.']),
    REPLY,
  ], { scheme: p.scheme });

/** A finding is closed after the client's corrective action (or on board): the client hears it is done. */
export const findingClosed = (p: { to: string[]; name?: string; scheme?: SchemeKey; vessel: string; audit: string; severity: string; text: string; closedOn: string; note: string; open: number }) =>
  build('finding.closed', p.to, `${p.vessel}: finding closed (${p.audit})`, [
    dear(p.name),
    `Green Award has closed the finding below from ${p.audit} of ${p.vessel}.`,
    { table: [['', ''], [p.scheme === 'inland' ? 'Inspection' : 'Audit', p.audit], ['Severity', severityLabel(p.severity)], ['Finding', p.text], ['Closed on', p.closedOn], ['Note from Green Award', p.note]] },
    p.open ? `${p.open} other finding${p.open === 1 ? ' is' : 's are'} still open for ${p.vessel}.` : `There are no open findings left for ${p.vessel}.`,
    REPLY,
  ], { scheme: p.scheme });

/**
 * The certificate itself is attached as a PDF (certificate-pdf.ts) when there is one, and the Green Award logo
 * (with the level seal for an Inland vessel) that the client may use while the certificate is valid (brand-files.ts).
 */
export const certificateSent = (p: { to: string[]; name?: string; scheme?: SchemeKey; number: string; holder: string; scope: string; level?: string | null; issued: string; validUntil: string; version: number; extendedFrom?: string | null; attachment?: MailAttachment; logos?: MailAttachment[] }) => {
  const logos = p.logos ?? [];
  const files = [...(p.attachment ? [p.attachment] : []), ...logos];
  return build('certificate.sent', p.to, `Green Award certificate ${p.number} for ${p.holder}`, [
    dear(p.name),
    `Green Award has issued the certificate below for ${p.holder}${p.version > 1 ? ` (version ${p.version}, which replaces the earlier version)` : ''}.`,
    { table: [['', ''], ['Certificate', p.number], ['For', p.holder], ['Certificate type', p.scope], ...(p.level ? [['Level', p.level]] : []), ['Issue date', p.issued], ['Expiry date', p.validUntil], ...(p.extendedFrom ? [['Extended from', p.extendedFrom]] : []), ['Version', p.version]] },
    ...(p.attachment ? [`The certificate is attached as a PDF (${p.attachment.filename}). Please keep it with your records${p.scope !== 'Company office' ? ' and on board' : ''}.`] : []),
    ...(logos.length ? [`The Green Award logo: you may use the attached Green Award logo${logos.some((l) => /seal/.test(l.filename)) ? ' and level seal' : ''} on your website, in your communications${p.scope !== 'Company office' ? ' and on board' : ''} while this certificate is valid (until ${p.validUntil}). Please do not change the colours or proportions. Attached: ${logos.map((l) => l.filename).join(', ')}.`] : []),
    'Incentive providers are informed through the monthly amendment list.',
    REPLY,
  ], { scheme: p.scheme, ...(files.length ? { attachments: files } : {}) });
};

/** The onboard verification of the Ship Waste module has a date, or a new one. */
export const wasteVisitPlanned = (p: { to: string[]; name?: string; ship: string; imo: string; date: string; port?: string | null; surveyor?: string | null; changed?: boolean }) =>
  build(p.changed ? 'waste.visit-changed' : 'waste.visit-planned', p.to, `${p.ship}: ship waste verification ${p.changed ? 'changed' : 'planned'} for ${p.date}`, [
    dear(p.name),
    p.changed ? `The onboard ship waste verification of ${p.ship} has been changed. The new details are below.` : `Green Award has planned the onboard verification of ${p.ship} for the Ship Waste module (Regulation (EU) 2022/91).`,
    { table: [['', ''], ['Ship', p.ship], ['IMO number', p.imo], ['Date', p.date], ['Port', p.port ?? 'To be agreed'], ['Surveyor', p.surveyor ?? 'To be confirmed']] },
    'Please reply to confirm the date and port, or to propose others.',
  ], { scheme: 'sea' });

/** The ship waste verification report, with the question whether the result may be published. */
export const wasteReportIssued = (p: { to: string[]; name?: string; ship: string; imo: string; issued: string; validUntil: string; met: number; total: number; attachment: MailAttachment }) =>
  build('waste.report', p.to, `${p.ship}: ship waste verification report`, [
    dear(p.name),
    `Green Award has verified ${p.ship} for the Ship Waste module (Regulation (EU) 2022/91). The report is attached as a PDF (${p.attachment.filename}).`,
    { table: [['', ''], ['Ship', p.ship], ['IMO number', p.imo], ['Criteria met', `${p.met} of ${p.total}`], ['Issue date', p.issued], ['Expiry date', p.validUntil]] },
    'We share a list of verified ships with ports and other stakeholders: ship name, IMO number, dates and the criteria met. Please reply to tell us whether you agree that this ship is on the list.',
    REPLY,
  ], { scheme: 'sea', attachments: [p.attachment] });

/** Staff email to Finance: a Seagoing application was accepted and its application fee invoice was made. */
export const applicationFeeInvoice = (p: { to: string[]; number: string; company: string; ship: string; imo: string; ref: string; amount: string; due: string; by: string; url: string }) =>
  build('staff.application-fee-invoice', p.to, `Application fee invoice ${p.number}: ${p.company}`, [
    `${p.by} accepted the Seagoing application below, and the invoice for the application fee was created.`,
    { table: [['', ''], ['Invoice', p.number], ['Company', p.company], ['Ship', p.ship], ['IMO number', p.imo], ['Application', p.ref], ['Amount', p.amount], ['Due date', p.due]] },
    'It is on the Invoices page under "Raised", ready to export to finance. The client has not been sent this invoice.',
  ], { link: { label: 'Open Invoices', url: p.url } });

/** Staff email to Finance: a certificate got a later expiry date, so it has to be invoiced or marked as no charge. */
export const certificateExtended = (p: { to: string[]; workspace: SchemeKey; number: string; holder: string | null; company: string; original: string; from: string; until: string; decidedOn: string; reason: string; by: string; url: string }) =>
  build('certificate.extended', p.to, `To invoice: certificate ${p.number} extended to ${p.until}`, [
    `${p.by} extended the ${p.workspace === 'sea' ? 'Seagoing' : 'Inland'} certificate below. Please raise an invoice for the extension, or record that there is no charge.`,
    { table: [['', ''], ['Certificate', p.number], [p.workspace === 'sea' ? 'Ship' : 'Vessel', p.holder ?? 'Office certificate'], ['Company', p.company], ['Original expiry date', p.original],
      ...(p.from !== p.original ? [['Expiry date before this extension', p.from]] : []), ['New expiry date', p.until], ['Decided on', p.decidedOn], ['Reason', p.reason]] },
    'It stays on the Invoices page, under Extensions, as "To check" until one of the two is done.',
  ], { link: { label: 'Open Invoices', url: p.url } });

/** A certificate is revoked (withdrawn): the client hears from when and why. */
export const certificateWithdrawn = (p: { to: string[]; name?: string; scheme?: SchemeKey; number: string; holder: string; scope: string; on: string; reason: string }) =>
  build('certificate.withdrawn', p.to, `Green Award certificate ${p.number} withdrawn`, [
    dear(p.name),
    `Green Award has withdrawn the certificate below for ${p.holder}. From the date shown it is no longer valid, and incentive providers are informed through the monthly amendment list.`,
    { table: [['', ''], ['Certificate', p.number], ['For', p.holder], ['Certificate type', p.scope], ['Withdrawn from', p.on], ['Reason', p.reason]] },
    REPLY,
  ], { scheme: p.scheme });

export const invoiceReminder = (p: { to: string[]; scheme?: SchemeKey; number: string; company: string; description: string; amount: string; issued: string; due: string; overdueDays: number }) =>
  build('invoice.reminder', p.to, `Payment reminder: invoice ${p.number}`, [
    `Dear ${p.company},`,
    p.overdueDays > 0
      ? `Our records show that invoice ${p.number} is ${p.overdueDays} day${p.overdueDays === 1 ? '' : 's'} past its due date.`
      : `This is a reminder that invoice ${p.number} is due on ${p.due}.`,
    { table: [['', ''], ['Invoice', p.number], ['For', p.description], ['Amount', p.amount], ['Invoice date', p.issued], ['Due date', p.due]] },
    'If you have already paid, please ignore this reminder. Otherwise please arrange payment, quoting the invoice number.',
    REPLY,
  ], { scheme: p.scheme });

/* ---------- staff: audits ---------- */

/** The surveyor or auditor an audit is given to. */
export const auditAssigned = (p: { to: string; name: string; scheme: SchemeKey; a: AuditNotice; company: string; by: string; url: string }) =>
  build('staff.audit-assigned', p.to, `${p.a.type} assigned to you: ${p.a.ref}, ${p.a.vessel} on ${p.a.date}`, [
    `Hello ${p.name},`,
    `${p.by} has assigned the ${p.a.type.toLowerCase()} below to you (${BAND[p.scheme].label}).`,
    { table: [['', ''], ['Reference', p.a.ref], [unitWord(p.scheme), p.a.vessel], ['Company', p.company], ['Date', p.a.date], ['Days', p.a.days], ['Place', p.a.place ?? 'To be agreed']] },
    `The sheet is in the console under ${p.scheme === 'inland' ? 'Inspections' : 'Audits'}. On board it also works offline: open it before you lose the connection.`,
  ], { link: { label: p.scheme === 'inland' ? 'Open the inspection sheet' : 'Open the audit sheet', url: p.url } });

/** A ship waste verification given to a surveyor. */
export const wasteAssigned = (p: { to: string; name: string; ship: string; imo: string; company: string; date: string; port?: string | null; by: string; url: string }) =>
  build('staff.waste-assigned', p.to, `Ship waste verification assigned to you: ${p.ship} on ${p.date}`, [
    `Hello ${p.name},`,
    `${p.by} has assigned the ship waste verification below to you.`,
    { table: [['', ''], ['Ship', p.ship], ['IMO number', p.imo], ['Company', p.company], ['Date', p.date], ['Port', p.port ?? 'To be agreed']] },
    'Record the ten criteria on the Ship waste module page after your visit.',
  ], { link: { label: 'Open the verification', url: p.url } });

/** A submitted audit waiting for review: to the people who approve or return audits in that workspace. */
export const auditSubmitted = (p: { to: string[]; scheme: SchemeKey; ref: string; vessel: string; type: string; by: string; result: string; pct: number; findings: number; url: string }) =>
  build('staff.audit-submitted', p.to, `${p.scheme === 'inland' ? 'Inspection' : 'Audit'} ${p.ref} submitted for review: ${p.vessel}`, [
    `${p.by} has submitted the ${p.type.toLowerCase()} of ${p.vessel} (${BAND[p.scheme].label}). It is waiting for review.`,
    { table: [['', ''], ['Reference', p.ref], [unitWord(p.scheme), p.vessel], ['Result', p.result], ['Score', `${p.pct}%`], ['Findings', p.findings]] },
    'Approve it to send the result to the client, or return it to the person who did it.',
  ], { link: { label: p.scheme === 'inland' ? 'Review the inspection' : 'Review the audit', url: p.url } });

/* ---------- reports shared from the console ---------- */

interface BenchmarkView {
  vessel: { name: string; ref: string; type: string; company: string; scheme?: SchemeKey };
  audits: { ref: string; type: string; date: string; result: string; pct: number }[];
  latest: { ref: string; date: string; result: string; pct: number } | null;
  fleet: { average: number | null; vessels: number };
  sameType: { average: number | null; vessels: number };
  rank: number | null;
  generated: string;
}

export const benchmarkEmail = (p: { to: string[]; name?: string; b: BenchmarkView; note?: string; from: string; attachment: MailAttachment }) => {
  const { b } = p;
  const diff = b.latest && b.fleet.average !== null ? b.latest.pct - b.fleet.average : null;
  return build('report.benchmark', p.to, `Green Award benchmark: ${b.vessel.name}`, [
    dear(p.name),
    ...(p.note ? [p.note] : []),
    `Below is how ${b.vessel.name} (${b.vessel.ref}) compares with the other ${b.vessel.type.toLowerCase()} vessels and with the whole Green Award fleet, based on each vessel's latest scored audit.`,
    { table: [
      ['', ''],
      ['Latest audit', b.latest ? `${b.latest.ref}, ${b.latest.date}` : null],
      ['Result', b.latest?.result],
      [`Score of ${b.vessel.name}`, pct(b.latest?.pct)],
      [`Average of ${b.vessel.type} (${b.sameType.vessels} vessels)`, pct(b.sameType.average)],
      [`Fleet average (${b.fleet.vessels} vessels)`, pct(b.fleet.average)],
      ['Against the fleet', diff === null ? null : diff === 0 ? 'At the average' : `${Math.abs(diff)} points ${diff > 0 ? 'above' : 'below'}`],
      ['Rank', b.rank ? `${b.rank} of ${b.fleet.vessels}` : null],
    ] },
    ...(b.audits.length > 1 ? [{ title: 'Earlier audits', table: [['Audit', 'Date', 'Result', 'Score'], ...b.audits.map((a) => [a.ref, a.date, a.result, `${a.pct}%`])] } as Block] : []),
    'The attached spreadsheet (CSV) has the same figures. Other vessels are not named.',
    `Shared by ${p.from} on ${b.generated}. ${REPLY}`,
  ], { attachments: [p.attachment], scheme: b.vessel.scheme });
};

interface HistoryView {
  vessel: { name: string; ref: string; type: string; company: string; scheme?: SchemeKey };
  audits: { ref: string; type: string; date: string; status: string; result: string | null; pct: number | null; findings: { status: string }[] }[];
  certificates: { number: string; level: string | null; issued: string | null; expires: string | null; extendedTo: string | null; revoked: string | null }[];
  generated: string;
}

interface RecordView {
  vessel: { name: string; ref: string; scheme?: SchemeKey };
  status: { label: string; detail: string };
  certificates: { number: string; level: string | null; issued: string; validUntil: string; nextSurvey: string | null; status: string; version: number }[];
  generated: string;
}

export const certificationRecordEmail = (p: { to: string[]; name?: string; r: RecordView; note?: string; from: string; attachment: MailAttachment }) => {
  const { r } = p;
  return build('report.record', p.to, `Green Award certification record: ${r.vessel.name}`, [
    dear(p.name),
    ...(p.note ? [p.note] : []),
    `Below is the Green Award certification record of ${r.vessel.name} (${r.vessel.ref}).`,
    `Status: ${r.status.label}. ${r.status.detail}`,
    ...(r.certificates.length ? [{ title: 'Certificates', table: [['Certificate', 'Level', 'Issue date', 'Expiry date', 'Next survey', 'Status', 'Version'],
      ...r.certificates.map((c) => [c.number, c.level, c.issued, c.validUntil, c.nextSurvey, c.status, String(c.version)])] } as Block] : []),
    'The attached spreadsheet (CSV) also lists every extension, date change and withdrawal.',
    `Shared by ${p.from} on ${r.generated}. ${REPLY}`,
  ], { attachments: [p.attachment], scheme: r.vessel.scheme });
};

export const historyEmail = (p: { to: string[]; name?: string; h: HistoryView; note?: string; from: string; attachment: MailAttachment }) => {
  const { h } = p;
  return build('report.history', p.to, `Green Award history: ${h.vessel.name}`, [
    dear(p.name),
    ...(p.note ? [p.note] : []),
    `Below is the Green Award history of ${h.vessel.name} (${h.vessel.ref}): audits, their results and findings, and certificates.`,
    { title: 'Audits', table: [['Audit', 'Type', 'Date', 'Status', 'Result', 'Score', 'Findings (open)'],
      ...h.audits.map((a) => [a.ref, a.type, a.date, a.status, a.result, a.pct === null ? null : `${a.pct}%`, `${a.findings.length} (${a.findings.filter((f) => f.status !== 'Closed').length})`])] },
    ...(h.certificates.length ? [{ title: 'Certificates', table: [['Certificate', 'Level', 'Issue date', 'Expiry date', 'Status'],
      ...h.certificates.map((c) => [c.number, c.level, c.issued, c.extendedTo ?? c.expires, c.revoked ? `Withdrawn ${c.revoked}` : 'Issued'])] } as Block] : []),
    'The attached spreadsheet (CSV) has the full list, including each finding.',
    `Shared by ${p.from} on ${h.generated}. ${REPLY}`,
  ], { attachments: [p.attachment], scheme: h.vessel.scheme });
};
