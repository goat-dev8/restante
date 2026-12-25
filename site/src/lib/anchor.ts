import {
  Account,
  Address,
  authorizeEntry,
  buildWithDelegatesEntry,
  MuxedAccount,
  scValToNative,
  StrKey,
  xdr,
} from '@stellar/stellar-sdk';

import { sendFrom } from './post';
import type { Signer } from './signer';
import { server } from './stellar';
import { No } from './words';
import { world } from './world';

/**
 * A company that takes dollars on Stellar and pays them out somewhere else, such as a bank. How to talk to one is
 * written down for everybody: SEP-1 says where it is, SEP-45 lets a contract log in, SEP-24 moves the money.
 */
export type Anchor = { host: string; name: string; login: string; checker: string; signer: string; desk: string };

/** Silence of the desk is not silence of the network, and has to be called by its name. */
const knock = (url: string, init?: RequestInit) =>
  fetch(url, { signal: AbortSignal.timeout(20_000), ...init }).catch(() => {
    throw new No('The cash desk did not answer. Nothing has moved. Please try again later.');
  });
const get = async (url: string, init?: RequestInit) => {
  const r = await knock(url, init);
  const said = (await r.json().catch(() => ({}))) as { error?: string };
  if (!r.ok) throw new No(`The cash desk said no: ${said.error ?? `error ${r.status}`}`);
  return said;
};

export async function findAnchor(host: string): Promise<Anchor> {
  const text = await (await knock(`https://${host}/.well-known/stellar.toml`)).text();
  const read = (key: string) => new RegExp(`^${key}\\s*=\\s*"([^"]+)"`, 'm').exec(text)?.[1] ?? '';
  if (read('NETWORK_PASSPHRASE') !== world.network) throw new No('This cash desk is on another network.');
  const a = {
    host,
    name: read('ORG_NAME') || host,
    login: read('WEB_AUTH_FOR_CONTRACTS_ENDPOINT'),
    checker: read('WEB_AUTH_CONTRACT_ID'),
    signer: read('SIGNING_KEY'),
    desk: read('TRANSFER_SERVER_SEP0024'),
  };
  if (!a.login || !a.checker || !a.desk) throw new No('This cash desk does not open accounts for contracts yet.');
  return a;
}

/** Logs the account of a website in. The keeper signs for it, and what is signed is read first. */
export async function logIn(a: Anchor, box: string, keeper: Signer): Promise<string> {
  const { authorization_entries } = (await get(`${a.login}?account=${box}&home_domain=${a.host}`)) as {
    authorization_entries: string;
  };
  const entries = xdr.decodeArray(xdr.SorobanAuthorizationEntry, authorization_entries, 'base64');
  const { sequence } = await server.getLatestLedger();
  const signed = await Promise.all(
    entries.map(async (entry) => {
      const c = entry.rootInvocation.function;
      if (c.type !== 'sorobanAuthorizedFunctionTypeContractFn' || entry.rootInvocation.subInvocations.length)
        throw new No('The cash desk asked for something other than a login.');
      const { contractAddress, functionName, args } = c.value;
      const said = scValToNative(args[0]!) as Record<string, string>;
      if (
        Address.fromScAddress(contractAddress).toString() !== a.checker ||
        functionName.toString() !== 'web_auth_verify' ||
        said.account !== box ||
        said.home_domain !== a.host
      )
        throw new No('The cash desk asked for something other than a login.');
      const who =
        entry.credentials.type === 'sorobanCredentialsAddress'
          ? Address.fromScAddress(entry.credentials.value.address).toString()
          : '';
      if (who !== box) return entry;
      const asked = buildWithDelegatesEntry({
        entry,
        validUntilLedgerSeq: sequence + 60,
        delegates: [{ address: keeper.id }],
      });
      return authorizeEntry(
        asked,
        async (p) => ({ signature: (await keeper.approve(p)) as never, publicKey: keeper.id }),
        sequence + 60,
        world.network,
        keeper.id,
      );
    }),
  );
  const body = JSON.stringify({
    authorization_entries: xdr.encodeArray(xdr.SorobanAuthorizationEntry, signed, 'base64'),
  });
  const { token } = (await get(a.login, { method: 'POST', headers: { 'content-type': 'application/json' }, body })) as {
    token: string;
  };
  return token;
}

export type CashOut = { id: string; url: string };
/** What the desk says about one payment out. `to` and `memo` are known once its own form is filled in. */
export type CashState = {
  status: string;
  to: string;
  memo: string;
  memoType: string;
  amount: number;
  out: string;
  fee: string;
  message: string;
  more: string;
};

/** Opens the desk's own form in its own window. What the person writes there is between them and the desk. */
export async function cashOut(a: Anchor, token: string, box: string, amount: number): Promise<CashOut> {
  const body = JSON.stringify({
    asset_code: 'USDC',
    asset_issuer: world.dollarBy,
    account: box,
    amount: amount.toFixed(2),
    lang: 'en',
  });
  const r = (await get(`${a.desk}/transactions/withdraw/interactive`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body,
  })) as { id: string; url: string };
  if (new URL(r.url).protocol !== 'https:') throw new No('The cash desk sent an address that is not safe to open.');
  return { id: r.id, url: r.url };
}

export async function cashState(a: Anchor, token: string, id: string): Promise<CashState> {
  const { transaction: t } = (await get(`${a.desk}/transaction?id=${id}`, {
    headers: { authorization: `Bearer ${token}` },
  })) as { transaction: Record<string, string> };
  return {
    status: t.status ?? '',
    to: t.withdraw_anchor_account ?? '',
    memo: t.withdraw_memo ?? '',
    memoType: t.withdraw_memo_type ?? '',
    amount: Number(t.amount_in ?? 0),
    out: t.amount_out ?? '',
    fee: t.amount_fee ?? '',
    message: t.message ?? '',
    more: t.more_info_url?.startsWith('https://') ? t.more_info_url : '',
  };
}

/**
 * Pays the desk from the account of a website, marked the way the desk has asked for. `told` hears the transaction before
 * it leaves.
 */
export async function payDesk(keeper: Signer, name: string, s: CashState, told: (tx: string) => void): Promise<string> {
  if (!StrKey.isValidEd25519PublicKey(s.to) || !(s.amount > 0))
    throw new No('The cash desk did not say clearly where the money should go.');
  // A contract cannot put a memo on a transaction. A number can be part of the address in its place (CAP-67), and that is
  // how a desk tells the payments of contracts apart.
  if (s.memo && !/^\d{1,20}$/.test(s.memo))
    throw new No('This cash desk marks payments in a way that the account of a website cannot. Nothing has moved.');
  const to = s.memo ? new MuxedAccount(new Account(s.to, '0'), s.memo).accountId() : s.to;
  return (await sendFrom(keeper, name, to, s.amount, told)).tx;
}
