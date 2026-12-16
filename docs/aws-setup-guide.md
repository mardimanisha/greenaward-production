# AWS setup for production

The API and all data run on AWS. The console and portal stay on Vercel, and Supabase is used only for signing in. 

```
Browser -> console (Vercel) -> CloudFront (HTTPS) -> load balancer (private) -> API (ECS Fargate)
                                                                                 |-> PostgreSQL (RDS, private, encrypted, daily backups)
                                                                                 |-> documents (S3, private)
```

Everything is created from the files in `infra/aws/`. AWS is used for production only. The preview site shows sample data and needs no AWS.

**Rough cost:** about $60 a month in US dollars (load balancer, API and database in about equal parts). This is an estimate, not a quote; check it with the [AWS Pricing Calculator](https://calculator.aws/) and set a budget alert under Billing > Budgets.

## 1. AWS account (once)

1. Create the account at aws.amazon.com and choose the **paid** plan. The free plan may limit database backups.
2. Turn on two-step sign-in (MFA) for the root user, then stop using the root user.
3. In IAM, create a user for yourself with console access, the policy `AdministratorAccess`, and MFA.
4. In PowerShell, sign in with that user. A browser window opens:

```powershell
aws login --profile gaf
```

5. In every PowerShell window you use for the steps below, run these three lines first:

```powershell
$env:AWS_PROFILE = 'gaf'
```

```powershell
Set-ExecutionPolicy -Scope Process Bypass
```

```powershell
cd Z:\greenawards\production\infra\aws
```

The region is Frankfurt (`eu-central-1`), set in `infra/aws/settings/common.json`. Change it there **before** the next step if you want another one; it cannot be moved afterwards.

## 2. First part (once)

```powershell
.\deploy-platform.ps1
```

It prints two values. Put them in GitHub under Settings > Secrets and variables > Actions > **Variables**: `AWS_ACCOUNT_ID` and `AWS_REGION`. No AWS key is stored in GitHub.

## 3. Put the code on the main branch (once)

GitHub only shows the **Deploy API** button when `.github/workflows/deploy-api.yml` is on `main`. Commit this work and merge it to `main`.

## 4. Fill in the settings

Use a Supabase project that is only for production, so a test account can never sign in. Then fill in `infra/aws/settings/production.json`:

| Setting | Where it comes from |
|---|---|
| `SupabaseUrl`, `SupabaseAnonKey` | Supabase > Project Settings > API. Both are public values |
| `ConsoleUrl`, `PortalUrl` | The Vercel addresses, without `/` at the end |
| `StaffTwoFactor` | `on` or `off`; the console needs the same setting |
| `MailTransport` | Leave `log` until step 10; `smtp` sends real email |
| `AlertEmail` | Optional. Gets an email when the API is down or the database is almost full |

In Supabase, under Authentication > URL Configuration, add the console and portal addresses. Never put a password or secret key in these files.

## 5. Publish the API

GitHub > Actions > **Deploy API** > Run workflow, on the `main` branch. The first time it only publishes the image and says production does not exist yet. That is correct. AWS refuses other branches.

## 6. Create production (20 to 30 minutes)

```powershell
.\deploy-production.ps1
```

It prints the API address. Open `<address>/v1/health`; it should say `"database":"ok"`. The database tables and checklists are created by themselves.

## 7. Fill in the secrets

AWS website > Secrets Manager > the secret described as `Green Award production: Supabase service role key and mail sign-in` > Retrieve secret value > Edit:

- `SUPABASE_SERVICE_ROLE_KEY`: Supabase > Project Settings > API keys. Needed for staff invitations.
- `SMTP_USER` and `SMTP_PASS`: see step 10.

Leave what you do not have as `not-set`. Run **Deploy API** again so the API reads the new values. The database password is made by AWS; nobody needs it.

## 8. Load the register

Companies, ships, contacts, certificates and the ship waste register, from `apps/api/data/register` on this computer:

```powershell
.\import-register.ps1
```

It shows how many records were added and which ones need checking. Running it again adds nothing twice. The files contain personal data: they are not in Git, and are removed from AWS after the import (old versions within days).

## 9. First administrator and the console

1. Supabase > Authentication > Users > Add user, with your work email. Copy the user's UUID.
2. Make that user an administrator:

```powershell
.\run-task.ps1 scripts/staff.ts --user-id "<uuid>" --email "<your email>" --name "<your name>" --roles admin --schemes "sea,inland"
```

3. Vercel > the production project > Settings > Environment Variables:

| Variable | Value |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | same as `SupabaseUrl` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | same as `SupabaseAnonKey` |
| `NEXT_PUBLIC_API_URL` | the API address from step 6 |
| `NEXT_PUBLIC_STAFF_2FA` | `on` only when `StaffTwoFactor` is `on` |

4. Redeploy on Vercel, sign in, and check Ships, Companies and Certificates.

The Vercel project uses root directory `production/apps/web`. Until `NEXT_PUBLIC_API_URL` is set, the site opens on the role picker with sample data. Once it is set, the site opens on the sign-in page and the role picker is off.

## 10. Real email

1. Amazon SES > verify the domain `greenaward.org` (GAF adds the DNS records), then ask AWS for production access.
2. SES > SMTP settings > create SMTP credentials. Put them in the secret (step 7).
3. Set `"MailTransport": "smtp"` in `settings/production.json` and run `.\deploy-production.ps1`.

## Day to day

| To do | How |
|---|---|
| Release a new API version | GitHub > Actions > Deploy API. A version that does not start is rolled back |
| Change a setting | Edit `settings/production.json`, run `deploy-production.ps1` |
| Read the log | CloudWatch > Log groups > `/gaf/production/api` (kept 30 days) |
| Restore data | RDS > the database > Restore to point in time. Backups are kept 14 days |
| Reset an authenticator app | `.\run-task.ps1 scripts/reset-authenticator.ts --email "<email>"` |

## If something goes wrong

| Message | Meaning |
|---|---|
| `InvalidClientTokenId` or "session expired" | Run `aws login --profile gaf` and set `$env:AWS_PROFILE` again |
| GitHub: "Not authorized to perform sts:AssumeRoleWithWebIdentity" | It was started from a branch other than `main`, a variable is wrong, or the repository was renamed or moved (update `githubSubject` in `common.json`, run `deploy-platform.ps1`) |
| Creating `Distribution` or `VpcOrigin` fails on a new account | AWS still has to verify the account. Open a support case, then delete the failed stack and try again |
| The stack stops at `Service` | The API did not start. Read the log group; usually a wrong setting |

Deleting the stack keeps the documents, the secrets and a last database snapshot. The database is also protected from deletion.
