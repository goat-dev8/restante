#!/usr/bin/env node
// Puts the contracts on a network, teaches the clerk the authorities of Let's Encrypt, checks everything by reading it
// back, and writes the addresses to src/deployments.json.
//
//   SECRET=S… npm run deploy -- testnet            on the test network
//   SECRET=S… npm run deploy -- mainnet            first says what it would cost, and stops
//   SECRET=S… npm run deploy -- mainnet --spend    does it
//
// Build the contracts first: cd ../contracts && stellar contract build
import { readFileSync, writeFileSync } from 'node:fs';
import { Address, Operation, xdr } from '@stellar/stellar-sdk';

import { DAY, deployments, desk, hint, idOf, keyOf, NETWORKS, place, sha, until, v } from './lib.mjs';

const here = (p) => new URL(p, import.meta.url);
/** From the root down. Each one is signed by the one it names. */
const AUTHORITIES = [
  ['ye1', 'root-ye'],
  ['ye2', 'root-ye'],
  ['e7', 'isrg-root-x2'],
];

const [name, ...flags] = process.argv.slice(2);
if (!NETWORKS[name] || !process.env.SECRET) {
  console.error('Use: SECRET=S… npm run deploy -- testnet | mainnet [--spend]');
  process.exit(1);
}
const dry = name === 'mainnet' && !flags.includes('--spend');
const me = desk(name, process.env.SECRET, dry);
const wait = Number(process.env.WAIT ?? 7 * DAY);

const file = (p) => readFileSync(here(p));
const wasm = (c) => file(`../../contracts/target/wasm32v1-none/release/${c}.wasm`);
const cert = (c) => file(`../../contracts/fixtures/${c}.der`);

/** A root the clerk trusts from its first day. Its fields have to stand in the order of the alphabet. */
const rootOf = (key, end) =>
  xdr.ScVal.scvMap([
    new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol('key'), val: v.bytes(key) }),
    new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol('until'), val: v.u64(end) }),
  ]);

const upload = async (c) => {
  await me.run(`upload ${c}`, Operation.uploadContractWasm({ wasm: wasm(c) }));
  return sha(wasm(c));
};
const create = (what, wasmHash, args) =>
  me.run(what, Operation.createCustomContract({ address: new Address(me.id), wasmHash, constructorArgs: args }));

console.log(`${name}, from ${me.id}${dry ? ', only counting' : ''}`);
const code = {};
for (const c of ['clerk', 'counter', 'pobox', 'invoice', 'card', 'porter']) code[c] = await upload(c);
if (dry) {
  console.log(
    `\nUploading costs about ${me.spent.toFixed(1)} XLM. Creating the contracts and teaching the clerk adds a few more.`,
  );
  console.log('Nothing was sent. Add --spend to do it with real XLM.');
  process.exit(0);
}
const x2 = cert('isrg-root-x2');
// Let's Encrypt has two roots with elliptic curves. The new one, Root YE, is known here by the certificate that the old
// one signed for it. It is a root of its own, so it is trusted for as long as the old one is, and not only until that
// certificate ends in 2032.
const roots = [rootOf(keyOf(x2), until(x2)), rootOf(keyOf(cert('root-ye')), until(x2))];

/** One set of contracts: a clerk that knows these roots and authorities, a counter that asks it, an invoice desk, and a porter. */
async function office(what, roots, authorities, wait) {
  const clerk = await create(`create ${what}clerk`, code.clerk, [xdr.ScVal.scvVec(roots)]);
  for (const [c, by] of authorities) {
    const id = await me.call(
      `learn ${c}`,
      clerk,
      'learn',
      v.bytes(cert(c)),
      v.bytes(idOf(cert(by))),
      v.bytes(hint(cert(c))),
    );
    if (!Buffer.from(id).equals(idOf(cert(c)))) throw new Error(`the clerk learned something else than ${c}`);
  }
  const counter = await create(`create ${what}counter`, code.counter, [
    v.who(clerk),
    v.bytes(code.pobox),
    v.u64(BigInt(wait)),
  ]);
  const invoice = await create(`create ${what}invoice`, code.invoice, [v.who(counter)]);
  const porter = await create(`create ${what}porter`, code.porter, [v.who(counter)]);
  const hashes = Object.fromEntries(Object.entries(code).map(([c, h]) => [c, h.toString('hex')]));
  return { counter, clerk, invoice, porter, code: hashes, wait, since: new Date().toISOString().slice(0, 10) };
}

const all = deployments();
all[name] = await office('', roots, AUTHORITIES, wait);
if (name === 'testnet') {
  // The practice office: the same contracts with an authority whose key everybody has, and two minutes in place of seven
  // days. There, anybody can try what the owner of a website does.
  const { x, y } = JSON.parse(readFileSync(here('../src/practice.json'), 'utf8')).key;
  const key = Buffer.concat([x, y].map((n) => Buffer.from(n, 'base64url')));
  all.practice = await office('practice ', [rootOf(key, 2_208_988_800n)], [], 120);
}
writeFileSync(place, `${JSON.stringify(all, null, 2)}\n`);
console.log(JSON.stringify(all, null, 2));
