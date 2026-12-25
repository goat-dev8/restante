#!/usr/bin/env node
// Checks what the README says against the network, without a key and without trusting this page. It only reads.
//
//   npm run verify                  everything
//   npm run verify -- example.com   and what is known about this website
//
// Three things stand behind every line: the Stellar network, the code in this folder, and nothing of ours in between.
import { existsSync, readFileSync } from 'node:fs';
import { Account, Keypair, Operation, rpc, TransactionBuilder } from '@stellar/stellar-sdk';

import { boxOf, deployments, desk, hint, idOf, NETWORKS, sha, siteOf, v } from './lib.mjs';

const file = (p) => readFileSync(new URL(p, import.meta.url));
const at = deployments().testnet;
const practice = deployments().practice;
const me = desk('testnet', Keypair.random().secret());
const HORIZON = 'https://horizon-testnet.stellar.org';
let bad = 0;
const line = (ok, what, more = '') => {
  if (!ok) bad++;
  console.log(`  ${ok ? 'ok  ' : 'NO  '} ${what}${more ? `\n         ${more}` : ''}`);
};
const part = (title) => console.log(`\n${title}`);
/** The network has bad seconds. Whatever it is asked, it is asked three times before that counts. */
async function sure(work) {
  for (let i = 0; ; i++)
    try {
      return await work();
    } catch (e) {
      if (i === 2) throw e;
      await new Promise((r) => setTimeout(r, 1500));
    }
}

part('1. The code that runs is the code in this folder');
const REPLACE = { module: 'l', name: '6' }; // update_current_contract_wasm, the only way to change a contract's code
for (const [office, o] of Object.entries({ '': at, 'practice ': practice }))
  for (const c of ['counter', 'clerk', 'invoice', 'porter']) {
    const wasm = await sure(() => me.server.getContractWasmByContractId(o[c]));
    const hash = sha(wasm).toString('hex');
    const built = new URL(`../../contracts/target/wasm32v1-none/release/${c}.wasm`, import.meta.url);
    const same = hash === o.code[c] && (!existsSync(built) || sha(readFileSync(built)).equals(sha(wasm)));
    const fixed = !WebAssembly.Module.imports(new WebAssembly.Module(wasm)).some(
      (i) => i.module === REPLACE.module && i.name === REPLACE.name,
    );
    line(
      same && fixed,
      `${office}${c} ${o[c].slice(0, 6)}… runs ${hash.slice(0, 12)}…${existsSync(built) ? ', and so does your own build' : ''}. Its code cannot be replaced`,
    );
  }

part('2. The address of a website follows from its name, whether anybody has claimed it or not');
for (const name of ['example.com', 'goat-dev8.github.io'])
  line(
    (await sure(() => me.ask(at.counter, 'address', v.text(name)))) === boxOf('testnet', at.counter, name),
    `${name} is ${boxOf('testnet', at.counter, name)}`,
  );

part('3. The contract reads real certificates by itself, and refuses the ones of a thief');
const real = file('../public/papers/eff.org.der');
const by = idOf(file('../public/papers/ye1.der'));
const forged = Buffer.from(real);
for (let i = forged.indexOf('eff.org'); i >= 0; i = forged.indexOf('eff.org', i + 1)) forged.write('efg.org', i);
const read = await sure(() =>
  me.ask(at.clerk, 'check', v.text('eff.org'), v.bytes(real), v.bytes(by), v.bytes(hint(real))),
).catch((e) => e);
line(
  !(read instanceof Error) || /#4\)/.test(read.message),
  read instanceof Error
    ? 'the certificate of eff.org is read, and it has run out by now'
    : `the certificate of eff.org from Let's Encrypt is good until ${new Date(Number(read.until) * 1000).toISOString().slice(0, 10)}`,
);
/** Asks the live counter for somebody else's money and says with which number it refuses. */
async function steal(name, cert) {
  const args = [v.text(name), v.bytes(cert), v.bytes(by), v.bytes(hint(cert)), v.who(me.id), v.bytes(Buffer.alloc(64))];
  const t = new TransactionBuilder(new Account(me.id, '1'), {
    fee: '100',
    networkPassphrase: NETWORKS.testnet.passphrase,
  })
    .addOperation(Operation.invokeContractFunction({ contract: at.counter, function: 'claim', args }))
    .setTimeout(60)
    .build();
  const sim = await me.server.simulateTransaction(t);
  if (!rpc.Api.isSimulationError(sim)) return 0;
  return Number(/Error\(Contract, #(\d+)\)/.exec(sim.error)?.[1] ?? -1);
}
for (const [what, name, cert, code] of [
  ['the certificate of another website', 'your-supplier.example', real, 5],
  ['a copy of the right certificate, which anybody can download', 'eff.org', real, 6],
  ['a certificate with one letter changed', 'efg.org', forged, 4],
]) {
  const said = await sure(() => steal(name, cert));
  line(said === code, `${what}: refused with error ${said}`);
}

part('4. Every transaction in the README is on the network, and ended the way the README says');
const readme = file('../../README.md').toString();
const refused = Object.values(JSON.parse(file('../src/refused.json')));
const links = [...new Set([...readme.matchAll(/testnet\/tx\/([0-9a-f]{64})/g)].map((m) => m[1]))];
for (const tx of links) {
  const t = await sure(async () => {
    const r = await fetch(`${HORIZON}/transactions/${tx}`, { signal: AbortSignal.timeout(15_000) });
    if (r.status !== 200 && r.status !== 404) throw new Error(`${r.status}`);
    return r.json();
  });
  const want = !refused.includes(tx);
  line(
    t.successful === want,
    `${tx.slice(0, 12)}… ${t.created_at?.slice(0, 16).replace('T', ' ') ?? 'is not there'} ${want ? 'arrived' : 'was refused by the contract'}`,
  );
}

part('5. The websites that were claimed');
const typed = process.argv.slice(2).map(siteOf);
for (const name of ['goat-dev8.github.io', 'mr-ben-dev.github.io', 'paper-fonts.github.io', ...typed]) {
  const r = await sure(() => me.ask(at.counter, 'record', v.text(name)));
  const day = r?.proved ? new Date(Number(r.proved) * 1000).toISOString().slice(0, 16).replace('T', ' ') : '';
  line(
    !!r || typed.includes(name),
    day
      ? `${name} was proved on ${day} UTC and is kept by ${r.keeper}`
      : r
        ? `${name} was proved before, and its owner ${r.keeper} has given it back`
        : `${name}: nobody has claimed it`,
  );
}

console.log(bad ? `\n${bad} of these are not as they should be.` : '\nEverything is as the README says.');
process.exitCode = bad ? 1 : 0;
