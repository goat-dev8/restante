import { Address, nativeToScVal, xdr } from '@stellar/stellar-sdk';

/** What a contract is asked with. */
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
  form: (o: Record<string, xdr.ScVal>) =>
    xdr.ScVal.scvMap(
      Object.keys(o)
        .sort()
        .map((k) => new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(k), val: o[k]! })),
    ),
};
