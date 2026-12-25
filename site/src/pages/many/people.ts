import { useEffect, useState } from 'react';

import { ownerNow } from '../../lib/github';
import { movedTo, type Person, readPackages, type Round, share } from '../../lib/round';

type File = { name: string; people: Person[]; left: Round['left'] };
/** What GitHub has said about the code of a package. */
type Said = 'here' | 'gone' | 'silent';

/** The people behind a package.json, and how a sum is shared between them. */
export function usePeople() {
  const [file, setFile] = useState<File | null>(null);
  const [total, setTotal] = useState('10');
  const [least, setLeast] = useState('1');
  /** Websites that the visitor does not want to thank this time. */
  const [skip, setSkip] = useState<string[]>([]);
  const [said, setSaid] = useState<Record<string, Said>>({});
  /** The visitor takes the word of the packages where GitHub said nothing. */
  const [trust, setTrust] = useState(false);

  const here = file?.people.filter((p) => !skip.includes(p.site)) ?? [];
  const rows = Number(total) > 0 ? share(Number(total), here, Number(least) || 0.01) : [];
  const codeOf = (site: string) => file?.people.find((p) => p.site === site)?.packages[0]?.repo ?? '';

  // A package goes on naming the account that its code once had. So GitHub is asked whose it is today, but only about
  // those who are to get something, because it answers no more than sixty questions an hour.
  const ask = [...new Set(rows.map((r) => codeOf(r.name)))].filter((r) => r && !said[r]);
  const next = ask.slice(0, 6).join(' ');
  useEffect(() => {
    if (!next) return;
    let left = false;
    void Promise.all(
      next.split(' ').map(async (repo) => {
        const owner = await ownerNow(repo);
        if (left) return;
        setSaid((s) => ({ ...s, [repo]: owner === null ? 'silent' : owner ? 'here' : 'gone' }));
        if (!owner || owner === repo.split('/')[0]) return;
        setSaid((s) => ({ ...s, [`${owner}/${repo.split('/')[1]}`]: 'here' }));
        setFile((f) => f && { ...f, people: movedTo(f.people, repo, owner) });
      }),
    );
    return () => {
      left = true;
    };
  }, [next]);

  return {
    file,
    total,
    setTotal,
    least,
    setLeast,
    skip,
    setSkip,
    rows,
    /** Those whom the sum does not reach. */
    missed: here.length - rows.length,
    read: async (name: string, text: string, told: (done: number, of: number) => void) => {
      setSkip([]);
      setSaid({});
      setTrust(false);
      setFile({ name, ...(await readPackages(text, told)) });
    },
    close: () => setFile(null),
    /** How many lines GitHub has said nothing about. */
    silent: trust ? 0 : rows.filter((r) => said[codeOf(r.name)] === 'silent').length,
    trust: () => setTrust(true),
    /** Why a line cannot be posted, as far as GitHub knows. `undefined` while it is asked. */
    doubt: (site: string): string | undefined => {
      const repo = codeOf(site);
      if (!repo || said[repo] === 'here' || (trust && said[repo] === 'silent')) return '';
      if (said[repo] === 'gone') return 'its code is not on GitHub any more';
      return said[repo] && 'not checked';
    },
  };
}
