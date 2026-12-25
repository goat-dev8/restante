import { accountExists } from './github';
import { practice } from './world';

/**
 * What the public name service says about a web address, asked straight from the browser. `doubt`: it is a page on GitHub,
 * and GitHub did not say whether there is such an account.
 */
export type Known = { exists: boolean; takes: boolean; only: string[]; doubt?: true };

type Reply = { Status: number; Answer?: { type: number; data: string }[] };
const SERVICES = ['https://cloudflare-dns.com/dns-query', 'https://dns.google/resolve'];

// Both are asked, and the first good answer counts, so one slow service holds nobody up.
const ask = (name: string, type: string) => once(name, type).catch(() => once(name, type));
const once = (name: string, type: string) =>
  Promise.any(
    SERVICES.map(async (s): Promise<Reply> => {
      const r = await fetch(`${s}?name=${encodeURIComponent(name)}&type=${type}`, {
        headers: { accept: 'application/dns-json' },
        signal: AbortSignal.timeout(7000),
      });
      if (!r.ok) throw new Error(`${r.status}`);
      return r.json();
    }),
  );

/**
 * Is there such a website, and may Let's Encrypt make a certificate for it? A site can name the authorities it takes
 * papers from. If Let's Encrypt is not one of them, the owner could never claim the money, so the sender hears it first.
 * In the practice office every name is a website.
 */
export async function lookUp(name: string): Promise<Known> {
  if (practice) return { exists: true, takes: true, only: [] };
  const none: Known = { exists: false, takes: false, only: [] };
  if ((await ask(name, 'A')).Status === 3) return none;
  // Every name under github.io has an address, whether somebody has that account or not.
  const account = /^([a-z0-9-]+)\.github\.io$/.exec(name)?.[1];
  if (account) {
    const is = await accountExists(account);
    // GitHub lets every authority in, so there is nothing more to ask.
    return is === false ? none : { exists: true, takes: true, only: [], ...(is ? {} : { doubt: true as const }) };
  }
  const parts = name.split('.');
  // The nearest rule counts, from the address itself upwards.
  for (let i = 0; i < parts.length - 1; i++) {
    const rules = ((await ask(parts.slice(i).join('.'), 'CAA')).Answer ?? [])
      .filter((a) => a.type === 257)
      .flatMap((a) => issuer(a.data) ?? []);
    if (rules.length)
      return { exists: true, takes: rules.includes('letsencrypt.org'), only: [...new Set(rules.filter(Boolean))] };
  }
  return { exists: true, takes: true, only: [] };
}

/** `0 issue "letsencrypt.org"`, or the same as raw bytes: `\# 22 00 05 69 73 73 75 65 …`. */
export function issuer(data: string): string | null {
  const plain = /^\d+\s+issue\s+"?([^";]*)/i.exec(data);
  if (plain) return plain[1]!.trim();
  const raw = /^\\#\s+\d+\s+([0-9a-f\s]+)$/i.exec(data);
  if (!raw) return null;
  const b = (raw[1]!.replace(/\s/g, '').match(/../g) ?? []).map((h) => parseInt(h, 16));
  return b[1] === 5 && String.fromCharCode(...b.slice(2, 7)) === 'issue'
    ? String.fromCharCode(...b.slice(7))
        .split(';')[0]!
        .trim()
    : null;
}
