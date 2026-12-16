/**
 * Sends one test email with the settings in apps/api/.env, to check that real sending works before using it.
 *
 *   npm run mail:test --workspace @gaf/api -- you@greenaward.org
 *   npm run mail:test --workspace @gaf/api -- you@greenaward.org --all    one sample of every email the platform sends
 *
 * With MAIL_TRANSPORT=log it only prints the email. Settings and the answer are shown; secrets never are.
 * --all fills the emails with made-up sample data (a ship called Nordic Example), all addressed to the one address.
 */
import 'dotenv/config';
import { validateEnv } from '../src/config/env';
import { InboxTransport } from '../src/mail/inbox.transport';
import { LogTransport } from '../src/mail/log.transport';
import { SmtpTransport } from '../src/mail/smtp.transport';
import type { MailMessage, MailTransport } from '../src/mail/mail.types';
import * as T from '../src/mail/templates';
import { certificatePdfName, renderCertificatePdf } from '../src/modules/certificates/certificate-pdf';

const all = process.argv.includes('--all');
const to = process.argv.slice(2).find((x) => x !== '--all');
if (!to || !to.includes('@')) {
  console.error('Give the address to send the test to: npm run mail:test --workspace @gaf/api -- you@example.org');
  process.exit(1);
}
const env = validateEnv(process.env);
const transport: MailTransport = env.MAIL_TRANSPORT === 'inbox' ? new InboxTransport(env.MAIL_INBOX_DIR)
  : env.MAIL_TRANSPORT === 'smtp' ? new SmtpTransport(env.SMTP!) : new LogTransport();
const via = env.MAIL_TRANSPORT === 'inbox' ? 'the local test inbox (nothing is sent)' : env.MAIL_TRANSPORT === 'smtp' ? `SMTP ${env.SMTP!.host}:${env.SMTP!.port}` : 'the log only (MAIL_TRANSPORT=log, nothing is sent)';
console.log(`Sending ${all ? 'one sample of every email' : 'a test email'} to ${to} through ${via} …`);

/** One sample of every email, in the order of the end-to-end flow (docs/e2e-test-steps.md). */
function samples(me: string, certificatePdf: Buffer): MailMessage[] {
  const csv = { filename: 'sample.csv', content: 'Audit,Score\r\nAUD-S-1001,87%\r\n', contentType: 'text/csv' };
  const a = { ref: 'AUD-S-1001', vessel: 'Nordic Example', type: 'Ship survey', date: '2027-03-15', days: 1, place: 'Bergen', auditor: 'Rahul Menon' };
  const vessel = { name: 'Nordic Example', ref: '9234563', type: 'Oil/chemical tanker', company: 'North Sea Example Shipping AS', scheme: 'sea' as const };
  return [
    T.applicationReceived({ to: me, scheme: 'sea', name: 'Ingrid Holm', ref: 'APP-S-1050', ship: 'Nordic Example', shipRef: '9234563', company: vessel.company, programme: 'ship', received: '2026-12-11', officeNeeded: true, files: 2, newAccount: true, accessRequested: false }),
    T.applicationReceived({ to: me, scheme: 'inland', name: 'Jan de Vries', ref: 'APP-I-2050', ship: 'Rijnstroom', shipRef: '02334567', company: 'Van Example Binnenvaart', programme: 'cargo', received: '2026-12-11', officeNeeded: false, files: 0, newAccount: true, accessRequested: false }),
    T.applicationNew({ to: [me], scheme: 'sea', ref: 'APP-S-1050', ship: 'Nordic Example', shipRef: '9234563', company: vessel.company, contact: 'Ingrid Holm', email: 'ingrid@example.org', newCompany: true, unverified: false, programme: 'ship', url: 'http://localhost:3000/sea/applications/' }),
    T.applicationDecision({ to: me, scheme: 'sea', name: 'Ingrid Holm', ref: 'APP-S-1050', ship: 'Nordic Example', decision: 'ask', note: 'Please send the latest IOPP certificate.' }),
    T.applicationDecision({ to: me, scheme: 'sea', name: 'Ingrid Holm', ref: 'APP-S-1050', ship: 'Nordic Example', decision: 'accept', next: T.nextStepAfterAccept('sea', 'ship', true) }),
    T.applicationDecision({ to: me, scheme: 'sea', name: 'Ingrid Holm', ref: 'APP-S-1051', ship: 'Nordic Second', decision: 'decline', note: 'The ship is not in a programme Green Award certifies.' }),
    T.auditPlanned({ to: [me], scheme: 'sea', a }),
    T.auditAssigned({ to: me, name: 'Rahul Menon', scheme: 'sea', a, company: vessel.company, by: 'Eva Jansen', url: 'http://localhost:3000/sea/audits/sheet/?id=example' }),
    T.auditPlanned({ to: [me], scheme: 'sea', a: { ...a, date: '2027-03-16' }, changed: true }),
    T.auditSubmitted({ to: [me], scheme: 'sea', ref: a.ref, vessel: a.vessel, type: a.type, by: 'Rahul Menon', result: 'Pass', pct: 87, findings: 1, url: 'http://localhost:3000/sea/audits/sheet/?id=example' }),
    T.auditResult({ to: [me], scheme: 'sea', ref: a.ref, vessel: a.vessel, type: a.type, date: a.date, result: 'Pass', pct: 87, findings: [{ severity: 'Minor', text: 'Garbage record book not signed by the master', due: '2027-04-30' }] }),
    T.findingClosed({ to: [me], scheme: 'sea', vessel: a.vessel, audit: a.ref, severity: 'Minor', text: 'Garbage record book not signed by the master', closedOn: '2027-04-02', note: 'Signed page received and checked.', open: 0 }),
    T.certificateSent({ to: [me], scheme: 'sea', number: 'GA-S-2027-0001', holder: a.vessel, scope: 'Ship', level: 'Green Award', issued: '2027-04-05', validUntil: '2030-04-04', version: 1,
      attachment: { filename: certificatePdfName('GA-S-2027-0001', 1), content: certificatePdf, contentType: 'application/pdf' } }),
    T.invoiceReminder({ to: [me], scheme: 'sea', number: '2027-0001', company: vessel.company, description: 'Ship survey, Nordic Example', amount: '€1,850.00', issued: '2027-04-05', due: '2027-05-05', overdueDays: 6 }),
    T.certificateWithdrawn({ to: [me], scheme: 'sea', number: 'GA-S-2027-0001', holder: a.vessel, scope: 'Ship', on: '2027-06-01', reason: 'Ship sold to a company outside the programme.' }),
    T.benchmarkEmail({ to: [me], from: 'Eva Jansen', note: 'As discussed, the benchmark of your ship.', attachment: csv, b: {
      vessel, latest: { ref: a.ref, date: a.date, result: 'Pass', pct: 87 }, audits: [{ ref: a.ref, type: a.type, date: a.date, result: 'Pass', pct: 87 }],
      fleet: { average: 81, vessels: 42 }, sameType: { average: 84, vessels: 9 }, rank: 6, generated: '2027-04-10' } }),
    T.staffInvite({ to: me, name: 'Noor Hassan', inviter: 'Manisha Mardi', url: 'http://localhost:3000/invite/?token=example', days: 7 }),
    T.staffApproved({ to: me, name: 'Noor Hassan', url: 'http://localhost:3000/sign-in/' }),
    T.staffDeclined({ to: me, name: 'Noor Hassan' }),
  ];
}

const replyFor = (m: MailMessage) => m.replyTo ?? (m.scheme === 'sea' ? env.MAIL_REPLY_TO_SEA : m.scheme === 'inland' ? env.MAIL_REPLY_TO_INLAND : undefined);
if (all) {
  const me = to.trim().toLowerCase();
  (async () => {
    const certificatePdf = await renderCertificatePdf({
      scheme: 'sea', scope: 'ship', number: 'GA-S-2027-0001', holder: 'Nordic Example', shipRef: '9234563', company: 'North Sea Example Shipping AS',
      ghgLabel: 'B', issued: '2027-04-05', validUntil: '2030-04-04', version: 1,
    });
    for (const m of samples(me, certificatePdf)) {
      const replyTo = replyFor(m);
      await transport.send({ ...m, from: env.MAIL_FROM, to: [me], ...(replyTo ? { replyTo } : {}) });
      console.log(`  ${m.kind}: ${m.subject}`);
    }
  })().then(
    () => console.log(env.MAIL_TRANSPORT === 'inbox' ? 'Saved. Open http://localhost:4000/v1/dev/mail (the API must be running with MAIL_TRANSPORT=inbox).' : 'Done.'),
    (e: unknown) => { console.error(`Stopped: ${e instanceof Error ? e.message : String(e)}`); process.exit(1); },
  );
} else transport.send({
  kind: 'test', from: env.MAIL_FROM, to: [to.trim().toLowerCase()],
  subject: 'Green Award platform: test email',
  text: 'This is a test email from the Green Award platform. If you can read it, sending works.',
  html: '<p style="font-family:Arial,sans-serif">This is a test email from the Green Award platform. If you can read it, sending works.</p>',
  attachments: [{ filename: 'test.csv', content: 'Check,Result\r\nAttachment,OK\r\n', contentType: 'text/csv' }],
}).then(
  () => console.log(env.MAIL_TRANSPORT === 'log' ? 'Printed above. Set MAIL_TRANSPORT=inbox to read it in the browser, or smtp to send for real.'
    : env.MAIL_TRANSPORT === 'inbox' ? 'Saved. Open http://localhost:4000/v1/dev/mail (the API must be running with MAIL_TRANSPORT=inbox).' : 'Sent. Check the inbox (and the junk folder).'),
  (e: unknown) => { console.error(`Not sent: ${e instanceof Error ? e.message : String(e)}`); process.exit(1); },
);
