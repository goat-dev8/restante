import { fromUnits, toUnits } from './purse';
import type { Signer } from './signer';
import { act, actAndTell, ask, boxOf, exists, numberOf } from './stellar';
import { val } from './values';
import { world } from './world';

/** What the counter knows about a website that was claimed at least once. */
export type Record = {
  name: string;
  keeper: string;
  since: bigint;
  proved: bigint;
  paper: bigint;
  next: string | null;
  asked: bigint;
  at: bigint;
};
/**
 * `firm` is the day until which the sender promised to leave it, or 0. `theirs`: it belongs to the website. `back`: recalled.
 * Anybody can make a token and call it what they like, so the amount means dollars only where `dollars` says so.
 */
export type Letter = {
  number: string;
  from: string;
  amount: number;
  at: number;
  note: string;
  firm: number;
  theirs: boolean;
  back: boolean;
  dollars: boolean;
};
export type Site = { name: string; box: string; record: Record | null; keeper: string | null };

/** Who runs a website, if that is certain today, and where its account is. */
export async function lookAt(name: string): Promise<Site> {
  const [record, keeper] = await Promise.all([
    ask<Record | null>(world.counter, 'record', val.text(name)),
    ask<string | null>(world.counter, 'resolve', val.text(name)),
  ]);
  return { name, box: boxOf(name), record: record ?? null, keeper: keeper ?? null };
}

/** How many dollars an account of a website holds. All of them, however they came in. */
export const inBox = (box: string) => ask<bigint>(world.dollar, 'balance', val.who(box)).then(fromUnits);

type Raw = {
  from: string;
  token: string;
  amount: bigint;
  at: bigint;
  note: string;
  firm: bigint;
  round: number;
  prev: bigint | null | undefined;
  back: boolean;
};
type State = { round: number };
const PAGE = 40;
/** Where a list of letters begins: at this one, or at the newest. */
const from = (n?: bigint) => (n === undefined ? val.none() : val.big(n));

const open = (number: bigint, l: Raw, round: number): Letter => ({
  number: number.toString(),
  from: l.from,
  amount: fromUnits(l.amount),
  at: Number(l.at) * 1000,
  note: l.note,
  firm: Number(l.firm) * 1000,
  theirs: l.round < round,
  back: l.back,
  dollars: l.token === world.dollar,
});

/** Every letter in dollars that was not recalled, newest first. An account that nobody has built yet has none. */
export async function lettersTo(name: string): Promise<Letter[]> {
  const box = boxOf(name);
  if (!(await exists(box))) return [];
  const { round } = await ask<State>(box, 'state');
  const all: Letter[] = [];
  // Each letter knows the one before it, so this goes back page by page.
  for (let next: bigint | null | undefined, first = true; first || next != null; first = false) {
    const page = await ask<[bigint, Raw][]>(box, 'letters', from(next ?? undefined), val.count(PAGE));
    all.push(...page.filter(([, l]) => l.token === world.dollar && !l.back).map(([n, l]) => open(n, l, round)));
    next = page.length < PAGE ? null : page.at(-1)![1].prev;
  }
  return all;
}

/**
 * One letter by its number, or null when there is none. It is 'asleep' when nobody has touched the account for months:
 * the network then puts it away until the next payment wakes it, and what is in it stays in it.
 */
export async function letterTo(name: string, number: string): Promise<Letter | null | 'asleep'> {
  const box = boxOf(name);
  if (!(await exists(box))) return 'asleep';
  const [{ round }, list] = await Promise.all([
    ask<State>(box, 'state'),
    ask<[bigint, Raw][]>(box, 'letters', val.big(number), val.count(1)),
  ]);
  return list.map(([n, l]) => open(n, l, round))[0] ?? null;
}

type Item = { name: string; amount: number; note: string };
/** A mark that this sender has never used. It makes the number of the letter, so the page knows that before it sends. */
const mark = () => crypto.getRandomValues(new BigUint64Array(1))[0]!;
const item = (l: Item, firm: number, m: bigint) =>
  val.form({
    name: val.text(l.name),
    amount: val.amount(toUnits(l.amount)),
    note: val.text(l.note),
    firm: val.time(firm),
    mark: val.big(m),
  });
const text = (n: bigint | undefined | null) => n?.toString() ?? null;

/**
 * Sends dollars to a website. `told` hears the transaction and the number before anything leaves. The number that comes
 * back is null when somebody runs the website here, because then the money is theirs at once.
 */
export async function post(
  who: Signer,
  name: string,
  amount: number,
  note: string,
  firm = 0,
  told?: (tx: string, number: string) => void,
) {
  const m = mark();
  const r = await actAndTell<bigint | undefined | null>(
    who,
    (tx) => told?.(tx, numberOf(who.id, m)),
    world.counter,
    'post',
    val.who(who.id),
    val.who(world.dollar),
    item({ name, amount, note }, firm, m),
  );
  return { tx: r.tx, number: text(r.value) };
}

/** Many letters with one signature. The numbers come back in the same order. */
export async function postMany(who: Signer, list: Item[], firm = 0, told?: (tx: string, numbers: string[]) => void) {
  const marks = list.map(mark);
  const r = await actAndTell<(bigint | undefined | null)[]>(
    who,
    (tx) =>
      told?.(
        tx,
        marks.map((m) => numberOf(who.id, m)),
      ),
    world.counter,
    'post_all',
    val.who(who.id),
    val.who(world.dollar),
    val.list(list.map((l, i) => item(l, firm, marks[i]!))),
  );
  return { tx: r.tx, numbers: r.value.map(text) };
}

export const recall = (who: Signer, name: string, number: string) =>
  act<null>(who, boxOf(name), 'recall', val.big(number));

/** Brings up to twenty letters back with one signature. The answer says for each whether it is back. */
export const recallMany = (who: Signer, letters: { name: string; number: string }[]) =>
  act<boolean[]>(
    who,
    world.porter,
    'fetch',
    val.who(who.id),
    val.list(letters.map((l) => val.list([val.text(l.name), val.big(l.number)]))),
  );

export type Claim = {
  name: string;
  cert: Uint8Array;
  by: Uint8Array;
  hint: Uint8Array;
  to: string;
  signature: Uint8Array;
};
const claimForm = (c: Claim) => [
  val.text(c.name),
  val.bytes(c.cert),
  val.bytes(c.by),
  val.bytes(c.hint),
  val.who(c.to),
  val.bytes(c.signature),
];
export const claim = (who: Signer, c: Claim) => act<Record>(who, world.counter, 'claim', ...claimForm(c));
/** What the contract would say, without sending anything. */
export const wouldClaim = (c: Claim) => ask<Record>(world.counter, 'claim', ...claimForm(c));

/** Gives the website and its account to another account. */
export const moveTo = (who: Signer, name: string, to: string) =>
  act<null>(who, world.counter, 'move_to', val.text(name), val.who(to));
export const release = (who: Signer, name: string) => act<null>(who, world.counter, 'release', val.text(name));
/** The owner says, with the wallet alone, that somebody else's claim is wrong. That makes the wait four times as long. */
export const object = (who: Signer, name: string) => act<null>(who, world.counter, 'object', val.text(name));
export const settle = (who: Signer, name: string) => act<null>(who, world.counter, 'settle', val.text(name));

/** Pays from the account of a website, in a way that every wallet can sign. */
export const sendFrom = (who: Signer, name: string, to: string, amount: number, told?: (tx: string) => void) =>
  actAndTell<null>(who, told, boxOf(name), 'send', val.who(world.dollar), val.who(to), val.amount(toUnits(amount)));
