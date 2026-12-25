import { bytesOf, inside, numberOf, part } from './der';

/** What a website's certificate says, read out for people. The contract reads the same bytes by itself. */
export type Papers = {
  name: string;
  names: number;
  all: string[];
  issuer: string;
  from: Date;
  until: Date;
  serial: string;
};

const text = (b: Uint8Array) => new TextDecoder().decode(b);

function date(b: Uint8Array, p: { tag: number; at: number; to: number }) {
  const s = text(b.subarray(p.at, p.to));
  const [y, rest] = p.tag === 0x17 ? [`20${s.slice(0, 2)}`, s.slice(2)] : [s.slice(0, 4), s.slice(4)];
  return new Date(
    `${y}-${rest.slice(0, 2)}-${rest.slice(2, 4)}T${rest.slice(4, 6)}:${rest.slice(6, 8)}:${rest.slice(8, 10)}Z`,
  );
}

export function readPapers(cert: Uint8Array): Papers {
  // version, serial, algorithm, issuer, dates, subject, key, …, extensions
  const fields = inside(cert, inside(cert)[0]!.from);
  const [from, until] = inside(cert, fields[4]!.from).map((p) => date(cert, p)) as [Date, Date];
  const issuer = inside(cert, fields[3]!.from).map((set) => {
    const pair = inside(cert, inside(cert, set.from)[0]!.from);
    return text(cert.subarray(pair[1]!.at, pair[1]!.to));
  });
  const names: string[] = [];
  const more = fields.find((f) => f.tag === 0xa3);
  for (const ext of more ? inside(cert, inside(cert, more.from)[0]!.from) : []) {
    const [id, ...rest] = inside(cert, ext.from);
    // 2.5.29.17: the web addresses
    if (cert[id!.at] !== 0x55 || cert[id!.at + 1] !== 0x1d || cert[id!.at + 2] !== 0x11) continue;
    for (const n of inside(cert, rest.at(-1)!.at)) if (n.tag === 0x82) names.push(text(cert.subarray(n.at, n.to)));
  }
  const serial = Array.from(cert.subarray(fields[1]!.at, fields[1]!.to), (x) => x.toString(16).padStart(2, '0')).join(
    '',
  );
  return {
    name: names[0] ?? '',
    names: names.length,
    all: names,
    issuer: `${issuer[1] ?? ''} ${issuer.at(-1) ?? ''}`.trim(),
    from,
    until,
    serial,
  };
}

/** Order of the P-384 curve. */
const N = BigInt('0xffffffffffffffffffffffffffffffffffffffffffffffffc7634d81f4372ddf581a0db248b0a77aecec196accc52973');

function inverse(a: bigint) {
  let [r, s, x, y] = [N, a % N, 0n, 1n];
  while (s) {
    const q = r / s;
    [r, s, x, y] = [s, r - q * s, y, x - q * y];
  }
  return ((x % N) + N) % N;
}

/**
 * One over the `s` of the certificate's signature. Finding it is dear and checking it is cheap, so the browser finds it
 * and the contract checks it. A wrong one is refused.
 */
export function hint(cert: Uint8Array): Uint8Array {
  const signature = inside(cert)[2]!;
  // The first byte says how many bits are left over. Then come r and s.
  const s = inside(cert, signature.at + 1)[1]!;
  return bytesOf(inverse(numberOf(cert.subarray(s.at, s.to))), 48);
}

/** The id under which the contract keeps an authority: the SHA-256 of its P-384 key. */
export async function authority(cert: Uint8Array): Promise<Uint8Array> {
  const key = inside(cert, inside(cert, inside(cert)[0]!.from)[6]!.from)[1]!;
  return new Uint8Array(await crypto.subtle.digest('SHA-256', cert.slice(key.to - 96, key.to)));
}

/** The certificates in a PEM file, first the website's own. */
export function fromPem(pem: string): Uint8Array[] {
  return [...pem.matchAll(/-----BEGIN CERTIFICATE-----([^-]+)-----END CERTIFICATE-----/g)].map((m) => {
    const b = Uint8Array.from(atob(m[1]!.replace(/\s/g, '')), (c) => c.charCodeAt(0));
    return b.subarray(0, part(b).to);
  });
}
