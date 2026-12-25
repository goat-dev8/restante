import { expect, type Page, test } from '@playwright/test';

/** Writes an address and waits until the page has asked everybody it has to ask. */
async function write(page: Page, name: string, note = '') {
  await page.goto('/');
  await page.getByLabel('Web address').fill(name);
  if (note) await page.getByLabel(/What it is for/).fill(note);
  await expect(page.getByText('Nobody has collected here yet')).toBeVisible();
}
const press = (page: Page) => page.getByRole('button', { name: 'Post it' }).click();
const isSending = (body: string | null) => !!body?.includes('"sendTransaction"');

test('money goes to a website and comes back', async ({ page }) => {
  await write(page, 'example.com', 'A test');
  await press(page);
  await expect(page.getByText('You can take it back until the owner shows their papers')).toBeVisible();
  await page.getByRole('button', { name: 'Return to sender' }).click();
  await expect(page.getByText('$5 is back in your wallet')).toBeVisible();
  await page.goto('/sent');
  await expect(page.locator('.cell').getByText('Returned').first()).toBeVisible();
});

test('the line is cut right after the money has left', async ({ page }) => {
  await write(page, 'example.org', 'Cut line');
  // The network gets the payment, and the answer never reaches the page.
  let cut = false;
  await page.route('**/soroban-testnet.stellar.org/**', async (route) => {
    const said = route.request().postData();
    // The wallet is opened by the same road. Only the payment itself loses its answer.
    const stored = await page.evaluate(() => localStorage.getItem('restante.posted') ?? '').catch(() => '');
    if (isSending(said) && stored.includes('"open":')) {
      await route.fetch();
      cut = true;
      return route.abort();
    }
    return route.continue();
  });
  await press(page);
  await expect(page.getByText('Do not send it again')).toBeVisible();
  expect(cut).toBe(true);
  expect(await page.getByText('Nothing has moved').count()).toBe(0);
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await page.getByRole('link', { name: 'Look there' }).click();
  await expect(page.locator('.cell').getByText('Held')).toBeVisible();
  await page.getByRole('button', { name: 'Take back' }).click();
  await expect(page.locator('.cell').getByText('Returned').first()).toBeVisible();
});

test('the page is closed while the money is on its way', async ({ page, context }) => {
  await write(page, 'example.net', 'Closed');
  const left = page.waitForResponse(async (r) => isSending(r.request().postData()) && (await page.evaluate(() => localStorage.getItem('restante.posted') ?? '')).includes('"open":'), { timeout: 80_000 });
  await press(page);
  await left;
  await page.close();
  const next = await context.newPage();
  await next.goto('/sent');
  await expect(async () => {
    await next.reload();
    await expect(next.locator('.cell').getByText('Held')).toBeVisible({ timeout: 6000 });
  }).toPass({ timeout: 40_000 });
});

test('two tabs share one wallet', async ({ context }) => {
  const [a, b] = await Promise.all([context.newPage(), context.newPage()]);
  await Promise.all([write(a, 'example.com', 'Tab one'), write(b, 'example.org', 'Tab two')]);
  await press(a);
  await press(b);
  for (const p of [a, b]) await expect(p.getByText(/You can take it back|did not take this/)).toBeVisible({ timeout: 80_000 });
  const keys = await Promise.all([a, b].map((p) => p.evaluate(() => localStorage.getItem('restante.wallet'))));
  expect(keys[0]).toBe(keys[1]);
});

test('nothing can be posted to what is no website', async ({ page }) => {
  await page.goto('/');
  const go = page.getByRole('button', { name: 'Post it' });
  for (const [typed, says] of [
    ['anna@gmail.com', 'That is an email address'],
    ['no-such-website-4711.com', 'There is no website'],
    ['аpple.com', 'letters of another alphabet'],
    ['paypa1.com', 'This is not paypal'],
  ] as const) {
    await page.getByLabel('Web address').fill(typed);
    await expect(page.getByText(says)).toBeVisible();
    await expect(go).toBeDisabled();
  }
});

test('an empty network never looks like a yes', async ({ page }) => {
  await page.route('**/soroban-testnet.stellar.org/**', (r) => r.abort());
  await page.goto('/');
  await page.getByLabel('Web address').fill('example.com');
  await expect(page.getByText('The Stellar network did not answer')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Post it' })).toBeDisabled();
});
