import { expect, test } from '@playwright/test';

test('a changed invoice was never sent', async ({ page }) => {
  await page.goto('/invoice');
  await page.getByRole('button', { name: /another account/ }).click();
  await expect(page.getByText('Not registered')).toBeVisible();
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
  // The owner changes their mind about somebody who was not on it.
  await pay('goat-dev8.github.io', '1', 'Refused', 'not on the card');
  await page.locator('summary', { hasText: 'Put another website on it' }).click();
  await page.getByLabel('Website to add').fill('goat-dev8.github.io');
  await page.getByRole('button', { name: 'Put it on' }).click();
  await expect(page.locator('.book').getByText('goat-dev8.github.io')).toBeVisible();
  await pay('goat-dev8.github.io', '1', 'Paid', '$1 is in the account of goat-dev8.github.io');
});

test('many websites with one signature', async ({ page }) => {
  await page.goto('/many');
  await page.getByRole('button', { name: 'Fill in an example' }).click();
  await page.getByRole('button', { name: /Post \d letters/ }).click();
  await expect(page.getByText(/^\d letters are posted$/)).toBeVisible({ timeout: 80_000 });
});

test('a round for the people behind a project goes out, is told with one link, and comes back', async ({ page }) => {
  await page.goto('/practice/many');
  await page.locator('input[type=file]').setInputFiles({
    name: 'package.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ dependencies: { axios: '1', '@playwright/test': '1', 'chart.js': '4' } })),
  });
  await expect(page.getByText('3 websites stand behind it')).toBeVisible();
  // Two dollars reach two of them with a dollar each.
  await page.getByLabel('Dollars to share between them').fill('2');
  await expect(page.getByText('1 get nothing this time')).toBeVisible();
  await expect(page.getByText('One signature, and about')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Post 2 letters' })).toBeEnabled();

  // What goes out are two names that nobody else has, so nobody can have claimed them.
  const run = Date.now().toString(36);
  await page.getByRole('button', { name: 'Use a table instead' }).click();
  await page.getByLabel('or write it here').fill(`one-${run}.example,1,Thank you\ntwo-${run}.example,1`);
  await page.getByRole('button', { name: 'Post 2 letters' }).click();
  await expect(page.getByRole('heading', { name: '2 letters are posted' })).toBeVisible({ timeout: 80_000 });
  const link = (await page.getByRole('link', { name: 'See it as they do' }).getAttribute('href'))!;
  await page.goto(link);
  await expect(page.getByRole('link', { name: 'It is mine' })).toHaveCount(2);
  await expect(page.getByRole('heading', { name: '$2 is waiting' })).toBeVisible();
  await page.goto('/practice/sent');
  await page.getByRole('button', { name: 'Take all 2 back' }).click();
  await page.getByRole('button', { name: 'Take it back', exact: true }).click();
  await expect(page.locator('.cell__tag b', { hasText: 'Returned' })).toHaveCount(2);
  await page.goto(link);
  await expect(page.getByText('Nothing is waiting here now')).toBeVisible();
});

test('a page that cannot load says so', async ({ page }) => {
  await page.goto('/');
  await page.route('**/assets/CardPage*', (r) => r.abort());
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Card' }).click();
  await expect(page.getByRole('heading', { name: 'This page did not arrive.' })).toBeVisible();
});

test('a late answer about one invoice never stands under another', async ({ page }) => {
  await page.goto('/invoice');
  let first = true;
  await page.route('**/soroban-testnet.stellar.org/**', async (route) => {
    const late = first;
    first = false;
    if (late) await new Promise((r) => setTimeout(r, 5000));
    return route.continue();
  });
  await page.getByRole('button', { name: 'one that is registered' }).click();
  await page.getByRole('button', { name: /another account/ }).click();
  await expect(page.getByText('Not registered')).toBeVisible();
  await page.waitForTimeout(6000);
  await expect(page.locator('.answer .rubber')).toHaveText('Not registered');
});

test('the file that was chosen last counts, and not the one that was read last', async ({ page }) => {
  await page.goto('/invoice');
  await page.route('**/samples/invoice-1042.pdf', async (route) => {
    await new Promise((r) => setTimeout(r, 3000));
    return route.continue();
  });
  await page.getByRole('button', { name: 'one that is registered' }).click();
  await page.getByRole('button', { name: /another account/ }).click();
  await expect(page.getByText('Not registered')).toBeVisible();
  await page.waitForTimeout(6000);
  await expect(page.locator('.answer .rubber')).toHaveText('Not registered');
});

test('a long list that breaks in the middle never pays anybody twice', async ({ page }) => {
  await page.goto('/practice/many');
  const run = Date.now().toString(36);
  await page
    .getByLabel('or write it here')
    .fill(Array.from({ length: 21 }, (_, i) => `n${i}-${run}.example,0.01`).join('\n'));
  let sent = 0;
  await page.route('**/soroban-testnet.stellar.org/**', async (route) => {
    const body = route.request().postData() ?? '';
    if (
      body.includes('"sendTransaction"') &&
      (await page.evaluate(() => localStorage.getItem('restante.practice.posted') ?? '')).includes('"open":')
    )
      sent++;
    // After the first twenty the network does not answer any more.
    return sent === 1 && body.includes('"getLedgerEntries"') ? route.abort() : route.continue();
  });
  await page.getByRole('button', { name: 'Post 21 letters' }).click();
  await expect(page.getByText('20 letters went out before it stopped')).toBeVisible({ timeout: 90_000 });
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await page.getByRole('button', { name: 'Post one letter' }).click();
  await expect(page.getByRole('heading', { name: 'one letter is posted' })).toBeVisible({ timeout: 60_000 });
  const names = await page.evaluate(() =>
    (JSON.parse(localStorage.getItem('restante.practice.posted')!) as { name: string }[]).map((p) => p.name),
  );
  expect(new Set(names).size).toBe(21);
  expect(names).toHaveLength(21);
});
