import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

import type { Outcome, Stage } from '../lib/claim';
import { accountIn, asAddress, someShop } from '../lib/names';
import { onGithub } from '../lib/notice';
import type { Papers } from '../lib/papers';
import type { Claiming } from '../lib/pocket';
import { clock, cut, live, money, practice, seeAccount, span, world } from '../lib/world';
import { No, inWords } from '../lib/words';
import { Typed } from '../paper/Typed';
import { usePurse } from '../purse';
import './collect.css';
import { Hole, type Pile } from './collect/Hole';
import { Proof } from './collect/Proof';
import { Done, Stages } from './collect/Stages';
import { PapersCard } from './Papers';
import { ServerWay } from './ServerWay';
import { SiteAccount } from './SiteAccount';
import { Wallets } from './Wallets';

type Now =
  | { at: 'slip'; why?: string; busy?: boolean }
  | { at: 'proof'; c: Claiming; why?: string }
  | { at: 'counter'; name: string; stage: Stage; papers?: Papers }
  | { at: 'done'; name: string; o: Outcome };
const words = async (e: unknown) => {
  const { Turned } = await import('../lib/acme');
  if (e instanceof Turned) {
    if (e.kind === 'rateLimited')
      return 'Let’s Encrypt has made enough certificates for this address for now. It allows five a week.';
    if (e.kind === 'proof') return `Let’s Encrypt could not see the proof. It said: ${e.message}`;
    return `Let’s Encrypt said no: ${e.message}`;
  }
  return inWords(e);
};

/** The other side of the counter: the one who runs the website shows its papers and gets its account. */
export default function Collect() {
  const [params] = useSearchParams();
  const [typed, setTyped] = useState(params.get('for') ?? '');
  const [pile, setPile] = useState<Pile | null>(null);
  const [now, setNow] = useState<Now>({ at: 'slip' });
  const [other, setOther] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [way, setWay] = useState<'browser' | 'server'>('browser');
  const [wallets, setWallets] = useState(false);
  const purse = usePurse();
  const name = asAddress(now.at === 'slip' ? typed : now.at === 'proof' ? now.c.name : now.name);
  // Pages on GitHub have no server of their own.
  const github = onGithub(name);

  const count = useCallback(async (n: string) => {
    const p = await import('../lib/post');
    const site = await p.lookAt(n);
    const [letters, dollars] = await Promise.all([p.lettersTo(n), p.inBox(site.box)]);
    setPile({ name: n, site, letters, dollars });
  }, []);
  useEffect(() => {
    document.title = 'Collect | Restante';
    // Somebody who left to put the proof on the website comes back to where they were.
    if (!params.get('for'))
      void import('../lib/pocket')
        .then((m) => m.pocket.last())
        .then(
          (c) => c && setNow({ at: 'proof', c }),
          () => {},
        );
  }, [params]);
  useEffect(() => {
    setPile(null);
    if (!name) return;
    const wait = setTimeout(
      () => void count(name).catch(async (e: unknown) => setNow({ at: 'slip', why: await words(e) })),
      320,
    );
    return () => clearTimeout(wait);
  }, [name, count]);

  /** The account that will keep the website. */
  const keeperToBe = async () => {
    const { StrKey } = await import('@stellar/stellar-sdk');
    const text = other.trim();
    if (!text) return (await purse.open()).id;
    if (!StrKey.isValidEd25519PublicKey(text) && !StrKey.isValidContract(text))
      throw new No('That is not a Stellar account. It starts with G or C and has 56 letters.');
    return text;
  };
  const start = async () => {
    if (live && !purse.id) return setWallets(true);
    setNow({ at: 'slip', busy: true });
    try {
      const to = await keeperToBe();
      const known = await import('../lib/dns').then((m) => m.lookUp(name)).catch(() => null);
      if (known && !known.exists) return setNow({ at: 'slip', why: `There is no website at ${name}.` });
      if (known && !known.takes)
        return setNow({
          at: 'slip',
          why: `${name} takes certificates only from ${known.only.join(', ')}. Its name records have to allow letsencrypt.org first.`,
        });
      const { begin } = await import('../lib/claim');
      setNow({ at: 'proof', c: await begin(name, to) });
    } catch (e) {
      console.error('begin', e);
      setNow({ at: 'slip', why: await words(e) });
    }
  };
  /** In the practice office this page makes the papers, so there is nothing to put on a website. */
  const pretend = async () => {
    setNow({ at: 'counter', name, stage: 'paper' });
    try {
      const o = await (
        await import('../lib/claim')
      ).pretend(name, await keeperToBe(), await purse.open(), (stage, papers) =>
        setNow({ at: 'counter', name, stage, papers }),
      );
      purse.look();
      setNow({ at: 'done', name, o });
    } catch (e) {
      console.error('practice', e);
      setTyped(name);
      setNow({ at: 'slip', why: await words(e) });
    }
  };
  const show = async (c: Claiming, by: 'http-01' | 'dns-01') => {
    try {
      const { finish, fileIsThere } = await import('../lib/claim');
      if (!c.pem && by === 'http-01' && (await fileIsThere(c)) === false)
        return setNow({
          at: 'proof',
          c,
          why: 'The file is not there yet. GitHub needs about a minute after you save it.',
        });
      setNow({ at: 'counter', name: c.name, stage: 'look' });
      const o = await finish(c, by, await purse.open(), (stage, papers) =>
        setNow({ at: 'counter', name: c.name, stage, papers }),
      );
      purse.look();
      setNow({ at: 'done', name: c.name, o });
    } catch (e) {
      console.error('finish', e);
      const why = await words(e);
      // With the certificate in hand the next try goes on from there. Without it the order is used up.
      const left = await import('../lib/pocket')
        .then((m) => (c.pem ? m.pocket.get(c.name) : m.pocket.drop(c.name).then(() => null)))
        .catch(() => null);
      setTyped(c.name);
      setNow(left ? { at: 'proof', c: left, why } : { at: 'slip', why });
    }
  };
  const takeOut = async (amount: number) => {
    setNow({ at: 'slip', busy: true });
    try {
      const who = await purse.open();
      await (await import('../lib/post')).sendFrom(who, name, who.id, amount);
      purse.look();
      await count(name);
      setNow({ at: 'slip' });
    } catch (e) {
      setNow({ at: 'slip', why: await words(e) });
    }
  };
  const change = async (what: 'settle' | 'object') => {
    setNow({ at: 'slip', busy: true });
    try {
      await (await import('../lib/post'))[what](await purse.open(), name);
      await count(name);
      setNow({ at: 'slip' });
    } catch (e) {
      setNow({ at: 'slip', why: await words(e) });
    }
  };

  const mine = pile?.name === name ? pile : null;
  const r = mine?.site.record;
  const keeper = mine?.site.keeper;
  const own = !!keeper && keeper === purse.id;
  // While somebody contests a website nobody is certain to run it, and the last keeper is the one who may object.
  const accused = !!r?.next && r.keeper === purse.id;
  // The last keeper of a website whose papers have run out. What came in letters since then is not theirs.
  const lapsed =
    !!r &&
    !keeper &&
    !r.next &&
    r.proved !== 0n &&
    r.keeper === purse.id &&
    Date.now() < (Number(r.proved) + 180 * 86_400) * 1000;
  const rest = mine
    ? Math.floor(
        (mine.dollars - mine.letters.filter((l) => !l.theirs).reduce((n, l) => n + l.amount, 0)) * 100 + 1e-6,
      ) / 100
    : 0;
  const due = r?.next && Number(r.at) * 1000 <= Date.now();

  return (
    <main className="counter">
      <section className="slip" aria-live="polite">
        {now.at === 'slip' && (
          <>
            <h1>Is something held for you?</h1>
            <div className="line">
              <p>The website I run</p>
              <Typed
                label="Your web address"
                value={typed}
                onValue={setTyped}
                sizes={[58, 20]}
                ghost="your-site.com"
                inputMode="url"
                autoFocus={!typed}
              />
            </div>
            {!typed.trim() && (
              <p>
                {practice
                  ? 'Any name will do, such as your-shop.example. Nothing has to exist.'
                  : 'Every site has an account here, whether anybody has written to it or not. A page on GitHub works too: your-name.github.io.'}
              </p>
            )}
            {!practice && !live && !typed.trim() && (
              <p>
                No website at hand?{' '}
                <a href={`/practice/collect?for=${someShop()}`}>Be the owner of one in the practice office</a>.
              </p>
            )}
            {typed.trim() && !name && (
              <p>
                Keep going. It looks like example.com.
                {accountIn(`/${typed.trim().replace(/^@/, '')}`) && (
                  <>
                    {' '}
                    Or is that your name on GitHub?{' '}
                    <button
                      type="button"
                      className="quiet"
                      onClick={() => setTyped(`${accountIn(`/${typed.trim().replace(/^@/, '')}`)}.github.io`)}
                    >
                      Look for {accountIn(`/${typed.trim().replace(/^@/, '')}`)}.github.io
                    </button>
                  </>
                )}
              </p>
            )}
            {name && !mine && !now.why && <p>Looking through the pigeonholes.</p>}
            {mine && (
              <>
                {!own && (
                  <p className="slip__sum">
                    {mine.dollars > 0 ? (
                      <>
                        <b className="num">{money(mine.dollars)}</b>{' '}
                        {keeper ? 'is in its account.' : 'is waiting for whoever runs it.'}
                      </>
                    ) : keeper ? (
                      'Its account is empty now. New money belongs to the owner at once.'
                    ) : (
                      'Nothing is held yet. Show your papers now, and money will be yours the moment it comes.'
                    )}
                  </p>
                )}
                {r && (
                  <p>
                    {keeper ? 'Kept by ' : r.proved ? 'Last kept by ' : 'Given back by '}
                    <a href={seeAccount(r.keeper)} target="_blank" rel="noreferrer">
                      {own || accused || lapsed ? 'you' : cut(r.keeper, 5, 5)}
                    </a>
                    {keeper && `, until ${clock((Number(r.proved) + 90 * 86_400) * 1000)}`}.
                    {r.next &&
                      ` Somebody else has shown papers too, and takes over on ${clock(Number(r.at) * 1000)} unless the owner shows theirs again.`}
                  </p>
                )}
                {due && (
                  <button
                    type="button"
                    className="label is-red"
                    onClick={() => void change('settle')}
                    disabled={now.busy}
                  >
                    {now.busy ? 'One moment' : 'The time is over. Hand it to the new owner'}
                  </button>
                )}
                {lapsed && (
                  <div className="alarm">
                    <h2>Your papers have run out</h2>
                    <p>
                      Show fresh ones below, and everything is as before. Until then new letters can be taken back by
                      their senders
                      {rest > 0
                        ? `, and ${money(rest)} is still yours to take out until ${clock((Number(r!.proved) + 180 * 86_400) * 1000)}.`
                        : '.'}
                    </p>
                    {rest > 0 && (
                      <button type="button" className="label" onClick={() => void takeOut(rest)} disabled={now.busy}>
                        {now.busy ? 'One moment' : `Move ${money(rest)} to my wallet`}
                      </button>
                    )}
                  </div>
                )}
                {accused && !due && (
                  <div className="alarm" role="alert">
                    <h2>Was that not you?</h2>
                    <p>
                      Then somebody else controls {name}, or has for a moment. Win time with your wallet now, repair the
                      website, and show fresh papers below. That ends their claim.
                    </p>
                    {Number(r.at) - Number(r.asked) > world.wait ? (
                      <p>You have objected, so there is time until {clock(Number(r.at) * 1000)}.</p>
                    ) : (
                      <button
                        type="button"
                        className="label is-red"
                        onClick={() => void change('object')}
                        disabled={now.busy}
                      >
                        {now.busy ? 'One moment' : `Object, and wait ${span(world.wait * 4)}`}
                      </button>
                    )}
                  </div>
                )}
                {own && (
                  <SiteAccount
                    name={name}
                    until={(Number(r!.proved) + 90 * 86_400) * 1000}
                    box={mine.site.box}
                    dollars={mine.dollars}
                    letters={mine.letters}
                    onChange={() => void count(name)}
                  />
                )}
                <details open={(!keeper && !accused) || other !== '' || !!now.why}>
                  <summary>
                    {own || accused
                      ? 'Show my papers again'
                      : r
                        ? 'I run this site, and I want to show my papers'
                        : 'Show my papers'}
                  </summary>
                  {!practice && !github && (
                    <div className="two" role="group" aria-label="Where the certificate comes from">
                      <button type="button" aria-pressed={way === 'browser'} onClick={() => setWay('browser')}>
                        Make one here
                      </button>
                      <button type="button" aria-pressed={way === 'server'} onClick={() => setWay('server')}>
                        Use the one on my server
                      </button>
                    </div>
                  )}
                  <label className="field">
                    <span>Who keeps the account of {name}</span>
                    <input
                      value={other}
                      onChange={(e) => setOther(e.target.value)}
                      placeholder={
                        purse.id
                          ? `${cut(purse.id, 6, 6)}, the wallet you use now`
                          : live
                            ? 'G… or C…'
                            : 'a test wallet in this browser, or write G… or C…'
                      }
                      autoComplete="off"
                      spellCheck={false}
                    />
                  </label>
                  <button type="button" className="quiet" onClick={() => setWallets(true)}>
                    Use another wallet
                  </button>
                  {practice ? (
                    <>
                      <p>
                        Here this page plays Let&rsquo;s Encrypt and makes papers for any name. The contracts check them
                        the way they check real ones.
                      </p>
                      <button type="button" className="label is-red" onClick={() => void pretend()}>
                        Show practice papers
                      </button>
                    </>
                  ) : way === 'browser' || github ? (
                    <>
                      <label className="tick">
                        <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
                        <span>
                          I accept the{' '}
                          <a href="https://letsencrypt.org/repository/" target="_blank" rel="noreferrer">
                            agreement of Let&rsquo;s Encrypt
                          </a>
                          , who will give me a free certificate for {name}.
                        </span>
                      </label>
                      <p className="fine">
                        The key of that certificate is made in this browser, cannot be copied out of it, and is
                        forgotten when you are done.
                        {!github && ' If your company does not allow that, use the one on your server.'}
                      </p>
                      <button
                        type="button"
                        className="label is-red"
                        onClick={() => void start()}
                        disabled={!agreed || now.busy}
                      >
                        {now.busy ? 'One moment' : 'Get my papers'}
                      </button>
                    </>
                  ) : (
                    <ServerWay
                      name={name}
                      keeper={keeperToBe}
                      onDone={(o) => (purse.look(), setNow({ at: 'done', name, o }))}
                    />
                  )}
                </details>
              </>
            )}
            {now.why && (
              <p className="no" role="alert">
                {now.why}
              </p>
            )}
          </>
        )}
        {now.at === 'proof' && (
          <Proof
            key={now.c.order.url}
            c={now.c}
            why={now.why}
            onShow={show}
            onStop={() => (
              setTyped(now.c.name),
              void import('../lib/pocket').then((m) => m.pocket.drop(now.c.name)),
              setNow({ at: 'slip' })
            )}
          />
        )}
        {now.at === 'counter' && <Stages stage={now.stage} />}
        {now.at === 'done' && <Done o={now.o} name={now.name} then={params.get('then')} />}
      </section>
      <aside className="side">
        {now.at === 'counter' && now.papers ? (
          <PapersCard papers={now.papers} />
        ) : now.at === 'done' ? (
          <PapersCard papers={now.o.papers} mark={now.o.record.next ? `Wait ${span(world.wait)}` : 'Accepted'} />
        ) : (
          <Hole name={name} pile={mine} />
        )}
      </aside>
      {wallets && <Wallets onClose={() => setWallets(false)} />}
    </main>
  );
}
