import { base, live, money } from './world';

/** The account on GitHub that has this page, if it is one of theirs. */
export const onGithub = (name: string) => /^([a-z0-9-]+)\.github\.io$/.exec(name)?.[1] ?? '';

/** What the owner is not asked for. On the main network the network itself takes a little, so nobody is told that it is free. */
export const asks = live
  ? 'Nobody will ask you for a password or a card. The network takes about a tenth of an XLM from your own wallet.'
  : 'Nobody will ask you for a password, a fee or a card.';

/** What a sender tells the owner of a website. It asks for nothing and has to sound like it, because so does a trick. */
export function notice(l: { name: string; amount: number; note: string; number: string; firm?: number }) {
  const link = `${location.origin}${base}/letter/${l.name}/${l.number}`;
  const until = l.firm
    ? `\nI cannot take it back before ${new Date(l.firm).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}.\n`
    : '';
  // Nobody may think that test money is real, least of all somebody who never asked for it.
  const dollars = live ? money(l.amount) : `${money(l.amount)} in test dollars`;
  const trial = live ? '' : '\nThis is a trial on the test network of Stellar. The dollars in it are worth nothing.\n';
  const page = onGithub(l.name)
    ? `\nOn GitHub that is one file that you commit. The page fills it in, and it takes about two minutes. If you have no page at ${l.name} yet, it helps you to make a repository with exactly that name. Only you can.\n`
    : '';
  return {
    link,
    subject: `${dollars} for ${l.name}${l.note ? `: ${l.note}` : ''}`,
    body: `Hello,

I have sent ${dollars} to ${l.name}${l.note ? ` for: ${l.note}` : ''}.

It waits in an account on Stellar that belongs to ${l.name}, until the person who runs it opens that account. You open it by showing that you run the website, the way you do when you ask for its certificate. ${asks}
${page}${until}${trial}
See it here: ${link}
Or go there yourself and type ${l.name}. You will find the same money.
`,
  };
}

/** What goes into the README or a discussion of a project after a round, for everybody at once. */
export const roundNotice = (link: string, dollars: number, people: number) =>
  `We have sent ${live ? money(dollars) : `${money(dollars)} in test dollars`} to ${people} of the people behind the packages that this project uses. Each of them has a letter of their own, and only the one who runs the page can open it:

${link}

Is one of them yours? On GitHub it takes one file that you commit, and about two minutes. ${asks}${live ? '' : ' This is a trial on the test network of Stellar, so the dollars are worth nothing.'}
`;

/** Addresses that a website should have by an old rule of the internet (RFC 2142). */
export const DESKS = ['webmaster', 'info', 'billing'];
