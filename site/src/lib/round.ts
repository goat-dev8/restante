import type { Posted } from './drawer';
import { accountIn, asAddress } from './names';

export type Row = { name: string; amount: number; note: string };
/** `left` says why something in the file is not in the list. */
export type Round = { rows: Row[]; left: { what: string; why: string }[] };

/** Cuts one line of a table at `mark`, with quotes around what holds one of them. */
function cells(line: string, mark: string): string[] {
  const out: string[] = [];
  let [cell, quoted] = ['', false];
  for (let i = 0; i < line.length; i++) {
    const c = line[i]!;
    if (c === '"' && quoted && line[i + 1] === '"') [cell, i] = [`${cell}"`, i + 1];
    else if (c === '"') quoted = !quoted;
    else if (c === mark && !quoted) [out[out.length], cell] = [cell.trim(), ''];
    else cell += c;
  }
  return [...out, cell.trim()];
}

/** Reads a sum the way it is written in English or on the continent. Null when it could mean two things. */
export function readAmount(text: string): number | null {
  const s = text.replace(/[$\s]|USDC?/gi, '');
  if (/^(\d+|\d{1,3}(,\d{3})+)(\.\d{1,2})?$/.test(s)) return Number(s.replaceAll(',', ''));
  if (/^(\d+|\d{1,3}(\.\d{3})+),\d{1,2}$/.test(s)) return Number(s.replaceAll('.', '').replace(',', '.'));
  return null;
}

/** Reads `website, amount, note` line by line, the way a spreadsheet saves it. */
export function readTable(text: string): Round {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  // One file has one mark between its columns. It is the one that makes sense of the most lines.
  const sense = (mark: string) =>
    lines.filter((l) => asAddress(cells(l, mark)[0]!) && readAmount(cells(l, mark)[1] ?? '') !== null).length;
  const mark = [',', ';', '\t'].reduce((best, m) => (sense(m) > sense(best) ? m : best));
  const r: Round = { rows: [], left: [] };
  for (const [i, line] of lines.entries()) {
    const [site = '', much = '', ...rest] = cells(line, mark);
    const name = asAddress(site);
    const amount = readAmount(much);
    // The first line of a table is often its headings.
    if (!name && i === 0 && !/\d/.test(much) && lines.length > 1 && !site.includes('.')) continue;
    if (!name) r.left.push({ what: line.trim().slice(0, 60), why: 'no web address in it' });
    // `1,500` without quotes falls apart into two cells, and nobody meant one dollar.
    else if (mark === ',' && /^\$?\d{1,3}$/.test(much) && /^\d{3}(\.\d+)?$/.test(rest[0] ?? ''))
      r.left.push({ what: `${name} ${much},${rest[0]}`, why: 'write a large amount without a comma, or in quotes' });
    else if (amount === null)
      r.left.push({ what: `${name} ${much}`.trim(), why: 'the amount can be read in two ways, or not at all' });
    else if (!(amount > 0) || amount > 99_999.99)
      r.left.push({ what: `${name} ${much}`, why: 'the amount has to be between $0.01 and $99,999.99' });
    else r.rows.push({ name, amount, note: rest.join(', ').slice(0, 80) });
  }
  return r;
}

/** Homes of code that belong to a company and not to the person who wrote the code. */
const NOT_THEIRS = /(^|\.)(github|gitlab|npmjs|bitbucket|unpkg|jsdelivr|opencollective|sourceforge)\.(com|org|net)$/;
type Package = { dependencies?: Record<string, string>; devDependencies?: Record<string, string> };
type Entry = { homepage?: string; repository?: string | { url?: string } };

/** `repo` is where the code is on GitHub, if the page of that account stands in for a website. */
type Home = { site: string; repo: string };
/** Somebody whose work a project uses. */
export type Person = { site: string; packages: { name: string; repo: string }[] };

/** Where the code is, in all the ways in which a package may write that. Only what is certainly on GitHub counts. */
function codeAt(place = ''): { account: string; repo: string } | null {
  const url = place
    .trim()
    .replace(/^git\+/, '')
    .replace(/^github:/, 'https://github.com/')
    .replace(/^git@github\.com:/, 'https://github.com/');
  const at = URL.canParse(url) ? new URL(url) : null;
  if (!at || !/^(www\.)?github\.com$/i.test(at.hostname)) return null;
  const account = accountIn(at.pathname);
  const name = at.pathname.split('/')[2]?.replace(/\.git$/, '') ?? '';
  return account ? { account, repo: name && `${account}/${name}` } : null;
}

/**
 * The website of the people behind a package. If it has none of its own, it is the page that GitHub gives to the account
 * where the code is: only the one who has the account `someone` can put anything on `someone.github.io`.
 */
export function homeOf(p: Entry): Home | null {
  const own = asAddress(p.homepage ?? '');
  if (own && !NOT_THEIRS.test(own) && !codeAt(p.homepage)) return { site: own, repo: '' };
  // `someone/thing` is how a package.json shortens the address of code on GitHub.
  const place =
    typeof p.repository === 'string'
      ? p.repository.replace(/^([\w-]+\/[\w.-]+)$/, 'https://github.com/$1')
      : p.repository?.url;
  const code = codeAt(place) ?? codeAt(p.homepage);
  return code && { site: `${code.account}.github.io`, repo: code.repo };
}

/** Whoever wrote the most of it comes first. */
const inOrder = (l: Person[]) =>
  l.sort((a, b) => b.packages.length - a.packages.length || a.site.localeCompare(b.site));
const add = (l: Person[], site: string, one: Person['packages'][number]) => {
  const there = l.find((p) => p.site === site);
  if (there) there.packages.push(one);
  else l.push({ site, packages: [one] });
};

/** Finds the people behind the packages that a project is built on. Several packages may come from one of them. */
export async function readPackages(
  text: string,
  told?: (done: number, of: number) => void,
): Promise<{ people: Person[]; left: Round['left'] }> {
  const p = JSON.parse(text) as Package;
  const names = [...new Set([...Object.keys(p.dependencies ?? {}), ...Object.keys(p.devDependencies ?? {})])];
  const people: Person[] = [];
  const left: Round['left'] = [];
  const todo = [...names];
  let done = 0;
  await Promise.all(
    Array.from({ length: 10 }, async () => {
      for (let n = todo.shift(); n; n = todo.shift()) {
        const r = await fetch(`https://registry.npmjs.org/${n.replace('/', '%2f')}/latest`, {
          signal: AbortSignal.timeout(12_000),
        }).catch(() => null);
        const home = r?.ok ? homeOf((await r.json()) as Entry) : null;
        if (home) add(people, home.site, { name: n, repo: home.repo });
        else left.push({ what: n, why: r?.ok ? 'says nowhere who made it' : 'could not be looked up' });
        told?.(++done, names.length);
      }
    }),
  );
  return { people: inOrder(people), left };
}

/** The code of a package has moved to another account since the package was written, so its thanks go there. */
export function movedTo(people: Person[], repo: string, owner: string): Person[] {
  const rest = people.map((p) => ({ ...p, packages: p.packages.filter((x) => x.repo !== repo) }));
  for (const x of people.flatMap((p) => p.packages.filter((x) => x.repo === repo)))
    add(rest, `${owner}.github.io`, { name: x.name, repo: `${owner}/${repo.split('/')[1]}` });
  return inOrder(rest.filter((p) => p.packages.length));
}

/**
 * Splits a sum over people to the cent, so that nothing is lost in rounding. Nobody comes for a few cents, so each gets
 * at least so much, and the sum goes to as many as it reaches.
 */
export function share(total: number, people: Person[], least = 0.01): Row[] {
  const cents = Math.round(total * 100);
  const n = Math.min(people.length, Math.floor(cents / Math.max(1, Math.round(least * 100))));
  return people.slice(0, n).map(({ site, packages }, i) => ({
    name: site,
    amount: (Math.floor(cents / n) + (i < cents % n ? 1 : 0)) / 100,
    note: `Thank you for ${packages
      .slice(0, 3)
      .map((p) => p.name)
      .join(', ')}${packages.length > 3 ? ` and ${packages.length - 3} more` : ''}`.slice(0, 80),
  }));
}

/** All letters of a round in one address, so that one link tells everybody. `someone.github.io~3w5e11264sg0,…` */
export const roundLink = (l: { name: string; number: string }[]) =>
  l.map((p) => `${p.name}~${BigInt(p.number).toString(36)}`).join(',');
/** Reads it back. What is no letter is left out. */
export function readRound(hash: string): { name: string; number: string }[] {
  return hash
    .replace(/^#/, '')
    .split(',')
    .slice(0, 300)
    .flatMap((one) => {
      const [name = '', number = ''] = one.split('~');
      if (!/^[0-9a-z]{1,13}$/.test(number) || asAddress(name) !== name || !name) return [];
      return [{ name, number: [...number].reduce((n, c) => n * 36n + BigInt(parseInt(c, 36)), 0n).toString() }];
    });
}

/**
 * Which lines of a list have gone out already. A letter answers for one line: first for the one that says exactly the
 * same, and then for one to the same website whose amount or note was corrected since. So a list that stopped in the
 * middle can be repaired and sent again, and nobody is paid twice.
 */
export function alreadyOut(rows: Row[], sent: Posted[]): (Posted | undefined)[] {
  const rest = [...sent];
  const out: (Posted | undefined)[] = rows.map(() => undefined);
  const alike: ((r: Row, p: Posted) => boolean)[] = [
    (r, p) => p.amount === r.amount && p.note === r.note,
    (r, p) => p.amount === r.amount || p.note === r.note,
  ];
  for (const same of alike)
    for (const [i, r] of rows.entries()) {
      const k = out[i] ? -1 : rest.findIndex((p) => p.name === r.name && same(r, p));
      if (k >= 0) out[i] = rest.splice(k, 1)[0];
    }
  return out;
}
