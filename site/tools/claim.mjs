#!/usr/bin/env node
// Shows the certificate of your own web server to the counter. The key of the certificate never leaves this machine.
// Run it after every renewal, and the website stays yours without anybody having to remember it:
//
//   certbot renew --deploy-hook 'cd /opt/restante/site && SECRET=S… npm run claim -- mainnet G…'
//
//   SECRET=S… npm run claim -- testnet G…                    under certbot, which says where the files are
//   SECRET=S… npm run claim -- testnet G… /path/to/folder    fullchain.pem and privkey.pem are in this folder
//
// G… is the account that keeps the website. SECRET belongs to any account that pays the fee, about 0.1 XLM. It can be
// another one, because it can only pay: the certificate signs which account the website goes to.
import { createPrivateKey, sign, X509Certificate } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { claimText, deployments, desk, hint, idOf, NETWORKS, v } from './lib.mjs';

const [network, keeper, folder = process.env.RENEWED_LINEAGE] = process.argv.slice(2);
const at = NETWORKS[network] && deployments()[network];
if (!at || !keeper || !folder || !process.env.SECRET) {
  console.error('Use: SECRET=S… npm run claim -- testnet | mainnet G… [folder with fullchain.pem and privkey.pem]');
  process.exit(1);
}
const me = desk(network, process.env.SECRET);
const pem = readFileSync(join(folder, 'fullchain.pem'), 'utf8');
const chain = pem
  .match(/-----BEGIN CERTIFICATE-----[^-]+-----END CERTIFICATE-----/g)
  .map((p) => new X509Certificate(p));
const key = createPrivateKey(readFileSync(join(folder, 'privkey.pem')));
if (key.asymmetricKeyDetails?.namedCurve !== 'prime256v1') {
  console.error('The key of this certificate is not a P-256 key. Ask certbot for one with --key-type ecdsa.');
  process.exit(1);
}
const [cert, ...above] = chain.map((c) => c.raw);
const life = (Date.parse(chain[0].validTo) - Date.parse(chain[0].validFrom)) / 86_400_000;
if (life > 46) {
  console.error(
    `This certificate lives ${Math.round(life)} days. The contract takes only the kind that is made after a fresh look at the website, which lives 45 days or less.`,
  );
  console.error(
    'Ask for it once, and every renewal will be of that kind: certbot certonly --key-type ecdsa --preferred-profile tlsserver -d your-site.com',
  );
  process.exit(1);
}

// The clerk has to know who signed it. If Let's Encrypt has a new key, the chain says who vouches for it.
const ids = above.map(idOf);
const known = await Promise.all(ids.map((id) => me.ask(at.clerk, 'authority', v.bytes(id))));
const top = known.findIndex((end) => end && Number(end) * 1000 > Date.now());
if (top < 0)
  throw new Error(
    'The clerk knows none of the authorities in fullchain.pem. The website can show it one by one on the page.',
  );
for (let i = top - 1; i >= 0; i--)
  await me.call(
    'introduce an authority',
    at.clerk,
    'learn',
    v.bytes(above[i]),
    v.bytes(ids[i + 1]),
    v.bytes(hint(above[i])),
  );

const names = (chain[0].subjectAltName ?? '').split(', ').map((n) => n.replace(/^DNS:/, ''));
let bad = 0;
for (const name of names.filter((n) => !n.startsWith('*.'))) {
  const signature = sign('sha256', claimText(network, at.counter, name, keeper, cert), {
    key,
    dsaEncoding: 'ieee-p1363',
  });
  try {
    const r = await me.call(
      name,
      at.counter,
      'claim',
      v.text(name),
      v.bytes(cert),
      v.bytes(ids[0]),
      v.bytes(hint(cert)),
      v.who(keeper),
      v.bytes(signature),
    );
    console.log(
      r.next
        ? `  ${name} has another keeper. It goes to you on ${new Date(Number(r.at) * 1000).toDateString()}.`
        : `  ${name} is kept by ${r.keeper}.`,
    );
  } catch (e) {
    bad++;
    const code = /Error\(Contract, #(\d+)\)/.exec(e.message)?.[1];
    console.error(
      `  ${name}: ${{ 6: 'the certificate is older than two hours. Run this right after a renewal', 13: 'this certificate was shown before. Wait for the next one' }[code] ?? e.message}`,
    );
  }
}
process.exit(bad ? 1 : 0);
