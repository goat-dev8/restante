/** Just enough DER, the format of certificates, to read one and to ask for one. */
export type Part = { tag: number; from: number; at: number; to: number };

export function part(b: Uint8Array, from = 0): Part {
  let size = b[from + 1]!;
  let at = from + 2;
  if (size > 127) {
    const more = size & 127;
    size = 0;
    for (let i = 0; i < more; i++) size = size * 256 + b[at + i]!;
    at += more;
  }
  if (!(at + size <= b.length)) throw new Error('This is cut short');
  return { tag: b[from]!, from, at, to: at + size };
}

/** The parts inside the part that starts at `from`. */
export function inside(b: Uint8Array, from = 0): Part[] {
  const all = part(b, from);
  const list: Part[] = [];
  for (let i = all.at; i < all.to;) {
    const p = part(b, i);
    list.push(p);
    i = p.to;
  }
  return list;
}

export function join(...list: (Uint8Array | number[])[]): Uint8Array {
  const out = new Uint8Array(list.reduce((n, x) => n + x.length, 0));
  let at = 0;
  for (const x of list) {
    out.set(x, at);
    at += x.length;
  }
  return out;
}

export function wrap(tag: number, ...body: (Uint8Array | number[])[]): Uint8Array {
  const all = join(...body);
  const n = all.length;
  const size = n < 128 ? [n] : n < 256 ? [0x81, n] : [0x82, n >> 8, n & 255];
  return join([tag, ...size], all);
}

export const bytesOf = (n: bigint, size: number) =>
  Uint8Array.from(
    n
      .toString(16)
      .padStart(size * 2, '0')
      .match(/../g)!,
    (h) => parseInt(h, 16),
  );
export const numberOf = (b: Uint8Array) => BigInt(`0x${hex(b) || '0'}`);
export const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');

/** A whole number, with the zero in front that keeps it from being read as negative. */
export function whole(b: Uint8Array): Uint8Array {
  let i = 0;
  while (i < b.length - 1 && !b[i]) i++;
  const cut = b.subarray(i);
  return cut[0]! > 127 ? wrap(0x02, [0], cut) : wrap(0x02, cut);
}
