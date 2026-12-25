import type { Proof } from './acme';

type Answer = { status: number; body: unknown } | null;
/** GitHub answers sixty questions an hour to one address, so nothing is asked twice while this page is open. */
const asked = new Map<string, Promise<Answer>>();
/** Accounts that are certainly there. */
const sure = new Set<string>();
function ask(path: string): Promise<Answer> {
  const before = asked.get(path);
  if (before) return before;
  const now = fetch(`https://api.github.com/${path}`, { signal: AbortSignal.timeout(8000) })
    .then(async (r) => (r.ok || r.status === 404 ? { status: r.status, body: r.ok ? await r.json() : null } : null))
    .catch(() => null);
  asked.set(path, now);
  // No answer is worth another try.
  void now.then((a) => a ?? asked.delete(path));
  return now;
}

/** The picture of an account costs none of the sixty questions. That it comes proves that there is such an account. */
const picture = (account: string) =>
  new Promise<boolean>((done) => {
    if (typeof Image === 'undefined') return done(false);
    const i = new Image();
    i.onload = () => done(true);
    i.onerror = () => done(false);
    setTimeout(() => done(false), 7000);
    i.src = `https://github.com/${account}.png?size=40`;
  });

/** Whether there is such an account. Null when GitHub does not say, and that is not a yes. */
export async function accountExists(account: string): Promise<boolean | null> {
  if (sure.has(account)) return true;
  if (await picture(account)) return (sure.add(account), true);
  const r = await ask(`users/${account}`);
  return r && r.status === 200;
}

/**
 * Whose a repository is today. Code moves and accounts change their names, but a package goes on saying the old one, and
 * a name that was given up can be taken by a stranger. An empty answer means that it is gone, and null that GitHub does
 * not say.
 */
export async function ownerNow(repo: string): Promise<string | null> {
  const r = await ask(`repos/${repo}`);
  const owner = r && ((r.body as { owner: { login: string } } | null)?.owner.login.toLowerCase() ?? '');
  if (owner) sure.add(owner);
  return owner;
}

/** What there is at `someone.github.io`, as far as anybody can see from outside. */
export type Home = {
  /** The page itself. Without one the person has to make it first, which is one button on GitHub. */
  page: boolean;
  /** GitHub publishes the files as they are, and not through Jekyll. */
  raw: boolean;
  /** Something else builds the page, so only what lies in its folder for fixed files is published. */
  built: boolean;
};

const there = (url: string) =>
  fetch(url, { method: 'HEAD', cache: 'no-store', signal: AbortSignal.timeout(7000) }).then(
    (r) => r.ok,
    () => false,
  );

export async function homeOn(name: string): Promise<Home> {
  const file = (f: string) => there(`https://raw.githubusercontent.com/${name.split('.')[0]}/${name}/HEAD/${f}`);
  const [site, raw, built, ...some] = await Promise.all([
    there(`https://${name}/`),
    file('.nojekyll'),
    file('package.json'),
    ...['index.html', 'index.md', 'README.md', '_config.yml'].map(file),
  ]);
  return { page: site || raw || built || some.some(Boolean), raw, built };
}

/**
 * The file that proves an account on GitHub. A folder that begins with a dot is left out when GitHub builds a page. But
 * an ordinary file may say at its top where it wants to be, and that works on every page without changing anything.
 */
export function proofFile(proof: Proof, home: Home): { name: string; text: string } {
  const place = proof.path.slice(1);
  if (home.raw) return { name: place, text: proof.text };
  if (home.built) return { name: `public/${place}`, text: proof.text };
  return {
    name: `restante-${proof.token.slice(0, 8)}.html`,
    text: `---\nlayout: null\npermalink: ${proof.path}\n---\n${proof.text}`,
  };
}

const at = (name: string) => `https://github.com/${name.split('.')[0]}/${name}`;
export const links = {
  /** Opens GitHub with the name of the page filled in. */
  make: (name: string) =>
    `https://github.com/new?${new URLSearchParams({ name, visibility: 'public', description: 'My page' })}`,
  /** Opens the editor of GitHub with the file filled in. An empty repository has no HEAD yet. */
  add: (name: string, file: { name: string; text: string }, home: Home) =>
    `${at(name)}/new/${home.page ? 'HEAD' : 'main'}?filename=${encodeURIComponent(file.name)}&value=${encodeURIComponent(file.text)}`,
  settings: (name: string) => `${at(name)}/settings/pages`,
};
