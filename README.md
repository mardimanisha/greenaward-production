# Green Award production

Everything needed to run and publish the platform is in this folder; it uses no other folder.

Seagoing and Inland certification platform for the Green Award Foundation.
One monorepo for the staff console, Client Portal, field app, API and public website, plus shared packages.

## Structure

```
./
├─ apps/
│  ├─ web/                    GAF staff console, Phase 1 (Next.js + TypeScript)
│  │  ├─ public/
│  │  │  ├─ brand/            Green Award logo and icon
│  │  │  ├─ data/             GAF checklist data (imported from GAF's Excel checklists)
│  │  │  └─ manifest.webmanifest   installable web app (PWA)
│  │  └─ src/
│  │     ├─ app/              routes (App Router)
│  │     │  ├─ page.tsx               → opens /sea
│  │     │  ├─ (auth)/                sign-in, staff sign-up (/sign-up/), code, password reset, accept invite (/invite/?token=)
│  │     │  └─ (workspace)/[scheme]/  /sea and /inland
│  │     │     ├─ layout.tsx          workspace shell (sidebar, top bar)
│  │     │     ├─ page.tsx            dashboard
│  │     │     ├─ audits/             list · new · sheet?id=
│  │     │     ├─ findings/
│  │     │     ├─ applications/       ships and companies waiting for approval
│  │     │     ├─ ships/  types/      register and reference
│  │     │     └─ admin/              questions · builder?from= · checklists · matrix · users
│  │     ├─ features/         one folder per area: dashboard, audits, findings, applications, register, admin, staff-access
│  │     ├─ components/       shared UI: Icon, PageHead, charts, Loader, shell/*
│  │     ├─ lib/              data store, schemes config, routes, formatting, seed data, theme
│  │     └─ styles/           shell, dashboard, audits, admin, responsive (base and account styles come from @gaf/ui)
│  ├─ portal/                 Client Portal, Phase 2 (Next.js): sign-up, sign-in and the /sea and /inland client workspaces
│  │                          (overview, applications and apply form, fleet, audits/inspections, findings, certificates,
│  │                          invoices, GHG/CO₂ reporting, requirements, organisation; sample data in src/lib/data.ts)
│  ├─ mobile/                 React Native (Expo) field app (planned)
│  ├─ api/                    NestJS API (started: health check)
│  └─ site/                   public website, Phase 1C (planned)
├─ packages/
│  ├─ checklist-schema/       shared types: questions, checklists, audits, answers
│  ├─ scoring-engine/         shared scoring for web, field app and API (with tests)
│  ├─ auth/                   account validation and auth service (mock until Cognito / Entra ID)
│  ├─ ui/                     brand, tokens, base styles, form components, account screens
│  ├─ offline-sync/           offline storage and sync (planned)
│  └─ translations/           EN, DE, FR (planned)
└─ .github/workflows/ci.yml     lint, type check, test and build on every pull request
```

## Commands

Run from the repository root (Node 20.9 or later):

| Command | What it does |
|---|---|
| `npm install` | Install all workspaces |
| `npm run dev` | Start the staff console (http://localhost:3000) and the Client Portal (http://localhost:3001) |
| `npm run dev:web` / `npm run dev:portal` | Start just one of them |
| `npm run build` | Build everything; each app is exported to its own `out/` folder |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript checks in every package |
| `npm run test` | Unit tests (scoring engine, account validation) |

## How the web app is put together

- **Workspaces.** `/sea` and `/inland` are the same pages with a different scheme. `src/lib/schemes.ts` holds each team's ship types, audit types, wording and accent colour.
- **Data.** Signed in, everything comes from the API (`src/lib/api-data.ts`). In the role preview `src/lib/platform.tsx` loads the GAF checklist data and keeps sample records in the browser.
- **Scoring.** All scoring lives in `@gaf/scoring-engine`, so the web app, field app and API give the same result.
- **Static export.** The app builds to plain files (`apps/web/out`) for Vercel. Record ids are passed as query parameters (for example `/sea/audits/sheet/?id=A102`) so every page can be pre-built.

## Accounts

| | GAF staff console (`apps/web`) | Client Portal (`apps/portal`) |
|---|---|---|
| Who | Green Award staff | Ship companies and vessel operators |
| New accounts | They request an account at `/sign-up/` and choose **Sign up as** (a role) and their workspaces (Seagoing, Inland or both). The request shows under **Access requests** on **Users and roles**, where an administrator approves it (and can change the role or workspaces) or declines it. Administrators can also invite staff; they open `/invite/?token=…` and set a password and an authenticator app | They sign up at `/sign-up/` (organisation, contact person, password), confirm their email, then Green Award checks the organisation |
| Who can sign in | Only approved (active) staff. Pending, declined, not-yet-accepted and deactivated accounts get a clear message instead | Confirmed accounts |
| After sign-in | The console is protected: signed-out visitors go to `/sign-in/`. The signed-in person sees only the workspaces they were approved for, and admin pages only with the Administrator role | Portal home |
| Sign-in | Email + password, then a 6-digit code | Email + password, then a 6-digit code |

Both apps use `@gaf/auth` (one `AuthService` interface) and the shared screens in `@gaf/ui`. Sign-in uses Supabase Auth (password plus authenticator-app code) when `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` are set in each app's `.env.local`; see `supabase/README.md` for the one-time setup. Without them the apps use a built-in mock. Mock behaviour for testing: any 12+ character password works, any 6-digit code except `000000` works, and emails ending in `@taken.test` count as already registered. In the console, only staff on **Users and roles** with status Active can sign in; the only administrator is the address set by `ADMIN_EMAIL` in `apps/web/src/lib/staff.ts`; the Administrator role cannot be given to anyone else. Staff accounts and requests are kept in the browser (`apps/web/src/lib/staff.ts`) and handed to the mock by `apps/web/src/lib/auth-setup.tsx`.

Still to do with the real service: the API checks approval and returns the user's roles with the session (replace `readStaff` / `findStaff` and delete `auth-setup.tsx`), emails staff when a request is approved, and protects the portal pages behind sign-in.

## Deploying

- **API and data: AWS.** Files in `infra/aws`, steps in `docs/aws-setup-guide.md`. The **Deploy API** workflow runs from the `greenaward` repository, the only one AWS trusts.
- **Vercel:** import the repository, choose Next.js, set the root directory to `apps/web` and keep "Include files outside the root directory" on. No environment variables are needed at first: the site opens on the role picker with sample data, and on the sign-in page once `NEXT_PUBLIC_API_URL` is set. The client portal is a second project with root directory `apps/portal`. Set `NEXT_PUBLIC_PORTAL_URL` on the console to the portal's sign-in address.
