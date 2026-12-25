import { hash, type Keypair, type Transaction, TransactionBuilder, type xdr } from '@stellar/stellar-sdk';

import { No } from './words';
import { live, world } from './world';

export type Kind = 'test' | 'varial' | 'albedo';

/** Somebody who can say yes: a wallet of the visitor, or the test wallet in this browser. */
export type Signer = {
  id: string;
  kind: Kind;
  sign(t: Transaction): Promise<Transaction>;
  /** A signature under an approval for another account, such as the account of a website. */
  approve(asked: xdr.HashIdPreimage): Promise<Uint8Array>;
};

const back = (signed: string) => TransactionBuilder.fromXDR(signed, world.network) as Transaction;
const bytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

export const testSigner = (key: Keypair): Signer => ({
  id: key.publicKey(),
  kind: 'test',
  sign: async (t) => (t.sign(key), t),
  approve: async (asked) => key.sign(hash(asked.toXDR())),
});

/** What went wrong inside a wallet. Closing its window is not a mistake. */
const said = (e: unknown) => {
  const text = String((e as { message?: string })?.message ?? e);
  return new No(
    /reject|declin|cancel|closed|denied/i.test(text)
      ? 'You said no in your wallet. Nothing has moved.'
      : `Your wallet said: ${text}`,
  );
};

export async function varial(known?: string): Promise<Signer> {
  const f = await import('@stellar/varial-sdk');
  if (!(await f.isConnected()).isConnected)
    throw new No('Varial, which was called Freighter, is not installed in this browser. It is at varialwallet.com.');
  const { address, error } = await f.requestAccess();
  if (error || !address) throw said(error ?? 'no account');
  if (known && known !== address) throw new No('Varial shows another account now. Connect it again.');
  const at = await f.getNetworkDetails();
  if (at.networkPassphrase !== world.network)
    throw new No(`Varial is on another network. Switch it to ${live ? 'the main network' : 'Test Net'}.`);
  const opts = { networkPassphrase: world.network, address };
  return {
    id: address,
    kind: 'varial',
    async sign(t) {
      const r = await f.signTransaction(t.toXDR(), opts);
      if (r.error) throw said(r.error);
      return back(r.signedTxXdr);
    },
    async approve(asked) {
      const r = await f.signAuthEntry(asked.toXDR('base64'), opts);
      if (r.error || !r.signedAuthEntry) throw said(r.error ?? 'nothing signed');
      return bytes(r.signedAuthEntry);
    },
  };
}

type Albedo = {
  publicKey(o: object): Promise<{ pubkey: string }>;
  tx(o: { xdr: string; network: string; pubkey?: string }): Promise<{ signed_envelope_xdr: string }>;
};

/** Albedo needs nothing installed: it opens a small window of its own. */
export async function albedo(known?: string): Promise<Signer> {
  const a = (await import('@albedo-link/intent')).default as unknown as Albedo;
  const id = known ?? (await a.publicKey({}).catch((e) => Promise.reject(said(e)))).pubkey;
  return {
    id,
    kind: 'albedo',
    async sign(t) {
      const r = await a
        .tx({ xdr: t.toXDR(), network: live ? 'public' : 'testnet', pubkey: id })
        .catch((e) => Promise.reject(said(e)));
      return back(r.signed_envelope_xdr);
    },
    approve: async () => {
      throw new No('Albedo cannot approve for the account of a website. Use Varial for that.');
    },
  };
}
