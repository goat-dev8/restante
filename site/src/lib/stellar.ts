import { Account, Address, hash, humanizeEvents, nativeToScVal, Operation, rpc, scValToNative, StrKey, type Transaction, TransactionBuilder, xdr } from '@stellar/stellar-sdk';

import type { Signer } from './signer';
import { live, world } from './world';

export const server = new rpc.Server(world.rpc);
const NOBODY = StrKey.encodeEd25519PublicKey(new Uint8Array(32) as never);

/** Every contract numbers its refusals from one, so the number alone does not say what it means. */
type Desk = 'counter' | 'clerk' | 'invoice' | 'box' | 'dollar';
const REASONS: Record<Desk, Record<number, string>> = {
  counter: {
    1: 'This is not a web address that the counter accepts.',
    2: 'The amount must be more than zero.',
    3: 'The note is too long. There is room for 80 letters.',
    4: 'The certificate cannot be read, or its signature is wrong.',
    5: 'This certificate belongs to another website.',
    6: 'This certificate was not made just now, or it lives too long.',
    7: 'Nobody runs this website here now.',
    8: 'The owner of this website is changing. Wait until that is settled.',
    9: 'Nobody has asked for a change of owner.',
    10: 'The waiting time is not over yet.',
    11: 'A promise can last a year at most.',
    12: 'This certificate was signed by an authority that is new here.',
    13: 'This certificate, or a newer one, was shown before. Each works once.',
    14: 'This token did not arrive in full.',
    15: 'A website cannot be kept by its own account.',
    17: 'The waiting time is over. Only fresh papers help now.',
    16: 'You have objected to this change once already. Show fresh papers to end it.',
  },
  clerk: {
    1: 'The certificate cannot be read.',
    2: 'The authority that signed this is not known here.',
    3: 'The signature on the certificate is wrong.',
    4: 'The certificate is not valid now.',
    5: 'This is not the certificate of an authority.',
    6: 'The certificate is not for this website.',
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
    1: 'Nobody can use this account now. The website is unclaimed, its owner is changing, or the last proof is too old.',
    2: 'Only the one who runs the website can use its account.',
    3: 'There is no such letter here, or it was taken back before.',
    4: 'The owner has shown their papers, so this money is theirs now.',
    5: 'You promised to leave this letter for longer.',
    20: 'This letter was posted before.',
    7: 'The account of a website gives nobody an allowance, because that would outlive its owner.',
    8: 'Your papers have run out, and this money is in letters that their senders can still take back.',
  },
  dollar: {
    8: 'There is not enough money for that.',
    10: 'There is not enough money for that.',
    11: 'This account may not hold these dollars.',
    13: 'That account cannot hold these dollars yet. It needs a trustline for USDC first.',
  },
};

/** Something the network said no to, in words a person can use. */
export class No extends Error {
  constructor(message: string, readonly code = 0) {
    super(message);
  }
}

/** A contract said no. `at` is the one that did, which need not be the one that was asked. */
export class Refused extends Error {
  constructor(
    message: string,
    readonly code: number,
    readonly at: string,
  ) {
    super(message);
  }
}
export const codeOf = (e: unknown) => (e instanceof No || e instanceof Refused ? e.code : 0);

const DESKS: [string, Desk][] = [
  [world.dollar, 'dollar'],
  [world.counter, 'counter'],
  [world.clerk, 'clerk'],
  [world.invoice, 'invoice'],
];

/** `desk` is the contract that was asked, for reports that do not name one. */
export function inWords(e: unknown, desk: Desk = 'counter'): string {
  if (e instanceof No || e instanceof Unsure) return e.message;
  const text = String((e as Error)?.message ?? e);
  if (/balance is not sufficient|resulting balance/i.test(text)) return 'There is not enough money in this wallet.';
  const own = e instanceof Refused ? DESKS.find(([id]) => id === e.at)?.[1] : undefined;
  const reason = REASONS[own ?? desk][codeOf(e)];
  if (reason) return reason;
  if (/Error\(Auth/.test(text)) return 'This wallet is not allowed to do that. Nothing has moved.';
  if (e instanceof Refused) return 'The network refused this. Nothing has moved.';
  if (/fetch|network|timed? ?out|429|50\d/i.test(text)) return 'The Stellar test network did not answer. Nothing has moved. Please try again.';
  return 'The network refused this. Nothing has moved.';
}

export const val = {
  text: (s: string) => nativeToScVal(s, { type: 'string' }),
  amount: (n: bigint) => nativeToScVal(n, { type: 'i128' }),
  count: (n: number) => nativeToScVal(n, { type: 'u32' }),
  /** A number too large for JavaScript, such as that of a letter. */
  big: (n: string | bigint) => nativeToScVal(BigInt(n), { type: 'u64' }),
  /** A moment, from milliseconds to the seconds of the network. */
  time: (ms: number) => nativeToScVal(BigInt(Math.floor(ms / 1000)), { type: 'u64' }),
  /** An account, a contract, or an account with a number at an exchange, which starts with M. */
  who: (a: string) => new Address(a).toScVal(),
  bytes: (b: Uint8Array) => nativeToScVal(b, { type: 'bytes' }),
  none: () => xdr.ScVal.scvVoid(),
  list: (l: xdr.ScVal[]) => xdr.ScVal.scvVec(l),
  /** A struct of the contract. The network wants its fields in the order of the alphabet. */
  form: (o: Record<string, xdr.ScVal>) => xdr.ScVal.scvMap(Object.keys(o).sort().map((k) => new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(k), val: o[k]! }))),
};

const call = (from: Account, contract: string, fn: string, args: xdr.ScVal[]) =>
  new TransactionBuilder(from, { fee: '2000000', networkPassphrase: world.network }).addOperation(Operation.invokeContractFunction({ contract, function: fn, args })).setTimeout(90).build();

/** Every refusal in the events of a trial run, in the order in which it happened. */
const refusals = (r: rpc.Api.SimulateTransactionErrorResponse) =>
  humanizeEvents(r.events).flatMap((e) => {
    const code = /"type":"contract","code":(\d+)/.exec(JSON.stringify(e.topics))?.[1];
    return code ? [{ at: e.contractId ?? '', code: Number(code) }] : [];
  });

/**
 * The number with which this contract refused. When an account says no to a signature, the network only answers that
 * something was not approved. Who refused and why stands in the events that come with the answer.
 */
export const refusalOf = (contract: string, r: rpc.Api.SimulateTransactionErrorResponse) => refusals(r).find((e) => e.at === contract)?.code ?? 0;

/** Runs a transaction on the network without sending it. Throws `Refused` with the contract that said no. */
export async function rehearse(t: Transaction): Promise<rpc.Api.SimulateTransactionSuccessResponse> {
  const r = await server.simulateTransaction(t);
  if (!rpc.Api.isSimulationError(r)) return r;
  const code = Number(/Error\(Contract, #(\d+)\)/.exec(r.error)?.[1] ?? 0);
  throw new Refused(r.error, code, refusals(r).find((e) => e.code === code)?.at ?? '');
}
export const prepare = async (t: Transaction) => rpc.assembleTransaction(t, await rehearse(t)).build() as Transaction;

/** Asks a contract. Nothing is sent, so it needs no wallet and costs nothing. */
export async function ask<T>(contract: string, fn: string, ...args: xdr.ScVal[]): Promise<T> {
  return scValToNative((await rehearse(call(new Account(NOBODY, '0'), contract, fn, args))).result!.retval) as T;
}

/** Whether a contract has been put at this address already. */
export async function exists(contract: string): Promise<boolean> {
  try {
    await server.getContractData(contract, xdr.ScVal.scvLedgerKeyContractInstance());
    return true;
  } catch (e) {
    if ((e as { code?: number }).code === 404) return false;
    throw e;
  }
}

/** Sent, and then the line went dead. It may have arrived, so nobody may be told to try again. */
export class Unsure extends Error {
  constructor(readonly tx: string) {
    super('It was sent, but the network has not said yet whether it arrived. Do not send it again. Look under Sent in a minute.');
  }
}

/** Sends a call and waits until it is written down. */
export async function act<T>(who: Signer, contract: string, fn: string, ...args: xdr.ScVal[]): Promise<{ tx: string; value: T }> {
  return actAndTell<T>(who, undefined, contract, fn, ...args);
}

/** The same. `told` hears the number of the transaction before it is sent, so that it can be found again whatever happens. */
export async function actAndTell<T>(who: Signer, told: ((tx: string) => void) | undefined, contract: string, fn: string, ...args: xdr.ScVal[]): Promise<{ tx: string; value: T }> {
  return inTurn(who, async () => submit<T>(who, await prepare(call(await server.getAccount(who.id), contract, fn, args)), told));
}

/**
 * Transactions of one account are numbered, and two with the same number cannot both arrive. So the tabs of this browser
 * take turns.
 */
export const inTurn = <T>(who: Signer, work: () => Promise<T>): Promise<T> => (globalThis.navigator?.locks ? navigator.locks.request(`restante.send.${who.id}`, work).then((r) => r as T) : work());

/** More than this for one call is not the price of the call, but months of rent that somebody else should have paid. */
const DEAR = 5;

export async function submit<T>(who: Signer, t: Transaction, told?: (tx: string) => void): Promise<{ tx: string; value: T }> {
  const fee = Number(t.fee) / 1e7;
  if (live && fee > DEAR) throw new No(`The network asks ${fee.toFixed(1)} XLM for this, because the contracts have been asleep. Nothing has moved. Somebody has to wake them first: see docs/MAINNET.md.`);
  const signed = await who.sign(t);
  const tx = hexOf(signed.hash());
  told?.(tx);
  let sent: Awaited<ReturnType<typeof server.sendTransaction>>;
  try {
    sent = await server.sendTransaction(signed);
  } catch {
    throw new Unsure(tx);
  }
  if (sent.status === 'ERROR' || sent.status === 'TRY_AGAIN_LATER') throw new No('The network did not take this. Nothing has moved. Please try again.');
  for (let i = 0; i < 45; i++) {
    await new Promise((r) => setTimeout(r, 700));
    const now = await whatBecameOf<T>(tx).catch(() => null);
    if (now?.state === 'done') return { tx, value: now.value };
    if (now?.state === 'failed') throw new No('The network refused this. Nothing has moved.');
    // Something else with the same number was faster, from another device for example. Then this one can never arrive.
    if (now && i > 12 && i % 6 === 0 && (await overtaken(t, tx))) throw new No('This wallet did something else at the same moment, so the network did not take this. Nothing has moved.');
  }
  throw new Unsure(tx);
}

async function overtaken(t: Transaction, tx: string): Promise<boolean> {
  const a = await server.getAccount(t.source).catch(() => null);
  // Asked in this order: when the number is used up and the transaction is still unknown, it was not this one.
  return !!a && BigInt(a.sequenceNumber()) >= BigInt(t.sequence) && (await whatBecameOf(tx).catch(() => null))?.state === 'waiting';
}

const hexOf = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');

/** What the network knows about a transaction. It remembers for about a week. */
export async function whatBecameOf<T>(tx: string): Promise<{ state: 'done'; value: T } | { state: 'failed' | 'waiting' }> {
  const r = await server.getTransaction(tx);
  if (r.status === rpc.Api.GetTransactionStatus.SUCCESS) return { state: 'done', value: (r.returnValue ? scValToNative(r.returnValue) : null) as T };
  return { state: r.status === rpc.Api.GetTransactionStatus.FAILED ? 'failed' : 'waiting' };
}

/**
 * The text that the certificate's key signs to make somebody the keeper of a website. It is put together here and never
 * taken from the network: a dishonest server could hand us the same text with its own account in it.
 */
export function claimText(name: string, keeper: string, print: Uint8Array): Uint8Array {
  const parts = [
    new TextEncoder().encode('restante claim v2\n'),
    hash(new TextEncoder().encode(world.network) as never),
    ...[val.who(world.counter), val.text(name), val.who(keeper)].map((v) => v.toXDR()),
    print,
  ];
  const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  parts.reduce((at, p) => (all.set(p, at), at + p.length), 0);
  return all;
}

/** The number that a letter gets from its sender and a mark of theirs. The contract's `number` says the same. */
export function numberOf(from: string, mark: bigint): string {
  const text = val.who(from).toXDR();
  const all = new Uint8Array(text.length + 8);
  all.set(text);
  new DataView(all.buffer).setBigUint64(text.length, mark);
  const print = hash(all as never);
  return new DataView(print.buffer, print.byteOffset).getBigUint64(0).toString();
}

/** The Stellar address of a web address, worked out from the name alone. The contract's `address` says the same. */
export function boxOf(name: string): string {
  const sha = (s: string) => hash(new TextEncoder().encode(s) as never);
  const from = new xdr.ContractIdPreimageFromAddress({ address: new Address(world.counter).toScAddress(), salt: sha(name) as never });
  const id = new xdr.HashIdPreimageContractId({ networkId: sha(world.network), contractIdPreimage: xdr.ContractIdPreimage.contractIdPreimageFromAddress(from) });
  return StrKey.encodeContract(hash(xdr.HashIdPreimage.envelopeTypeContractId(id).toXDR()));
}
