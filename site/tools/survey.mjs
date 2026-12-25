#!/usr/bin/env node
// Asks the public name service whether websites let Let's Encrypt make certificates for them. Those that do not could
// never collect. The answers for the 2,000 best-known websites (tranco-list.eu, 25 December 2026) are in docs/survey.csv.
//
//   npm run survey -- example.com other.org       these websites
//   npm run survey -- 100                          the first hundred of the list, compared with what is written there
import { readFileSync } from 'node:fs';

const list = readFileSync(new URL('../../docs/survey.csv', import.meta.url), 'utf8')
  .trim()
  .split('\n')
  .slice(1)
  .map((l) => l.split(','));
const args = process.argv.slice(2);
const count = /^\d+$/.test(args[0] ?? '') ? Number(args[0]) : 0;
const names = count ? list.slice(0, count).map((l) => l[0]) : args;
if (!names.length) {
  console.log(
    `${list.filter((l) => l[1] === 'yes').length} of ${list.length} websites let Let's Encrypt make certificates for them. ${list.filter((l) => l[4]?.startsWith('read')).length} showed one that the clerk reads.`,
  );
  process.exit(0);
}

async function rules(name) {
  const r = await fetch(`https://cloudflare-dns.com/dns-query?name=${name}&type=CAA`, {
    headers: { accept: 'application/dns-json' },
    signal: AbortSignal.timeout(9000),
  });
  return ((await r.json()).Answer ?? [])
    .filter((a) => a.type === 257)
    .flatMap((a) => /^\d+\s+issue\s+"?([^";]*)/i.exec(a.data)?.[1]?.trim() ?? []);
}
/** The nearest rule counts, from the address itself upwards. No rule at all lets everybody. */
async function may(name) {
  const parts = name.split('.');
  for (let i = 0; i < parts.length - 1; i++) {
    const found = await rules(parts.slice(i).join('.'));
    if (found.length) return found.includes('letsencrypt.org') ? 'yes' : 'no';
  }
  return 'yes';
}

let [yes, same] = [0, 0];
const todo = [...names];
await Promise.all(
  Array.from({ length: 10 }, async () => {
    for (let n = todo.shift(); n; n = todo.shift()) {
      const now = await may(n).catch(() => 'no answer');
      yes += now === 'yes';
      const then = list.find((l) => l[0] === n)?.[1];
      same += now === then;
      if (!count || now !== then) console.log(`${n.padEnd(30)} ${now}${count ? `, was ${then}` : ''}`);
    }
  }),
);
console.log(
  `${yes} of ${names.length} let Let's Encrypt make certificates for them.${count ? ` ${same} answers are the same as in the list.` : ''}`,
);
