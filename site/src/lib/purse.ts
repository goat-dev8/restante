import { Asset, Keypair, Operation, TransactionBuilder } from '@stellar/stellar-sdk';

import { type Signer, testSigner } from './signer';
import { at, inTurn, submit } from './stellar';
import { No } from './words';
import { live, world } from './world';

/**
 * A wallet for somebody who has none. Its key is made in this browser and kept in this browser, with test money only.
 * That would be careless with real money, and the page says so.
 */
const SHELF = 'restante.wallet';
const dollar = new Asset('USDC', world.dollarBy);

type Line = { asset_type: string; asset_code?: string; asset_issuer?: string; balance: string };
const isDollar = (l: Line) => l.asset_code === 'USDC' && l.asset_issuer === world.dollarBy;

async function read(id: string): Promise<{ sequence: string; balances: Line[] } | null> {
  const r = await fetch(`${world.horizon}/accounts/${id}`, { signal: AbortSignal.timeout(20_000) });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`network ${r.status}`);
  return r.json();
}

export const toUnits = (n: number) => BigInt(Math.round(n * 1e7));
export const fromUnits = (n: bigint | string) => Number(n) / 1e7;

function kept(): Keypair | null {
  try {
    const s = localStorage.getItem(SHELF);
    return s ? Keypair.fromSecret(s) : null;
  } catch {
    return null;
  }
}

/** The key of the test wallet, for somebody who wants to keep a copy of it. */
export const testKey = () => kept()?.secret() ?? '';

export async function dollarsIn(id: string): Promise<number | null> {
  const a = await read(id);
  const line = a?.balances.find(isDollar);
  return line ? Number(line.balance) : null;
}

/** Makes an account able to hold dollars. On Stellar every account says for itself which money it takes. */
export async function trust(who: Signer): Promise<void> {
  await inTurn(who, async () => {
    const t = new TransactionBuilder(await at(who.id), { fee: '20000', networkPassphrase: world.network })
      .addOperation(Operation.changeTrust({ asset: dollar }))
      .setTimeout(90);
    await submit(who, t.build());
  });
}

/** Opens a wallet, or finds the one from last time, and sees to it that there are test dollars in it. */
export const openPurse = (): Promise<Signer> =>
  globalThis.navigator?.locks ? navigator.locks.request(SHELF, () => fill()).then((s) => s) : fill();

/** Two tabs at once must not make two wallets, because the second would push the first one out. */
async function fill(): Promise<Signer> {
  if (live) throw new No('Connect a wallet first. Test wallets are for the test network only.');
  const key = kept() ?? Keypair.random();
  // Kept before it is used, so that a closed tab never loses a wallet that money went into.
  localStorage.setItem(SHELF, key.secret());
  const me = key.publicKey();
  let a = await read(me);
  if (!a) {
    const r = await fetch(`https://friendbot.stellar.org/?addr=${me}`, { signal: AbortSignal.timeout(30_000) });
    if (!r.ok && r.status !== 400) throw new Error(`network ${r.status}`);
    a = await read(me);
  }
  if (!a) throw new Error('network 404');
  if (Number(a.balances.find(isDollar)?.balance ?? 0) >= 20) return testSigner(key);
  // Test coins are free. Some of them buy test dollars on the test market.
  const who = testSigner(key);
  const able = a.balances.some(isDollar);
  await inTurn(who, async () => {
    const t = new TransactionBuilder(await at(me), { fee: '20000', networkPassphrase: world.network }).setTimeout(90);
    if (!able) t.addOperation(Operation.changeTrust({ asset: dollar }));
    t.addOperation(
      Operation.pathPaymentStrictSend({
        sendAsset: Asset.native(),
        sendAmount: '60',
        destination: me,
        destAsset: dollar,
        destMin: '1',
        path: [],
      }),
    );
    await submit(who, t.build());
  });
  return who;
}
