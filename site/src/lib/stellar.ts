import { Account, Address, hash, nativeToScVal, Operation, rpc, scValToNative, StrKey, type Transaction, TransactionBuilder, xdr } from '@stellar/stellar-sdk';

import type { Signer } from './signer';
import { world } from './world';

export const server = new rpc.Server(world.rpc);
const NOBODY = StrKey.encodeEd25519PublicKey(new Uint8Array(32) as never);

/** Every contract numbers its refusals from one, so the number alone does not say what it means. */
type Desk = 'counter' | 'invoice' | 'box' | 'dollar';
const REASONS: Record<Desk, Record<number, string>> = {
  counter: {
  1: 'This is not a web address that the counter accepts.',
  2: 'The amount must be more than zero.',
  3: 'The note is too long. There is room for 80 letters.',
  4: 'The certificate was refused. It must come from Let’s Encrypt and be for this one address.',
  5: 'This certificate belongs to another website.',
  6: 'This certificate was not made just now.',
  7: 'Nobody has claimed this address yet.',
  8: 'The owner of this address is changing. Money is held until that is settled.',
  9: 'This money is not here any more.',
  10: 'The owner has claimed the address, so this money is theirs now.',
  11: 'It is too early for that.',
  12: 'A promise can last a year at most.',
  },
  invoice: {
    1: 'Nobody runs this website here yet. Collect it first.',
    2: 'The amount must be more than zero.',
    3: 'The note is too long. There is room for 80 letters.',
    4: 'You have registered this file before.',
    5: 'This website has not registered this file.',
    6: 'This invoice has been paid.',
    7: 'The website has withdrawn this invoice.',
    8: 'Too many websites claim this file.',
  },
  box: {
    1: 'Nobody can use this account now. The website is unclaimed, or its owner is changing.',
    2: 'Only the one who runs the website can use its account.',
  },
  dollar: {
    8: 'There is not enough money in this wallet.',
    10: 'There is not enough money in this wallet.',
    11: 'This account may not hold these dollars.',
    13: 'This account cannot hold these dollars yet. It needs a trustline for USDC.',
  },
};

/** Something the network said no to, in words a person can use. */
export class No extends Error {
  constructor(message: string, readonly code = 0) {
    super(message);
  }
}

export const codeOf = (e: unknown) => (e instanceof No ? e.code : Number(/Error\(Contract, #(\d+)\)/.exec(String((e as Error)?.message ?? e))?.[1] ?? 0));

/** `desk` is the contract that was asked. */
export function inWords(e: unknown, desk: Desk = 'counter'): string {
  if (e instanceof No) return e.message;
  const text = String((e as Error)?.message ?? e);
  if (/balance is not sufficient|resulting balance/i.test(text)) return 'There is not enough money in this wallet.';
  // A refusal inside the dollar contract carries that contract's name in the network's report.
  const inner = text.includes(world.dollar) && /contract:C[A-Z2-7]{55}[^\n]*"failing with contract error"|balance|trustline/i.test(text);
  const reason = REASONS[inner && desk !== 'dollar' && !REASONS[desk][codeOf(e)] ? 'dollar' : desk][codeOf(e)];
  if (reason) return reason;
  if (/fetch|network|timed? ?out|429|50\d/i.test(text)) return 'The Stellar test network did not answer. Nothing has moved. Please try again.';
  return 'The network refused this. Nothing has moved.';
}

export const val = {
  text: (s: string) => nativeToScVal(s, { type: 'string' }),
  amount: (n: bigint) => nativeToScVal(n, { type: 'i128' }),
  count: (n: number) => nativeToScVal(n, { type: 'u32' }),
  /** A moment, from milliseconds to the seconds of the network. */
  time: (ms: number) => nativeToScVal(BigInt(Math.floor(ms / 1000)), { type: 'u64' }),
  who: (a: string) => new Address(a).toScVal(),
  bytes: (b: Uint8Array) => nativeToScVal(b, { type: 'bytes' }),
  list: (l: xdr.ScVal[]) => xdr.ScVal.scvVec(l),
  /** A struct of the contract. The network wants its fields in the order of the alphabet. */
  form: (o: Record<string, xdr.ScVal>) => xdr.ScVal.scvMap(Object.keys(o).sort().map((k) => new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(k), val: o[k]! }))),
};

const call = (from: Account, contract: string, fn: string, args: xdr.ScVal[]) =>
  new TransactionBuilder(from, { fee: '2000000', networkPassphrase: world.network }).addOperation(Operation.invokeContractFunction({ contract, function: fn, args })).setTimeout(90).build();

/** Asks a contract. Nothing is sent, so it needs no wallet and costs nothing. */
export async function ask<T>(contract: string, fn: string, ...args: xdr.ScVal[]): Promise<T> {
  const r = await server.simulateTransaction(call(new Account(NOBODY, '0'), contract, fn, args));
  if (rpc.Api.isSimulationError(r)) throw new Error(r.error);
  return scValToNative(r.result!.retval) as T;
}

/** Sends a call and waits until it is written down. */
export async function act<T>(who: Signer, contract: string, fn: string, ...args: xdr.ScVal[]): Promise<{ tx: string; value: T }> {
  const t = await server.prepareTransaction(call(await server.getAccount(who.id), contract, fn, args));
  return submit<T>(who, t as Transaction);
}

export async function submit<T>(who: Signer, t: Transaction): Promise<{ tx: string; value: T }> {
  const sent = await server.sendTransaction(await who.sign(t));
  if (sent.status === 'ERROR') throw new No('The network refused this. Nothing has moved.');
  const done = await server.pollTransaction(sent.hash, { attempts: 40, sleepStrategy: () => 700 });
  if (done.status !== rpc.Api.GetTransactionStatus.SUCCESS) throw new No('The network refused this. Nothing has moved.');
  return { tx: sent.hash, value: (done.returnValue ? scValToNative(done.returnValue) : null) as T };
}

/** The Stellar address of a web address, worked out from the name alone. The contract's `address` says the same. */
export function boxOf(name: string): string {
  const sha = (s: string) => hash(new TextEncoder().encode(s) as never);
  const from = new xdr.ContractIdPreimageFromAddress({ address: new Address(world.counter).toScAddress(), salt: sha(name) as never });
  const id = new xdr.HashIdPreimageContractId({ networkId: sha(world.network), contractIdPreimage: xdr.ContractIdPreimage.contractIdPreimageFromAddress(from) });
  return StrKey.encodeContract(hash(xdr.HashIdPreimage.envelopeTypeContractId(id).toXDR()));
}
