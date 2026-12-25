import { fromUnits, toUnits } from './purse';
import type { Signer } from './signer';
import { act, ask } from './stellar';
import { val } from './values';
import { world } from './world';

export type Bill = {
  site: string;
  amount: number;
  due: number;
  note: string;
  at: number;
  state: 'open' | 'paid' | 'withdrawn';
  by?: string;
  when?: number;
  dollars: boolean;
};

/** The hash of a file. The file does not leave the browser. */
export const printOf = async (file: Blob) =>
  new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer()));

type Raw = {
  site: string;
  token: string;
  amount: bigint;
  due: bigint;
  note: string;
  at: bigint;
  state: [string, ...unknown[]];
};
const read = (r: Raw): Bill => {
  const [state, a, b] = r.state;
  const base = {
    site: r.site,
    amount: fromUnits(r.amount),
    due: Number(r.due) * 1000,
    note: r.note,
    at: Number(r.at) * 1000,
    dollars: r.token === world.dollar,
  };
  if (state === 'Paid') return { ...base, state: 'paid', by: a as string, when: Number(b) * 1000 };
  return state === 'Withdrawn' ? { ...base, state: 'withdrawn', when: Number(a) * 1000 } : { ...base, state: 'open' };
};

/** Every website that registered exactly this file. None means that nobody ever sent it. */
export const whoSent = async (print: Uint8Array) =>
  (await ask<Raw[]>(world.invoice, 'look', val.bytes(print))).map(read);

export const issue = (who: Signer, site: string, print: Uint8Array, amount: number, due: number, note: string) =>
  act<null>(
    who,
    world.invoice,
    'issue',
    val.text(site),
    val.bytes(print),
    val.who(world.dollar),
    val.amount(toUnits(amount)),
    val.time(due),
    val.text(note),
  );

export const payBill = (who: Signer, site: string, print: Uint8Array) =>
  act<null>(who, world.invoice, 'pay', val.who(who.id), val.text(site), val.bytes(print));
export const withdraw = (who: Signer, site: string, print: Uint8Array) =>
  act<null>(who, world.invoice, 'withdraw', val.text(site), val.bytes(print));
