# @gaf/e2e: browser tests

Playwright tests of the staff console and the Client Portal. They use the console's **role preview** (sample data, no sign-in) and the portal's public pages, so they need no accounts, passwords or authenticator codes.

```
npm run e2e
```

- Uses the dev servers on 3000 and 3001 if they are running, otherwise starts them.
- Browser: Microsoft Edge by default (already on Windows). `E2E_CHANNEL=chrome` for Chrome, or `E2E_CHANNEL=bundled` with `npx playwright install chromium` (Linux CI).
- Report of the last run: `npm run e2e:report --workspace @gaf/e2e`.

Covered: console sign-in page; administrator vs surveyor menus; answering a requirement on the Inland audit sheet; the EN/DE language switch; simulated offline and back online; portal sign-in and registration pages.

Not covered yet: flows against the real API with real sign-ins (staff approval, portal apply with file upload). These need test accounts on a test Supabase project with the authenticator step handled by the test (a TOTP secret for a test user), which Green Award has to set up. The API side of those flows is covered by the API tests (`npm run test --workspace @gaf/api`).
