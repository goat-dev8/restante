import type { Posted } from './drawer';
import { asAddress } from './names';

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

/**
 * The website of the people behind a package. If it has none of its own, it is the page that GitHub gives to the account
 * where the code is: only the one who has the account `someone` can put anything on `someone.github.io`.
 */
export function homeOf(p: Entry): string {
  const own = asAddress(p.homepage ?? '');
  if (own && !NOT_THEIRS.test(own)) return own;
  // `someone/thing` is how a package.json shortens the address of code on GitHub.
  const code =
    typeof p.repository === 'string'
      ? p.repository.replace(/^([\w-]+\/[\w.-]+)$/, 'https://github.com/$1')
      : p.repository?.url;
  const account = accountOf(code) || accountOf(p.homepage);
  return account && `${account}.github.io`;
}

/** Pages of GitHub that stand where an account could stand. */
const NOBODY =
  /^(about|apps|collections|contact|customer-stories|enterprise|explore|features|login|marketplace|orgs|pricing|readme|search|security|settings|site|sponsors|topics|trending|users)$/;
/** Whose the code is, in all the ways in which a package may write that. Only what is certainly on GitHub counts. */
function accountOf(place = ''): string {
  const url = place
    .trim()
    .replace(/^git\+/, '')
    .replace(/^github:/, 'https://github.com/')
    .replace(/^git@github\.com:/, 'https://github.com/');
  const at = URL.canParse(url) ? new URL(url) : null;
  if (!at || !/^(www\.)?github\.com$/i.test(at.hostname)) return '';
  const account = at.pathname.split('/')[1]!.toLowerCase();
  return /^[a-z0-9]([a-z0-9-]{0,37}[a-z0-9])?$/.test(account) && !NOBODY.test(account) ? account : '';
}

/** Finds the websites behind the packages that a project is built on. Several packages may come from one site. */
export async function readPackages(text: string): Promise<{ sites: Map<string, string[]>; left: Round['left'] }> {
  const p = JSON.parse(text) as Package;
  const names = [...new Set([...Object.keys(p.dependencies ?? {}), ...Object.keys(p.devDependencies ?? {})])].slice(
    0,
    200,
  );
  const sites = new Map<string, string[]>();
  const left: Round['left'] = [];
  const todo = [...names];
  await Promise.all(
    Array.from({ length: 8 }, async () => {
      for (let n = todo.shift(); n; n = todo.shift()) {
        const r = await fetch(`https://registry.npmjs.org/${n.replace('/', '%2f')}/latest`, {
          signal: AbortSignal.timeout(12_000),
        }).catch(() => null);
        const home = r?.ok ? homeOf((await r.json()) as Entry) : '';
        if (!home) left.push({ what: n, why: r?.ok ? 'says nowhere who made it' : 'could not be looked up' });
        else sites.set(home, [...(sites.get(home) ?? []), n]);
      }
    }),
  );
  return { sites: new Map([...sites].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))), left };
}

/** Splits a sum over the sites to the cent, so that nothing is lost in rounding. Who gets no cent is not in the list. */
export function share(total: number, sites: Map<string, string[]>): Row[] {
  const cents = Math.round(total * 100);
  const n = sites.size;
  return [...sites].slice(0, cents).map(([name, packages], i) => ({
    name,
    amount: (Math.floor(cents / n) + (i < cents % n ? 1 : 0)) / 100,
    note: `Thank you for ${packages.slice(0, 3).join(', ')}${packages.length > 3 ? ` and ${packages.length - 3} more` : ''}`.slice(
      0,
      80,
    ),
  }));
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
