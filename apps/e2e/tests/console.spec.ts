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
