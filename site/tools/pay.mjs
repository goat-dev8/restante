#!/usr/bin/env node
// A program that pays for a web page (x402, version 2) with a card that works only at the websites its owner has named.
//
//   CARD=C… KEY=S… npm run pay -- https://example.com/page
//
//   --most 0.25         never pays more than this. Without it, one dollar
//   --to example.com    the money may go to this website, and not only to the one that is visited
//
// The program does not have to be trusted with anything else. If the page wants its money somewhere that is not on the
// card, or more than is left for today, the card says no by itself. The holder needs no XLM: whoever settles the payment
// for the page pays the fee.
import {
  Account,
  authorizeEntry,
  hash,
  humanizeEvents,
  Keypair,
  Operation,
  rpc,
  TransactionBuilder,
} from '@stellar/stellar-sdk';

import { boxOf, deployments, mustBe, NETWORKS, siteOf, v } from './lib.mjs';

const words = process.argv.slice(2);
const flag = (name) => (words.includes(name) ? words.splice(words.indexOf(name), 2)[1] : undefined);
const [most, to] = [Number(flag('--most') ?? 1), flag('--to')];
const [url] = words;
const { CARD, KEY } = process.env;
if (!url || !CARD || !KEY || !(most > 0)) {
  console.error('Use: CARD=C… KEY=S… npm run pay -- https://a-page-that-asks-for-money [--most 1] [--to example.com]');
  process.exit(2);
}
const CHAINS = { 'stellar:testnet': 'testnet', 'stellar:pubnet': 'mainnet' };
const REFUSALS = {
  1: 'it pays dollars to websites and does nothing else',
  2: 'the money would go somewhere that is not on it',
  3: 'that is more than is left there now',
  4: 'nobody has proved that website',
};
const pack = (o) => Buffer.from(JSON.stringify(o)).toString('base64');
const unpack = (s) => (s ? JSON.parse(Buffer.from(s, 'base64').toString()) : null);

async function main() {
  const first = await fetch(url);
  if (first.status !== 402) return console.log(await first.text());
  const ask = unpack(first.headers.get('payment-required'));
  const want = ask?.accepts?.find((a) => a.scheme === 'exact' && CHAINS[a.network] && deployments()[CHAINS[a.network]]);
  if (!want) throw new Error('This page does not take USDC on Stellar.');
  const network = CHAINS[want.network];
  const net = NETWORKS[network];
  const host = to ? siteOf(to) : new URL(url).hostname;
  // Any page can ask for money for any other website on the card. Whoever visits this one has not agreed to that.
  const site = [host, host.replace(/^www\./, '')].find(
    (h) => h.includes('.') && boxOf(network, deployments()[network].counter, h) === want.payTo,
  );
  if (!site)
    throw new Error(`This page wants the money at ${want.payTo}. That is not the account of ${host}. Not paid.`);
  const price = Number(want.amount) / 1e7;
  if (!(price <= most)) throw new Error(`This page wants $${price}, and that is more than $${most}. Not paid.`);
  console.error(`It costs $${price}, to the account of ${site}.`);

  // The transaction comes from nobody. Only the approval inside of it counts, and the card gives that or does not.
  const server = new rpc.Server(net.rpc);
  const holder = Keypair.fromSecret(KEY);
  const nobody = Keypair.random().publicKey();
  const args = [v.who(CARD), v.who(want.payTo), v.i128(want.amount)];
  const build = (auth) =>
    new TransactionBuilder(new Account(nobody, '0'), { fee: '100', networkPassphrase: net.passphrase })
      .addOperation(Operation.invokeContractFunction({ contract: want.asset, function: 'transfer', args, auth }))
      .setTimeout(want.maxTimeoutSeconds ?? 60)
      .build();
  const plain = build();
  const trial = await server.simulateTransaction(plain);
  if (rpc.Api.isSimulationError(trial)) throw new Error(`The network refused this: ${trial.error.slice(0, 200)}`);
  // The holder signs for this payment, and for nothing that a server puts in its place.
  for (const e of trial.result.auth) mustBe(e, plain.operations[0].func);
  const until = trial.latestLedger + Math.ceil((want.maxTimeoutSeconds ?? 60) / 5);
  const auth = await Promise.all(
    trial.result.auth.map((e) =>
      authorizeEntry(
        e,
        async (p) => ({ signatureScVal: v.bytes(holder.sign(hash(p.toXDR()))) }),
        until,
        net.passphrase,
      ),
    ),
  );
  const signed = build(auth);
  const checked = await server.simulateTransaction(signed);
  if (rpc.Api.isSimulationError(checked)) {
    const said = humanizeEvents(checked.events).find(
      (e) => e.contractId === CARD && /"type":"contract"/.test(JSON.stringify(e.topics)),
    );
    const code = Number(/"code":(\d+)/.exec(JSON.stringify(said?.topics ?? ''))?.[1]);
    throw new Error(`The card says no: ${REFUSALS[code] ?? 'this key does not belong to it'}. Nothing has moved.`);
  }
  const transaction = rpc.assembleTransaction(signed, checked).build().toXDR();

  const second = await fetch(url, {
    headers: {
      'payment-signature': pack({ x402Version: 2, resource: ask.resource, accepted: want, payload: { transaction } }),
    },
  });
  const done = unpack(second.headers.get('payment-response'));
  // The page has the signed payment now, whatever it says about it.
  const later = `It can still take the money for ${want.maxTimeoutSeconds ?? 60} seconds. Look then at what is left on the card ${CARD}.`;
  if (!second.ok)
    throw new Error(
      `The page answered ${second.status}: ${done?.errorReason ?? (await second.text()).slice(0, 200)}\n` +
        (done?.success ? `It took the money all the same, with transaction ${done.transaction}.` : later),
    );
  console.error(`Paid with transaction ${done?.transaction}.`);
  console.log(await second.text());
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
