import { Link } from 'react-router-dom';

import type { Outcome, Stage } from '../../lib/claim';
import { clock, cut, money, practice, seeAccount, seeContract, seeTx, source, world } from '../../lib/world';

const STAGES: [Stage, string][] = [
  ['look', 'Let’s Encrypt looks at your website'],
  ['paper', 'It makes a certificate for you'],
  ['clerk', 'The contract reads it and gives you the account'],
];
export function Stages({ stage }: { stage: Stage }) {
  const at = STAGES.findIndex(([s]) => s === stage);
  return (
    <>
      <h1>Showing your papers</h1>
      <ol className="stages">
        {STAGES.map(([s, text], i) =>
          practice && s === 'look' ? null : (
            <li
              key={s}
              className={i < at ? 'is-done' : i === at ? 'is-now' : ''}
              aria-current={i === at ? 'step' : undefined}
            >
              <i aria-hidden />
              {practice && s === 'paper' ? 'This page makes a certificate for you' : text}
            </li>
          ),
        )}
      </ol>
      <p>
        {practice
          ? 'About ten seconds.'
          : 'About half a minute. If something stops it, nothing is lost: come back to this page.'}
      </p>
    </>
  );
}

/** Opens a public question at the code, with what can be checked already in it. The rest is theirs to write. */
const say = (name: string, tx?: string) =>
  `${source}/issues/new?${new URLSearchParams({
    title: `Collecting for ${name}`,
    body: `Website: ${name}\n${tx ? `Transaction: ${seeTx(tx)}\n` : ''}\nWhat was not clear, or did not work:\n\n`,
  })}`;

/** What came of it, and what to do next. */
export function Done({ o, name, then }: { o: Outcome; name: string; then: string | null }) {
  const see = (
    <a href={o.tx ? seeTx(o.tx) : seeContract(world.counter)} target="_blank" rel="noreferrer">
      See it on Stellar
    </a>
  );
  if (o.record.next)
    return (
      <>
        <h1>Your papers are good, but somebody was here before you</h1>
        <p>
          The present owner has until {clock(Number(o.record.at) * 1000)} to show papers again. If they do not, {name}{' '}
          and its account are yours. Until then nobody can use it. Come back here on that day.
        </p>
        {see}
      </>
    );
  return (
    <>
      <h1>{o.amount > 0 ? `${money(o.amount)} is yours` : 'You are known here now'}</h1>
      <p>
        {name} has an account of its own on Stellar, and{' '}
        <a href={seeAccount(o.record.keeper)} target="_blank" rel="noreferrer">
          {cut(o.record.keeper, 5, 5)}
        </a>{' '}
        keeps it. Whatever comes in from now on is yours at once. {see}
      </p>
      <p>
        {!practice && 'You can delete the file from your website. '}Show papers again within 90 days, or new money can
        be recalled by its sender.
      </p>
      <div className="row">
        {then === 'invoice' && (
          <Link className="label is-red" to={`/invoice?do=register&for=${name}`}>
            Back to the invoice
          </Link>
        )}
        <Link className={`label ${then ? '' : 'is-red'}`} to={`/collect?for=${name}`} reloadDocument>
          Open the account
        </Link>
      </div>
      {!practice && source && (
        <p className="fine">
          Was something not clear, or slower than it should be?{' '}
          <a href={say(name, o.tx)} target="_blank" rel="noreferrer">
            Say so on GitHub
          </a>
          . It is public.
        </p>
      )}
    </>
  );
}
