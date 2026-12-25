/** What somebody typed, read as a web address, or the reason why it is none. `shown` is how people write it. */
export type Read = { name: string; shown: string; odd: boolean; why: '' } | { name: ''; why: string };

const no = (why: string): Read => ({ name: '', why });

/** Reads a web address out of whatever somebody typed or pasted. It never guesses: money goes where this says. */
export function readAddress(typed: string): Read {
  const text = typed.trim();
  if (!text) return no('');
  if (/^[^/?#]*@/.test(text.replace(/^[a-z][a-z0-9+.-]*:\/\//i, ''))) {
    const site = text.split('@').at(-1)!;
    return no(
      `That is an email address. This pays websites, and ${site} may belong to somebody else than the person you mean.`,
    );
  }
  const scheme = /^([a-z][a-z0-9+.-]*):\/\//i.exec(text)?.[1]?.toLowerCase();
  if (scheme && scheme !== 'http' && scheme !== 'https')
    return no(`That starts with ${scheme}://. Write only the address, such as example.com.`);
  let url: URL;
  try {
    url = new URL(scheme ? text : `https://${text}`);
  } catch {
    return no('That is not a web address.');
  }
  if (url.port) return no('Leave out the number after the colon. A website is the whole address, not one port of it.');
  const host = url.hostname.replace(/\.$/, '');
  if (/^[\d.]+$/.test(host) || host.startsWith('['))
    return no('That is the number of a machine. A website has a name.');
  if (!host.includes('.')) return no('Keep going. A web address has a dot in it.');
  // Nobody but GitHub runs github.com. Whoever writes github.com/someone means that person, and only they can have the
  // page someone.github.io.
  if (/^(www\.)?github\.com$/.test(host) && url.pathname.length > 1) {
    const account = accountIn(url.pathname);
    if (!account) return no('That is a page of GitHub itself. Write the address of an account, github.com/someone.');
    return { name: `${account}.github.io`, shown: `${account}.github.io`, odd: false, why: '' };
  }
  // The address with www in front is the same website for people, so it is the same one here.
  const name = host.replace(/^www\.(?=[^.]+\.)/, '');
  if (!valid(name)) return no('That is not a web address.');
  if (isEnding(name)) return no('That is only the end of an address. Many websites share it, and nobody runs it.');
  const shown = name.split('.').map(toLetters).join('.');
  return { name, shown, odd: shown.split('.').some(looksLikeAnother), why: '' };
}

/** Pages of GitHub that stand where an account could stand. */
const NOBODY =
  /^(about|apps|collections|contact|customer-stories|enterprise|explore|features|login|marketplace|orgs|pricing|readme|search|security|settings|site|sponsors|topics|trending|users)$/;
/** The account in the path of an address on GitHub, or nothing. */
export function accountIn(path: string): string {
  const account = path.split('/')[1]?.toLowerCase() ?? '';
  return /^[a-z0-9]([a-z0-9-]{0,37}[a-z0-9])?$/.test(account) && !NOBODY.test(account) ? account : '';
}

/** Places under which others have their websites. */
export const SHARED = [
  'github.io',
  'gitlab.io',
  'pages.dev',
  'workers.dev',
  'vercel.app',
  'netlify.app',
  'onrender.com',
  'web.app',
  'firebaseapp.com',
  'herokuapp.com',
  'blogspot.com',
  'wordpress.com',
  'neocities.org',
  'surge.sh',
  'fly.dev',
];
/** `co.uk` and `github.io` are not websites. Neither is anything under `arpa`, which is for machines. */
const isEnding = (name: string) =>
  SHARED.includes(name) || /^(co|com|org|net|gov|ac|edu|gob|or|ne)\.[a-z]{2}$/.test(name) || name.endsWith('.arpa');

/** Only the address, or nothing. */
export const asAddress = (typed: string) => readAddress(typed).name;

/** The same rule as in the contract: small letters, at least two parts, and the last part is not a number. */
export function valid(name: string): boolean {
  const parts = name.split('.');
  return (
    name.length <= 253 &&
    parts.length > 1 &&
    parts.every((p) => /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(p)) &&
    !/^\d+$/.test(parts.at(-1)!)
  );
}

/** `xn--mnchen-3ya` back to `münchen` (RFC 3492). */
export function toLetters(part: string): string {
  if (!part.startsWith('xn--')) return part;
  const code = part.slice(4);
  const cut = code.lastIndexOf('-');
  const out = Array.from(cut > 0 ? code.slice(0, cut) : '', (c) => c.charCodeAt(0));
  let [n, i, bias] = [128, 0, 72];
  for (let at = cut > 0 ? cut + 1 : 0; at < code.length;) {
    const start = i;
    for (let [w, k] = [1, 36]; ; k += 36) {
      const c = code.charCodeAt(at++);
      const digit = c >= 97 ? c - 97 : c >= 48 && c < 58 ? c - 22 : NaN;
      if (Number.isNaN(digit)) return part;
      i += digit * w;
      const t = Math.min(26, Math.max(1, k - bias));
      if (digit < t) break;
      w *= 36 - t;
    }
    const size = out.length + 1;
    let delta = start === 0 ? Math.floor(i / 700) : (i - start) >> 1;
    delta += Math.floor(delta / size);
    let k = 0;
    for (; delta > 455; k += 36) delta = Math.floor(delta / 35);
    bias = k + Math.floor((36 * delta) / (delta + 38));
    n += Math.floor(i / size);
    i %= size;
    if (n > 0x10ffff) return part;
    out.splice(i++, 0, n);
  }
  return String.fromCodePoint(...out);
}

/** Letters of these alphabets can be made to look like ours. Bücher and 東京 cannot. */
const looksLikeAnother = (part: string) =>
  /[\p{Script=Cyrillic}\p{Script=Greek}\p{Script=Armenian}\p{Script=Cherokee}\p{Script=Coptic}\p{Script=Lisu}]/u.test(
    part,
  ) ||
  (/[a-z]/.test(part) && /[^\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]/u.test(part));

/** Names that somebody would like to be mistaken for. */
const KNOWN =
  'google gmail youtube facebook instagram whatsapp twitter linkedin tiktok telegram discord reddit wikipedia amazon ebay etsy walmart alibaba aliexpress shopify paypal stripe wise revolut venmo klarna square mastercard visa americanexpress chase wellsfargo bankofamerica citibank barclays hsbc santander coinbase binance kraken bitfinex opensea metamask ledger trezor circle stellar ethereum solana apple icloud microsoft office outlook dropbox adobe netflix spotify disney github gitlab bitbucket npmjs docker cloudflare vercel netlify heroku godaddy namecheap slack notion figma canva zoom salesforce oracle intuit quickbooks xero fedex dhl ups usps airbnb booking expedia uber'.split(
    ' ',
  );
const plain = (s: string) =>
  s
    .replace(/rn/g, 'm')
    .replace(/vv/g, 'w')
    .replace(/[1i|]/g, 'l')
    .replace(/0/g, 'o')
    .replace(/5/g, 's')
    .replace(/3/g, 'e')
    .replace(/4/g, 'a')
    .replace(/-/g, '');

/** One letter more, less, other or swapped. */
function near(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const [x, y] = [a.slice(i), b.slice(i)];
  return (
    x.slice(1) === y.slice(1) ||
    x === y.slice(1) ||
    x.slice(1) === y ||
    (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2))
  );
}

/** The well-known name that this address could be mistaken for, or nothing. */
export function mistakenFor(name: string): string {
  const parts = name.split('.');
  // The part that somebody bought: `paypa1` in paypa1.com, and in paypa1.co.uk.
  const own = parts.at(parts.length > 2 && parts.at(-2)!.length <= 3 ? -3 : -2)!;
  if (KNOWN.includes(own)) return '';
  return KNOWN.find((k) => k.length > 4 && (plain(own) === plain(k) || (near(own, k) && own[0] === k[0]))) ?? '';
}

/** A name for somebody who tries the practice office. All visitors share it, so everybody gets another one. */
export const someShop = () => `shop-${Math.random().toString(36).slice(2, 7)}.example`;
