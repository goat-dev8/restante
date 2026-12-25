import { describe, expect, it } from 'vitest';

import { inside } from '../src/lib/der';
import { hint, readPapers } from '../src/lib/papers';
import { practicePapers } from '../src/lib/practice';

describe('papers of the practice office', () => {
  it('are read like real ones, and say who made them', async () => {
    const { chain } = await practicePapers('your-shop.example');
    const p = readPapers(chain[0]!);
    expect([p.name, p.names, p.issuer]).toEqual(['your-shop.example', 1, 'Practice Root']);
    expect(p.from.getTime()).toBeLessThan(Date.now());
    expect(p.until.getTime() - p.from.getTime()).toBe(45 * 86_400_000);
    expect(hint(chain[0]!)).toHaveLength(48);
  });
  it('carry the signature of the practice authority', async () => {
    const { chain } = await practicePapers('a.example');
    const [body, , signature] = inside(chain[0]!);
    const key = inside(chain[1]!, inside(chain[1]!, inside(chain[1]!)[0]!.from)[6]!.from)[1]!;
    const open = await crypto.subtle.importKey(
      'raw',
      chain[1]!.slice(key.to - 97, key.to),
      { name: 'ECDSA', namedCurve: 'P-384' },
      false,
      ['verify'],
    );
    const raw = new Uint8Array(96);
    inside(chain[0]!, signature!.at + 1).forEach((n, i) => {
      const b = chain[0]!.slice(n.at, n.to).slice(-48);
      raw.set(b, 48 * (i + 1) - b.length);
    });
    expect(
      await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-384' }, open, raw, chain[0]!.slice(body!.from, body!.to)),
    ).toBe(true);
  });
});
