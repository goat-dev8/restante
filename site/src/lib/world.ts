import deployments from '../deployments.json';

type Contracts = {
  counter: string;
  clerk: string;
  invoice: string;
  porter: string;
  wait: number;
  code: { card: string };
};
const NETWORKS = {
  testnet: {
    rpc: 'https://soroban-testnet.stellar.org',
    horizon: 'https://horizon-testnet.stellar.org',
    network: 'Test SDF Network ; September 2015',
    explorer: 'https://stellar.expert/explorer/testnet',
    /** Circle's dollar. */
    dollar: 'CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA',
    dollarBy: 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5',
    /** Turns dollars into money at a bank. This one belongs to the Stellar Development Foundation and pays out nothing real. */
    anchor: 'testanchor.stellar.org',
  },
  mainnet: {
    rpc: 'https://mainnet.sorobanrpc.com',
    horizon: 'https://horizon.stellar.org',
    network: 'Public Global Stellar Network ; September 2015',
    explorer: 'https://stellar.expert/explorer/public',
    dollar: 'CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75',
    dollarBy: 'GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN',
    /** Whoever runs this page chooses one that lets contracts log in (SEP-45). Without one the page does not offer it. */
    anchor: (import.meta.env.VITE_ANCHOR as string | undefined) ?? '',
  },
};

// Each one is named in full, so that nothing else of the build ends up in the page.
const env = {
  VITE_NETWORK: import.meta.env.VITE_NETWORK,
  VITE_COUNTER: import.meta.env.VITE_COUNTER,
  VITE_CLERK: import.meta.env.VITE_CLERK,
  VITE_INVOICE: import.meta.env.VITE_INVOICE,
  VITE_CARD: import.meta.env.VITE_CARD,
  VITE_PORTER: import.meta.env.VITE_PORTER,
  VITE_WAIT: import.meta.env.VITE_WAIT,
};
export const live = env.VITE_NETWORK === 'mainnet';
const name = live ? 'mainnet' : 'testnet';
/**
 * The practice office lives under /practice. It has contracts of its own on the test network, with an authority whose
 * key everybody has, so that anybody can try what the owner of a website does.
 */
export const practice = !live && /^\/practice(\/|$)/.test(globalThis.location?.pathname ?? '');
/** What comes before every path of this office, and the name of its shelf in this browser. */
export const base = practice ? '/practice' : '';
export const shelf = (what: string) => `restante${practice ? '.practice' : ''}.${what}`;
const at = (deployments as unknown as Partial<Record<string, Contracts>>)[practice ? 'practice' : name];
if (!at) throw new Error(`There are no contracts on ${name} yet. See docs/MAINNET.md.`);

/** The outside world. Everything here is public, and none of it is a server of ours. */
export const world = {
  ...NETWORKS[name],
  /** Holds the money and says who runs a website. */
  counter: (env.VITE_COUNTER as string | undefined) ?? at.counter,
  /** Reads certificates. */
  clerk: (env.VITE_CLERK as string | undefined) ?? at.clerk,
  /** Remembers which website sent which invoice. */
  invoice: (env.VITE_INVOICE as string | undefined) ?? at.invoice,
  /** Brings many letters back with one signature. */
  porter: (env.VITE_PORTER as string | undefined) ?? at.porter,
  /** The code of a spending card. Every card is a contract of its own with this code. */
  card: (env.VITE_CARD as string | undefined) ?? at.code.card,
  /** How long a change of owner waits, in seconds. */
  wait: Number(env.VITE_WAIT ?? at.wait),
};

/** Where the code is, once everybody can see it. */
export const source = 'https://github.com/goat-dev8/restante';

export const seeTx = (id: string) => `${world.explorer}/tx/${id}`;
export const seeContract = (id: string) => `${world.explorer}/contract/${id}`;
export const seeAccount = (id: string) => `${world.explorer}/account/${id}`;

/** A length of time in words: seven days, or two minutes. */
export const span = (s: number) => (s >= 86_400 ? `${Math.round(s / 86_400)} days` : `${Math.round(s / 60)} minutes`);
export const cut = (s: string, a = 4, b = 4) => (s.length > a + b + 1 ? `${s.slice(0, a)}…${s.slice(-b)}` : s);
export const money = (n: number) =>
  `$${n.toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;
export const clock = (t: number) =>
  new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
