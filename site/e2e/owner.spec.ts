import { expect, type Page, test } from '@playwright/test';

/** The practice office has the same contracts and an authority that this page plays. So a test can be an owner too. */
/** An account on the test network that can hold these dollars. */
const FRIEND = 'GBEPRRC2YALX36UVYQZK2RK2DEV3OXUGMGRU6HDJXY5LPEEY7DOHOSHK';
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
  const pay = async (to: string, says: string) => {
    await page.getByLabel('Pay from it to').fill(to);
    await page.locator('.own__pay').getByLabel('Dollars').fill('2');
    await page.locator('.own__pay').getByRole('button', { name: 'Pay' }).click();
    await expect(page.getByText(says)).toBeVisible();
  };
  // A payment from here cannot come back, so it is as careful as the first page, and more.
  await pay('nobody-here.example', 'Nobody has shown papers for nobody-here.example');
  await pay('paypa1.com', 'This is not paypal');
  await pay('аpple.com', 'letters of another alphabet');
  await pay(FRIEND, `${site} paid ${FRIEND} $2.`);
  await expect(page.locator('.own__sum')).toHaveText('$3');

  await page.getByRole('link', { name: 'Register an invoice' }).click();
  await page.getByRole('button', { name: 'Make a sample invoice' }).click();
  await page.getByRole('button', { name: 'Register it' }).click();
  await page.getByRole('button', { name: 'Show it with another account number' }).click();
  await expect(page.getByText('Not registered')).toBeVisible();
  await page.goBack();
});

test('an invoice goes the whole way: registered, checked, confirmed by a person, paid', async ({ page }) => {
  const site = name();
  await claim(page, site);
  await expect(page.getByText('Accepted')).toBeVisible();
  await page.goto(`/practice/invoice?do=register&for=${site}`);
  await page.getByRole('button', { name: 'Make a sample invoice' }).click();
  await page.getByRole('button', { name: 'Register it' }).click();
  await page.getByRole('button', { name: 'Now be the customer' }).click();
  await expect(page.locator('.answer .rubber')).toHaveText('Registered');
  await page.getByRole('button', { name: 'Yes, that is them' }).click();
  await expect(page.locator('.answer .rubber')).toHaveText('Real');
  await page.getByRole('button', { name: `Pay ${site} $24` }).click();
  await expect(page.locator('.answer .rubber')).toHaveText('Paid');

  // Another one was a mistake, and its sender takes it back before anybody pays it.
  await page.goto(`/practice/invoice?do=register&for=${site}`);
  await page.getByRole('button', { name: 'Make a sample invoice' }).click();
  await page.getByRole('button', { name: 'Register it' }).click();
  await page.getByRole('button', { name: 'Now be the customer' }).click();
  await page.getByRole('button', { name: 'Take this invoice back' }).click();
  await expect(page.locator('.answer .rubber')).toHaveText('Withdrawn');
});

test('somebody who takes over a website has to wait, and its owner can object', async ({ page }) => {
  const site = name();
  await claim(page, site);
  await expect(page.getByText('Accepted')).toBeVisible();
  // The same visitor plays the thief: new papers, for an account that is not theirs.
  await claim(page, site, 'GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWN7');
  await expect(page.getByText('Wait 2 minutes')).toBeVisible();
  // Nobody posts to it by accident while that is not settled.
  await page.goto('/practice/many');
  await page.getByLabel('or write it here').fill(`${site},1`);
  await expect(page.getByText('two people say that they run it')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Post/ })).toBeDisabled();
  await page.goto(`/practice/collect?for=${site}`);
  await expect(page.getByRole('heading', { name: 'Was that not you?' })).toBeVisible();
  await page.getByRole('button', { name: /^Object/ }).click();
  await expect(page.getByText('You have objected')).toBeVisible();
  // Fresh papers of the owner end it.
  await claim(page, site);
  await expect(page.getByText('Accepted')).toBeVisible();
});
