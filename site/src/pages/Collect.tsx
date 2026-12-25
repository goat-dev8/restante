import { motion } from 'framer-motion';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

import type { Outcome, Stage } from '../lib/claim';
import { asAddress } from '../lib/names';
import type { Papers } from '../lib/papers';
import type { Claiming } from '../lib/pocket';
import type { Letter, Site } from '../lib/post';
import { clock, cut, live, money, practice, seeAccount, seeContract, seeTx, span, world } from '../lib/world';
import { Small } from '../paper/Small';
import { Typed } from '../paper/Typed';
import { usePurse } from '../purse';
import './collect.css';
import { PapersCard } from './Papers';
import { ServerWay } from './ServerWay';
import { SiteAccount } from './SiteAccount';
import { Wallets } from './Wallets';

type Now =
  | { at: 'slip'; why?: string; busy?: boolean }
  | { at: 'proof'; c: Claiming; why?: string }
  | { at: 'counter'; name: string; stage: Stage; papers?: Papers }
  | { at: 'done'; name: string; o: Outcome };
type Pile = { name: string; site: Site; letters: Letter[]; dollars: number };

const words = async (e: unknown) => {
  const { Turned } = await import('../lib/acme');
  if (e instanceof Turned) {
    if (e.kind === 'rateLimited') return 'Let’s Encrypt has made enough certificates for this address for now. It allows five a week.';
    if (e.kind === 'proof') return `Let’s Encrypt could not see the proof. It said: ${e.message}`;
    return `Let’s Encrypt said no: ${e.message}`;
  }
  return (await import('../lib/stellar')).inWords(e);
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

  const count = useCallback(async (n: string) => {
    const p = await import('../lib/post');
    const site = await p.lookAt(n);
    const [letters, dollars] = await Promise.all([p.lettersTo(n), p.inBox(site.box)]);
    setPile({ name: n, site, letters, dollars });
  }, []);
  useEffect(() => {
    document.title = 'Collect | Restante';
    // Somebody who left to put the proof on the website comes back to where they were.
    if (!params.get('for')) void import('../lib/pocket').then((m) => m.pocket.last()).then((c) => c && setNow({ at: 'proof', c }), () => {});
  }, [params]);
  useEffect(() => {
    setPile(null);
    if (!name) return;
    const wait = setTimeout(() => void count(name).catch(async (e: unknown) => setNow({ at: 'slip', why: await words(e) })), 320);
    return () => clearTimeout(wait);
  }, [name, count]);

  /** The account that will keep the website. */
  const keeperToBe = async () => {
    const { StrKey } = await import('@stellar/stellar-sdk');
    const { No } = await import('../lib/stellar');
    const text = other.trim();
    if (!text) return (await purse.open()).id;
    if (!StrKey.isValidEd25519PublicKey(text) && !StrKey.isValidContract(text)) throw new No('That is not a Stellar account. It starts with G or C and has 56 letters.');
    return text;
  };
  const start = async () => {
    if (live && !purse.id) return setWallets(true);
    setNow({ at: 'slip', busy: true });
    try {
      const to = await keeperToBe();
      const known = await import('../lib/dns').then((m) => m.lookUp(name)).catch(() => null);
      if (known && !known.exists) return setNow({ at: 'slip', why: `There is no website at ${name}.` });
      if (known && !known.takes) return setNow({ at: 'slip', why: `${name} takes certificates only from ${known.only.join(', ')}. Its name records have to allow letsencrypt.org first.` });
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
      const o = await (await import('../lib/claim')).pretend(name, await keeperToBe(), await purse.open(), (stage, papers) => setNow({ at: 'counter', name, stage, papers }));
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
      if (!c.pem && by === 'http-01' && (await fileIsThere(c)) === false) return setNow({ at: 'proof', c, why: 'The file is not there yet. GitHub needs about a minute after you save it.' });
      setNow({ at: 'counter', name: c.name, stage: 'look' });
      const o = await finish(c, by, await purse.open(), (stage, papers) => setNow({ at: 'counter', name: c.name, stage, papers }));
      purse.look();
      setNow({ at: 'done', name: c.name, o });
    } catch (e) {
      console.error('finish', e);
      const why = await words(e);
      // With the certificate in hand the next try goes on from there. Without it the order is used up.
      const left = await import('../lib/pocket').then((m) => (c.pem ? m.pocket.get(c.name) : m.pocket.drop(c.name).then(() => null))).catch(() => null);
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
  const lapsed = !!r && !keeper && !r.next && r.proved !== 0n && r.keeper === purse.id && Date.now() < (Number(r.proved) + 180 * 86_400) * 1000;
  const rest = mine ? Math.round((mine.dollars - mine.letters.filter((l) => !l.theirs).reduce((n, l) => n + l.amount, 0)) * 100) / 100 : 0;
  const due = r?.next && Number(r.at) * 1000 <= Date.now();

  return (
    <main className="counter">
      <section className="slip" aria-live="polite">
        {now.at === 'slip' && (
          <>
            <h1>Is something held for you?</h1>
            <div className="line">
              <p>The website I run</p>
              <Typed label="Your web address" value={typed} onValue={setTyped} sizes={[58, 20]} ghost="your-site.com" inputMode="url" autoFocus={!typed} />
            </div>
            {!typed.trim() && <p>{practice ? 'Any name will do, such as your-shop.example. Nothing has to exist.' : 'Every site has an account here, whether anybody has written to it or not. A page on GitHub works too: your-name.github.io.'}</p>}
            {!practice && !live && !typed.trim() && (
              <p>
                No website at hand? <a href="/practice/collect?for=your-shop.example">Be the owner of one in the practice office</a>.
              </p>
            )}
            {typed.trim() && !name && <p>Keep going. It looks like example.com.</p>}
            {name && !mine && !now.why && <p>Looking through the pigeonholes.</p>}
            {mine && (
              <>
                {!own && (
                  <p className="slip__sum">
                    {mine.dollars > 0 ? (
                      <>
                        <b className="num">{money(mine.dollars)}</b> {keeper ? 'is in its account.' : 'is waiting for whoever runs it.'}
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
                    {r.next && ` Somebody else has shown papers too, and takes over on ${clock(Number(r.at) * 1000)} unless the owner shows theirs again.`}
                  </p>
                )}
                {due && (
                  <button type="button" className="label is-red" onClick={() => void change('settle')} disabled={now.busy}>
                    {now.busy ? 'One moment' : 'The time is over. Hand it to the new owner'}
                  </button>
                )}
                {lapsed && (
                  <div className="alarm">
                    <h2>Your papers have run out</h2>
                    <p>Show fresh ones below, and everything is as before. Until then new letters can be taken back by their senders{rest > 0 ? `, and ${money(rest)} is still yours to take out until ${clock((Number(r!.proved) + 180 * 86_400) * 1000)}.` : '.'}</p>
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
                    <p>Then somebody else controls {name}, or has for a moment. Win time with your wallet now, repair the website, and show fresh papers below. That ends their claim.</p>
                    {Number(r.at) - Number(r.asked) > world.wait ? (
                      <p>You have objected, so there is time until {clock(Number(r.at) * 1000)}.</p>
                    ) : (
                      <button type="button" className="label is-red" onClick={() => void change('object')} disabled={now.busy}>
                        {now.busy ? 'One moment' : `Object, and wait ${span(world.wait * 4)}`}
                      </button>
                    )}
                  </div>
                )}
                {own && <SiteAccount name={name} until={(Number(r!.proved) + 90 * 86_400) * 1000} box={mine.site.box} dollars={mine.dollars} letters={mine.letters} onChange={() => void count(name)} />}
                <details open={(!keeper && !accused) || other !== '' || !!now.why}>
                  <summary>{own || accused ? 'Show my papers again' : r ? 'I run this site, and I want to show my papers' : 'Show my papers'}</summary>
                  {!practice && (
                  <div className="two" role="tablist" aria-label="Where the certificate comes from">
                    <button type="button" role="tab" aria-selected={way === 'browser'} onClick={() => setWay('browser')}>
                      Make one here
                    </button>
                    <button type="button" role="tab" aria-selected={way === 'server'} onClick={() => setWay('server')}>
                      Use the one on my server
                    </button>
                  </div>
                  )}
                  <label className="field">
                    <span>Who keeps the account of {name}</span>
                    <input value={other} onChange={(e) => setOther(e.target.value)} placeholder={purse.id ? `${cut(purse.id, 6, 6)}, the wallet you use now` : live ? 'G… or C…' : 'a test wallet in this browser, or write G… or C…'} autoComplete="off" spellCheck={false} />
                  </label>
                  <button type="button" className="quiet" onClick={() => setWallets(true)}>
                    Use another wallet
                  </button>
                  {practice ? (
                    <>
                      <p>Here this page plays Let&rsquo;s Encrypt and makes papers for any name. The contracts check them the way they check real ones.</p>
                      <button type="button" className="label is-red" onClick={() => void pretend()}>
                        Show practice papers
                      </button>
                    </>
                  ) : way === 'browser' ? (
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
                        The key of that certificate is made in this browser, cannot be copied out of it, and is forgotten when you are done. If your company does not allow that, use the one on your server.
                      </p>
                      <button type="button" className="label is-red" onClick={() => void start()} disabled={!agreed || now.busy}>
                        {now.busy ? 'One moment' : 'Get my papers'}
                      </button>
                    </>
                  ) : (
                    <ServerWay name={name} keeper={keeperToBe} onDone={(o) => (purse.look(), setNow({ at: 'done', name, o }))} />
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
        {now.at === 'proof' && <Proof key={now.c.order.url} c={now.c} why={now.why} onShow={show} onStop={() => (setTyped(now.c.name), void import('../lib/pocket').then((m) => m.pocket.drop(now.c.name)), setNow({ at: 'slip' }))} />}
        {now.at === 'counter' && <Stages stage={now.stage} />}
        {now.at === 'done' && <Done o={now.o} name={now.name} />}
      </section>
      <aside className="side">
        {now.at === 'counter' && now.papers ? <PapersCard papers={now.papers} /> : now.at === 'done' ? <PapersCard papers={now.o.papers} mark={now.o.record.next ? `Wait ${span(world.wait)}` : 'Accepted'} /> : <Hole name={name} pile={mine} />}
      </aside>
      {wallets && <Wallets onClose={() => setWallets(false)} />}
    </main>
  );
}

/** What lies in the pigeonhole of this address, newest on top. */
function Hole({ name, pile }: { name: string; pile: Pile | null }) {
  const show = pile ? pile.letters.slice(0, 5).reverse() : [];
  const n = pile?.letters.length ?? 0;
  return (
    <div className="hole">
      <div className="hole__in">
        {show.map((l, i) => (
          <motion.div key={l.number} className="hole__letter" style={{ rotate: `${(Number(BigInt(l.number) % 9n)) - 4}deg`, bottom: `${8 + i * 11}%` }} initial={{ y: -90, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: i * 0.08, type: 'spring', stiffness: 260, damping: 24 }}>
            <Small name={name} amount={l.amount} note={l.note} />
          </motion.div>
        ))}
        {pile && !show.length && <p>{pile.dollars > 0 ? 'No letters, only money' : 'Empty'}</p>}
      </div>
      <p className="hole__tag">
        <b>{name || 'your-site.com'}</b>
        {pile && (
          <a href={seeContract(pile.site.box)} target="_blank" rel="noreferrer">
            {n === 1 ? '1 letter' : `${n} letters`}, {money(pile.dollars)}
          </a>
        )}
      </p>
    </div>
  );
}

export function Copy({ text, children }: { text: string; children: ReactNode }) {
  const [said, setSaid] = useState(false);
  return (
    <button
      type="button"
      className="copy"
      onClick={() =>
        void navigator.clipboard.writeText(text).then(() => {
          setSaid(true);
          setTimeout(() => setSaid(false), 1400);
        })
      }
    >
      <span>{children}</span>
      <code>{text}</code>
      <em aria-live="polite">{said ? 'Copied' : 'Copy'}</em>
    </button>
  );
}

/** The one thing the owner does outside this page: put a line of text where only they can. */
function Proof({ c, why, onShow, onStop }: { c: Claiming; why?: string; onShow: (c: Claiming, by: 'http-01' | 'dns-01') => Promise<void>; onStop: () => void }) {
  const [by, setBy] = useState<'http-01' | 'dns-01'>('http-01');
  const [busy, setBusy] = useState(false);
  const pages = c.name.endsWith('.github.io');
  const repo = `https://github.com/${c.name.split('.')[0]}/${c.name}`;
  const file = c.proof.path.slice(1);
  const go = () => (setBusy(true), void onShow(c, by).finally(() => setBusy(false)));
  const save = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([c.proof.text], { type: 'text/plain' }));
    a.download = c.proof.token;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const say = why && (
    <p className="no" role="alert">
      {why}
    </p>
  );
  const stop = (
    <button type="button" className="quiet" onClick={onStop}>
      Start again
    </button>
  );
  if (c.pem)
    return (
      <>
        <h1>Your papers are ready</h1>
        <p>Let&rsquo;s Encrypt has made the certificate for {c.name}. Only the last step is missing, and it can be tried again for two hours.</p>
        {say}
        <div className="slip__go">
          <button type="button" className="label is-red" disabled={busy} onClick={go}>
            {busy ? 'Showing them' : 'Show them again'}
          </button>
          {stop}
        </div>
      </>
    );
  return (
    <>
      <h1>Put this on {c.name}</h1>
      {!pages && (
        <div className="two" role="tablist" aria-label="How to prove it">
          <button type="button" role="tab" aria-selected={by === 'http-01'} onClick={() => setBy('http-01')}>
            As a file
          </button>
          <button type="button" role="tab" aria-selected={by === 'dns-01'} onClick={() => setBy('dns-01')}>
            As a name record
          </button>
        </div>
      )}
      {pages ? (
        <ol className="todo">
          <li>
            <a className="label is-red" href={`${repo}/new/HEAD?filename=${encodeURIComponent(file)}&value=${encodeURIComponent(c.proof.text)}`} target="_blank" rel="noreferrer">
              Add the file on GitHub
            </a>
            <span>It opens filled in. Press “Commit changes”.</span>
          </li>
          <li>
            <a className="label" href={`${repo}/new/HEAD?filename=.nojekyll&value=yes`} target="_blank" rel="noreferrer">
              Add .nojekyll
            </a>
            <span>Only if your page does not have it. Without it GitHub hides the first file.</span>
          </li>
        </ol>
      ) : by === 'http-01' ? (
        <>
          <p>Save this file and put it here, so that anybody can open it:</p>
          <Copy text={`http://${c.name}${c.proof.path}`}>Place</Copy>
          <Copy text={c.proof.text}>Text in it</Copy>
          <button type="button" className="label" onClick={save}>
            Save the file
          </button>
        </>
      ) : (
        <>
          <p>Add this where your web address is managed. It can take a few minutes to be seen.</p>
          <Copy text={c.proof.record}>TXT record</Copy>
          <Copy text={c.proof.value}>Value</Copy>
        </>
      )}
      {say}
      <div className="slip__go">
        <button type="button" className={`label ${pages ? '' : 'is-red'}`} disabled={busy} onClick={go}>
          {busy ? 'Looking' : 'It is there'}
        </button>
        {stop}
      </div>
    </>
  );
}

const STAGES: [Stage, string][] = [
  ['look', 'Let’s Encrypt looks at your website'],
  ['paper', 'It makes a certificate for you'],
  ['clerk', 'The contract reads it and gives you the account'],
];
function Stages({ stage }: { stage: Stage }) {
  const at = STAGES.findIndex(([s]) => s === stage);
  return (
    <>
      <h1>Showing your papers</h1>
      <ol className="stages">
        {STAGES.map(([s, text], i) => practice && s === 'look' ? null : (
          <li key={s} className={i < at ? 'is-done' : i === at ? 'is-now' : ''} aria-current={i === at ? 'step' : undefined}>
            <i aria-hidden />
            {practice && s === 'paper' ? 'This page makes a certificate for you' : text}
          </li>
        ))}
      </ol>
      <p>{practice ? 'About ten seconds.' : 'About half a minute. If something stops it, nothing is lost: come back to this page.'}</p>
    </>
  );
}

function Done({ o, name }: { o: Outcome; name: string }) {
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
          The present owner has until {clock(Number(o.record.at) * 1000)} to show papers again. If they do not, {name} and its account are yours. Until then nobody can use it. Come back here on that day.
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
      <p>{!practice && 'You can delete the file from your website. '}Show papers again within 90 days, or new money can be recalled by its sender.</p>
      <Link className="label is-red" to={`/collect?for=${name}`} reloadDocument>
        Open the account
      </Link>
    </>
  );
}
