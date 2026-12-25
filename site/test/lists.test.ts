import { beforeEach, describe, expect, it, vi } from 'vitest';

import { forget, keep, posted, type Posted } from '../src/lib/drawer';
import { notice } from '../src/lib/notice';
import { homeOf, readAmount, readTable, share } from '../src/lib/round';

const shelf = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (k: string) => shelf.get(k) ?? null,
  setItem: (k: string, v: string) => shelf.set(k, v),
});
vi.stubGlobal('location', { origin: 'https://here.example' });
beforeEach(() => shelf.clear());

describe('a table of websites', () => {
  it('reads what a spreadsheet saves', () => {
    const r = readTable(
      'Website,Amount,Note\r\nexample.com,"1,250.50","June, ""last"" part"\r\nhttps://www.example.org/x,$5\r\n',
    );
    expect(r.left).toEqual([]);
    expect(r.rows).toEqual([
      { name: 'example.com', amount: 1250.5, note: 'June, "last" part' },
      { name: 'example.org', amount: 5, note: '' },
    ]);
  });
  it('reads other separators', () => {
    for (const s of [',', ';', '\t'])
      expect(readTable(`example.com${s}5${s}a\nexample.org${s}6${s}b`).rows.map((r) => r.amount)).toEqual([5, 6]);
  });
  it('says what it has left out, and why', () => {
    const r = readTable('example.com,5\nanna@gmail.com,7\nexample.org,-3\nexample.net,many');
    expect(r.rows).toHaveLength(1);
    expect(r.left.map((l) => l.what)).toEqual(['anna@gmail.com,7', 'example.org -3', 'example.net many']);
  });
  it('finds the mark between the columns once for the whole file', () => {
    // A semicolon in a note is only a semicolon.
    const r = readTable('example.com,1200,Rent; December\nexample.org,5,Hosting');
    expect(r).toEqual({
      rows: [
        { name: 'example.com', amount: 1200, note: 'Rent; December' },
        { name: 'example.org', amount: 5, note: 'Hosting' },
      ],
      left: [],
    });
    expect(readTable('example.com,5,one line; and a half').rows[0]!.note).toBe('one line; and a half');
  });
  it('never drops a line without a word', () => {
    const r = readTable('example.com,twelve hundred,Rent\nexample.org,5');
    expect([r.rows.length, r.left.length]).toEqual([1, 1]);
  });
  it('reads a sum in one way or not at all', () => {
    for (const [s, n] of [
      ['5', 5],
      ['$1,250.50', 1250.5],
      ['1.250,50', 1250.5],
      ['0,5', 0.5],
      ['12 USDC', 12],
      ['5.5', 5.5],
    ] as const)
      expect(readAmount(s), s).toBe(n);
    for (const s of ['1.500', '0x10', '1e3', '-3', '', '1,2,3', '5.555']) expect(readAmount(s), s).toBe(null);
  });
  it('shares a sum to the cent', () => {
    const rows = share(
      10,
      new Map([
        ['a.example', ['x']],
        ['b.example', ['y', 'z']],
        ['c.example', ['1', '2', '3', '4']],
      ]),
    );
    expect(rows.map((r) => r.amount)).toEqual([3.34, 3.33, 3.33]);
    expect(rows[2]!.note).toBe('Thank you for 1, 2, 3 and 1 more');
  });
});

describe('the people behind a package', () => {
  it('are found on their own website first, and else at the account where the code is', () => {
    expect(homeOf({ homepage: 'https://axios-http.com' })).toBe('axios-http.com');
    expect(
      homeOf({
        homepage: 'https://github.com/npm/node-semver#readme',
        repository: { url: 'git+https://github.com/npm/node-semver.git' },
      }),
    ).toBe('npm.github.io');
    expect(homeOf({ repository: 'github:Someone/thing' })).toBe('someone.github.io');
    expect(homeOf({ repository: { url: 'git@github.com:some-one/thing.git' } })).toBe('some-one.github.io');
  });
  it('are nobody when the package does not say', () => {
    expect(homeOf({})).toBe('');
    expect(homeOf({ homepage: 'https://www.npmjs.com/package/x', repository: { url: 'https://gitlab.com/a/b' } })).toBe(
      '',
    );
  });
});

describe('what this browser has posted', () => {
  const one: Posted = { name: 'a.example', amount: 5, note: '', at: 1, tx: 'aa', number: null, open: '3' };
  it('keeps a letter once, with the latest that is known of it', () => {
    keep(one);
    keep({ ...one, number: '3', open: undefined });
    expect(posted()).toEqual([{ ...one, number: '3', open: undefined }].map((p) => JSON.parse(JSON.stringify(p))));
  });
  it('tells apart the letters of one transaction', () => {
    keep(one);
    keep({ ...one, index: 1 });
    keep({ ...one, name: 'b.example' });
    forget({ ...one, index: 1 });
    expect(posted().map((p) => p.name)).toEqual(['b.example', 'a.example']);
  });
  it('survives a broken list', () => {
    shelf.set('restante.posted', '{');
    expect(posted()).toEqual([]);
  });
});

describe('what the owner is told', () => {
  const l = { name: 'a.example', amount: 1250.5, note: 'Invoice 7', number: '4' };
  it('says how much, for what, and where', () => {
    const n = notice(l);
    expect(n.subject).toBe('$1,250.50 in test dollars for a.example: Invoice 7');
    expect(n.body).toContain('worth nothing');
    expect(notice({ ...l, name: 'somebody.github.io' }).body).toContain('make a repository with exactly that name');
    expect(n.body).toContain('https://here.example/letter/a.example/4');
    expect(n.body).toContain('Nobody will ask you for a password');
    expect(n.body).not.toContain('cannot take it back');
  });
  it('names the promise', () =>
    expect(notice({ ...l, firm: Date.UTC(2027, 0, 5, 12) }).body).toContain('before 5 January 2027'));
});
