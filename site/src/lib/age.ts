import { practice } from './world';

/** How old a web address is, from the register that sold it. A shop that is ten days old is worth a second look. */
export type Age = { since: Date; name: string };

const LIST = 'https://data.iana.org/rdap/dns.json';
/** Anybody can have a page under these, so the age of the main address says nothing about the page. */
const SHARED = ['github.io', 'gitlab.io', 'pages.dev', 'workers.dev', 'vercel.app', 'netlify.app', 'onrender.com', 'web.app', 'firebaseapp.com', 'herokuapp.com', 'blogspot.com', 'wordpress.com', 'neocities.org', 'surge.sh', 'fly.dev'];
export const sharedHost = (name: string) => SHARED.find((s) => name.endsWith(`.${s}`)) ?? null;

type Events = { events?: { eventAction: string; eventDate: string }[] };
let list: Promise<Map<string, string>> | undefined;
const servers = () =>
  (list ??= fetch(LIST, { signal: AbortSignal.timeout(9000) })
    .then((r) => r.json() as Promise<{ services: [string[], string[]][] }>)
    .then((d) => new Map(d.services.flatMap(([ends, at]) => ends.map((e) => [e, at.find((u) => u.startsWith('https')) ?? at[0]!] as const))))
    .catch((e) => ((list = undefined), Promise.reject(e))));

/** Null when the register does not say. Many countries keep it to themselves. */
export async function ageOf(name: string): Promise<Age | null> {
  if (practice || sharedHost(name)) return null;
  const parts = name.split('.');
  const server = (await servers()).get(parts.at(-1)!);
  if (!server) return null;
  // The address that was bought is the shortest one the register knows: example.com, or example.co.uk.
  for (let n = 2; n <= Math.min(3, parts.length); n++) {
    const bought = parts.slice(-n).join('.');
    const r = await fetch(`${server.replace(/\/$/, '')}/domain/${bought}`, { headers: { accept: 'application/rdap+json' }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) continue;
    const day = ((await r.json()) as Events).events?.find((e) => e.eventAction === 'registration')?.eventDate;
    if (day) return { since: new Date(day), name: bought };
  }
  return null;
}
