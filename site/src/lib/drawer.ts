import { shelf } from './world';

/** What this browser has posted. The money itself is on the network. This is only the list of where to look. */
export type Posted = {
  name: string;
  /** The account that sent it. Only that one can take it back. */
  from?: string;
  amount: number;
  note: string;
  at: number;
  tx: string;
  /** Null when the website had an owner, so that there is nothing to recall. */
  number: string | null;
  back?: string;
  /** When it came back. */
  returned?: number;
  firm?: number;
  /** Sent, but nobody has said yet what became of it. This is the number it has if it is held. */
  open?: string;
  /** It never arrived, and nothing was paid. */
  lost?: true;
  /** Which one of its transaction, when that carried many. */
  index?: number;
};
const SHELF = shelf('posted');

export function posted(): Posted[] {
  try {
    return JSON.parse(localStorage.getItem(SHELF) ?? '[]') as Posted[];
  } catch {
    return [];
  }
}
const write = (l: Posted[]) => localStorage.setItem(SHELF, JSON.stringify(l.slice(0, 500)));
const same = (a: Posted, b: Posted) => a.tx === b.tx && a.name === b.name && (a.index ?? 0) === (b.index ?? 0);

/** Writes a letter down, or what has become of it. It is written down before it is sent, so that nothing gets lost. */
export function keep(p: Posted) {
  const list = posted();
  const i = list.findIndex((x) => same(x, p));
  if (i < 0) return write([p, ...list]);
  list[i] = p;
  write(list);
}
export const forget = (p: Posted) => write(posted().filter((x) => !same(x, p)));
