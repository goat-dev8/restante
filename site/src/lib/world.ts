/** The outside world. Everything here is public, and none of it is a server of ours. */
export const world = {
  rpc: 'https://soroban-testnet.stellar.org',
  horizon: 'https://horizon-testnet.stellar.org',
  network: 'Test SDF Network ; September 2015',
  /** Holds the money and hands it over. */
  counter: (import.meta.env.VITE_COUNTER as string | undefined) ?? 'CALKFYY5HFQJ5VQ2WNPCEBPA6TKKLDSZ4UQFSP4S4HMEW44WYB2YK4PD',
  /** Reads certificates. */
  clerk: 'CCQHWYQ6MBI47KM7QQQ7AQGFIG2OB4TB7CWB5FSG5V4C3UCHPPP3NNSD',
  /** Circle's dollar on the test network. */
  dollar: 'CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA',
  dollarBy: 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5',
};

export const seeTx = (id: string) => `https://stellar.expert/explorer/testnet/tx/${id}`;
export const seeContract = (id: string) => `https://stellar.expert/explorer/testnet/contract/${id}`;
export const seeAccount = (id: string) => `https://stellar.expert/explorer/testnet/account/${id}`;

export const cut = (s: string, a = 4, b = 4) => (s.length > a + b + 1 ? `${s.slice(0, a)}…${s.slice(-b)}` : s);
export const money = (n: number) => `$${n.toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;
export const clock = (t: number) => new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
