import { shelf } from './world';

/**
 * Transactions that were signed and sent, and of which nobody knows yet what became. They are written down before they
 * leave, so that a closed page or a dead line never loses one. `what` is the call itself: the same call by the same
 * account is not sent a second time while nobody knows about the first.
 */
export type Open = { tx: string; at: number; until: number; what?: string };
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
/** Those for which a call on this page is still waiting. About all others somebody has to go on asking. */
const attended = new Set<string>();
export const remember = (o: Open) => (attended.add(o.tx), write([o, ...open()]));
export const settled = (tx: string) => (attended.delete(tx), write(open().filter((o) => o.tx !== tx)));
/** The call has stopped waiting, and it is still not known what became of it. */
export const leave = (tx: string) => (attended.delete(tx), write(open()));
export const unattended = () => open().filter((o) => !attended.has(o.tx));
