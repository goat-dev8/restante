import { base, money } from './world';

/** What a sender tells the owner of a website. It asks for nothing and has to sound like it, because so does a trick. */
export function notice(l: { name: string; amount: number; note: string; number: string; firm?: number }) {
  const link = `${location.origin}${base}/letter/${l.name}/${l.number}`;
  const until = l.firm
    ? `\nI cannot take it back before ${new Date(l.firm).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}.\n`
    : '';
  return {
    link,
    subject: `${money(l.amount)} for ${l.name}${l.note ? `: ${l.note}` : ''}`,
    body: `Hello,

I have sent ${money(l.amount)} to ${l.name}${l.note ? ` for: ${l.note}` : ''}.

It is held by a public contract on Stellar until the person who runs ${l.name} collects it. To collect it you show that you run the website, the way you do when you ask for its certificate. Nobody will ask you for a password, a fee or a card.
${until}
See it here: ${link}
Or go there yourself and type ${l.name}. You will find the same money.
`,
  };
}

/** Addresses that a website should have by an old rule of the internet (RFC 2142). */
export const DESKS = ['webmaster', 'info', 'billing'];
