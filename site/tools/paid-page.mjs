#!/usr/bin/env node
// A web page that costs a cent (x402, version 2), to try a card with. The money goes to the account of the website that
// you name, whether anybody has claimed it or not. It needs no key of its own.
//
//   npm run paid-page -- goat-dev8.github.io        http://localhost:4402
import { createServer } from 'node:http';

import { boxOf, deployments } from './lib.mjs';

const site = process.argv[2] ?? 'goat-dev8.github.io';
const port = Number(process.env.PORT ?? 4402);
const FACILITATOR = process.env.FACILITATOR ?? 'https://www.x402.org/facilitator';
const want = {
  scheme: 'exact',
  network: 'stellar:testnet',
  amount: '100000',
  asset: 'CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA',
  payTo: boxOf('testnet', deployments().testnet.counter, site),
  maxTimeoutSeconds: 60,
  extra: { areFeesSponsored: true },
};
const pack = (o) => Buffer.from(JSON.stringify(o)).toString('base64');

createServer(async (q, r) => {
  const resource = {
    url: `http://localhost:${port}${q.url}`,
    description: 'A line that costs a cent',
    mimeType: 'text/plain',
  };
  const no = (error) =>
    r
      .writeHead(402, { 'payment-required': pack({ x402Version: 2, error, resource, accepts: [want] }) })
      .end(`${error}\n`);
  const paid = q.headers['payment-signature'];
  if (!paid) return no('This page costs one cent.');
  try {
    // What was asked for counts, and not what the visitor says was asked for.
    const paymentPayload = { ...JSON.parse(Buffer.from(paid, 'base64').toString()), accepted: want };
    const a = await fetch(`${FACILITATOR}/settle`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ x402Version: 2, paymentPayload, paymentRequirements: want }),
    });
    const done = await a.json();
    if (!done.success) return no(done.errorMessage ?? done.errorReason ?? 'The payment did not arrive.');
    r.writeHead(200, { 'payment-response': pack(done), 'content-type': 'text/plain' }).end(
      `Thank you. ${site} has one cent more.\n`,
    );
  } catch {
    no('That is not a payment.');
  }
}).listen(port, () => console.log(`http://localhost:${port} costs a cent, for ${site}`));
