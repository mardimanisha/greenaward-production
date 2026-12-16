import { expect, test } from '@playwright/test';

test('portal sign-in page renders', async ({ page }) => {
  await page.goto('/sign-in/');
  await expect(page.getByLabel(/email/i).first()).toBeVisible();
  await expect(page.getByLabel(/password/i).first()).toBeVisible();
});

test('registration offers the Seagoing and Inland programmes', async ({ page }) => {
  await page.goto('/register/');
  await expect(page.getByText(/seagoing/i).first()).toBeVisible();
  await expect(page.getByText(/inland/i).first()).toBeVisible();
});

test('registration offers the Ship Waste module form', async ({ page }) => {
  await page.goto('/register/');
  await page.getByRole('link', { name: /ship waste module/i }).click();
  await expect(page).toHaveURL(/\/register\/ship-waste\/$/);
  await expect(page.getByLabel('Relation to the ship')).toBeVisible();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByText(/choose the applicant.s relation to the ship/i).first()).toBeVisible();
});
