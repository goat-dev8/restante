import type { Keypair } from '@stellar/stellar-sdk';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

type Purse = {
  id: string | null;
  dollars: number | null;
  /** The key, with enough test dollars behind it. Opens a wallet the first time. */
  open(need?: number): Promise<Keypair>;
  look(): void;
};
const Shelf = createContext<Purse | null>(null);
const SHELF = 'restante.id';

/** The Stellar library is large, so it is fetched only when somebody uses the wallet. */
export function PurseShelf({ children }: { children: ReactNode }) {
  const [id, setId] = useState(() => localStorage.getItem(SHELF));
  const [dollars, setDollars] = useState<number | null>(null);
  const busy = useRef<Promise<Keypair>>(undefined);
  const look = useCallback(() => {
    const me = localStorage.getItem(SHELF);
    if (me) void import('./lib/purse').then((p) => p.dollarsIn(me)).then(setDollars, () => {});
  }, []);
  useEffect(look, [look, id]);
  const value = useMemo<Purse>(
    () => ({
      id,
      dollars,
      look,
      open(need = 0) {
        return (busy.current ??= import('./lib/purse')
          .then(async (p) => {
            const now = p.kept();
            if (now && need && (dollars ?? 0) >= need) return now;
            const key = await p.openPurse();
            localStorage.setItem(SHELF, key.publicKey());
            setId(key.publicKey());
            look();
            return key;
          })
          .finally(() => (busy.current = undefined)));
      },
    }),
    [id, dollars, look],
  );
  return <Shelf.Provider value={value}>{children}</Shelf.Provider>;
}

export function usePurse() {
  const p = useContext(Shelf);
  if (!p) throw new Error('usePurse needs a PurseShelf around it');
  return p;
}
