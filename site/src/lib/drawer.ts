/** What this browser has posted. The money itself is on the network. This is only the list of where to look. */
export type Posted = { name: string; amount: number; note: string; at: number; tx: string; number: number | null; back?: string };
const SHELF = 'restante.posted';

export function posted(): Posted[] {
  try {
    return JSON.parse(localStorage.getItem(SHELF) ?? '[]') as Posted[];
  } catch {
    return [];
  }
}
const write = (l: Posted[]) => localStorage.setItem(SHELF, JSON.stringify(l.slice(0, 120)));
export const keep = (p: Posted) => write([p, ...posted()]);
export const cameBack = (tx: string, back: string) => write(posted().map((p) => (p.tx === tx ? { ...p, back } : p)));
