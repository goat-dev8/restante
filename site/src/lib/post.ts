import { fromUnits, toUnits } from './purse';
import type { Signer } from './signer';
import { act, actAndTell, ask, boxOf, exists, val } from './stellar';
import { world } from './world';

/** What the counter knows about a website that was claimed at least once. */
export type Record = { name: string; keeper: string; since: bigint; proved: bigint; paper: bigint; next: string | null; asked: bigint; at: bigint };
/** `firm` is the day until which the sender promised to leave it, or 0. `theirs` means that it belongs to the website. */
export type Letter = { number: number; from: string; amount: number; at: number; note: string; firm: number; theirs: boolean };
export type Site = { name: string; box: string; record: Record | null; keeper: string | null };

/** Who runs a website, if that is certain today, and where its account is. */
export async function lookAt(name: string): Promise<Site> {
  const [record, keeper] = await Promise.all([ask<Record | null>(world.counter, 'record', val.text(name)), ask<string | null>(world.counter, 'resolve', val.text(name))]);
  return { name, box: boxOf(name), record: record ?? null, keeper: keeper ?? null };
}

/** How many dollars an account of a website holds. All of them, however they came in. */
export const inBox = (box: string) => ask<bigint>(world.dollar, 'balance', val.who(box)).then(fromUnits);

type Raw = { from: string; token: string; amount: bigint; at: bigint; note: string; firm: bigint };
type State = { letters: number; done: number };
const PAGE = 40;

/** Every letter in dollars that is still remembered, newest first. An account that nobody has built yet has none. */
export async function lettersTo(name: string): Promise<Letter[]> {
  const box = boxOf(name);
  if (!(await exists(box))) return [];
  const { letters, done } = await ask<State>(box, 'state');
  const pages = await Promise.all(Array.from({ length: Math.ceil(letters / PAGE) }, (_, i) => ask<[number, Raw][]>(box, 'letters', val.count(i * PAGE), val.count(PAGE))));
  return pages
    .flat()
    .filter(([, l]) => l.token === world.dollar)
    .map(([n, l]) => open(n, l, done))
    .reverse();
}

const open = (number: number, l: Raw, done: number): Letter => ({
  number,
  from: l.from,
  amount: fromUnits(l.amount),
  at: Number(l.at) * 1000,
  note: l.note,
  firm: Number(l.firm) * 1000,
  theirs: number < done,
});

/**
 * One letter by its number, or null when its sender has taken it back. It is 'asleep' when nobody has touched the account
 * for months: the network then puts it away until the next payment wakes it, and what is in it stays in it.
 */
export async function letterTo(name: string, number: number): Promise<Letter | null | 'asleep'> {
  const box = boxOf(name);
  if (!(await exists(box))) return 'asleep';
  const [state, list] = await Promise.all([ask<State>(box, 'state'), ask<[number, Raw][]>(box, 'letters', val.count(number), val.count(1))]);
  return list.map(([n, l]) => open(n, l, state.done))[0] ?? null;
}

type Item = { name: string; amount: number; note: string };
const item = (l: Item, firm: number) => val.form({ name: val.text(l.name), amount: val.amount(toUnits(l.amount)), note: val.text(l.note), firm: val.time(firm) });

/** Sends dollars to a website. The number is null when somebody runs it here, because then they are theirs at once. */
export async function post(who: Signer, name: string, amount: number, note: string, firm = 0, told?: (tx: string) => void) {
  const r = await actAndTell<number | undefined | null>(who, told, world.counter, 'post', val.who(who.id), val.who(world.dollar), item({ name, amount, note }, firm));
  return { tx: r.tx, number: r.value ?? null };
}

/** Many letters with one signature. The numbers come back in the same order. */
export async function postMany(who: Signer, list: Item[], firm = 0, told?: (tx: string) => void) {
  const r = await actAndTell<(number | undefined | null)[]>(who, told, world.counter, 'post_all', val.who(who.id), val.who(world.dollar), val.list(list.map((l) => item(l, firm))));
  return { tx: r.tx, numbers: r.value.map((n) => n ?? null) };
}

export const recall = (who: Signer, name: string, number: number) => act<null>(who, boxOf(name), 'recall', val.count(number));

export type Claim = { name: string; cert: Uint8Array; by: Uint8Array; hint: Uint8Array; to: string; signature: Uint8Array };
const claimForm = (c: Claim) => [val.text(c.name), val.bytes(c.cert), val.bytes(c.by), val.bytes(c.hint), val.who(c.to), val.bytes(c.signature)];
export const claim = (who: Signer, c: Claim) => act<Record>(who, world.counter, 'claim', ...claimForm(c));
/** What the contract would say, without sending anything. */
export const wouldClaim = (c: Claim) => ask<Record>(world.counter, 'claim', ...claimForm(c));

/** Gives the website and its account to another account. */
export const moveTo = (who: Signer, name: string, to: string) => act<null>(who, world.counter, 'move_to', val.text(name), val.who(to));
export const release = (who: Signer, name: string) => act<null>(who, world.counter, 'release', val.text(name));
/** The owner says, with the wallet alone, that somebody else's claim is wrong. That makes the wait four times as long. */
export const object = (who: Signer, name: string) => act<null>(who, world.counter, 'object', val.text(name));
export const settle = (who: Signer, name: string) => act<null>(who, world.counter, 'settle', val.text(name));

/** Pays from the account of a website, in a way that every wallet can sign. */
export const sendFrom = (who: Signer, name: string, to: string, amount: number) => act<null>(who, boxOf(name), 'send', val.who(world.dollar), val.who(to), val.amount(toUnits(amount)));
