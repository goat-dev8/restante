// What the tools share: the networks, sending, and the few parts of a certificate that they need.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import {
  Account,
  Address,
  hash,
  Keypair,
  nativeToScVal,
  Operation,
  rpc,
  scValToNative,
  StrKey,
  TransactionBuilder,
  xdr,
} from '@stellar/stellar-sdk';

export const DAY = 86_400;
export const NETWORKS = {
  testnet: {
    rpc: process.env.RPC ?? 'https://soroban-testnet.stellar.org',
    passphrase: 'Test SDF Network ; September 2015',
  },
  mainnet: {
    rpc: process.env.RPC ?? 'https://mainnet.sorobanrpc.com',
    passphrase: 'Public Global Stellar Network ; September 2015',
  },
};
/** The list of where the contracts are. PLACE names another one, for tests. */
export const place = process.env.PLACE ?? new URL('../src/deployments.json', import.meta.url);
export const deployments = () => (existsSync(place) ? JSON.parse(readFileSync(place, 'utf8')) : {});

export const sha = (b) => createHash('sha256').update(b).digest();
export const v = {
  bytes: (b) => nativeToScVal(b, { type: 'bytes' }),
  text: (s) => nativeToScVal(s, { type: 'string' }),
  i128: (n) => nativeToScVal(BigInt(n), { type: 'i128' }),
  u32: (n) => nativeToScVal(n, { type: 'u32' }),
  u64: (n) => nativeToScVal(n, { type: 'u64' }),
  none: () => xdr.ScVal.scvVoid(),
  who: (a) => new Address(a).toScVal(),
};

/** Somebody with a key who sends calls to one network. With `dry` it only counts what they would cost. */
export function desk(network, secret, dry = false) {
  const net = NETWORKS[network];
  const key = Keypair.fromSecret(secret);
  const server = new rpc.Server(net.rpc);
  const build = (from, op, data) => {
    const t = new TransactionBuilder(from, { fee: '1000000', networkPassphrase: net.passphrase })
      .addOperation(op)
      .setTimeout(120);
    return (data ? t.setSorobanData(data) : t).build();
  };
  const d = {
    id: key.publicKey(),
    server,
    spent: 0,
    /** Sends one operation and waits for its result. */
    async run(what, op, data) {
      const t = build(dry ? new Account(d.id, '1') : await server.getAccount(d.id), op, data);
      const sim = await server.simulateTransaction(t);
      if (rpc.Api.isSimulationError(sim)) throw new Error(`${what}: ${sim.error.slice(0, 400)}`);
      const fee = Number(sim.minResourceFee) / 1e7;
      d.spent += fee;
      if (dry) {
        console.log(`  ${what.padEnd(34)} about ${fee.toFixed(3)} XLM`);
        return null;
      }
      const ready = rpc.assembleTransaction(t, sim).build();
      ready.sign(key);
      const sent = await server.sendTransaction(ready);
      const done = await server.pollTransaction(sent.hash, { attempts: 60, sleepStrategy: () => 1000 });
      if (done.status !== 'SUCCESS') throw new Error(`${what}: ${done.status} ${sent.hash}`);
      console.log(`  ${what.padEnd(34)} ${sent.hash}`);
      return done.returnValue ? scValToNative(done.returnValue) : null;
    },
    call: (what, contract, fn, ...args) =>
      d.run(what, Operation.invokeContractFunction({ contract, function: fn, args })),
    /** Asks without sending. */
    async ask(contract, fn, ...args) {
      const sim = await server.simulateTransaction(
        build(new Account(d.id, '1'), Operation.invokeContractFunction({ contract, function: fn, args })),
      );
      if (rpc.Api.isSimulationError(sim)) throw new Error(`${fn}: ${sim.error.slice(0, 400)}`);
      return scValToNative(sim.result.retval);
    },
  };
  return d;
}

/** The web address in what somebody has typed, the way the counter writes it. Throws when there is none in it. */
export function siteOf(typed) {
  const url = /^[a-z]+:\/\//i.test(typed) ? typed : `https://${typed}`;
  const host = URL.canParse(url) ? new URL(url).hostname : '';
  if (host.length > 64 || !/^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]$/.test(host))
    throw new Error(`${typed} is not a web address.`);
  return host;
}

/** Throws when an approval that a server wants is for something other than the call that was asked for. */
export function mustBe(entry, asked) {
  const f = entry.rootInvocation.function;
  if (
    f.type !== 'sorobanAuthorizedFunctionTypeContractFn' ||
    asked.type !== 'hostFunctionTypeInvokeContract' ||
    f.value.toXDR('base64') !== asked.value.toXDR('base64')
  )
    throw new Error('The network wanted an approval for something else than this payment. Nothing was signed.');
}

/** The Stellar address of a web address, worked out from its name. */
export function boxOf(network, counter, name) {
  const from = new xdr.ContractIdPreimageFromAddress({ address: new Address(counter).toScAddress(), salt: sha(name) });
  const id = new xdr.HashIdPreimageContractId({
    networkId: sha(NETWORKS[network].passphrase),
    contractIdPreimage: xdr.ContractIdPreimage.contractIdPreimageFromAddress(from),
  });
  return StrKey.encodeContract(hash(xdr.HashIdPreimage.envelopeTypeContractId(id).toXDR()));
}

/** The text that the key of a certificate signs to make `keeper` the keeper of a website. */
export const claimText = (network, counter, name, keeper, cert) =>
  Buffer.concat([
    Buffer.from('restante claim v2\n'),
    sha(NETWORKS[network].passphrase),
    ...[v.who(counter), v.text(name), v.who(keeper)].map((x) => x.toXDR()),
    sha(cert),
  ]);

// --- certificates
const head = (b, i) => {
  let n = b[i + 1];
  let at = i + 2;
  if (n > 127) {
    const more = n & 127;
    n = 0;
    for (let k = 0; k < more; k++) n = n * 256 + b[at + k];
    at += more;
  }
  return { from: i, at, to: at + n };
};
const inside = (b, i = 0) => {
  const all = head(b, i);
  const list = [];
  for (let k = all.at; k < all.to; k = list.at(-1).to) list.push(head(b, k));
  return list;
};
const fields = (b) => inside(b, inside(b)[0].from);
/** The P-384 key of an authority, and the id under which the clerk keeps it. */
export const keyOf = (b) => {
  const k = inside(b, fields(b)[6].from)[1];
  return b.subarray(k.to - 96, k.to);
};
export const idOf = (b) => sha(keyOf(b));
const N = 0xffffffffffffffffffffffffffffffffffffffffffffffffc7634d81f4372ddf581a0db248b0a77aecec196accc52973n;
/** One over the `s` of its signature. Dear to find, cheap to check. */
export const hint = (b) => {
  const s = inside(b, inside(b)[2].at + 1)[1];
  let [r, x, u, w] = [N, BigInt(`0x${b.subarray(s.at, s.to).toString('hex')}`) % N, 0n, 1n];
  while (x) {
    const q = r / x;
    [r, x, u, w] = [x, r - q * x, w, u - q * w];
  }
  return Buffer.from((((u % N) + N) % N).toString(16).padStart(96, '0'), 'hex');
};
/** When a certificate ends, in seconds. */
export const until = (b) => {
  const d = inside(b, fields(b)[4].from)[1];
  const s = b.subarray(d.at, d.to).toString();
  const full = s.length === 13 ? `20${s}` : s;
  return BigInt(Date.parse(full.replace(/(....)(..)(..)(..)(..)(..)Z/, '$1-$2-$3T$4:$5:$6Z')) / 1000);
};
export const issuerOf = (b) => {
  const i = fields(b)[3];
  return b.subarray(i.at, i.to).toString('latin1');
};
