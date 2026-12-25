import { shelf } from './world';

/**
 * Transactions that were signed and sent, and of which nobody knows yet what became. They are written down before they
 * leave, so that a closed page or a dead line never loses one.
 */
export type Open = { tx: string; at: number; until: number };
const SHELF = shelf('open');
export const CHANGED = 'restante.open';

export function open(): Open[] {
  try {
    return JSON.parse(localStorage.getItem(SHELF) ?? '[]') as Open[];
  } catch {
    return [];
  }
}
const write = (l: Open[]) => {
  globalThis.localStorage?.setItem(SHELF, JSON.stringify(l.slice(0, 50)));
  globalThis.dispatchEvent?.(new Event(CHANGED));
};
export const remember = (o: Open) => write([o, ...open()]);
export const settled = (tx: string) => write(open().filter((o) => o.tx !== tx));
