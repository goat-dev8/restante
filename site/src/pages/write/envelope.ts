import type { Age } from '../../lib/age';
import type { Known } from '../../lib/dns';
import type { Posted } from '../../lib/drawer';
import type { Site } from '../../lib/post';
import { shelf } from '../../lib/world';
import { VALUES } from '../../paper/Stamp';

/** Where one envelope is on its way. */
export type Now =
  | { at: 'writing' }
  | { at: 'posting'; wallet: boolean }
  | { at: 'posted'; p: Posted; why?: string; unsure?: boolean }
  | { at: 'returning'; p: Posted }
  | { at: 'returned'; p: Posted }
  | { at: 'failed'; why: string; unsure?: boolean };
/** What is known about the website. The two that decide whether it can be paid say so when they could not be asked. */
export type Seen = { name: string; site?: Site | null; known?: Known | null; age?: Age | null; toml?: string | null };

/** The most that fits on a stamp. */
export const MOST = 99_999.99;
/** An envelope that somebody began stays written while they look at another page. */
export const DRAFT = shelf('draft');
export type Draft = { typed: string; note: string; other: string; free: boolean; value: number; firm: boolean };
export function begun(params: URLSearchParams): Draft {
  const asked = Number(params.get('amount'));
  const amount = asked >= 0.01 && asked <= MOST ? Math.floor(asked * 100 + 1e-6) / 100 : 0;
  const none: Draft = {
    typed: params.get('to') ?? '',
    note: params.get('note') ?? '',
    value: amount || 5,
    free: !!amount && !VALUES.includes(amount as 5),
    other: amount && !VALUES.includes(amount as 5) ? String(amount) : '',
    firm: false,
  };
  if (none.typed || none.note || amount) return none;
  try {
    return { ...none, ...(JSON.parse(sessionStorage.getItem(DRAFT) ?? '{}') as Partial<Draft>) };
  } catch {
    return none;
  }
}
