import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import type { Kind, Signer } from './lib/signer';

type Purse = {
  id: string | null;
  kind: Kind | null;
  dollars: number | null;
  /** The one who signs. Without a wallet this opens a test wallet, and fills it when `need` asks for more than it has. */
  open(need?: number): Promise<Signer>;
  /** Changes to a wallet of the visitor, or back to the test wallet. */
  use(kind: Kind): Promise<Signer>;
  leave(): void;
  look(): void;
};
const Shelf = createContext<Purse | null>(null);
const SHELF = 'restante.purse';

type Kept = { id: string; kind: Kind };
const KINDS: Kind[] = ['varial', 'albedo', 'test'];
const read = (): Kept | null => {
  try {
    const kept = JSON.parse(localStorage.getItem(SHELF) ?? 'null') as { id: string; kind: string } | null;
    if (!kept) return null;
    // The extension has changed its name since somebody was here last.
    const kind = KINDS.find((k) => k === (kept.kind === 'freighter' ? 'varial' : kept.kind));
    return kind ? { id: kept.id, kind } : null;
  } catch {
    return null;
  }
};

/** The Stellar library is large, so it is fetched only when somebody uses a wallet. */
export function PurseShelf({ children }: { children: ReactNode }) {
  const [kept, setKept] = useState(read);
  const [dollars, setDollars] = useState<number | null>(null);
  const signer = useRef<Signer>(undefined);
  const busy = useRef<Promise<Signer>>(undefined);
  const { id = null, kind = null } = kept ?? {};

  const look = useCallback(() => {
    const me = read()?.id;
    if (!me) return setDollars(null);
    // Another wallet may have been chosen before the answer comes.
    void import('./lib/purse')
      .then((p) => p.dollarsIn(me))
      .then(
        (n) => read()?.id === me && setDollars(n),
        () => {},
      );
  }, []);
  useEffect(look, [look, id]);

  const take = useCallback(
    (s: Signer) => {
      signer.current = s;
      const next = { id: s.id, kind: s.kind };
      localStorage.setItem(SHELF, JSON.stringify(next));
      setKept(next);
      look();
      return s;
    },
    [look],
  );

  const value = useMemo<Purse>(
    () => ({
      id,
      kind,
      dollars,
      look,
      use: async (k) => {
        const s =
          k === 'test' ? await (await import('./lib/purse')).openPurse() : await (await import('./lib/signer'))[k]();
        return take(s);
      },
      open(need = 0) {
        if (signer.current && (signer.current.kind !== 'test' || (dollars ?? 0) >= need))
          return Promise.resolve(signer.current);
        return (busy.current ??= (
          kind && kind !== 'test'
            ? import('./lib/signer').then((m) => m[kind](id!))
            : import('./lib/purse').then((p) => p.openPurse())
        )
          .then(take)
          .finally(() => (busy.current = undefined)));
      },
      leave() {
        signer.current = undefined;
        localStorage.removeItem(SHELF);
        setKept(null);
        setDollars(null);
      },
    }),
    [id, kind, dollars, look, take],
  );
  return <Shelf.Provider value={value}>{children}</Shelf.Provider>;
}

export function usePurse() {
  const p = useContext(Shelf);
  if (!p) throw new Error('usePurse needs a PurseShelf around it');
  return p;
}
