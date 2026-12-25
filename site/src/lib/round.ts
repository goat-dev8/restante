import { asAddress, valid } from './names';

export type Row = { name: string; amount: number; note: string };
/** `left` says why something in the file is not in the list. */
export type Round = { rows: Row[]; left: { what: string; why: string }[] };

/** Cuts one line of a table, with commas, semicolons or tabs, and with quotes around what holds one of them. */
function cells(line: string): string[] {
  const mark = ['\t', ';', ','].find((m) => line.includes(m)) ?? ',';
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

/** Reads `website, amount, note` line by line, the way a spreadsheet saves it. */
export function readTable(text: string): Round {
  const r: Round = { rows: [], left: [] };
  for (const [i, line] of text.split(/\r?\n/).entries()) {
    if (!line.trim()) continue;
    const [site = '', much = '', ...rest] = cells(line);
    const name = asAddress(site);
    const amount = Number(much.replace(/[$\s]/g, '').replace(/,(?=\d{3}\b)/g, ''));
    if (!name || !valid(name)) {
      // The first line of a table is often its headings.
      if (i > 0 || /\d/.test(much)) r.left.push({ what: line.trim().slice(0, 60), why: 'no web address in it' });
    } else if (!(amount > 0) || amount > 99_999.99) r.left.push({ what: name, why: 'the amount cannot be read' });
    else r.rows.push({ name, amount: Math.round(amount * 100) / 100, note: rest.join(', ').slice(0, 80) });
  }
  return r;
}

/** Homes of code that belong to a company and not to the person who wrote the code. */
const NOT_THEIRS = /(^|\.)(github|gitlab|npmjs|bitbucket|unpkg|jsdelivr|opencollective|sourceforge)\.(com|org|net)$/;
type Package = { dependencies?: Record<string, string>; devDependencies?: Record<string, string> };

/** Finds the websites behind the packages that a project is built on. Several packages may come from one site. */
export async function readPackages(text: string): Promise<{ sites: Map<string, string[]>; left: Round['left'] }> {
  const p = JSON.parse(text) as Package;
  const names = [...new Set([...Object.keys(p.dependencies ?? {}), ...Object.keys(p.devDependencies ?? {})])].slice(0, 200);
  const sites = new Map<string, string[]>();
  const left: Round['left'] = [];
  const todo = [...names];
  await Promise.all(
    Array.from({ length: 8 }, async () => {
      for (let n = todo.shift(); n; n = todo.shift()) {
        const r = await fetch(`https://registry.npmjs.org/${n.replace('/', '%2f')}/latest`, { signal: AbortSignal.timeout(12_000) }).catch(() => null);
        const home = r?.ok ? asAddress(((await r.json()) as { homepage?: string }).homepage ?? '') : '';
        if (!home || NOT_THEIRS.test(home)) left.push({ what: n, why: r?.ok ? 'has no website of its own' : 'could not be looked up' });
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
    note: `Thank you for ${packages.slice(0, 3).join(', ')}${packages.length > 3 ? ` and ${packages.length - 3} more` : ''}`.slice(0, 80),
  }));
}
