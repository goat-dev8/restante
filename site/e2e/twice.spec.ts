import { expect, type Page, test } from '@playwright/test';

// Nobody pays twice, nobody gives a website away by accident, and what went wrong before hides nothing now.
const RPC = '**/soroban-testnet.stellar.org/**';
const isSending = (body: string | null) => !!body?.includes('"sendTransaction"');
const name = () => `twice-${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}.example`;

/** Makes this visitor the owner of a website in the practice office, with five dollars in its account. */
async function own(page: Page, site: string) {
  await page.goto('/practice/');
  await page.getByLabel('Web address').fill(site);
  await expect(page.getByText('Nobody has collected here yet')).toBeVisible();
  await page.getByRole('button', { name: 'Post it' }).click();
  await page.getByRole('link', { name: 'Now be the owner' }).click();
  await expect(page.locator('.hole__tag')).toContainText('$5');
  await page.getByRole('button', { name: 'Show practice papers' }).click();
  await expect(page.getByText('Accepted')).toBeVisible();
  await page.goto(`/practice/collect?for=${site}`);
  await expect(page.locator('.own__sum')).toHaveText('$5');
}

test('a list that broke is corrected, and only what is missing goes out', async ({ page }) => {
  await page.goto('/practice/many');
  const run = Date.now().toString(36);
  const table = Array.from({ length: 21 }, (_, i) => `t${i}-${run}.example,0.01,Bag`).join('\n');
  const list = page.getByLabel('or write it here');
  await list.fill(table);
  let sent = 0;
  await page.route(RPC, async (route) => {
    const body = route.request().postData();
    const open = await page.evaluate(() => localStorage.getItem('restante.practice.posted') ?? '').catch(() => '');
    if (isSending(body) && open.includes('"open":')) sent++;
    // After the first twenty the network does not answer any more.
    return sent === 1 && body?.includes('"getLedgerEntries"') ? route.abort() : route.continue();
  });
  await page.getByRole('button', { name: 'Post 21 letters' }).click();
  await expect(list).toHaveAttribute('readonly', '');
  await expect(page.getByText('20 letters went out before it stopped')).toBeVisible({ timeout: 80_000 });
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  // The page is loaded again, and the note of the line that did not go out is another one now.
  await page.reload();
  await list.fill(table.replace(/Bag$/, 'Bag, corrected'));
  await page.getByRole('button', { name: 'Post one letter' }).click();
  await expect(page.getByRole('heading', { name: 'one letter is posted' })).toBeVisible({ timeout: 60_000 });
  const names = await page.evaluate(() =>
    (JSON.parse(localStorage.getItem('restante.practice.posted')!) as { name: string }[]).map((p) => p.name),
  );
  expect([names.length, new Set(names).size]).toEqual([21, 21]);
});

test('a reload while money is on its way to the cash desk does not pay it twice', async ({ page, context }) => {
  await own(page, name());
  const me = await page.evaluate(() => (JSON.parse(localStorage.getItem('restante.purse')!) as { id: string }).id);
  // This desk is played by the test. Its form needs a person, and what matters here comes after the form.
  const say = (body: unknown) => ({
    status: 200,
    headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' },
    contentType: typeof body === 'string' ? 'text/plain' : 'application/json',
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
  const desk = 'https://testanchor.stellar.org';
  await context.route(`${desk}/**`, (r) => {
    const url = r.request().url();
    if (url.endsWith('stellar.toml'))
      return r.fulfill(
        say(
          [
            'NETWORK_PASSPHRASE = "Test SDF Network ; September 2015"',
            `WEB_AUTH_FOR_CONTRACTS_ENDPOINT = "${desk}/sep45/auth"`,
            'WEB_AUTH_CONTRACT_ID = "CD3LA6RKF5D2FN2R2L57MWXLBRSEWWENE74YBEFZSSGNJRJGICFGQXMX"',
            `TRANSFER_SERVER_SEP0024 = "${desk}/sep24"`,
          ].join('\n'),
        ),
      );
    if (url.includes('/sep45/auth'))
      return r.fulfill(say(r.request().method() === 'GET' ? { authorization_entries: 'AAAAAA==' } : { token: 't' }));
    if (url.endsWith('/interactive')) return r.fulfill(say({ id: '1', url: `${desk}/form` }));
    if (url.includes('/transaction?'))
      return r.fulfill(
        say({
          transaction: {
            status: 'pending_user_transfer_start',
            withdraw_anchor_account: me,
            withdraw_memo: '7',
            withdraw_memo_type: 'id',
            amount_in: '2',
          },
        }),
      );
    return r.fulfill(say('The form'));
  });
  await page.locator('summary', { hasText: 'Pay out to a bank' }).click();
  await page.locator('.own details').getByLabel('Dollars').fill('2');
  await page.getByRole('button', { name: 'Go to the cash desk' }).click();
  const left = page.waitForResponse((r) => isSending(r.request().postData()));
  await page.getByRole('button', { name: 'Send it $2' }).click();
  await left;
  await page.reload();
  await expect(page.getByText(/on its way to the cash desk|The cash desk has it/)).toBeVisible();
  await expect(page.getByRole('button', { name: /^Send it/ })).toHaveCount(0);
  await expect(page.getByText('The cash desk has it')).toBeVisible();
  await expect(page.locator('.own__sum')).toHaveText('$3');
});

test('a double click does not hand a website over', async ({ page }) => {
  await own(page, name());
  let sent = 0;
  page.on('request', (r) => void (isSending(r.postData()) && sent++));
  await page.locator('summary', { hasText: 'Hand it on' }).click();
  await page.getByPlaceholder('G…', { exact: true }).fill('GBEPRRC2YALX36UVYQZK2RK2DEV3OXUGMGRU6HDJXY5LPEEY7DOHOSHK');
  await page.getByRole('button', { name: 'Hand it to them' }).dblclick();
  await expect(page.getByRole('button', { name: /^Yes, hand over/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Hand it to them' }).click();
  await expect(page.getByRole('button', { name: /^Yes, hand over/ })).toBeVisible();
  expect(sent).toBe(0);
});

test('after a failure the next address is looked at like any other', async ({ page }) => {
  await page.goto('/');
  const address = page.getByLabel('Web address');
  await address.fill('example.com');
  await expect(page.getByText('Nobody has collected here yet')).toBeVisible();
  await page.route(RPC, (r) => r.abort());
  await page.getByRole('button', { name: 'Post it' }).click();
  await expect(page.locator('.address__say p.no')).toBeVisible({ timeout: 90_000 });
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  for (const [typed, says] of [
    ['paypa1.com', 'This is not paypal'],
    ['no-such-website-4711.com', 'There is no website'],
    ['goat-dev8.github.io', 'cannot be taken back'],
  ] as const) {
    await address.fill(typed);
    await expect(page.locator('.address__say').getByText(says)).toBeVisible();
  }
});

test('somebody who was here before the wallet changed its name', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() =>
    localStorage.setItem(
      'restante.purse',
      JSON.stringify({ id: 'GBEPRRC2YALX36UVYQZK2RK2DEV3OXUGMGRU6HDJXY5LPEEY7DOHOSHK', kind: 'freighter' }),
    ),
  );
  await page.reload();
  await page.getByRole('button', { name: 'change', exact: true }).click();
  await expect(page.getByText('GBEPRR…DOHOSH').or(page.getByText(/, Varial/))).toBeVisible();
  await page.getByRole('button', { name: 'Disconnect' }).click();
  await expect(page.getByText('a test wallet, made when you post')).toBeVisible();
});
