import { expect, test } from '@playwright/test';

test('a changed invoice was never sent', async ({ page }) => {
  await page.goto('/invoice');
  await page.getByRole('button', { name: /another account/ }).click();
  await expect(page.getByText('Never sent')).toBeVisible();
});

test('a card pays the website on it and nobody else', async ({ page }) => {
  await page.goto('/card');
  await page.getByLabel('Website', { exact: true }).first().fill('api.example.com');
  await page.getByRole('checkbox').first().check();
  await page.getByRole('button', { name: 'Make the card' }).click();
  await expect(page.getByRole('heading', { name: 'Try to misuse it' })).toBeVisible({ timeout: 80_000 });
  const pay = async (site: string, dollars: string, mark: string, says: string) => {
    await page.getByLabel('Pay this website with the card').fill(site);
    await page.getByLabel('Dollars', { exact: true }).fill(dollars);
    await page.getByRole('button', { name: 'Pay', exact: true }).click();
    await expect(page.getByRole('status').getByText(mark)).toBeVisible();
    await expect(page.getByRole('status').getByText(says)).toBeVisible();
  };
  await pay('api.example.com', '2', 'Paid', '$2 is in the account of api.example.com');
  await pay('evil.example.com', '1', 'Refused', 'not on the card');
  await pay('api.example.com', '4', 'Refused', 'more than is left');
  await pay('example.org', '1', 'Refused', 'Nobody has proved this website');
});

test('many websites with one signature', async ({ page }) => {
  await page.goto('/many');
  await page.getByRole('button', { name: 'Fill in an example' }).click();
  await page.getByRole('button', { name: /Post \d letters/ }).click();
  await expect(page.getByText(/^\d letters are posted$/)).toBeVisible({ timeout: 80_000 });
});

test('a page that cannot load says so', async ({ page }) => {
  await page.goto('/');
  await page.route('**/assets/CardPage*', (r) => r.abort());
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Card' }).click();
  await expect(page.getByRole('heading', { name: 'This page did not arrive.' })).toBeVisible();
});
