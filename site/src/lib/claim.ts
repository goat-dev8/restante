import type { Keypair } from '@stellar/stellar-sdk';

import { Acme, makeKey, request, signText } from './acme';
import { authority, fromPem, hint, readPapers, type Papers } from './papers';
import { pocket, type Claiming } from './pocket';
import { claim, emptyBox, handOver, heldFor, inBox, lookAt, textToSign, type Record } from './post';

export type Stage = 'look' | 'paper' | 'clerk' | 'money';
export type Outcome = { papers: Papers; record: Record; claimTx: string; amount: number; tx: string | null };

/** Asks Let's Encrypt for papers and says what has to be put on the website. The person has accepted the agreement. */
export async function begin(name: string, to: string): Promise<Claiming> {
  const [me, site] = await Promise.all([makeKey(), makeKey()]);
  const acme = new Acme(me);
  const account = await acme.join(true);
  const order = await acme.order(name);
  const c: Claiming = { name, to, me, site, account, order, proof: await acme.proof(order, name), at: Date.now() };
  await pocket.put(c);
  return c;
}

/** On GitHub's own pages the browser may look for the file itself, so nobody asks too early. */
export async function fileIsThere(c: Claiming): Promise<boolean | null> {
  if (!c.name.endsWith('.github.io')) return null;
  try {
    const r = await fetch(`https://${c.name}${c.proof.path}?${Date.now()}`, { cache: 'no-store', signal: AbortSignal.timeout(9000) });
    return r.ok && (await r.text()).trim() === c.proof.text;
  } catch {
    return false;
  }
}

/** The rest of the way: the proof, the certificate, the contract, and the money. */
export async function finish(c: Claiming, by: 'http-01' | 'dns-01', key: Keypair, tell: (s: Stage, papers?: Papers) => void): Promise<Outcome> {
  const acme = new Acme(c.me, c.account);
  tell('look');
  await acme.check(c.order, by);
  tell('paper');
  const [cert, signer] = fromPem(await acme.finish(c.order, await request(c.name, c.site)));
  const papers = readPapers(cert!);
  tell('clerk', papers);
  const signature = await signText(c.site, await textToSign(c.name, c.to));
  const done = await claim(key, { name: c.name, cert: cert!, by: await authority(signer!), hint: hint(cert!), to: c.to, signature });
  await pocket.drop(c.name);
  if (done.value.next) return { papers, record: done.value, claimTx: done.tx, amount: 0, tx: null };
  tell('money', papers);
  return { papers, record: done.value, claimTx: done.tx, ...(await fetchMoney(c.name, key)) };
}

/** Brings everything that is held for a claimed address to its owner. Anybody may press this. */
export async function fetchMoney(name: string, key: Keypair): Promise<{ amount: number; tx: string | null }> {
  const { box } = await lookAt(name);
  const [letters, inside] = await Promise.all([heldFor(name), inBox(box)]);
  let tx: string | null = null;
  // In small bundles, so that one call never becomes too large for the network.
  for (let i = 0; i < letters.length; i += 15) tx = (await handOver(key, name, letters.slice(i, i + 15).map((l) => l.number))).tx;
  if (inside > 0) tx = (await emptyBox(key, box)).tx;
  return { amount: letters.reduce((n, l) => n + l.amount, inside), tx };
}
