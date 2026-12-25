#!/usr/bin/env node
// Storage on Stellar is rented. Whoever uses the contracts pays for a day of it each time, and this pays for the rest:
// it keeps the contracts, their code, the authorities and the websites you name alive for the next months.
// Anybody can run it, for example once a month.
//
//   SECRET=S… npm run keep -- testnet                  the contracts
//   SECRET=S… npm run keep -- testnet example.com …    and what these websites have here
//   … --days 30                                        for 30 days and not for 120
//
// On the main network it only says what it would cost, until you add --spend.
import { readFileSync } from 'node:fs';
import { Address, Operation, SorobanDataBuilder, xdr } from '@stellar/stellar-sdk';

import { boxOf, deployments, desk, idOf, NETWORKS, sha, v } from './lib.mjs';

const [network, ...rest] = process.argv.slice(2);
const d = rest.indexOf('--days');
const [, long] = d < 0 ? [] : rest.splice(d, 2);
const spend = rest.includes('--spend');
const sites = rest.filter((r) => !r.startsWith('--'));
const DOLLAR = {
  testnet: 'CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA',
  mainnet: 'CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75',
};
const LEDGERS = Number(long ?? 120) * 17_280;
const at = NETWORKS[network] && deployments()[network];
if (!at || !process.env.SECRET || !(LEDGERS >= 17_280 && LEDGERS <= 180 * 17_280)) {
  console.error('Use: SECRET=S… npm run keep -- testnet | mainnet [web addresses] [--days 1 to 180] [--spend]');
  process.exit(1);
}
const dry = network === 'mainnet' && !spend;
const me = desk(network, process.env.SECRET, dry);

const data = (contract, key) =>
  xdr.LedgerKey.contractData(
    new xdr.LedgerKeyContractData({
      contract: new Address(contract).toScAddress(),
      key,
      durability: xdr.ContractDataDurability.persistent,
    }),
  );
const instance = (contract) => data(contract, xdr.ScVal.scvLedgerKeyContractInstance());
const name = (n, ...rest) => xdr.ScVal.scvVec([xdr.ScVal.scvSymbol(n), ...rest]);
const code = (h) => xdr.LedgerKey.contractCode(new xdr.LedgerKeyContractCode({ hash: Buffer.from(h, 'hex') }));

const authorities = ['ye1', 'ye2', 'e7'].map((c) =>
  idOf(readFileSync(new URL(`../../contracts/fixtures/${c}.der`, import.meta.url))),
);
const offices = network === 'testnet' ? [at, deployments().practice].filter(Boolean) : [at];
const things = [
  ...offices.flatMap((o) =>
    ['clerk', 'counter', 'invoice', 'porter'].map((c) => [o === at ? c : `practice ${c}`, instance(o[c])]),
  ),
  ...Object.entries(at.code).map(([c, h]) => [`code of ${c}`, code(h)]),
  ...authorities.map((id) => ['an authority', data(at.clerk, name('Authority', v.bytes(id)))]),
];
for (const s of sites) {
  const box = boxOf(network, at.counter, s);
  things.push(
    [`${s}, its dollars`, data(DOLLAR[network], name('Balance', v.who(box)))],
    [`${s}, its account`, instance(box)],
    [`${s}, its keeper`, data(at.counter, name('Record', v.bytes(sha(s))))],
  );
}
// Only what is there can be kept, and only what has used up some of its time needs it.
const { entries, latestLedger } = await me.server.getLedgerEntries(...things.map(([, k]) => k));
const lives = new Map(entries.map((e) => [e.key.toXDR('base64'), e.liveUntilLedgerSeq]));
const days = (n) => ((n - latestLedger) / 17_280).toFixed(0);
const due = [];
for (const [what, key] of things) {
  const end = lives.get(key.toXDR('base64'));
  console.log(`  ${what.padEnd(34)} ${end ? `${days(end)} days left` : 'not there'}`);
  if (end && end < latestLedger + LEDGERS - 17_280) due.push(key);
}
if (!due.length) console.log('Nothing to pay for.');
else {
  await me.run(
    `${due.length} of them for ${LEDGERS / 17_280} days`,
    Operation.extendFootprintTtl({ extendTo: LEDGERS }),
    new SorobanDataBuilder().setReadOnly(due).build(),
  );
  console.log(
    dry ? 'Nothing was sent. Add --spend to pay it with real XLM.' : `It cost about ${me.spent.toFixed(3)} XLM.`,
  );
}
