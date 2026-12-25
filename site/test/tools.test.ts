import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

import { authority, hint } from '../src/lib/papers';
import { boxOf, claimText } from '../src/lib/stellar';
import { world } from '../src/lib/world';
// @ts-expect-error The tools are plain JavaScript, so that they run without a build.
import * as tools from '../tools/lib.mjs';

const real = readFileSync('public/papers/eff.org.der');
const ye1 = readFileSync('public/papers/ye1.der');
const keeper = 'GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWN7';

// The page and the tools have the same knowledge twice, because one runs in a browser and the other on a server.
it('the tools and the page agree on where a website has its account', () => {
  for (const name of ['example.com', 'xn--bcher-kva.example'])
    expect(tools.boxOf('testnet', world.counter, name)).toBe(boxOf(name));
});
it('and on what the key of a certificate signs', async () => {
  const print = new Uint8Array(await crypto.subtle.digest('SHA-256', real));
  expect(Buffer.from(claimText('eff.org', keeper, print))).toEqual(
    tools.claimText('testnet', world.counter, 'eff.org', keeper, real),
  );
});
it('and on how to read a certificate', async () => {
  expect(Buffer.from(hint(new Uint8Array(real)))).toEqual(tools.hint(real));
  expect(Buffer.from(await authority(new Uint8Array(ye1)))).toEqual(tools.idOf(ye1));
  const { readPapers } = await import('../src/lib/papers');
  expect(Number(tools.until(real)) * 1000).toBe(readPapers(new Uint8Array(real)).until.getTime());
});
