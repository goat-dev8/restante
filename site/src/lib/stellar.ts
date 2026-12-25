import {
  Account,
  Address,
  hash,
  humanizeEvents,
  Keypair,
  Operation,
  rpc,
  scValToNative,
  StrKey,
  type Transaction,
  TransactionBuilder,
  xdr,
} from '@stellar/stellar-sdk';

import { remember, settled } from './open';
import type { Signer } from './signer';
import { val } from './values';
import { No, Refused, Unsure } from './words';
import { live, world } from './world';

/** No question to the network waits for ever, because the other tabs may be waiting for this one. */
export const server = new rpc.Server(world.rpc, { timeout: 20_000 });
const NOBODY = StrKey.encodeEd25519PublicKey(new Uint8Array(32) as never);

const call = (from: Account, contract: string, fn: string, args: xdr.ScVal[]) =>
  new TransactionBuilder(from, { fee: '2000000', networkPassphrase: world.network })
    .addOperation(Operation.invokeContractFunction({ contract, function: fn, args }))
    .setTimeout(90)
    .build();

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
export const refusalOf = (contract: string, r: rpc.Api.SimulateTransactionErrorResponse) =>
  refusals(r).find((e) => e.at === contract)?.code ?? 0;

/** Runs a transaction on the network without sending it. Throws `Refused` with the contract that said no. */
export async function rehearse(t: Transaction): Promise<rpc.Api.SimulateTransactionSuccessResponse> {
  const r = await server.simulateTransaction(t);
  if (!rpc.Api.isSimulationError(r)) return r;
  const code = Number(/Error\(Contract, #(\d+)\)/.exec(r.error)?.[1] ?? 0);
  throw new Refused(r.error, code, refusals(r).find((e) => e.code === code)?.at ?? '');
}

/** Makes a transaction ready to sign. What the server wants approved is read first, and has to be this call. */
export async function prepare(t: Transaction): Promise<Transaction> {
  const r = await rehearse(t);
  const op = t.operations[0] as Operation.InvokeHostFunction;
  if (!op.auth?.length) for (const entry of r.result?.auth ?? []) mustBe(entry, op.func);
  return rpc.assembleTransaction(t, r).build() as Transaction;
}

/** Throws if this approval is for something other than the call that was asked for. A server could try that. */
export function mustBe(entry: xdr.SorobanAuthorizationEntry, asked: xdr.HostFunction): void {
  const f = entry.rootInvocation.function;
  const same =
    (f.type === 'sorobanAuthorizedFunctionTypeContractFn' &&
      asked.type === 'hostFunctionTypeInvokeContract' &&
      equal(f.value, asked.value)) ||
    (f.type === 'sorobanAuthorizedFunctionTypeCreateContractV2HostFn' &&
      asked.type === 'hostFunctionTypeCreateContractV2' &&
      equal(f.value, asked.value));
  if (!same) throw new No('The server wanted an approval for something you did not ask for. Nothing was signed.');
}
const equal = (a: { toXDR(f: 'base64'): string }, b: { toXDR(f: 'base64'): string }) =>
  a.toXDR('base64') === b.toXDR('base64');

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

/** Sends a call and waits until it is written down. */
export async function act<T>(
  who: Signer,
  contract: string,
  fn: string,
  ...args: xdr.ScVal[]
): Promise<{ tx: string; value: T }> {
  return actAndTell<T>(who, undefined, contract, fn, ...args);
}

/** An account with its present number, to build a transaction from. */
export const at = async (who: string) => new Account(who, (await numberNow(who)).toString());

/** The number of the last transaction of an account. */
async function numberNow(who: string): Promise<bigint> {
  const key = xdr.LedgerKey.account(new xdr.LedgerKeyAccount({ accountId: Keypair.fromPublicKey(who).xdrAccountId() }));
  const { entries } = await server.getLedgerEntries(key);
  const entry = entries[0]?.val;
  if (entry?.type !== 'account')
    throw new No('This account does not exist on the network yet. Send it a few XLM first.');
  return BigInt(entry.value.seqNum.toString());
}

/** The same. `told` hears the number of the transaction before it is sent, so that it can be found again whatever happens. */
export async function actAndTell<T>(
  who: Signer,
  told: ((tx: string) => void) | undefined,
  contract: string,
  fn: string,
  ...args: xdr.ScVal[]
): Promise<{ tx: string; value: T }> {
  return inTurn(who, async () => submit<T>(who, await prepare(call(await at(who.id), contract, fn, args)), told));
}

/**
 * Transactions of one account are numbered, and two with the same number cannot both arrive. So the tabs of this browser
 * take turns.
 */
export const inTurn = <T>(who: Signer, work: () => Promise<T>): Promise<T> =>
  globalThis.navigator?.locks ? navigator.locks.request(`restante.send.${who.id}`, work).then((r) => r as T) : work();

/** More than this for one call is not the price of the call, but months of rent that somebody else should have paid. */
const DEAR = 5;

/**
 * Signs a transaction, sends it, and stays with it until it is certain what became of it.
 *
 * A transaction carries the time until which it is good. When the network is past that time and does not know it, it can
 * never arrive. So this ends with a yes or a no, and only if the network stays silent for minutes with `Unsure`. If its
 * answer got lost it is sent again, which is safe: it is the same one, and the network takes it once.
 */
export async function submit<T>(
  who: Signer,
  t: Transaction,
  told?: (tx: string) => void,
): Promise<{ tx: string; value: T }> {
  const fee = Number(t.fee) / 1e7;
  if (live && fee > DEAR)
    throw new No(
      `The network asks ${fee.toFixed(1)} XLM for this, because the contracts have been asleep. Nothing has moved. Somebody has to wake them first: see docs/MAINNET.md.`,
    );
  const signed = await who.sign(t);
  const tx = hexOf(signed.hash());
  told?.(tx);
  remember({ tx, until: Number(t.timeBounds?.maxTime ?? 0), at: Date.now() });
  try {
    const value = await arrival<T>(signed, tx);
    settled(tx);
    return { tx, value };
  } catch (e) {
    if (!(e instanceof Unsure)) settled(tx);
    throw e;
  }
}

const PATIENCE = 300_000;

async function arrival<T>(signed: Transaction, tx: string): Promise<T> {
  let [taken, doubt] = [false, false];
  let heard = Date.now();
  for (let i = 0; Date.now() - heard < PATIENCE; i++) {
    if (!taken) {
      const sent = await server.sendTransaction(signed).catch(() => null);
      // After a lost answer a no may only mean that the first one has arrived already.
      if (sent?.status === 'ERROR' && !doubt)
        throw new No('The network did not take this. Nothing has moved. Please try again.');
      taken = !!sent && sent.status !== 'TRY_AGAIN_LATER';
      doubt ||= !sent;
    }
    await new Promise((r) => setTimeout(r, i < 40 ? 700 : 3000));
    const now = await whatBecameOf<T>(tx, Number(signed.timeBounds?.maxTime ?? 0)).catch(() => null);
    if (now) heard = Date.now();
    if (now?.state === 'done') return now.value;
    if (now?.state === 'failed') throw new No('The network refused this. Nothing has moved.');
    if (now?.state === 'never')
      throw new No('This did not arrive in time, so it never will. Nothing has moved. Please try again.');
    if (now && i % 8 === 7 && (await overtaken(signed, tx)))
      throw new No(
        'This wallet did something else at the same moment, so the network did not take this. Nothing has moved.',
      );
  }
  throw new Unsure(tx);
}

/** Something else with the same number was faster, from another device for example. Then this one can never arrive. */
async function overtaken(t: Transaction, tx: string): Promise<boolean> {
  const last = await numberNow(t.source).catch(() => null);
  // Asked in this order: when the number is used up and the transaction is still unknown, it was not this one.
  return last !== null && last >= BigInt(t.sequence) && (await whatBecameOf(tx).catch(() => null))?.state === 'waiting';
}

const hexOf = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');

type Fate<T> = { state: 'done'; value: T } | { state: 'failed' | 'waiting' | 'never' };
/** What the network knows about a transaction. It remembers for about a week. `until` is when the transaction ends. */
export async function whatBecameOf<T>(tx: string, until = 0): Promise<Fate<T>> {
  const r = await server.getTransaction(tx);
  if (r.status === rpc.Api.GetTransactionStatus.SUCCESS)
    return { state: 'done', value: (r.returnValue ? scValToNative(r.returnValue) : null) as T };
  if (r.status === rpc.Api.GetTransactionStatus.FAILED) return { state: 'failed' };
  return { state: until && Number(r.latestLedgerCloseTime) > until + 10 ? 'never' : 'waiting' };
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

/** Where a contract will be that this account puts on the network with this salt. */
export function contractAt(maker: string, salt: Uint8Array): string {
  const from = new xdr.ContractIdPreimageFromAddress({
    address: new Address(maker).toScAddress(),
    salt: salt as never,
  });
  const id = new xdr.HashIdPreimageContractId({
    networkId: hash(new TextEncoder().encode(world.network) as never) as never,
    contractIdPreimage: xdr.ContractIdPreimage.contractIdPreimageFromAddress(from),
  });
  return StrKey.encodeContract(hash(xdr.HashIdPreimage.envelopeTypeContractId(id).toXDR()));
}

/** The Stellar address of a web address, worked out from the name alone. The contract's `address` says the same. */
export const boxOf = (name: string): string => contractAt(world.counter, hash(new TextEncoder().encode(name) as never));
