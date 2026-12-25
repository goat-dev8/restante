import { Acme, makeKey, request, signText } from './acme';
import { inside } from './der';
import { authority, fromPem, hint, readPapers, type Papers } from './papers';
import { pocket, type Claiming } from './pocket';
import { claim, inBox, lookAt, type Record } from './post';
import type { Signer } from './signer';
import { act, ask, claimText } from './stellar';
import { val } from './values';
import { No } from './words';
import { world } from './world';

export type Stage = 'look' | 'paper' | 'clerk';
export type Outcome = { papers: Papers; record: Record; tx: string; amount: number };

const HOUR = 3_600_000;
/** The contract takes a certificate for two hours. A little earlier than that it is not worth trying. */
export const stillFresh = (p: Papers) => Date.now() < p.from.getTime() + 2 * HOUR - 60_000;
const print = async (b: Uint8Array) => new Uint8Array(await crypto.subtle.digest('SHA-256', b as BufferSource));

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
    const r = await fetch(`https://${c.name}${c.proof.path}?${Date.now()}`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(9000),
    });
    return r.ok && (await r.text()).trim() === c.proof.text;
  } catch {
    return false;
  }
}

/** The rest of the way. Whatever is done is kept, so that a failure later on does not cost another certificate. */
export async function finish(
  c: Claiming,
  by: 'http-01' | 'dns-01',
  who: Signer,
  tell: (s: Stage, papers?: Papers) => void,
): Promise<Outcome> {
  if (c.pem && !stillFresh(readPapers(fromPem(c.pem)[0]!))) {
    await pocket.drop(c.name);
    throw new No('This certificate has become too old while you were away. Start again.');
  }
  if (!c.pem) {
    const acme = new Acme(c.me, c.account);
    tell('look');
    await acme.check(c.order, by);
    tell('paper');
    c.pem = await acme.finish(c.order, await request(c.name, c.site));
    await pocket.put(c);
  }
  const chain = fromPem(c.pem);
  const papers = readPapers(chain[0]!);
  tell('clerk', papers);
  const signature = await signText(c.site, claimText(c.name, c.to, await print(chain[0]!)));
  const out = await show(c.name, chain, c.to, signature, who);
  await pocket.drop(c.name);
  return out;
}

/** The whole way in the practice office, where this page makes the papers by itself. */
export async function pretend(
  name: string,
  to: string,
  who: Signer,
  tell: (s: Stage, papers?: Papers) => void,
): Promise<Outcome> {
  tell('paper');
  const { chain, key } = await (await import('./practice')).practicePapers(name);
  tell('clerk', readPapers(chain[0]!));
  return show(name, chain, to, await signText(key, claimText(name, to, await print(chain[0]!))), who);
}

/** Shows a certificate and a signature to the counter, whoever made them and wherever. */
export async function show(
  name: string,
  chain: Uint8Array[],
  to: string,
  signature: Uint8Array,
  who: Signer,
): Promise<Outcome> {
  const papers = readPapers(chain[0]!);
  const by = await introduce(chain.slice(1), who);
  try {
    const { value, tx } = await claim(who, { name, cert: chain[0]!, by, hint: hint(chain[0]!), to, signature });
    return { papers, record: value, tx, amount: await inBox((await lookAt(name)).box) };
  } catch (e) {
    // The answer can get lost on its way back although the claim went through. The network remembers.
    const { record } = await lookAt(name).catch(() => ({ record: null }));
    if (!record || Number(record.paper) * 1000 !== papers.from.getTime()) throw e;
    return { papers, record, tx: '', amount: await inBox((await lookAt(name)).box) };
  }
}

/**
 * Makes sure that the clerk knows the authority that signed a certificate, and returns its id. Let's Encrypt changes its
 * signing keys now and then. The chain that comes with the certificate says who vouches for the new one, so anybody can
 * introduce it, and nobody has to wait for us.
 */
async function introduce(above: Uint8Array[], who: Signer): Promise<Uint8Array> {
  if (!above.length)
    throw new No('The file holds only one certificate. It needs the whole chain, such as fullchain.pem.');
  const ids = await Promise.all(above.map(authority));
  const known = await Promise.all(ids.map((id) => ask<bigint | null>(world.clerk, 'authority', val.bytes(id))));
  const good = (i: number) => known[i] != null && Number(known[i]) * 1000 > Date.now();
  let top = ids.findIndex((_, i) => good(i));
  if (top < 0) {
    // None of them is known by name. The last one may still be signed by a root that the clerk has from its first day.
    const root = await rootAbove(above.at(-1)!);
    if (!root) throw new No('This certificate does not lead back to a root of Let’s Encrypt that the clerk knows.');
    await learn(above.at(-1)!, root, who);
    top = above.length - 1;
  }
  for (let i = top - 1; i >= 0; i--) await learn(above[i]!, ids[i + 1]!, who);
  return ids[0]!;
}

const learn = (cert: Uint8Array, by: Uint8Array, who: Signer) =>
  act<Uint8Array>(who, world.clerk, 'learn', val.bytes(cert), val.bytes(by), val.bytes(hint(cert)));

/** Finds the root whose name stands as the issuer in this certificate. */
async function rootAbove(cert: Uint8Array): Promise<Uint8Array | null> {
  const fields = inside(cert, inside(cert)[0]!.from);
  const issuer = new TextDecoder().decode(cert.subarray(fields[3]!.at, fields[3]!.to));
  const name = ['isrg-root-x2', 'root-ye'].find((r) => issuer.toLowerCase().replaceAll(' ', '-').includes(r));
  if (!name) return null;
  return authority(new Uint8Array(await (await fetch(`/papers/${name}.der`)).arrayBuffer()));
}

/** What an owner signs with a key that never leaves their own server, and the command that does it. */
export async function atHome(name: string, chain: Uint8Array[], to: string) {
  const text = claimText(name, to, await print(chain[0]!));
  const b64 = btoa(String.fromCharCode(...text));
  return `echo ${b64} | openssl base64 -d -A | openssl dgst -sha256 -sign /etc/letsencrypt/live/${name}/privkey.pem | openssl base64 -A`;
}

/** A signature the way OpenSSL writes it, as the 64 bytes the contract wants. */
export function fromOpenssl(b64: string): Uint8Array {
  let der: Uint8Array;
  try {
    der = Uint8Array.from(atob(b64.replace(/\s/g, '')), (c) => c.charCodeAt(0));
    const [r, s] = inside(der).map((p) => der.subarray(p.at, p.to)) as [Uint8Array, Uint8Array];
    const out = new Uint8Array(64);
    for (const [n, at] of [
      [r, 32],
      [s, 64],
    ] as const) {
      const cut = n[0] === 0 ? n.subarray(1) : n;
      if (cut.length > 32) throw new Error();
      out.set(cut, at - cut.length);
    }
    return out;
  } catch {
    throw new No('That is not a signature. Paste the whole line that the command printed.');
  }
}
