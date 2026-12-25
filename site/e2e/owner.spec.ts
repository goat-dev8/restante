import { expect, type Page, test } from '@playwright/test';

/** The practice office has the same contracts and an authority that this page plays. So a test can be an owner too. */
const name = () => `shop-${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}.example`;
async function claim(page: Page, site: string, keeper = '') {
  await page.goto(`/practice/collect?for=${site}`);
  const box = page.getByLabel(/Who keeps the account/);
  await expect(page.locator('.hole__tag')).toContainText('$');
  if (!(await box.isVisible())) await page.locator('summary', { hasText: /papers/ }).click();
  if (keeper) await box.fill(keeper);
  await page.getByRole('button', { name: 'Show practice papers' }).click();
}

test('an owner collects, pays from the account of the website, and sends an invoice', async ({ page }) => {
  const site = name();
  await page.goto('/practice/');
  await page.getByLabel('Web address').fill(site);
  await expect(page.getByText('Nobody has collected here yet')).toBeVisible();
  await page.getByRole('button', { name: 'Post it' }).click();
  await page.getByRole('link', { name: 'Now be the owner' }).click();
  await claim(page, site);
  await expect(page.getByText('Accepted')).toBeVisible();
  await page.goto('/practice/sent');
  await expect(page.locator('.cell').getByText('Collected').first()).toBeVisible();

  await page.goto(`/practice/collect?for=${site}`);
  await expect(page.locator('.own__sum')).toHaveText('$5');
  await page.getByLabel('Pay from it to').fill('supplier.example');
  await page.locator('.own__pay').getByLabel('Dollars').fill('2');
  await page.locator('.own__pay').getByRole('button', { name: 'Pay' }).click();
  await expect(page.getByText(`${site} paid supplier.example $2.`)).toBeVisible();
  await expect(page.locator('.own__sum')).toHaveText('$3');
});

test('somebody who takes over a website has to wait, and its owner can object', async ({ page }) => {
  const site = name();
  await claim(page, site);
  await expect(page.getByText('Accepted')).toBeVisible();
  // The same visitor plays the thief: new papers, for an account that is not theirs.
  await claim(page, site, 'GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWN7');
  await expect(page.getByText('Wait 2 minutes')).toBeVisible();
  await page.goto(`/practice/collect?for=${site}`);
  await expect(page.getByRole('heading', { name: 'Was that not you?' })).toBeVisible();
  await page.getByRole('button', { name: /^Object/ }).click();
  await expect(page.getByText('You have objected')).toBeVisible();
  // Fresh papers of the owner end it.
  await claim(page, site);
  await expect(page.getByText('Accepted')).toBeVisible();
});
