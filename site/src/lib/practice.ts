import authority from '../practice.json';
import { inside, whole, wrap } from './der';

/**
 * Papers for the practice office. This page plays the authority there, with a key that everybody has. The contracts are
 * the same as the real ones and check these papers in the same way. They only know another root.
 */
const oid = (...b: number[]) => wrap(0x06, b);
const text = (tag: number, s: string) => wrap(tag, new TextEncoder().encode(s));
const YES = [0x01, 0x01, 0xff];
const SHA384 = wrap(0x30, oid(0x2a, 0x86, 0x48, 0xce, 0x3d, 0x04, 0x03, 0x03));
const ROOT = 'Practice Root';
const nameOf = (s: string) => wrap(0x30, wrap(0x31, wrap(0x30, oid(0x55, 0x04, 0x03), text(0x0c, s))));
const time = (ms: number) => text(0x17, `${new Date(ms).toISOString().replace(/[-:T]/g, '').slice(2, 14)}Z`);
const extra = (id: number, must: boolean, body: Uint8Array) =>
  wrap(0x30, oid(0x55, 0x1d, id), must ? YES : [], wrap(0x04, body));

async function root(): Promise<CryptoKeyPair> {
  const kind = { name: 'ECDSA', namedCurve: 'P-384' };
  const { d: _, ...open } = authority.key;
  return {
    privateKey: await crypto.subtle.importKey('jwk', authority.key, kind, false, ['sign']),
    publicKey: await crypto.subtle.importKey('jwk', open, kind, true, ['verify']),
  };
}

async function certificate(
  ca: CryptoKeyPair,
  subject: string,
  key: CryptoKey,
  from: number,
  until: number,
  extras: Uint8Array[],
): Promise<Uint8Array> {
  const serial = crypto.getRandomValues(new Uint8Array(12));
  const body = wrap(
    0x30,
    wrap(0xa0, whole(new Uint8Array([2]))),
    whole(serial),
    SHA384,
    nameOf(ROOT),
    wrap(0x30, time(from), time(until)),
    nameOf(subject),
    new Uint8Array(await crypto.subtle.exportKey('spki', key)),
    wrap(0xa3, wrap(0x30, ...extras)),
  );
  const rs = new Uint8Array(
    await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-384' }, ca.privateKey, body as BufferSource),
  );
  const out = wrap(0x30, body, SHA384, wrap(0x03, [0], wrap(0x30, whole(rs.slice(0, 48)), whole(rs.slice(48)))));
  inside(out);
  return out;
}

/** A certificate for any name, made a few minutes ago as far as it says, with its key and the one that signed it. */
export async function practicePapers(name: string): Promise<{ chain: Uint8Array[]; key: CryptoKeyPair }> {
  const [ca, key] = await Promise.all([
    root(),
    crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, [
      'sign',
      'verify',
    ]) as Promise<CryptoKeyPair>,
  ]);
  // A clock that runs a little fast must not make papers from the future.
  const from = Date.now() - 180_000;
  const day = 86_400_000;
  const site = await certificate(ca, name, key.publicKey, from, from + 45 * day, [
    extra(15, true, wrap(0x03, [7, 0x80])),
    extra(37, false, wrap(0x30, oid(0x2b, 0x06, 0x01, 0x05, 0x05, 0x07, 0x03, 0x01))),
    extra(19, true, wrap(0x30)),
    extra(17, false, wrap(0x30, text(0x82, name))),
  ]);
  const own = await certificate(ca, ROOT, ca.publicKey, from - day, from + 900 * day, [
    extra(15, true, wrap(0x03, [1, 0x06])),
    extra(19, true, wrap(0x30, YES)),
  ]);
  return { chain: [site, own], key };
}
