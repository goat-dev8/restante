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
  const code = `${typeof p.repository === 'string' ? p.repository : (p.repository?.url ?? '')} ${p.homepage ?? ''}`;
  const account = /github(?:\.com)?[/:]([a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?)\//i.exec(code)?.[1];
  return account ? `${account.toLowerCase()}.github.io` : '';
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

/** Splits a sum over the sites to the cent, so that nothing is lost in rounding. */
export function share(total: number, sites: Map<string, string[]>): Row[] {
  const cents = Math.round(total * 100);
  const n = sites.size;
  return [...sites].map(([name, packages], i) => ({
    name,
    amount: (Math.floor(cents / n) + (i < cents % n ? 1 : 0)) / 100,
    note: `Thank you for ${packages.slice(0, 3).join(', ')}${packages.length > 3 ? ` and ${packages.length - 3} more` : ''}`.slice(
      0,
      80,
    ),
  }));
}
