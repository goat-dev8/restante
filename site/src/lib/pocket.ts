import type { Order, Proof } from './acme';

/**
 * A claim that is under way. It has to survive a closed tab, because the owner goes away to put a file on the website.
 * The browser keeps the two keys as objects that can sign but cannot be read, not even by this page.
 */
export type Claiming = {
  name: string;
  to: string;
  me: CryptoKeyPair;
  site: CryptoKeyPair;
  account: string;
  order: Order;
  proof: Proof;
  at: number;
  /** The certificate, once Let's Encrypt has made it. */ pem?: string;
};

const open = () =>
  new Promise<IDBDatabase>((yes, no) => {
    const r = indexedDB.open('restante', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('claims', { keyPath: 'name' });
    r.onsuccess = () => yes(r.result);
    r.onerror = () => no(r.error);
  });

async function run<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise<T>((yes, no) => {
    const r = work(db.transaction('claims', mode).objectStore('claims'));
    r.onsuccess = () => yes(r.result);
    r.onerror = () => no(r.error);
  }).finally(() => db.close());
}

const WEEK = 6 * 86_400_000;
export const pocket = {
  put: (c: Claiming) => run('readwrite', (s) => s.put(c)),
  drop: (name: string) => run('readwrite', (s) => s.delete(name)),
  /** An order at Let's Encrypt is good for a week. */
  get: async (name: string) =>
    ((await run<Claiming | undefined>('readonly', (s) => s.get(name))) ?? null) as Claiming | null,
  last: async () =>
    (await run<Claiming[]>('readonly', (s) => s.getAll()))
      .filter((c) => c.at > Date.now() - WEEK)
      .sort((a, b) => b.at - a.at)[0] ?? null,
};
