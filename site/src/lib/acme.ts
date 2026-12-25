import { hex, join, whole, wrap } from './der';

/**
 * Asks Let's Encrypt for a certificate, straight from the browser. There is no server of ours in the middle: the key of
 * the website is made here, stays here, and cannot be taken out again.
 */
const DIRECTORY = 'https://acme-v02.api.letsencrypt.org/directory';

export class Turned extends Error {
  constructor(
    message: string,
    readonly kind = '',
  ) {
    super(message);
  }
}

const enc = new TextEncoder();
export const b64 = (b: ArrayBuffer | Uint8Array | string) =>
  btoa(String.fromCharCode(...(typeof b === 'string' ? enc.encode(b) : new Uint8Array(b))))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

const EC = { name: 'ECDSA', namedCurve: 'P-256' } as const;
const SIGN = { name: 'ECDSA', hash: 'SHA-256' } as const;
export const makeKey = () => crypto.subtle.generateKey(EC, false, ['sign', 'verify']);

type Jwk = { crv: string; kty: string; x: string; y: string };
async function jwk(key: CryptoKey): Promise<Jwk> {
  const { crv, kty, x, y } = (await crypto.subtle.exportKey('jwk', key)) as Jwk;
  return { crv, kty, x, y };
}

/** A request for a certificate for one web address, signed by the key that the certificate will carry. */
export async function request(name: string, key: CryptoKeyPair): Promise<Uint8Array> {
  const spki = new Uint8Array(await crypto.subtle.exportKey('spki', key.publicKey));
  const names = wrap(0x30, wrap(0x82, enc.encode(name)));
  const ext = wrap(0x30, [0x06, 0x03, 0x55, 0x1d, 0x11], wrap(0x04, names));
  const wanted = wrap(
    0x30,
    [0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x09, 0x0e],
    wrap(0x31, wrap(0x30, ext)),
  );
  const body = wrap(0x30, [0x02, 0x01, 0x00], wrap(0x30), spki, wrap(0xa0, wanted));
  const raw = new Uint8Array(await crypto.subtle.sign(SIGN, key.privateKey, body as BufferSource));
  const signature = wrap(0x30, whole(raw.subarray(0, 32)), whole(raw.subarray(32)));
  return wrap(
    0x30,
    body,
    wrap(0x30, [0x06, 0x08, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x04, 0x03, 0x02]),
    wrap(0x03, [0], signature),
  );
}

type Directory = {
  newNonce: string;
  newAccount: string;
  newOrder: string;
  meta: { termsOfService: string; profiles?: Record<string, string> };
};
export type Order = {
  url: string;
  status: string;
  authorizations: string[];
  finalize: string;
  certificate?: string;
  error?: { detail?: string };
};
type Challenge = {
  type: string;
  url: string;
  token: string;
  status: string;
  error?: { detail?: string; type?: string };
};

/** What to put on the website, either as a file or as a line in its name records. */
export type Proof = { token: string; path: string; text: string; record: string; value: string };

let directory: Promise<Directory> | undefined;
export const lookUpDirectory = () =>
  (directory ??= fetch(DIRECTORY, { signal: AbortSignal.timeout(20_000) })
    .then((r) => r.json() as Promise<Directory>)
    .catch((e) => ((directory = undefined), Promise.reject(e))));

export class Acme {
  private nonce = '';
  constructor(
    private key: CryptoKeyPair,
    private account = '',
  ) {}

  /** The one line that says who is asking. */
  async print() {
    const { crv, kty, x, y } = await jwk(this.key.publicKey);
    return b64(await crypto.subtle.digest('SHA-256', enc.encode(JSON.stringify({ crv, kty, x, y }))));
  }

  private async post(url: string, payload: unknown, again = true): Promise<Response> {
    const d = await lookUpDirectory();
    if (!this.nonce)
      this.nonce =
        (
          await fetch(d.newNonce, { method: 'HEAD', cache: 'no-store', signal: AbortSignal.timeout(20_000) })
        ).headers.get('Replay-Nonce') ?? '';
    const who = this.account ? { kid: this.account } : { jwk: await jwk(this.key.publicKey) };
    const head = b64(JSON.stringify({ alg: 'ES256', nonce: this.nonce, url, ...who }));
    const body = payload === null ? '' : b64(JSON.stringify(payload));
    const signature = b64(await crypto.subtle.sign(SIGN, this.key.privateKey, enc.encode(`${head}.${body}`)));
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/jose+json' },
      body: JSON.stringify({ protected: head, payload: body, signature }),
      signal: AbortSignal.timeout(30_000),
    });
    this.nonce = r.headers.get('Replay-Nonce') ?? '';
    if (r.ok) return r;
    const why = (await r.json().catch(() => ({}))) as { type?: string; detail?: string };
    if (why.type?.endsWith('badNonce') && again) return this.post(url, payload, false);
    throw new Turned(why.detail ?? `Let's Encrypt answered ${r.status}`, why.type?.split(':').at(-1));
  }

  /** Only after the person has read and accepted the agreement. */
  async join(agreed: true): Promise<string> {
    const d = await lookUpDirectory();
    const r = await this.post(d.newAccount, { termsOfServiceAgreed: agreed });
    return (this.account = r.headers.get('Location')!);
  }

  async order(name: string): Promise<Order> {
    const d = await lookUpDirectory();
    // The kind that lives 45 days or less. The contract takes no other, because it is given only for a fresh proof.
    const r = await this.post(d.newOrder, { identifiers: [{ type: 'dns', value: name }], profile: 'tlsserver' });
    return { ...((await r.json()) as Order), url: r.headers.get('Location')! };
  }

  async proof(order: Order, name: string): Promise<Proof> {
    const a = (await (await this.post(order.authorizations[0]!, null)).json()) as { challenges: Challenge[] };
    const token = a.challenges.find((c) => c.type === 'http-01')?.token ?? a.challenges[0]!.token;
    const text = `${token}.${await this.print()}`;
    return {
      token,
      path: `/.well-known/acme-challenge/${token}`,
      text,
      record: `_acme-challenge.${name}`,
      value: b64(await crypto.subtle.digest('SHA-256', enc.encode(text))),
    };
  }

  /** Tells Let's Encrypt to go and look, and waits for what it saw. */
  async check(order: Order, by: 'http-01' | 'dns-01'): Promise<void> {
    const read = async () =>
      (await (await this.post(order.authorizations[0]!, null)).json()) as { status: string; challenges: Challenge[] };
    let a = await read();
    const mine = a.challenges.find((c) => c.type === by);
    if (a.status === 'pending' && mine) await this.post(mine.url, {});
    for (let i = 0; i < 30 && a.status === 'pending'; i++) {
      await new Promise((r) => setTimeout(r, 1500));
      a = await read();
    }
    if (a.status !== 'valid')
      throw new Turned(
        a.challenges.find((c) => c.error)?.error?.detail ?? 'Let’s Encrypt did not find the proof.',
        'proof',
      );
  }

  /** Swaps the proved order for the certificate. Returns it with the one of the authority that signed it. */
  async finish(order: Order, csr: Uint8Array): Promise<string> {
    let o = (await (await this.post(order.finalize, { csr: b64(csr) })).json()) as Order;
    for (let i = 0; i < 30 && o.status !== 'valid' && o.status !== 'invalid'; i++) {
      await new Promise((r) => setTimeout(r, 1200));
      o = (await (await this.post(order.url, null)).json()) as Order;
    }
    if (!o.certificate) throw new Turned(o.error?.detail ?? 'No certificate was made.');
    return (await this.post(o.certificate, null)).text();
  }
}

export const signText = async (key: CryptoKeyPair, text: Uint8Array) =>
  new Uint8Array(await crypto.subtle.sign(SIGN, key.privateKey, text as BufferSource));
export { hex, join };
