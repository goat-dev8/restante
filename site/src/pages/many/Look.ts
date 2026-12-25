import { useEffect, useState } from 'react';

import { look } from '../../lib/check';
import type { Known } from '../../lib/dns';
import { mistakenFor } from '../../lib/names';

type Seen = { known?: Known; claimed?: boolean; torn?: boolean };

/** Looks at every website of a list, a few at a time, so that a long one does not knock on every door at once. */
export function useLooks(list: string[]) {
  const [looks, setLooks] = useState<Record<string, Seen>>({});
  const names = list.join(' ');
  useEffect(() => {
    let left = false;
    const wait = setTimeout(() => {
      const todo = [...new Set(names.split(' '))].filter((n) => n && !looks[n]);
      for (let i = 0; i < Math.min(6, todo.length); i++)
        void (async () => {
          for (let n = todo.shift(); n && !left; n = todo.shift()) {
            const at = n;
            const known = await import('../../lib/dns').then((m) => m.lookUp(at)).catch(() => undefined);
            const site = await import('../../lib/post').then((m) => m.lookAt(at)).catch(() => undefined);
            if (!left)
              setLooks((l) => ({
                ...l,
                [at]: { known: site && known, claimed: !!site?.keeper, torn: !!site?.record?.next },
              }));
          }
        })();
    }, 500);
    return () => {
      left = true;
      clearTimeout(wait);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [names]);

  return {
    looks,
    /** Why this website cannot be posted to in a list. Nothing means that it can, or that nobody knows yet. */
    bad: (name: string) => {
      if (look(name).no) return look(name).no;
      if (mistakenFor(name)) return `looks like ${mistakenFor(name)}. Post it on its own if you mean it`;
      const seen = looks[name];
      if (!seen) return '';
      if (seen.torn) return 'two people say that they run it. Wait until that is settled';
      if (!seen.known) return 'could not be looked up';
      if (seen.known.doubt) return 'GitHub did not say whether there is such an account. Try again later';
      if (!seen.known.exists) return 'no such website';
      return !seen.known.takes && !seen.claimed ? 'its owner could not collect' : '';
    },
  };
}
