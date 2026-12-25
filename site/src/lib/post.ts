import type { Keypair } from '@stellar/stellar-sdk';

import { fromUnits, toUnits } from './purse';
import { act, ask, boxOf, val } from './stellar';
import { world } from './world';

export type Record = { name: string; account: string; since: bigint; proved: bigint; turn: number; next: string | null; at: bigint };
/** `firm` is the day until which the sender promised to leave it, or 0. */
export type Letter = { number: number; from: string; amount: number; at: number; note: string; firm: number };
export type Site = { name: string; box: string; record: Record | null; claimed: boolean };

const YEAR = 365 * 86_400;

export async function lookAt(name: string): Promise<Site> {
  const record = (await ask<Record | null>(world.counter, 'record', val.text(name))) ?? null;
  return { name, box: boxOf(name), record, claimed: !!record && !record.next && Number(record.proved) + YEAR > Date.now() / 1000 };
}

/** What an ordinary wallet has paid straight into the box of a web address. */
export const inBox = (box: string) => ask<bigint>(world.dollar, 'balance', val.who(box)).then(fromUnits);

/** Letters that are held for a web address, newest last. */
export async function heldFor(name: string): Promise<Letter[]> {
  const n = await ask<number>(world.counter, 'count', val.text(name));
  const list = await ask<[number, { from: string; token: string; amount: bigint; at: bigint; note: string; firm: bigint }][]>(world.counter, 'held', val.text(name), val.count(Math.max(0, n - 60)), val.count(60));
  return list.filter(([, l]) => l.token === world.dollar).map(([number, l]) => ({ number, from: l.from, amount: fromUnits(l.amount), at: Number(l.at) * 1000, note: l.note, firm: Number(l.firm) * 1000 }));
}

/** Sends test dollars to a web address. The number is null when they went straight to the owner. */
export async function post(key: Keypair, name: string, amount: number, note: string, firm = 0) {
  const item = val.form({ name: val.text(name), amount: val.amount(toUnits(amount)), note: val.text(note), firm: val.time(firm) });
  const r = await act<number | undefined | null>(key, world.counter, 'post', val.who(key.publicKey()), val.who(world.dollar), item);
  return { tx: r.tx, number: r.value ?? null };
}

export const recall = (key: Keypair, name: string, number: number) => act<null>(key, world.counter, 'recall', val.text(name), val.count(number));

export const textToSign = (name: string, to: string) => ask<Uint8Array>(world.counter, 'message', val.text(name), val.who(to));

export type Claim = { name: string; cert: Uint8Array; by: Uint8Array; hint: Uint8Array; to: string; signature: Uint8Array };
const claimForm = (c: Claim) => [val.text(c.name), val.bytes(c.cert), val.bytes(c.by), val.bytes(c.hint), val.who(c.to), val.bytes(c.signature)];
export const claim = (key: Keypair, c: Claim) => act<Record>(key, world.counter, 'claim', ...claimForm(c));
/** What the contract would say, without sending anything. */
export const wouldClaim = (c: Claim) => ask<Record>(world.counter, 'claim', ...claimForm(c));

export const handOver = (key: Keypair, name: string, numbers: number[]) => act<number>(key, world.counter, 'hand_over', val.text(name), val.list(numbers.map(val.count)));
export const emptyBox = (key: Keypair, box: string) => act<bigint>(key, box, 'empty', val.who(world.dollar));
