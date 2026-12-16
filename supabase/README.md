# Supabase: sign-in and database

The GAF console and the Client Portal sign in through Supabase Auth when these are set in
`apps/web/.env.local` and `apps/portal/.env.local`:

```
NEXT_PUBLIC_SUPABASE_URL=https://<project>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon / publishable key>
```

Without them, both apps keep the built-in mock sign-in.

## How sign-in works

- Email and password, then a 6-digit code from an authenticator app (Supabase MFA, TOTP).
  People connect the app on their first sign-in, or while accepting an invitation.
- **Staff accounts live in the Green Award API** (`apps/api`, table `gaf.staff`), not in Supabase. Supabase only
  checks the password and the authenticator code; the API checks the account on every request.
  There is no staff sign-up: only the administrator creates accounts and assigns roles, by inviting people on
  **Users and roles**. Invitations carry a random one-time token, valid for 7 days.
- **No email confirmation for staff.** Every staff address is inside the company, so turn **Confirm email** off in
  Supabase (Authentication → Sign In / Providers → Email). Accepting an invitation then signs the person in at once.
- Client Portal accounts (ship companies) are Supabase users with `audience = client`; they get no staff account.

## The API's tables in the Supabase database

Until AWS is set up, the API keeps its data in the Supabase database, in its own schema `gaf`. Supabase's automatic
table API does not expose that schema, so browsers cannot read it directly; only the API can. Moving to AWS later
means changing `DATABASE_URL`, not the screens.

1. **Connect** (top of the dashboard) → **Connection string** → **Session pooler**. Copy it and add `?sslmode=require`.
2. In `apps/api/.env`: `DATABASE_URL=<that string>` and `DATABASE_POOL_MAX=10`, plus `SUPABASE_URL=https://<project>.supabase.co`.
   Never commit this file.
3. From the top folder: `npm run db:setup --workspace @gaf/api` (creates schema `gaf` and its tables, then loads GAF's checklists).
4. Copy the existing staff list once: put the same connection string in `SOURCE_DATABASE_URL`, then
   `npm run db:staff:import --workspace @gaf/api`. Safe to run again.
5. In `apps/web/.env.local`: `NEXT_PUBLIC_API_URL=http://localhost:4000`. Start the API (`npm run dev --workspace @gaf/api`)
   and the console, and sign in.
6. Once sign-in, sign-up, an invitation and Users and roles have been tried, run `retire-staff-after-api-switch.sql`
   in the SQL Editor. It stops the old sign-up trigger and keeps the old table, renamed, in case it is needed.

## One-time setup

1. Create a project at supabase.com. Region: **Central EU (Frankfurt)**, for GDPR.
2. New projects: skip the files in `migrations/` and `seed.sql`; they set up the old staff table, now replaced by the API. Follow *The API's tables in the Supabase database* above.
3. **Authentication → URL Configuration**: Site URL `http://localhost:3000`; add redirect URLs
   `http://localhost:3000/**` and `http://localhost:3001/**` (later also the live addresses).
4. **Authentication → Sign In / Providers → Email**: keep *Confirm email* on for real use. Supabase's built-in
   mail sender only sends a few emails per hour; connect your own SMTP (later AWS SES) before inviting many people.
   For a quick local trial you can switch it off.
5. **Authentication → Multi-Factor**: make sure *TOTP (App Authenticator)* is enabled (it is by default).
6. Put the URL and anon key in both `.env.local` files and restart the dev servers.

## First administrator

Nobody can make themselves administrator through the website or the API. In Supabase, add the administrator's
email under **Authentication → Users → Add user** (tick *Auto Confirm User*), copy the user id, then run once:

```
npm run db:staff --workspace @gaf/api -- --user-id <uuid> --email <administrator email> --name "<name>" --roles admin --schemes sea,inland
```

If the staff list was imported (step 4 above), the administrator is already there.
Then sign in on `/sign-in/`; the first sign-in asks to connect an authenticator app.

## Lost authenticator

In **Authentication → Users**, open the user and remove their MFA factor; they connect a new app at the next sign-in.
