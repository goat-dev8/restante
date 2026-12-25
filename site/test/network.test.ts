import {
  Account,
  Address,
  hash,
  Keypair,
  nativeToScVal,
  Operation,
  SorobanDataBuilder,
  StrKey,
  type Transaction,
  TransactionBuilder,
  xdr,
} from '@stellar/stellar-sdk';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// These tests stand between the page and the network, and answer in its place: late, wrong, or not at all.
const shelf = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (k: string) => shelf.get(k) ?? null,
  setItem: (k: string, v: string) => shelf.set(k, v),
  removeItem: (k: string) => shelf.delete(k),
});

const { act, at, boxOf, contractAt, server, submit, whatBecameOf } = await import('../src/lib/stellar');
const { cards, makeCard, useCard } = await import('../src/lib/card');
const { clearUp, fromNetwork } = await import('../src/lib/mine');
const { keep, posted } = await import('../src/lib/drawer');
const { letterTo } = await import('../src/lib/post');
const { open, unattended } = await import('../src/lib/open');
const { inWords, Refused } = await import('../src/lib/words');
const { testSigner } = await import('../src/lib/signer');
const { world } = await import('../src/lib/world');

const key = Keypair.random();
const who = testSigner(key);
const other = StrKey.encodeContract(new Uint8Array(32).fill(7) as never);
const says = <T>(what: T) => vi.fn(async () => what as never);
const entryOf = (id: string, n: bigint) => ({
  entries: [{ val: { type: 'account', value: { seqNum: n, accountId: id } } }],
  latestLedger: 50,
});
const payment = async (until = 90) =>
  new TransactionBuilder(new Account(who.id, '1'), { fee: '100', networkPassphrase: world.network })
    .addOperation(Operation.bumpSequence({ bumpTo: '5' }))
    .setTimeout(until)
    .build() as Transaction;

beforeEach(() => {
  shelf.clear();
  vi.useFakeTimers({ shouldAdvanceTime: true, advanceTimeDelta: 200 });
  vi.spyOn(server, 'getLedgerEntries').mockImplementation(says(entryOf(who.id, 1n)));
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('a transaction', () => {
  it('is sent again when the answer got lost, and arrives once', async () => {
    const send = vi
      .spyOn(server, 'sendTransaction')
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValue({ status: 'DUPLICATE' } as never);
    vi.spyOn(server, 'getTransaction')
      .mockResolvedValueOnce({ status: 'NOT_FOUND', latestLedgerCloseTime: '1' } as never)
      .mockResolvedValue({ status: 'SUCCESS', returnValue: xdr.ScVal.scvU32(4) } as never);
    await expect(submit(who, await payment())).resolves.toMatchObject({ value: 4 });
    expect(send).toHaveBeenCalledTimes(2);
    expect(open()).toEqual([]);
  });
  it('is not given up while the network is silent, and stays written down', async () => {
    vi.spyOn(server, 'sendTransaction').mockRejectedValue(new Error('network'));
    vi.spyOn(server, 'getTransaction').mockRejectedValue(new Error('network'));
    const end = submit(who, await payment()).catch((e: Error) => e);
    await vi.advanceTimersByTimeAsync(400_000);
    expect(inWords(await end)).toContain('do not send it again');
    expect(open()).toHaveLength(1);
    // The call has given up, so from now on somebody else has to ask about it.
    expect(unattended()).toHaveLength(1);
  });
  it('never arrives when its time is over and nobody knows it', async () => {
    vi.spyOn(server, 'sendTransaction').mockResolvedValue({ status: 'PENDING' } as never);
    vi.spyOn(server, 'getTransaction').mockResolvedValue({
      status: 'NOT_FOUND',
      latestLedgerCloseTime: String(Math.floor(Date.now() / 1000) + 200),
    } as never);
    await expect(submit(who, await payment())).rejects.toThrow('it never will');
    expect(open()).toEqual([]);
  });
  it('was overtaken when its number is used up', async () => {
    vi.spyOn(server, 'sendTransaction').mockResolvedValue({ status: 'PENDING' } as never);
    vi.spyOn(server, 'getTransaction').mockResolvedValue({
      status: 'NOT_FOUND',
      latestLedgerCloseTime: '1',
      latestLedger: 50,
    } as never);
    vi.spyOn(server, 'getLedgerEntries').mockImplementation(says(entryOf(who.id, 9n)));
    const end = submit(who, await payment()).catch((e: Error) => e);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(inWords(await end)).toContain('something else at the same moment');
  });
  it('was not overtaken only because one machine is a ledger behind the other', async () => {
    vi.spyOn(server, 'sendTransaction').mockResolvedValue({ status: 'PENDING' } as never);
    vi.spyOn(server, 'getLedgerEntries').mockImplementation(says(entryOf(who.id, 9n)));
    let asked = 0;
    vi.spyOn(server, 'getTransaction').mockImplementation((async () =>
      ++asked > 14
        ? { status: 'SUCCESS', returnValue: xdr.ScVal.scvU32(4), latestLedger: 50 }
        : { status: 'NOT_FOUND', latestLedgerCloseTime: '1', latestLedger: 49 }) as never);
    const end = submit(who, await payment()).catch((e: Error) => e);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(await end).toMatchObject({ value: 4 });
  });
  it('is not sent a second time while nobody knows about the first', async () => {
    const auth = { auth: [], retval: xdr.ScVal.scvVoid() };
    vi.spyOn(server, 'simulateTransaction').mockImplementation(
      says({
        latestLedger: 50,
        result: auth,
        events: [],
        minResourceFee: '1',
        _parsed: true,
        transactionData: new SorobanDataBuilder(),
      }),
    );
    const send = vi.spyOn(server, 'sendTransaction').mockResolvedValue({ status: 'PENDING' } as never);
    const ask = vi.spyOn(server, 'getTransaction').mockRejectedValue(new Error('network'));
    const pay = (n: number) => act(who, other, 'send', xdr.ScVal.scvU32(n)).catch((e: Error) => e);
    const first = pay(2);
    await vi.advanceTimersByTimeAsync(400_000);
    expect(inWords(await first)).toContain('do not send it again');
    const times = send.mock.calls.length;
    // The same again, and still silence. Then the network is back, and the first one had arrived.
    expect(inWords(await pay(2))).toContain('do not send it again');
    ask.mockResolvedValue({ status: 'SUCCESS', returnValue: xdr.ScVal.scvU32(7), latestLedger: 60 } as never);
    expect(await pay(2)).toMatchObject({ value: 7 });
    expect(send).toHaveBeenCalledTimes(times);
    expect(open()).toEqual([]);
    // Another sum is another payment, and so is the same one when the first is settled.
    await pay(3);
    await pay(2);
    expect(send).toHaveBeenCalledTimes(times + 2);
  });
  it('has an account that exists, and a silent network is no missing account', async () => {
    vi.spyOn(server, 'getLedgerEntries').mockImplementation(says({ entries: [] }));
    await expect(at(who.id)).rejects.toThrow('does not exist');
    vi.spyOn(server, 'getLedgerEntries').mockRejectedValue(new Error('fetch failed'));
    expect(inWords(await at(who.id).catch((e: Error) => e))).toContain('did not answer');
  });
  it('is unknown, late or gone', async () => {
    vi.spyOn(server, 'getTransaction').mockResolvedValue({
      status: 'NOT_FOUND',
      latestLedgerCloseTime: '1000000',
      oldestLedgerCloseTime: '400000',
    } as never);
    const states = [0, 999_995, 999_980, 500_000, 300_000].map(async (until) => (await whatBecameOf('x', until)).state);
    // About what is older than its memory the network says nothing by saying nothing.
    expect(await Promise.all(states)).toEqual(['waiting', 'waiting', 'never', 'never', 'forgotten']);
  });
});

describe('a server that lies', () => {
  const i128 = (n: bigint) => nativeToScVal(n, { type: 'i128' });
  const wants = (from: string, contract: string, name: string, args: xdr.ScVal[]) => ({
    latestLedger: 1000,
    result: {
      auth: [
        new xdr.SorobanAuthorizationEntry({
          credentials: xdr.SorobanCredentials.sorobanCredentialsAddress(
            new xdr.SorobanAddressCredentials({
              address: new Address(from).toScAddress(),
              nonce: 1n as never,
              signatureExpirationLedger: 0,
              signature: xdr.ScVal.scvVoid(),
            }),
          ),
          rootInvocation: new xdr.SorobanAuthorizedInvocation({
            function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
              new xdr.InvokeContractArgs({
                contractAddress: new Address(contract).toScAddress(),
                functionName: name as never,
                args,
              }),
            ),
            subInvocations: [],
          }),
        }),
      ],
      retval: xdr.ScVal.scvVoid(),
    },
    events: [],
  });
  it('gets no signature of a card for another website or another sum', async () => {
    const holder = Keypair.random();
    const card = { id: StrKey.encodeContract(new Uint8Array(32).fill(9) as never), key: holder.secret(), at: 0 };
    const signed = vi.spyOn(Keypair.prototype, 'sign');
    vi.spyOn(server, 'simulateTransaction').mockImplementation(
      says(
        wants(card.id, world.dollar, 'transfer', [
          new Address(card.id).toScVal(),
          new Address(boxOf('other.example')).toScVal(),
          i128(50_000_000n),
        ]),
      ),
    );
    await expect(useCard(who, card, 'asked.example', 0.01)).rejects.toThrow('something you did not ask for');
    expect(signed).not.toHaveBeenCalled();
  });
  it('cannot say where a new card is', async () => {
    vi.spyOn(server, 'simulateTransaction').mockImplementation(
      says({ error: 'HostError: Error(Contract, #5)', events: [], latestLedger: 1 }),
    );
    await expect(makeCard(who, [{ site: 'a.example', limit: 5, every: 86_400, proved: true }])).rejects.toBeInstanceOf(
      Refused,
    );
    expect(cards()).toEqual([]);
    const salt = new Uint8Array(32).fill(3);
    expect(contractAt(who.id, salt)).toMatch(/^C[A-Z2-7]{55}$/);
    expect(contractAt(world.counter, hash(new TextEncoder().encode('a.example') as never))).toBe(boxOf('a.example'));
  });
});

describe('the letters of this wallet', () => {
  const letter = { name: 'a.example', amount: 5, note: '', at: 0, tx: 'aa', number: null, open: '77' };
  it('are cleared up from what the network says, and from nothing else', async () => {
    const day = 86_400_000;
    for (const [i, ago] of [0, 1000, day, 9 * day].entries()) keep({ ...letter, tx: `t${i}`, at: Date.now() - ago });
    vi.spyOn(server, 'getTransaction').mockImplementation((async (tx: string) =>
      tx === 't0'
        ? { status: 'SUCCESS', returnValue: nativeToScVal(77n, { type: 'u64' }) }
        : { status: 'NOT_FOUND', latestLedgerCloseTime: '1' }) as never);
    vi.spyOn(server, 'getContractData').mockRejectedValue({ code: 404 });
    await clearUp();
    const by = Object.fromEntries(posted().map((p) => [p.tx, p.lost ? 'lost' : p.open ? 'open' : p.number]));
    // After nine days the network has forgotten it, so its silence is no proof.
    expect(by).toEqual({ t0: '77', t1: 'open', t2: 'lost', t3: 'open' });
  });
  it('are looked for in the whole week and not only in its first part', async () => {
    vi.spyOn(server, 'getLatestLedger').mockResolvedValue({ sequence: 130_000 } as never);
    const cursor = (ledger: number) => `${BigInt(ledger) << 32n}-0`;
    const ask = vi.spyOn(server, 'getEvents').mockImplementation((async (q: {
      startLedger?: number;
      cursor?: string;
    }) => {
      const from = q.startLedger ?? Number(BigInt(q.cursor!.split('-')[0]!) >> 32n);
      return { events: [], cursor: cursor(Math.min(130_000, from + 10_000)), latestLedger: 130_000 };
    }) as never);
    await fromNetwork(who.id);
    expect(ask).toHaveBeenCalledTimes(12);
  });
  it('hold dollars only when they hold dollars', async () => {
    vi.spyOn(server, 'getContractData').mockResolvedValue({} as never);
    const raw = (token: string) => ({
      from: who.id,
      token,
      amount: 10_000_000_000_000n,
      at: 1n,
      note: '',
      firm: 0n,
      round: 0,
      prev: null,
      back: false,
    });
    const answer = (o: unknown) => ({ result: { retval: o }, events: [], latestLedger: 1 });
    for (const [token, dollars] of [
      [world.dollar, true],
      [other, false],
    ] as const) {
      const l = raw(token);
      const map = xdr.ScVal.scvMap(
        Object.entries({
          amount: nativeToScVal(l.amount, { type: 'i128' }),
          at: nativeToScVal(l.at, { type: 'u64' }),
          back: xdr.ScVal.scvBool(false),
          firm: nativeToScVal(0n, { type: 'u64' }),
          from: new Address(l.from).toScVal(),
          note: nativeToScVal('', { type: 'string' }),
          prev: xdr.ScVal.scvVoid(),
          round: xdr.ScVal.scvU32(0),
          token: new Address(token).toScVal(),
        }).map(([k, val]) => new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(k), val })),
      );
      const state = xdr.ScVal.scvMap([
        new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol('round'), val: xdr.ScVal.scvU32(0) }),
      ]);
      vi.spyOn(server, 'simulateTransaction').mockImplementation((async (t: {
        operations: { func: { value: { functionName: { toString(): string } } } }[];
      }) =>
        answer(
          t.operations[0]!.func.value.functionName.toString() === 'state'
            ? state
            : xdr.ScVal.scvVec([xdr.ScVal.scvVec([nativeToScVal(5n, { type: 'u64' }), map])]),
        )) as never);
      expect(await letterTo('a.example', '5')).toMatchObject({ dollars, amount: 1_000_000 });
    }
  });
});
