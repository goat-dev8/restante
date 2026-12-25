import { readFileSync } from 'node:fs';
import { Address, nativeToScVal, xdr } from '@stellar/stellar-sdk';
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

it('a web address is read or refused, and never watched under a wrong name', () => {
  for (const s of ['Example.com', 'https://example.com/', 'example.com/x', 'EXAMPLE.COM'])
    expect(tools.siteOf(s), s).toBe('example.com');
  expect(tools.siteOf('bücher.example')).toBe('xn--bcher-kva.example');
  for (const s of ['', 'localhost', 'exa mple.com', '127.0.0.1', 'example.com.'])
    expect(() => tools.siteOf(s), s).toThrow();
});
it('a program signs only the payment that it wanted', () => {
  const pay = (dollars: number) => ({
    type: 'hostFunctionTypeInvokeContract',
    value: new xdr.InvokeContractArgs({
      contractAddress: new Address(world.dollar).toScAddress(),
      functionName: 'transfer' as never,
      args: [
        new Address(keeper).toScVal(),
        new Address(boxOf('a.example')).toScVal(),
        nativeToScVal(dollars, { type: 'i128' }),
      ],
    }),
  });
  const wants = (dollars: number) => ({
    rootInvocation: { function: { type: 'sorobanAuthorizedFunctionTypeContractFn', value: pay(dollars).value } },
  });
  expect(() => tools.mustBe(wants(1), pay(1))).not.toThrow();
  expect(() => tools.mustBe(wants(400), pay(1))).toThrow('Nothing was signed');
});
