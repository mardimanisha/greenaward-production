# API

NestJS modular monolith (TypeScript) with PostgreSQL through Prisma. All tables are in the schema `gaf`, and the database runs on AWS RDS (see `docs/aws-setup-guide.md`). Plan: `docs/backend-setup.md` in the repository root.

Built so far:

- Settings from environment variables, `GET /v1/health` (reports whether the database is reachable).
- Database schema and first migration (`prisma/`): register, question bank, checklists, matrix, audits, answers, engines, findings, staff, audit log.
- Database rules: a published checklist cannot change (only Published → Retired), the audit log is add-only, one administrator.
- Seed: GAF's checklist content (`apps/web/public/data/gaf-checklists.json`), ship and audit types, three published checklists with their matrix cells, and sample companies and vessels.
- Client Portal records (migration `20261208000000_clients`): client contacts with portal access (`client_contacts`), applications and their steps, certificates, invoices, CO₂ reports and documents; company addresses, VAT and registration; vessel delivery year, home port and form details; the client's answer to an audit date; the client's response to a finding (finding status `Responded`).
  - Database rules: a client record's company and vessel are in the same workspace as the record (trigger); one main contact per company; contact emails in lower case; an Active portal contact has a sign-in user id; office certificates have no vessel and ship certificates have one; dates in order; amounts and figures not negative; an invoice is Paid exactly when it has a payment date.
  - Seed: one sample client per workspace (Meridian Gas Carriers, Van Dijk Binnenvaart) with contacts, certificates, applications and invoices. No endpoints yet.

- Access (step 3, `src/auth/`), checked on every request:
  - a valid Supabase token with the authenticator step passed (`aal2`);
  - an `Active` staff record in the API database, linked by Supabase user id;
  - the permission the route names, from the shared `@gaf/access` package (also used by the console);
  - Seagoing and Inland kept apart: a `:scheme` in the path must be one of the person's workspaces, and a record of the other workspace fetched by id answers 404.
  - A route that declares no access rule is refused.
- Audit log service (`src/audit-log/`) for every change, written in the same transaction.
- Staff records live here (`src/modules/users/`), not in Supabase. Supabase only does sign-in. The console (`packages/auth`, `apps/web/src/lib/staff.ts`) calls these routes.
  - Administrator (`users.manage`): `GET /v1/users`, `POST /v1/users` (invite), `PATCH /v1/users/:id`, and `POST /v1/users/:id/` + `approve`, `decline`, `deactivate`, `reactivate`, `reinvite`, `reset-2fa` (removes the person's authenticator app so their next sign-in shows a new QR code; needs `SUPABASE_SERVICE_ROLE_KEY`). Every change goes to the audit log. Nobody can change the administrator account or their own account here; Administrator is never given through the API.
  - Sign-in and sign-up pages: `GET /v1/staff-access` (is this sign-in approved?), `POST /v1/staff-access/request` (a staff sign-up asks for access, or accepts the invitation it signed up from), `GET /v1/invites/:token`, `POST /v1/invites/:token/accept`, `POST /v1/me/sign-in`. The first, second and fourth work before the authenticator step.
  - Request bodies are checked (class-validator); unknown fields are refused.
- Other routes: `GET /v1/health` (open), `GET /v1/me`, `GET /v1/:scheme/vessels`, `GET /v1/vessels/:id`.
- Register (`register.view` to read, `register.manage` to change; administrator, certification manager and certification officer): `GET|POST /v1/:scheme/companies`, `PATCH /v1/companies/:id`, `POST /v1/:scheme/vessels`, `PATCH /v1/vessels/:id` (the number cannot be changed).
- Certificates: `GET /v1/:scheme/certificates` (`certificates.view`) with each certificate's events and the months whose amendment list was sent; `POST /v1/:scheme/certificates` issues one (`certificates.issue`; a ship certificate needs an approved audit of that ship, an office certificate a company; refused while a valid one exists; valid three years; finishes the audit's application); `POST /v1/certificates/:id/extend|revoke|review|send` (`extend` starts a new version, which must be reviewed and sent again; `send` emails the certificate with its PDF attached); `GET /v1/certificates/:id/pdf` (`certificates.view`, only in the viewer's workspaces) is the current version as a one-page PDF, `GA-S-2026-0001-v1.pdf`, made with pdfkit in the layout of Green Award's certificate specification (`certificate-pdf.ts`; the logo shapes in `green-award-logo.ts` come from the brand SVG); `POST /v1/:scheme/amendments/:month/sent`. Migration `20261210000000_certificates` adds the columns and tables.
- Invoices (`invoices.view` to read, `invoices.manage` to change; administrator, certification manager, business support): `GET /v1/:scheme/invoices` lists raised, exported and paid invoices plus what is waiting to be raised (approved audits and accepted applications with no invoice, fee from the schedule, 21 % VAT on Dutch-flagged ships); `POST /v1/:scheme/invoices` with `{ auditId }` or `{ applicationId }` raises one (once only); `POST /v1/:scheme/invoices/export` sends every raised invoice to finance in one batch; `POST /v1/invoices/:id/pay` (only after export) and `/remind` (only before export). Migration `20261211000000_invoices`.
- Certificate extensions: `POST /v1/certificates/:id/extend` (`certificates.issue`) with `{ until, decidedOn, note }`: the new expiry date (later than the current one, at most a year after the original), the day management decided, and the reason. The original expiry date is kept. Finance is emailed (or Business Support, or whoever may raise invoices, when the workspace has no active Finance staff), and the extension stays "To check" until `POST /v1/certificate-extensions/:eventId/invoice` with `{ net }` (the tariffs have no line for extensions) or `/no-charge` with `{ note }` (`invoices.manage`). The certificate list shows this under each Extension event to people with `invoices.view`. Migration `20261217100000_certificate_extensions`.
- Tariffs (`invoices.view` to read, `tariffs.manage` to change; administrator and Finance only): `GET /v1/:scheme/tariffs`, `PUT /v1/:scheme/tariffs` with the changed lines `{ tariffs: [{ key, amount, note? }] }` (euros without VAT; `null` for no fixed amount, refused for lines that invoices use). Invoices waiting to be raised follow the new amounts, raised ones keep theirs. Every change is in the audit log. Migration `20261217000000_tariffs`, which also adds the starting amounts.
- Audits follow the client's application: an audit planned for a ship with an accepted application belongs to it, and submitting and approving it mark the application's steps done; issuing the ship certificate finishes it (Certified). The whole flow with its emails is tested in `test/e2e-flow.test.ts`.
- Applications from clients: `GET /v1/:scheme/applications` (`applications.view`) with company, ship, client form, files and history; `POST /v1/applications/:id/decision` (`applications.decide`) with `{ decision: review | accept | ask | decline, note? }`. `ask` and `decline` need a note, which the client sees in the portal. Accepting records step 1 (initial review) and moves the application to the next step (office audit for sea when needed, otherwise the first survey or inspection). Every decision is written to the audit log, which also gives the history.
- Client Portal (`src/modules/portal/`). Clients sign in through Supabase with email and password only (no authenticator app), and have no staff record:
  - `POST /v1/portal/register/:scheme` (open, no sign-in): "Register your ship or vessel". Takes the account (name, email, password), the company and the application form in one go. Checks the vessel number, ship type, programme and form first; then creates the sign-in through Supabase's own sign-up (needs `SUPABASE_ANON_KEY`; Supabase emails the confirmation link back to `PORTAL_URL/sign-in/`), and saves the company with the person as main Active contact, the vessel and the application (stage 1, Green Award's first review). A ship number already registered, or an email that already has an account, is refused (409). A company name already registered in the workspace is not opened to the newcomer: the application is filed with that company and the person becomes a `Requested` contact until Green Award checks them.
  - `POST /v1/portal/sign-in`, called by the portal right after sign-in: links contacts Green Award marked Invited with that email (they become Active); and, for each workspace chosen on the portal's sign-up form where the person has no company yet, registers the company from the form with them as main contact. A company name already registered in that workspace is never attached to a new sign-up (it would show a stranger that company's records): the answer lists it under `problems` and Green Award adds the person instead. `GET /v1/portal/me` lists the person's companies.
  - Every other route needs an Active contact (`@ClientAccess()`), and a `:scheme` where the person has a company. A route only reads and changes that company's records; another company's record answers 404. Staff tokens are refused here, and client tokens on staff routes (which still need the authenticator step).
  - `GET /v1/portal/:scheme`: the whole workspace in one answer (organisation and contacts, vessels, applications with steps and files, audits, findings, certificates, invoices, CO₂ reports). An audit's score shows once it is Approved.
  - `POST /v1/portal/:scheme/applications`: a new application for one of the company's vessels or a new one, which is added to the account. Open to any client sign-in: applying in a workspace where the person has no company yet registers it first, as at sign-in. Checks the IMO number (sea: 7 digits, and the check digit only with `IMO_CHECK=on`), ENI number (inland) or terminal reference, the ship type and programme; refuses a vessel with an open application or a valid certificate, and a number registered to another company. Works out whether a Seagoing office audit is needed. Programme `ship-waste` (sea only) is the Ship Waste module: its own steps and emails, no office audit, and it can be open next to a certification application (`modules/applications/programmes.ts`). Reference `APP-S-####` / `APP-I-####`.
  - `GET /v1/sea/ship-waste` and `POST /v1/ship-waste/:id/<step>`: the Ship Waste module after an application is accepted (`modules/ship-waste`). The steps are `plan`, `verify`, `assess`, `approve`, `issue`, `client` and `publish`, or `return` and `close`; their order is in `packages/checklist-schema/src/ship-waste.ts`, shared with the console. `POST /v1/sea/ship-waste` starts one for a ship with a valid certificate. `issue` needs both mandatory criteria, is valid for 3 years, and emails the report as a PDF (`GET /v1/ship-waste/:id/report`). The client is also emailed when the visit is planned and when an application is closed.
  - `POST …/applications/:id/files`, `POST …/audits/:id/confirm`, `POST …/audits/:id/request-change` (a later date and a note), `POST …/findings/:id/respond`, `POST …/co2`, `PATCH …/organisation` (not the name or country), `POST`/`PATCH`/`DELETE …/contacts[/:id]` (portal access stays with Green Award).
  - Files are recorded by name, size and type; the files themselves are stored once uploads are set up.
  - Every change goes to the audit log under the client's sign-in user id.

- Question bank, checklists and audits (`src/modules/audits/`), in the shapes of `@gaf/checklist-schema` so the console and scoring engine use them unchanged:
  - Read: `GET /v1/:scheme/bank` (questions, elements, sections), `GET /v1/:scheme/checklists`, `GET /v1/:scheme/matrix`.
  - Audits: `GET /v1/:scheme/audits` (people without `audits.viewAll` see only their own), `POST /v1/:scheme/audits` (plan: `audits.plan`; the checklist is pinned from the matrix and must be Published), `GET`/`PATCH /v1/audits/:id`.
  - Filling in: `PUT /v1/audits/:id/answers` (a batch; an answer's `version` that no longer matches answers 409), `PUT /v1/audits/:id/engines` (inland List A), `POST /v1/audits/:id/submit` (every question must be answered; the score is calculated here with `@gaf/scoring-engine`), `POST /v1/audits/:id/approve` and `/return` (`audits.review`). A submitted or approved audit can no longer be changed.
  - Findings: `GET /v1/:scheme/findings`, `POST /v1/audits/:id/findings`, `POST /v1/findings/:id/close` (`audits.review`).
  - Every change is written to the audit log in the same transaction.

- Email (`src/mail/`), all in one Green Award layout (workspace band, footer with the address). Staff: invitations, approved and declined requests, a new application (to those who decide applications in the workspace), an audit assigned (to its auditor, unless they planned it), an audit submitted (to the reviewers). Clients (the Client Portal is not shown to clients for now, so email is how they hear from Green Award): application received (to the applicant, after registration or a new application, with what happens next), application decisions, an audit planned or moved (date, place, auditor; the planner can untick it), the audit result with the open findings when approved, a finding closed (of an approved audit), a certificate when sent or withdrawn, and payment reminders (to the invoice address). Automatic client emails go to the main contacts of the vessel and its company, with Reply-To the workspace's team (`MAIL_REPLY_TO_SEA`, `MAIL_REPLY_TO_INLAND`). Every email is sent after the change is saved; a failed email never undoes it, and the answer lists who was emailed (`emailedTo`). `MAIL_TRANSPORT=log` writes emails to the API log; `inbox` saves them on this machine and shows them at http://localhost:4000/v1/dev/mail (local testing only; `npm run mail:test -- you@example.org` saves a test email, `-- you@example.org --all` one sample of every email); `smtp` sends through any SMTP provider (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`). Also `CONSOLE_URL`, `MAIL_FROM`.
- Reports (`src/modules/reports/`): `GET /v1/vessels/:id/benchmark` (latest score against the ship type and the fleet, rank, earlier audits) and `/history` (audits with findings, certificates), each with `/export` (CSV) and `POST …/share` `{ to, message }`, which emails it with the CSV attached. `GET /v1/vessels/:id/recipients` lists who it may go to: only the contacts of the vessel and its company. Needs `results.view` or `audits.viewAll`. `GET /v1/vessels/:id/certification` is the certification record (status, every certificate with its changes), with `/export` and `POST …/share`; it also opens with `certificates.view`.
- Company-to-vessel access: `PUT /v1/company-contacts/:id/vessels` `{ allVessels, vesselIds? }` (`register.manage`) limits a company contact to some of the company's vessels (`src/auth/vessel-scope.ts`). The portal and client emails follow it; the main contact always covers all.

- Files (`src/files/`): the portal records a file's details with an application or finding response, then uploads its content to `PUT /v1/portal/:scheme/documents/:id/content` (form field `file`; PDF, JPEG, PNG, Word or Excel, checked by content, up to 16 MB, once only). The client downloads from the same path with GET; staff with `applications.view` from `GET /v1/documents/:id/content`, only in their workspaces. Downloads are always attachments with `nosniff`. `FILE_STORE=local` keeps files in `FILES_DIR` (default `.data/files`); `memory` is for tests. `s3` keeps them in the private bucket `FILES_BUCKET` (used on AWS).

- Documents around an audit: `PUT /v1/audits/:id/documents` `{ done?, notes? }` marks the agenda, note, report or letter as done today and keeps the staff notes.

Not yet: changes to the question bank and to ship and audit types, staff absences, and proposed audit dates.

## Run locally

From the top folder (no Docker needed: the development database is PostgreSQL running inside Node, PGlite):

```
npm install                                   # also generates the Prisma client
cp apps/api/.env.example apps/api/.env
npm run db:local --workspace @gaf/api         # terminal 1: database on port 5433, data in apps/api/.data
npm run db:setup --workspace @gaf/api         # terminal 2: apply migrations, then seed
npm run dev --workspace @gaf/api              # http://localhost:4000/v1/health
```

To call routes that need sign-in, set `SUPABASE_URL` in `.env` and link your Supabase user to a staff record (user id from Supabase: Authentication > Users):

```
npm run db:staff --workspace @gaf/api -- --user-id <uuid> --email you@example.org --name "Your Name" --roles admin --schemes sea,inland
```

Then send the console's access token as `Authorization: Bearer <token>`.

To add a person to a company that is already registered (until the console has a screen for it), invite the contact; their next portal sign-in with that email makes it Active:

```
npm run db:client --workspace @gaf/api -- --scheme sea --company "Meridian Gas Carriers" --email you@example.org --name "Your Name"
```

To copy the current staff list from Supabase (once, before the console switches over; safe to repeat):

```
npm run db:staff:import --workspace @gaf/api   # needs SOURCE_DATABASE_URL = Supabase connection string, in .env or the shell
```

To reset the administrator's own authenticator app (new phone, or the switch to another authenticator app), where Users and roles cannot be used. The next sign-in then shows a QR code to scan with Google Authenticator:

```
npm run db:staff:reset-2fa --workspace @gaf/api -- --email you@example.org   # needs SUPABASE_SERVICE_ROLE_KEY in .env
```

The built-in database is for development and tests only. To use a real PostgreSQL server, set `DATABASE_URL` and `DATABASE_POOL_MAX=10` in `.env`.

## Other commands

```
npm run test --workspace @gaf/api             # each test file gets a fresh in-memory database
npm run build --workspace @gaf/api
npm run db:migrate:new --workspace @gaf/api -- <name>   # after editing prisma/schema.prisma
npm run db:studio --workspace @gaf/api        # browse the data
```

The hand-written rules at the end of each migration (`20261204000000_init`, `20261208000000_clients`) are not in the Prisma schema. Keep them when you change the schema. A migration written by Prisma must have every name qualified with `"gaf".`, as in the existing ones; the tests apply the files directly.

## Register import

```
npm run db:import:register --workspace @gaf/api
```

Loads companies, ships, contacts, certificates and the ship waste register from `apps/api/data/register` (personal data, not in Git). Safe to repeat. It lists the records that need checking. The console reads them through `GET /v1/:scheme/companies`, `/vessels`, `/certificates`, `/ship-types` and, for Seagoing, `/ship-waste`.

## On AWS

ECS Fargate with PostgreSQL (RDS) and S3: `Dockerfile`, `infra/aws` and `docs/aws-setup-guide.md`. `@gaf/scoring-engine` runs here for the official score.
