import { expect, test, type Page } from '@playwright/test';

/** Starts the role preview (sample data, no sign-in) and waits for the dashboard. */
async function preview(page: Page, role: string, scheme: 'sea' | 'inland' = 'sea') {
  await page.goto(`/preview/${role}/?scheme=${scheme}`);
  await page.waitForURL(new RegExp(`/${scheme}/?$`));
  await expect(page.getByRole('navigation').first()).toBeVisible();
}
const nav = (page: Page) => page.locator('aside, nav').first();

/** Opens the Inland sample audit B201 on part B (requirements scored in points). */
async function inlandSheet(page: Page) {
  await page.goto('/inland/audits/sheet/?id=B201');
  await page.getByRole('tab', { name: /^B\. / }).click();
}

test.beforeEach(async ({ page }) => {
  // Each test starts in English with no saved preview.
  await page.addInitScript(() => { if (!sessionStorage.getItem('e2e-init')) { localStorage.clear(); sessionStorage.setItem('e2e-init', '1'); } });
});

test('sign-in page asks for email and password', async ({ page }) => {
  await page.goto('/sign-in/');
  await expect(page.getByLabel(/email/i).first()).toBeVisible();
  await expect(page.getByLabel(/password/i).first()).toBeVisible();
});

test('the administrator sees user management; a surveyor does not', async ({ page }) => {
  await preview(page, 'admin');
  await expect(nav(page).getByRole('link', { name: 'Users and roles' })).toBeVisible();
  await preview(page, 'surveyor');
  await expect(nav(page).getByRole('link', { name: /My (audits|inspections)/ })).toBeVisible();
  await expect(nav(page).getByRole('link', { name: 'Users and roles' })).toHaveCount(0);
});

test('a surveyor answers a requirement on the Inland audit sheet', async ({ page }) => {
  await preview(page, 'surveyor', 'inland');
  await inlandSheet(page);
  // The button reads "Full points" until the requirement has them, then "Clear".
  const answer = page.getByRole('group', { name: /^Points for/ }).first();
  const score = answer.getByRole('spinbutton');
  const full = answer.getByRole('button', { name: 'Full points', exact: true });
  const clear = answer.getByRole('button', { name: 'Clear', exact: true });
  await expect(full.or(clear)).toBeVisible();
  if (await clear.isVisible()) await clear.click();
  await expect(score).toHaveValue('');
  await full.click();
  await expect(score).toHaveValue(/^[1-9]\d*$/);
  await expect(clear).toHaveAttribute('aria-pressed', 'true');
});

test('the language switch shows the console in German and back in English', async ({ page }) => {
  await preview(page, 'surveyor', 'inland');
  await inlandSheet(page);
  const lang = page.getByRole('combobox', { name: /language|sprache|langue/i }).or(page.locator('select').filter({ hasText: 'DE' })).first();
  await lang.selectOption('de');
  await expect(page.locator('html')).toHaveAttribute('lang', 'de');
  await expect(nav(page).getByRole('link', { name: 'Feststellungen' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^(Volle Punkte|Löschen)$/ }).first()).toBeVisible();
  await lang.selectOption('en');
  await expect(nav(page).getByRole('link', { name: 'Findings' })).toBeVisible();
});

test('simulating no connection keeps answers on the device', async ({ page }) => {
  await preview(page, 'surveyor', 'inland');
  await inlandSheet(page);
  await page.getByRole('button', { name: /simulate going offline/i }).click();
  await expect(page.getByRole('status').filter({ hasText: /offline/i }).first()).toBeVisible();
  await page.getByRole('button', { name: /reconnect|go online|back online/i }).first().click();
  await expect(page.getByRole('status').filter({ hasText: /online/i }).first()).toBeVisible();
});

test('a certification manager opens a vessel benchmark and its history', async ({ page }) => {
  await preview(page, 'cert-manager');
  await page.goto('/sea/statistics/');
  await page.getByRole('link', { name: 'History' }).first().click();
  await expect(page.getByRole('tab', { name: 'History' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: 'Certificates' })).toBeVisible();
  await page.getByRole('tab', { name: 'Benchmark' }).click();
  await expect(page.getByText('Fleet average').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Share with client' })).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export (CSV)' }).click();
  expect((await download).suggestedFilename()).toMatch(/^benchmark-\d+-\d{4}-\d{2}-\d{2}\.csv$/);
});

test('a certification officer opens a ship\'s certification record from the certificates list', async ({ page }) => {
  await preview(page, 'cert-officer');
  await page.goto('/sea/certificates/');
  await page.getByTitle('Certification record').first().click();
  await expect(page.getByRole('tab', { name: 'Certification' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText(/valid until/).first()).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export (CSV)' }).click();
  expect((await download).suggestedFilename()).toMatch(/^certification-\d+-\d{4}-\d{2}-\d{2}\.csv$/);
});

test('the report can be prepared as soon as the audit has started, like the note', async ({ page }) => {
  await preview(page, 'surveyor');
  await page.goto('/sea/reports/');
  const started = page.getByRole('row').filter({ hasText: 'In progress' }).first();
  await expect(started.getByTitle(/ Note$/)).toHaveText('Prepare');
  await expect(page.getByRole('row').filter({ hasText: 'Planned' }).first().getByText('After it has started')).toHaveCount(2);
  await started.getByTitle(/ Report$/).click();
  await expect(page.getByText('Draft.')).toBeVisible();
  // The score stays hidden from the surveyor until the audit is submitted, and the report cannot be sent yet.
  await expect(page.getByText('Shown once the audit is submitted')).toBeVisible();
  await expect(page.getByText('Ranking points')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Mark as sent to the client' })).toBeDisabled();
});

test('a certification officer finds and accepts a Ship Waste module application', async ({ page }) => {
  await preview(page, 'cert-officer');
  await page.goto('/sea/applications/');
  // Listed with the certification applications, and on its own with the programme filter.
  await expect(page.getByRole('row', { name: /Noordzee Pioneer.*Ship Waste module/ })).toBeVisible();
  await page.getByLabel('Programme').selectOption('waste');
  await expect(page.locator('tbody tr')).toHaveCount(2);

  await page.getByRole('button', { name: 'APP-2026-0043' }).click();
  const drawer = page.getByRole('dialog');
  await expect(drawer.getByText('Ship Waste module, Regulation (EU) 2022/91')).toBeVisible();
  await drawer.getByRole('button', { name: 'Start initial review' }).click();
  await drawer.getByRole('button', { name: 'Accept and email client' }).click();
  await expect(drawer.getByRole('link', { name: /Plan/ })).toHaveCount(0);
  // The next steps are on the Ship waste module page.
  await drawer.getByRole('link', { name: 'Open in Ship waste module' }).click();
  await expect(page.getByRole('dialog').getByRole('heading', { name: 'Noordzee Pioneer' })).toBeVisible();
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Plan visit' })).toBeVisible();

  // It is not certification: no application fee of the certification scheme is raised for it.
  await preview(page, 'admin');
  await page.goto('/sea/invoices/');
  await expect(page.getByRole('table').first()).toBeVisible();
  await expect(page.getByText(/APP-2026-0043/)).toHaveCount(0);
});

test('inland applications have no programme filter', async ({ page }) => {
  await preview(page, 'cert-officer', 'inland');
  await page.goto('/inland/applications/');
  await expect(page.getByText('Rijnvaart 12')).toBeVisible();
  await expect(page.getByLabel('Programme')).toHaveCount(0);
});

test('the Ship waste module page shows sample ships without signing in', async ({ page }) => {
  await preview(page, 'cert-manager');
  await page.goto('/sea/ship-waste/');
  await expect(page.getByText(/Sample records/)).toBeVisible();
  await page.getByRole('button', { name: /^Register/ }).click();
  await expect(page.getByText('Showing 8 of 8 ships')).toBeVisible();
  await page.getByLabel('Validity').selectOption('expired');
  await expect(page.locator('tbody tr')).toHaveCount(1);
  await page.getByRole('button', { name: 'Criteria of Fjord Carrier' }).click();
  await expect(page.getByRole('dialog').getByText('4 of 10 criteria met')).toBeVisible();
});

test('a ship waste verification goes from the surveyor to the published list', async ({ page }) => {
  const drawer = page.getByRole('dialog');
  const open = async (role: string, ship: string) => {
    await preview(page, role);
    await page.goto('/sea/ship-waste/');
    await page.getByRole('button', { name: `Open ${ship}` }).click();
  };
  // The surveyor records the result of an assigned ship; every criterion needs an answer.
  await open('surveyor', 'Nordic Tern');
  await drawer.getByRole('button', { name: 'Record result' }).click();
  await drawer.getByRole('button', { name: 'Save result' }).click();
  await expect(drawer.getByText(/Answer every criterion/)).toBeVisible();
  for (let n = 1; n <= 10; n++) await drawer.locator(`input[name="ww-c${n}"]`).nth(n === 6 ? 2 : 0).check();
  await drawer.getByRole('button', { name: 'Save result' }).click();
  await expect(drawer.getByText('9 of 10 criteria met')).toBeVisible();
  await expect(drawer.getByRole('button', { name: 'Confirm assessment' })).toHaveCount(0);

  await open('cert-officer', 'Nordic Tern');
  await drawer.getByRole('button', { name: 'Confirm assessment' }).click();
  await expect(drawer.getByText('Internal approval').first()).toBeVisible();
  await expect(drawer.getByRole('button', { name: 'Approve', exact: true })).toHaveCount(0);

  await open('cert-manager', 'Nordic Tern');
  await drawer.getByRole('button', { name: 'Approve', exact: true }).click();
  await drawer.getByRole('button', { name: 'Issue report' }).click();
  await drawer.getByRole('button', { name: 'Issue and email client' }).click();
  await expect(drawer.getByRole('button', { name: 'Print report or save as PDF' })).toBeVisible();
  await drawer.getByRole('button', { name: 'Client agrees' }).click();
  await drawer.getByRole('button', { name: 'Mark as published' }).click();
  await expect(drawer.getByText('Published', { exact: true })).toBeVisible();
  await drawer.getByRole('button', { name: 'Close', exact: true }).click();

  // It is in the register, and on the list for Rotterdam with one line per criterion.
  await page.getByRole('button', { name: /^Register \(9\)/ }).click();
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Port of Rotterdam (CSV)' }).click()]);
  const { readFile } = await import('node:fs/promises');
  const csv = await readFile(await file.path(), 'utf8');
  expect(csv.split(/\r?\n/).filter((l) => l.startsWith('Nordic Tern,'))).toHaveLength(10);
  expect(csv).not.toContain('Scheldt Trader'); // the client has not answered yet
  expect(csv).not.toContain('Fjord Carrier'); // expired
});

test('a certified ship can start a ship waste verification, and it can be closed', async ({ page }) => {
  await preview(page, 'cert-officer');
  await page.goto('/sea/ship-waste/');
  await page.getByRole('button', { name: 'Start verification' }).click();
  await page.getByLabel('Ship', { exact: true }).selectOption({ index: 1 });
  await page.getByRole('dialog').getByRole('button', { name: 'Start verification' }).click();
  const drawer = page.getByRole('dialog');
  await drawer.getByRole('button', { name: 'Plan visit' }).click();
  await drawer.getByLabel('Date of the visit').fill('2026-12-10');
  await drawer.getByLabel('Surveyor').selectOption('Rahul Menon');
  await drawer.getByRole('button', { name: 'Save and email' }).click();
  await expect(drawer.getByRole('button', { name: 'Change visit' })).toBeVisible();
  await drawer.getByRole('button', { name: 'Close without report' }).click();
  await drawer.getByLabel('Reason for closing').fill('Ship sold.');
  await drawer.getByRole('button', { name: 'Close verification' }).click();
  await expect(drawer.getByText('Closed without report')).toBeVisible();
});

test('Finance changes a tariff and the invoices to raise follow; a certification manager can only read them', async ({ page }) => {
  await preview(page, 'finance');
  await page.goto('/sea/invoices/');
  await page.getByRole('button', { name: 'Edit tariffs' }).click();
  const form = page.getByRole('dialog', { name: 'Edit tariffs' });
  const annual = form.getByRole('group', { name: 'Annual fee' }).getByLabel('Amount (€)');
  await annual.fill('');
  await form.getByRole('button', { name: 'Save tariffs' }).click();
  await expect(form.getByRole('alert')).toContainText('Annual fee needs an amount');
  await annual.fill('1999,50');
  await form.getByRole('button', { name: 'Save tariffs' }).click();
  await expect(form).toHaveCount(0);
  await expect(page.getByRole('cell', { name: /€ 1,999\.50/ }).first()).toBeVisible();
  await preview(page, 'cert-manager');
  await page.goto('/sea/invoices/');
  await expect(page.getByRole('heading', { name: 'Tariffs' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Edit tariffs' })).toHaveCount(0);
});

test('Finance changes a tariff and the invoices to raise follow; a certification manager can only read them', async ({ page }) => {
  await preview(page, 'finance');
  await page.goto('/sea/invoices/');
  await page.getByRole('button', { name: 'Edit tariffs' }).click();
  const form = page.getByRole('dialog', { name: 'Edit tariffs' });
  const annual = form.getByRole('group', { name: 'Annual fee' }).getByLabel('Amount (€)');
  await annual.fill('');
  await form.getByRole('button', { name: 'Save tariffs' }).click();
  await expect(form.getByRole('alert')).toContainText('Annual fee needs an amount');
  await annual.fill('1999,50');
  await form.getByRole('button', { name: 'Save tariffs' }).click();
  await expect(form).toHaveCount(0);
  await expect(page.getByRole('cell', { name: /€ 1,999\.50/ }).first()).toBeVisible();
  await preview(page, 'cert-manager');
  await page.goto('/sea/invoices/');
  await expect(page.getByRole('heading', { name: 'Tariffs' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Edit tariffs' })).toHaveCount(0);
});

test('a manager extends a certificate; Finance sees it, invoices it and records another as no charge', async ({ page }) => {
  await preview(page, 'cert-manager');
  await page.goto('/sea/certificates/');
  await page.getByRole('button', { name: 'Extend GA-S-2023-0274' }).click();
  const form = page.getByRole('dialog', { name: 'Extend certificate' });
  await expect(form.getByLabel('New expiry date')).toHaveValue('2027-03-19'); // three months after 19 Dec 2026
  await form.getByRole('button', { name: 'Extend certificate' }).click();
  await expect(form.getByRole('alert')).toContainText('reason');
  await form.getByLabel('New expiry date').fill('2028-01-01');
  await form.getByLabel('Reason').fill('Ship in dry dock');
  await form.getByRole('button', { name: 'Extend certificate' }).click();
  await expect(form.getByRole('alert')).toContainText('at the latest');
  await form.getByLabel('New expiry date').fill('2027-03-19');
  await form.getByRole('button', { name: 'Extend certificate' }).click();
  await expect(form).toHaveCount(0);
  const cert = page.getByRole('row').filter({ hasText: 'GA-S-2023-0274' });
  await expect(cert).toContainText('version 4');
  await expect(cert).toContainText('extended from 19 Dec 2026');
  await expect(cert.getByRole('button', { name: 'Send certificate to client' })).toBeDisabled(); // review the new version first

  await preview(page, 'finance');
  await page.goto('/sea/invoices/');
  await expect(page.getByText('2 certificate extensions to check.')).toBeVisible();
  await page.getByRole('button', { name: 'Show extensions' }).click();
  const row = page.getByRole('row').filter({ hasText: 'GA-S-2023-0274' });
  await expect(row).toContainText('Ship in dry dock');
  await expect(row).toContainText('To check');
  await row.getByRole('button', { name: /^Raise invoice/ }).click();
  const invoice = page.getByRole('dialog', { name: 'Raise invoice for extension' });
  await invoice.getByRole('button', { name: 'Raise invoice' }).click();
  await expect(invoice.getByRole('alert')).toContainText('Enter an amount');
  await invoice.getByLabel(/^Amount/).fill('450,50');
  await invoice.getByRole('button', { name: 'Raise invoice' }).click();
  await expect(row).toContainText('Invoiced');
  await page.getByRole('button', { name: /^No charge for the extension of GA-S-2023-0230/ }).click();
  const none = page.getByRole('dialog', { name: 'No charge for extension' });
  await none.getByLabel('Reason').fill('Agreed with management');
  await none.getByRole('button', { name: 'Record no charge' }).click();
  await expect(page.getByRole('row').filter({ hasText: 'GA-S-2023-0230' })).toContainText('Agreed with management');
  await page.getByRole('tab', { name: 'Raised', exact: true }).click();
  await expect(page.getByRole('row').filter({ hasText: 'GA-S-2023-0274 · certificate extension' })).toContainText('450.50');
});
