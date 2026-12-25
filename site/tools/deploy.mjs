#!/usr/bin/env node
// Puts the contracts on a network, teaches the clerk the authorities of Let's Encrypt, checks everything by reading it
// back, and writes the addresses to src/deployments.json.
//
//   SECRET=S… npm run deploy -- testnet            on the test network
//   SECRET=S… npm run deploy -- mainnet            first says what it would cost, and stops
//   SECRET=S… npm run deploy -- mainnet --spend    does it
//
// Build the contracts first: cd ../contracts && stellar contract build
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { Account, Address, Keypair, nativeToScVal, Operation, rpc, scValToNative, TransactionBuilder, xdr } from '@stellar/stellar-sdk';

const here = (p) => new URL(p, import.meta.url);
const NETWORKS = {
  testnet: { rpc: 'https://soroban-testnet.stellar.org', passphrase: 'Test SDF Network ; September 2015' },
  mainnet: { rpc: process.env.RPC ?? 'https://mainnet.sorobanrpc.com', passphrase: 'Public Global Stellar Network ; September 2015' },
};
const DAY = 86_400;
/** From the root down. Each one is signed by the one it names. */
const AUTHORITIES = [
  ['ye1', 'root-ye'],
  ['ye2', 'root-ye'],
  ['e7', 'isrg-root-x2'],
];

const [name, ...flags] = process.argv.slice(2);
const net = NETWORKS[name];
if (!net || !process.env.SECRET) {
  console.error('Use: SECRET=S… npm run deploy -- testnet | mainnet [--spend]');
  process.exit(1);
}
const key = Keypair.fromSecret(process.env.SECRET);
const server = new rpc.Server(net.rpc);
const dry = name === 'mainnet' && !flags.includes('--spend');
const wait = Number(process.env.WAIT ?? 7 * DAY);

const file = (p) => readFileSync(here(p));
const wasm = (c) => file(`../../contracts/target/wasm32v1-none/release/${c}.wasm`);
const cert = (c) => file(`../../contracts/fixtures/${c}.der`);
const sha = (b) => createHash('sha256').update(b).digest();

// --- the few parts of a certificate that are needed here
const head = (b, i) => {
  let n = b[i + 1];
  let at = i + 2;
  if (n > 127) {
    const more = n & 127;
    n = 0;
    for (let k = 0; k < more; k++) n = n * 256 + b[at + k];
    at += more;
  }
  return { from: i, at, to: at + n };
};
const inside = (b, i = 0) => {
  const all = head(b, i);
  const list = [];
  for (let k = all.at; k < all.to; k = list.at(-1).to) list.push(head(b, k));
  return list;
};
const fields = (b) => inside(b, inside(b)[0].from);
const keyOf = (b) => {
  const k = inside(b, fields(b)[6].from)[1];
  return b.subarray(k.to - 96, k.to);
};
const N = 0xffffffffffffffffffffffffffffffffffffffffffffffffc7634d81f4372ddf581a0db248b0a77aecec196accc52973n;
const hint = (b) => {
  const s = inside(b, inside(b)[2].at + 1)[1];
  let [r, x, u, v] = [N, BigInt(`0x${b.subarray(s.at, s.to).toString('hex')}`) % N, 0n, 1n];
  while (x) {
    const q = r / x;
    [r, x, u, v] = [x, r - q * x, v, u - q * v];
  }
  return Buffer.from((((u % N) + N) % N).toString(16).padStart(96, '0'), 'hex');
};
const until = (b) => {
  const d = inside(b, fields(b)[4].from)[1];
  const s = b.subarray(d.at, d.to).toString();
  const full = s.length === 13 ? `20${s}` : s;
  return BigInt(Date.parse(full.replace(/(....)(..)(..)(..)(..)(..)Z/, '$1-$2-$3T$4:$5:$6Z')) / 1000);
};

/** A root the clerk trusts from its first day. Its fields have to stand in the order of the alphabet. */
const rootOf = (key, end) =>
  xdr.ScVal.scvMap([
    new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol('key'), val: v.bytes(key) }),
    new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol('until'), val: v.u64(end) }),
  ]);
const v = {
  bytes: (b) => nativeToScVal(b, { type: 'bytes' }),
  u64: (n) => nativeToScVal(n, { type: 'u64' }),
  who: (a) => new Address(a).toScVal(),
};

let spent = 0;
async function run(what, op) {
  const from = dry ? new Account(key.publicKey(), '1') : await server.getAccount(key.publicKey());
  const t = new TransactionBuilder(from, { fee: '1000000', networkPassphrase: net.passphrase }).addOperation(op).setTimeout(120).build();
  const sim = await server.simulateTransaction(t);
  if (rpc.Api.isSimulationError(sim)) throw new Error(`${what}: ${sim.error.slice(0, 400)}`);
  if (dry) {
    spent += Number(sim.minResourceFee) / 1e7;
    console.log(`  ${what.padEnd(28)} about ${(Number(sim.minResourceFee) / 1e7).toFixed(3)} XLM`);
    return null;
  }
  const ready = rpc.assembleTransaction(t, sim).build();
  ready.sign(key);
  const sent = await server.sendTransaction(ready);
  const done = await server.pollTransaction(sent.hash, { attempts: 60, sleepStrategy: () => 1000 });
  if (done.status !== 'SUCCESS') throw new Error(`${what}: ${done.status} ${sent.hash}`);
  console.log(`  ${what.padEnd(28)} ${sent.hash}`);
  return scValToNative(done.returnValue);
}
const upload = async (c) => {
  await run(`upload ${c}`, Operation.uploadContractWasm({ wasm: wasm(c) }));
  return sha(wasm(c));
};
const create = (what, wasmHash, args) => run(what, Operation.createCustomContract({ address: new Address(key.publicKey()), wasmHash, constructorArgs: args }));
const call = (what, contract, fn, ...args) => run(what, Operation.invokeContractFunction({ contract, function: fn, args }));

console.log(`${name}, from ${key.publicKey()}${dry ? ', only counting' : ''}`);
const code = {};
for (const c of ['clerk', 'counter', 'pobox', 'invoice', 'card']) code[c] = await upload(c);
if (dry) {
  console.log(`\nUploading costs about ${spent.toFixed(1)} XLM. Creating the contracts and teaching the clerk adds a few more.`);
  console.log('Nothing was sent. Add --spend to do it with real XLM.');
  process.exit(0);
}
const x2 = cert('isrg-root-x2');
// Let's Encrypt has two roots with elliptic curves. The new one, Root YE, is known here by the certificate that the old
// one signed for it. It is a root of its own, so it is trusted for as long as the old one is, and not only until that
// certificate ends in 2032.
const roots = [rootOf(keyOf(x2), until(x2)), rootOf(keyOf(cert('root-ye')), until(x2))];
// For tests only: a clerk that knows a made-up authority instead, so that claims can be tried without Let's Encrypt.
const practice = name === 'testnet' && process.env.PRACTICE_ROOT;
const clerk = await create('create clerk', code.clerk, [xdr.ScVal.scvVec(practice ? [rootOf(Buffer.from(practice, 'hex'), 2_000_000_000n)] : roots)]);
for (const [c, by] of practice ? [] : AUTHORITIES) {
  const id = await call(`learn ${c}`, clerk, 'learn', v.bytes(cert(c)), v.bytes(sha(keyOf(cert(by)))), v.bytes(hint(cert(c))));
  if (!Buffer.from(id).equals(sha(keyOf(cert(c))))) throw new Error(`the clerk learned something else than ${c}`);
}
const counter = await create('create counter', code.counter, [v.who(clerk), v.bytes(code.pobox), v.u64(BigInt(wait))]);
const invoice = await create('create invoice', code.invoice, [v.who(counter)]);

const place = here('../src/deployments.json');
const all = existsSync(place) ? JSON.parse(readFileSync(place, 'utf8')) : {};
const hashes = Object.fromEntries(Object.entries(code).map(([c, h]) => [c, h.toString('hex')]));
all[name] = { counter, clerk, invoice, code: hashes, wait, since: new Date().toISOString().slice(0, 10) };
if (!practice) writeFileSync(place, `${JSON.stringify(all, null, 2)}\n`);
console.log(JSON.stringify(all[name], null, 2));
