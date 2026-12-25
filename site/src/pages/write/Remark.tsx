import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { type readAddress, someShop } from '../../lib/names';
import { clock, live, money, practice } from '../../lib/world';
import { MOST, type Now, type Seen } from './envelope';

const DAY = 86_400_000;
type RemarkProps = {
  /** Somebody has pressed the button before there was an address. */
  hint: boolean;
  typed: string;
  read: ReturnType<typeof readAddress>;
  seen: Seen | null;
  claimed: boolean;
  like: string;
  sure: boolean;
  poor: number | null;
  much: boolean;
  now: Now;
  onSure: () => void;
  onRetry: () => void;
  onName: () => void;
};

/** One answer at a time to: can I pay this, and what will happen? */
export function Remark({
  hint,
  typed,
  read,
  seen,
  claimed,
  like,
  sure,
  poor,
  much,
  now,
  onSure,
  onRetry,
  onName,
}: RemarkProps) {
  const bad = (mark: string, text: ReactNode) => (
    <>
      {mark && <span className="rubber">{mark}</span>}
      <p className="no">{text}</p>
    </>
  );
  if (now.at === 'failed')
    return (
      <p className="no">
        {now.why} {now.unsure && <Link to="/sent">Look there</Link>}
      </p>
    );
  if (now.at === 'posting')
    return (
      <p>
        {now.wallet
          ? 'Opening a test wallet in this browser. That takes about 15 seconds, once.'
          : 'The network is writing it down. A few seconds.'}
      </p>
    );
  if (now.at === 'posted' && now.why)
    return (
      <p className="no">
        {now.why} {now.unsure ? '' : 'The letter is still in the account of the website.'}
      </p>
    );
  if (now.at === 'posted') {
    if (now.p.number === null)
      return <p>It is theirs. The owner of this website has shown their papers here before.</p>;
    return (
      <p>
        {now.p.firm
          ? `It is in the account of the website, and you promised to leave it there until ${day(now.p.firm)}.`
          : 'It is in the account of the website. You can take it back until the owner shows their papers.'}{' '}
        They do not know yet, so tell them.
      </p>
    );
  }
  if (now.at === 'returning') return <p>Bringing it back.</p>;
  if (now.at === 'returned') return <p>{money(now.p.amount)} is back in your wallet.</p>;
  if (!typed.trim() && hint) return <p className="no">Write the address of a website first, such as example.com.</p>;
  if (!typed.trim())
    return (
      <p>
        For the people behind something you use, or anybody whose address you know and whose account you do not. They
        need no wallet yet.{' '}
        {practice ? (
          <button type="button" className="quiet" onClick={onName}>
            Give me a name
          </button>
        ) : (
          <Link to="/many">Thank everybody in your package.json</Link>
        )}
        {!practice && !live && (
          <>
            {' '}
            or <a href={`/practice/?to=${someShop()}&note=Invoice%207`}>try both sides in a minute</a>
          </>
        )}
        .
      </p>
    );
  if (!read.name)
    return (
      <p className={read.why.startsWith('Keep') ? '' : 'no'}>
        {read.why}
        {read.why.startsWith('Keep') && ' For somebody on GitHub, write github.com/ and their name.'}
      </p>
    );
  const { name, shown, odd } = read as Extract<typeof read, { shown: string }>;
  if (odd)
    return bad(
      'Cannot deliver',
      `${shown} uses letters of another alphabet that look like ours. It may not be the one you know.`,
    );
  if (seen?.known && !seen.known.exists) return bad('Address unknown', `There is no website at ${shown}.`);
  if (seen?.known && !seen.known.takes && !claimed)
    return bad(
      'Cannot deliver',
      `${shown} takes certificates only from ${seen.known.only.join(', ') || 'nobody'}, so its owner could not collect this.`,
    );
  if (seen?.known?.doubt)
    return (
      <p className="no">
        GitHub did not say whether there is an account with the page {shown}. It answers 60 questions an hour.{' '}
        <button type="button" className="quiet" onClick={onRetry}>
          Ask again
        </button>
      </p>
    );
  if (seen?.known === null || seen?.site === null)
    return (
      <p className="no">
        {seen.known === null ? 'The public name service' : 'The Stellar network'} did not answer, so nobody knows yet
        whether {shown} can be paid.{' '}
        <button type="button" className="quiet" onClick={onRetry}>
          Ask again
        </button>
      </p>
    );
  if (!seen?.known || !seen.site) return <p>Looking it up.</p>;
  const torn = !!seen.site.record?.next;
  const young = seen.age && Date.now() - seen.age.since.getTime() < 120 * DAY;
  return (
    <>
      {torn && !sure ? (
        <p className="no">
          <b>Two people say that they run {shown}.</b> Somebody may have broken into it. It is settled on{' '}
          {clock(Number(seen.site.record!.at) * 1000)}, so better wait.{' '}
          <button type="button" className="quiet" onClick={onSure}>
            Send it all the same
          </button>
        </p>
      ) : like && !sure ? (
        <p className="no">
          <b>This is not {like}.</b> It is {shown}, which only looks like it.{' '}
          <button type="button" className="quiet" onClick={onSure}>
            I do mean {shown}
          </button>
        </p>
      ) : (
        <p>
          {claimed
            ? 'The owner has shown their papers here. Money is theirs at once, and cannot be taken back.'
            : 'Nobody has collected here yet. The money waits in the account of the website, and you can take it back.'}
        </p>
      )}
      {/github\.com/i.test(typed) && (
        <p className="fine">
          On GitHub that is the page {shown}. Only whoever has this account can put anything on it.
        </p>
      )}
      {seen.toml && !(like && !sure) && (
        <p className="fine">
          {shown} also names Stellar accounts of its own.{' '}
          <a href={seen.toml} target="_blank" rel="noreferrer">
            Look there
          </a>{' '}
          if you know which one takes payments.
        </p>
      )}
      {(seen.age || shown !== name || shown.length > 34) && !(like && !sure) && (
        <p className={young ? 'no' : 'fine'}>
          {shown !== name ? `Written ${name} in full. ` : shown.length > 34 && `${shown}. `}
          {seen.age &&
            (young
              ? `Careful: ${seen.age.name} was registered only ${ago(seen.age.since)} ago.`
              : `Registered since ${seen.age.since.getFullYear()}.`)}
        </p>
      )}
      {much && <p className="no">No more than {money(MOST)} fits on one envelope.</p>}
      {poor !== null && !much && (
        <p className="no">
          There is only {money(Math.floor(poor * 100) / 100)} in {live ? 'this' : 'the test'} wallet.
        </p>
      )}
    </>
  );
}

const day = (t: number) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
const ago = (d: Date) => {
  const n = Math.max(1, Math.round((Date.now() - d.getTime()) / DAY));
  return n === 1 ? 'one day' : `${n} days`;
};
