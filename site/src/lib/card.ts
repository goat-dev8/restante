import { Address, authorizeEntry, hash, Keypair, Operation, rpc, type Transaction, TransactionBuilder, xdr } from '@stellar/stellar-sdk';

import { fromUnits, toUnits } from './purse';
import type { Signer } from './signer';
import { act, ask, boxOf, inTurn, No, refusalOf, server, submit, val } from './stellar';
import { shelf, world } from './world';

/** `every` in seconds. `proved`: pay only while it is certain who runs the website. */
export type Rule = { site: string; limit: number; every: number; proved: boolean };
export type Line = Rule & { left: number };
/** What this browser remembers of a card: where it is, and the key of its holder. */
export type Card = { id: string; key: string; at: number };

const SHELF = shelf('cards');
export const cards = (): Card[] => {
  try {
    return JSON.parse(localStorage.getItem(SHELF) ?? '[]') as Card[];
  } catch {
    return [];
  }
};
const rule = (r: Rule) => val.form({ site: val.text(r.site), limit: val.amount(toUnits(r.limit)), every: val.time(r.every * 1000), proved: xdr.ScVal.scvBool(r.proved) });

const REFUSALS: Record<number, string> = {
  1: 'The card pays websites in dollars and does nothing else.',
  2: 'This website is not on the card.',
  3: 'That is more than is left for this website now.',
  4: 'Nobody has proved this website yet, and the card asks for that.',
  5: 'A limit has to be more than nothing.',
  6: 'There is no room for another website on this card.',
};

/** Makes a card with its rules on it. The key of its holder is made here, and can do nothing but use the card. */
export const makeCard = (owner: Signer, rules: Rule[]): Promise<Card> => inTurn(owner, () => make(owner, rules));

async function make(owner: Signer, rules: Rule[]): Promise<Card> {
  const holder = Keypair.random();
  const op = Operation.createCustomContract({
    address: new Address(owner.id),
    wasmHash: Uint8Array.from(world.card.match(/../g)!, (h) => parseInt(h, 16)) as never,
    constructorArgs: [val.who(world.counter), val.who(owner.id), val.who(world.dollar), val.bytes(holder.rawPublicKey()), val.list(rules.map(rule))],
  });
  const t = new TransactionBuilder(await server.getAccount(owner.id), { fee: '2000000', networkPassphrase: world.network }).addOperation(op).setTimeout(90).build();
  const { value } = await submit<string>(owner, (await server.prepareTransaction(t)) as Transaction);
  const card = { id: value, key: holder.secret(), at: Date.now() };
  localStorage.setItem(SHELF, JSON.stringify([card, ...cards()].slice(0, 20)));
  return card;
}

export const load = (owner: Signer, card: string, amount: number) => act<null>(owner, world.dollar, 'transfer', val.who(owner.id), val.who(card), val.amount(toUnits(amount)));
export const allow = (owner: Signer, card: string, r: Rule) => act<null>(owner, card, 'allow', rule(r));
export const forbid = (owner: Signer, card: string, site: string) => act<null>(owner, card, 'forbid', val.text(site));
export const take = (owner: Signer, card: string, amount: number) => act<null>(owner, card, 'take', val.amount(toUnits(amount)));
export const inCard = (card: string) => ask<bigint>(world.dollar, 'balance', val.who(card)).then(fromUnits);
export const linesOf = async (card: string): Promise<Line[]> => {
  const raw = await ask<[{ site: string; limit: bigint; every: bigint; proved: boolean }, bigint][]>(card, 'rules');
  return raw.map(([r, left]) => ({ site: r.site, limit: fromUnits(r.limit), every: Number(r.every), proved: r.proved, left: fromUnits(left) }));
};

/**
 * Pays with the card. `payer` only sends the transaction and pays its fee, and could be anybody. Whether the money
 * moves is decided by the card itself, on the network, from the signature of its holder.
 */
export const useCard = (payer: Signer, card: Card, site: string, amount: number): Promise<string> => inTurn(payer, () => use(payer, card, site, amount));

async function use(payer: Signer, card: Card, site: string, amount: number): Promise<string> {
  const holder = Keypair.fromSecret(card.key);
  const args = [val.who(card.id), val.who(boxOf(site)), val.amount(toUnits(amount))];
  const build = async (auth?: xdr.SorobanAuthorizationEntry[]) =>
    new TransactionBuilder(await server.getAccount(payer.id), { fee: '2000000', networkPassphrase: world.network })
      .addOperation(Operation.invokeContractFunction({ contract: world.dollar, function: 'transfer', args, auth }))
      .setTimeout(90)
      .build();
  const first = await server.simulateTransaction(await build());
  if (rpc.Api.isSimulationError(first)) throw new Error(first.error);
  const until = first.latestLedger + 60;
  const auth = await Promise.all(first.result!.auth.map((entry) => authorizeEntry(entry, async (p) => ({ signatureScVal: val.bytes(holder.sign(hash(p.toXDR()))) }) as never, until, world.network)));
  const signed = await build(auth);
  const checked = await server.simulateTransaction(signed);
  if (rpc.Api.isSimulationError(checked)) {
    const code = refusalOf(card.id, checked);
    if (code) throw new No(REFUSALS[code] ?? 'The card refused.', code);
    throw /Auth, InvalidAction|Crypto/.test(checked.error) ? new No('This key does not belong to the card.') : new Error(checked.error);
  }
  return (await submit(payer, rpc.assembleTransaction(signed, checked).build() as Transaction)).tx;
}
