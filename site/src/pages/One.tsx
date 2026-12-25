import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';

import { ageOf, type Age } from '../lib/age';
import { valid } from '../lib/names';
import type { Letter, Site } from '../lib/post';
import { clock, cut, money, seeAccount, seeContract, live } from '../lib/world';
import { inWords } from '../lib/words';
import { Small } from '../paper/Small';
import './one.css';

type Seen = { letter: Letter | null | 'asleep'; site: Site } | null;

/** One letter with a page of its own. The sender passes it on, and the owner of the website reads it. */
export default function One() {
  const { name = '', number = '' } = useParams();
  const [seen, setSeen] = useState<Seen>(null);
  const [age, setAge] = useState<Age | null>(null);
  const [why, setWhy] = useState('');
  const good = valid(name) && /^\d{1,20}$/.test(number);
  useEffect(() => {
    document.title = `A letter for ${name} | Restante`;
    if (!good) return;
    void (async () => {
      const p = await import('../lib/post');
      const [letter, site] = await Promise.all([p.letterTo(name, number), p.lookAt(name)]);
      setSeen({ letter, site });
    })().catch(async (e: unknown) => setWhy(inWords(e)));
    void ageOf(name).then(setAge, () => {});
  }, [name, number, good]);
  if (!good)
    return (
      <main className="lost">
        <span className="rubber">Address unknown</span>
        <h1>There is no such letter.</h1>
      </main>
    );
  const asleep = seen?.letter === 'asleep';
  const l = seen && seen.letter !== 'asleep' ? seen.letter : null;
  return (
    <main className="one">
      <div className="one__letter">
        <Small
          name={name}
          amount={l?.dollars ? l.amount : 0}
          note={l?.note ?? ''}
          mark={seen && !l ? 'Not here' : l?.back ? 'Returned' : l?.theirs ? 'Collected' : ''}
        />
      </div>
      <div className="one__text">
        {!seen && !why && <h1>Looking for it</h1>}
        {why && <p className="no">{why}</p>}
        {seen && !l && (
          <>
            <h1>{asleep ? 'Nothing is here now' : 'There is no such letter'}</h1>
            <p>
              {asleep
                ? 'Either nobody has written to this website yet, or its account has not been touched for months. Then the network has put it away, and what is in it is safe.'
                : 'Nothing with this number was ever posted here. Look at the link again.'}
            </p>
          </>
        )}
        {l && (
          <>
            <h1>
              {l.back
                ? 'The sender has taken this back'
                : l.dollars
                  ? `${money(l.amount)} for whoever runs ${name}`
                  : `A letter for whoever runs ${name}`}
            </h1>
            {!l.dollars && (
              <p className="no">
                There are no dollars in it, but some other token. Anybody can make one and give it any name, so it may
                be worth nothing.
              </p>
            )}
            {!live && !l.back && l.dollars && (
              <p>These are test dollars. They are worth nothing, and the way to collect them is the real one.</p>
            )}
            <dl className="facts">
              {l.note && (
                <div>
                  <dt>For</dt>
                  <dd>{l.note}</dd>
                </div>
              )}
              <div>
                <dt>From</dt>
                <dd>
                  <a href={seeAccount(l.from)} target="_blank" rel="noreferrer">
                    {cut(l.from, 6, 6)}
                  </a>
                </dd>
              </div>
              <div>
                <dt>Posted</dt>
                <dd>{clock(l.at)}</dd>
              </div>
              {!l.back && (
                <div>
                  <dt>{l.theirs ? 'Now' : 'Stays until'}</dt>
                  <dd>
                    {l.theirs
                      ? 'the owner of the website has collected it'
                      : l.firm > Date.now()
                        ? `at least ${clock(l.firm)}. The sender cannot recall it before`
                        : 'you collect it, or the sender recalls it'}
                  </dd>
                </div>
              )}
              {age && (
                <div>
                  <dt>{age.name}</dt>
                  <dd>
                    registered{' '}
                    {age.since.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}
                  </dd>
                </div>
              )}
            </dl>
            {!l.back && (
              <Link className="label is-red" to={`/collect?for=${name}`}>
                I run this website
              </Link>
            )}
            <details>
              <summary>Is this a trick?</summary>
              <p>
                It is fair to ask. The money is in the Stellar account of {name}, and you can see it there without us.
              </p>
              <ul>
                <li>You will not be asked for a password, a card or a fee.</li>
                <li>
                  You prove that you run the site by putting one small file on it, or one line in its name records. You
                  can delete it after.
                </li>
                <li>
                  You do not have to follow a link. Open <b>{location.host}</b> yourself, choose Collect, and type{' '}
                  {name}.
                </li>
                <li>
                  Or look at{' '}
                  <a href={seeContract(seen!.site.box)} target="_blank" rel="noreferrer">
                    the account of {name}
                  </a>{' '}
                  on a site that is not ours.
                </li>
              </ul>
            </details>
          </>
        )}
      </div>
    </main>
  );
}
