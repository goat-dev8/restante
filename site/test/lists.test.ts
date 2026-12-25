import { beforeEach, describe, expect, it, vi } from 'vitest';

import { forget, keep, posted, type Posted } from '../src/lib/drawer';
import { notice } from '../src/lib/notice';
import {
  alreadyOut,
  homeOf,
  movedTo,
  type Person,
  readAmount,
  readRound,
  readTable,
  roundLink,
  share,
} from '../src/lib/round';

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
  it('does not take the front of a large amount for the whole', () => {
    const r = readTable('example.com, 1,500, Rent\nexample.org, 5, Hosting');
    expect(r.rows.map((x) => x.name)).toEqual(['example.org']);
    expect(r.left[0]!.why).toContain('without a comma');
  });
  const people = (l: Record<string, string[]>): Person[] =>
    Object.entries(l).map(([site, p]) => ({ site, packages: p.map((name) => ({ name, repo: '' })) }));
  it('shares a sum to the cent', () => {
    const rows = share(10, people({ 'a.example': ['x'], 'b.example': ['y', 'z'], 'c.example': ['1', '2', '3', '4'] }));
    expect(rows.map((r) => r.amount)).toEqual([3.34, 3.33, 3.33]);
    expect(rows[2]!.note).toBe('Thank you for 1, 2, 3 and 1 more');
  });
  it('gives as many as it reaches so much that it is worth coming for', () => {
    const many = people(Object.fromEntries(Array.from({ length: 138 }, (_, i) => [`s${i}.example`, ['x']])));
    expect(share(10, many, 1)).toHaveLength(10);
    expect(share(10, many, 3).map((r) => r.amount)).toEqual([3.34, 3.33, 3.33]);
    expect(share(1, many).map((r) => r.amount)).toEqual(Array(100).fill(0.01));
    expect(share(0.5, many, 1)).toEqual([]);
  });
});

describe('a list that stopped in the middle', () => {
  const row = (name: string, amount = 5, note = '') => ({ name, amount, note });
  const sent = (name: string, amount = 5, note = '', tx = 'aa'): Posted => ({
    ...row(name, amount, note),
    at: 1,
    tx,
    number: '1',
  });
  const out = (rows: ReturnType<typeof row>[], l: Posted[]) => alreadyOut(rows, l).map((p) => !!p);
  it('knows its lines again when others were changed, added or moved', () => {
    const l = [sent('a.example'), sent('b.example')];
    expect(out([row('new.example'), row('b.example'), row('c.example', 5, 'corrected'), row('a.example')], l)).toEqual([
      false,
      true,
      false,
      true,
    ]);
  });
  it('knows a line whose amount or note was corrected afterwards, but not one that is another invoice', () => {
    const l = [sent('a.example', 5, 'Invoice 7')];
    expect(out([row('a.example', 6, 'Invoice 7')], l)).toEqual([true]);
    expect(out([row('a.example', 5, 'Invoice 8')], l)).toEqual([true]);
    expect(out([row('a.example', 9, 'Invoice 8')], l)).toEqual([false]);
  });
  it('lets one letter answer for one line', () => {
    const twice = [row('a.example', 5, 'x'), row('a.example', 5, 'x')];
    expect(out(twice, [sent('a.example', 5, 'x')])).toEqual([true, false]);
    // The exact twin is taken first, wherever it stands.
    expect(out([row('a.example', 5, 'y'), row('a.example', 5, 'x')], [sent('a.example', 5, 'x')])).toEqual([
      false,
      true,
    ]);
  });
});

describe('the people behind a package', () => {
  it('are found on their own website first, and else at the account where the code is', () => {
    expect(homeOf({ homepage: 'https://axios-http.com' })).toEqual({ site: 'axios-http.com', repo: '' });
    expect(
      homeOf({
        homepage: 'https://github.com/npm/node-semver#readme',
        repository: { url: 'git+https://github.com/npm/node-semver.git' },
      }),
    ).toEqual({ site: 'npm.github.io', repo: 'npm/node-semver' });
    expect(homeOf({ repository: 'github:Someone/thing' })?.site).toBe('someone.github.io');
    expect(homeOf({ repository: { url: 'git@github.com:some-one/thing.git' } })).toEqual({
      site: 'some-one.github.io',
      repo: 'some-one/thing',
    });
  });
  it('are never strangers who only have a similar address', () => {
    for (const url of [
      'https://gitlab.com/github/foo/bar.git',
      'https://mygithub.com/acme/thing',
      'https://github.com.evil.example/acme/thing',
      'https://github.com/sponsors/ann',
      'https://github.com/orgs/acme/projects',
    ])
      expect(homeOf({ repository: { url } }), url).toBe(null);
    expect(homeOf({ repository: 'acme/thing' })?.site).toBe('acme.github.io');
    expect(homeOf({ repository: { url: 'ssh://git@github.com/acme/thing.git' } })?.site).toBe('acme.github.io');
    expect(homeOf({ repository: { url: 'git://github.com/acme/thing.git' } })?.site).toBe('acme.github.io');
  });
  it('are nobody when the package does not say', () => {
    expect(homeOf({})).toBe(null);
    expect(homeOf({ homepage: 'https://www.npmjs.com/package/x', repository: { url: 'https://gitlab.com/a/b' } })).toBe(
      null,
    );
  });
  it('are followed when their code has moved', () => {
    const code = (site: string, ...repos: string[]): Person => ({
      site: `${site}.github.io`,
      packages: repos.map((repo) => ({ name: repo.split('/')[1]!, repo })),
    });
    const l = [code('old', 'old/signature', 'old/other'), code('new', 'new/thing')];
    const after = movedTo(l, 'old/signature', 'new');
    expect(after.map((p) => [p.site, p.packages.map((x) => x.repo)])).toEqual([
      ['new.github.io', ['new/thing', 'new/signature']],
      ['old.github.io', ['old/other']],
    ]);
    // Nobody is left at an old name once all of the code has moved.
    expect(movedTo([code('old', 'old/a')], 'old/a', 'new').map((p) => p.site)).toEqual(['new.github.io']);
  });
});

describe('one link for a whole round', () => {
  it('says which letters, and nothing else gets in', () => {
    const l = [
      { name: 'someone.github.io', number: '18446744073709551615' },
      { name: 'a.example', number: '7' },
    ];
    expect(readRound(`#${roundLink(l)}`)).toEqual(l);
    expect(readRound('#A.example~7,a.example,a.example~x!,<b>~7,https://a.example~7,,a.example~7')).toEqual([l[1]]);
    expect(readRound('')).toEqual([]);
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
    expect(notice({ ...l, name: 'somebody.github.io' }).body).toContain('a repository with exactly that name');
    expect(n.body).toContain('https://here.example/letter/a.example/4');
    expect(n.body).toContain('Nobody will ask you for a password');
    expect(n.body).not.toContain('cannot take it back');
  });
  it('names the promise', () =>
    expect(notice({ ...l, firm: Date.UTC(2027, 0, 5, 12) }).body).toContain('before 5 January 2027'));
});
