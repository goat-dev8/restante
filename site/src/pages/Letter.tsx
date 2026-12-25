import { motion, useReducedMotion, useScroll, useTransform } from 'framer-motion';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';

import type { Papers } from '../lib/papers';
import happened from '../happened.json';
import refused from '../refused.json';
import { live, seeContract, seeTx, source, world } from '../lib/world';
import { someShop } from '../lib/names';
import { codeOf } from '../lib/words';
import { CopyButton } from '../paper/copy';
import './letter.css';
import { PapersCard } from './Papers';

/** Whether somebody has begun to scroll. Before that the sheets lie flat, so that a picture of the whole page shows them. */
function useScrolled() {
  const [moved, setMoved] = useState(false);
  useEffect(() => {
    const on = () => setMoved(true);
    window.addEventListener('scroll', on, { once: true, passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  return moved;
}

/** One third of the letter. It is folded away until it is reached, and then it opens flat. */
function Fold({ children, id, className = '' }: { children: ReactNode; id: string; className?: string }) {
  const ref = useRef<HTMLElement>(null);
  const still = useReducedMotion();
  const moving = useScrolled();
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start 1.02', 'start 0.55'] });
  const rotateX = useTransform(scrollYProgress, [0, 1], [-62, 0]);
  const shade = useTransform(scrollYProgress, [0, 1], [0.34, 0]);
  return (
    <motion.section
      ref={ref}
      id={id}
      className={`fold ${className}`}
      style={still || !moving ? undefined : { rotateX, transformPerspective: 1500 }}
    >
      {children}
      {!still && moving && <motion.i className="fold__shade" aria-hidden style={{ opacity: shade }} />}
    </motion.section>
  );
}

const STEPS = [
  [
    'You write a web address and post the money.',
    'Every website has a Stellar account that follows from its name, so there is nothing to ask for first.',
  ],
  [
    'It waits in the account of the website.',
    'Not with us. Until the owner comes you can take it back, and you can pass on a page that tells them.',
  ],
  [
    'The owner shows a fresh certificate of the website.',
    'It is of the kind behind the padlock in your browser, and Let’s Encrypt gives it only to somebody who controls the site.',
  ],
  [
    'A contract reads the certificate and gives them the account.',
    'It checks the signature by itself, with nobody in between. From then on the website can receive, pay and sign.',
  ],
];

export function Letter() {
  return (
    <section className="letter" aria-label="About this counter">
      <Fold id="how">
        <h2>Dear reader,</h2>
        <div className="letter__two">
          <div className="letter__text">
            <p>
              For a hundred years you could write to somebody without knowing where they lived. You wrote their name and
              two words, <em>poste restante</em>. The post office held the letter until they came with their papers.
            </p>
            <p>This is that counter, for money. The name you write is a website.</p>
            <a className="label is-red" href="#root">
              Write an envelope
            </a>
          </div>
          <ol className="letter__steps">
            {STEPS.map(([title, text], i) => (
              <li key={title}>
                <b aria-hidden>{i + 1}</b>
                <div>
                  <h3>{title}</h3>
                  <p>{text}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </Fold>
      <Fold id="cheat">
        <Cheat />
      </Fold>
      {!live && happened.steps.length > 0 && (
        <Fold id="happened">
          <h2>Our own first letter</h2>
          <div className="letter__two happened">
            <div className="letter__text">
              <p>
                <a href={`https://${happened.site}`} target="_blank" rel="noreferrer">
                  {happened.site}
                </a>{' '}
                is a page of our own, so that we could try both sides. Its certificate is a real one from Let&rsquo;s
                Encrypt, and the contract read it on the Stellar test network. Every line here is a transaction that you
                can open.
              </p>
              <a className="label is-red" href={`/practice/?to=${someShop()}&note=Invoice%207`}>
                Try both sides yourself
              </a>
            </div>
            <ol className="track">
              {happened.steps.map((s) => (
                <li key={s.tx}>
                  <time dateTime={s.at}>
                    {new Date(s.at).toLocaleString('en-GB', {
                      day: 'numeric',
                      month: 'short',
                      hour: '2-digit',
                      minute: '2-digit',
                      timeZone: 'UTC',
                    })}{' '}
                    UTC
                  </time>
                  <a href={seeTx(s.tx)} target="_blank" rel="noreferrer">
                    {s.what}
                  </a>
                </li>
              ))}
            </ol>
          </div>
        </Fold>
      )}
      <Fold id="enclosed">
        <h2>Enclosed</h2>
        <ul className="enclosed">
          {ENCLOSED.map(([to, title, text, go]) => (
            <li key={to}>
              <Link to={to}>
                <h3>{title}</h3>
                <p>{text}</p>
                <span>{go}</span>
              </Link>
            </li>
          ))}
        </ul>
      </Fold>
      <Fold id="trust">
        <h2>What if</h2>
        <dl className="letter__ifs">
          {IFS.map(([q, a]) => (
            <div key={q}>
              <dt>{q}</dt>
              <dd>{a}</dd>
            </div>
          ))}
        </dl>
        <p className="letter__limit">
          <b>What it cannot do.</b> It proves who runs a website. It does not prove that the website belongs to the
          company you have in mind. Take the address from somewhere you trust.
        </p>
      </Fold>
      <Fold id="why">
        <h2>Why not just</h2>
        <dl className="letter__ifs">
          {WHY.map(([q, a]) => (
            <div key={q}>
              <dt>{q}</dt>
              <dd>{a}</dd>
            </div>
          ))}
        </dl>
      </Fold>
      <Telegram />
      <footer className="letter__end">
        <p>
          {live
            ? 'Everything here runs on the main network of Stellar, with real dollars.'
            : 'Everything here runs on the Stellar test network with test dollars.'}{' '}
          It has not been audited. Restante has no connection with Let&rsquo;s Encrypt or with any website named on this
          page.
        </p>
        <nav aria-label="More">
          <Link to="/collect">Collect what is held for you</Link>
          {!live && <a href="/practice">The practice office</a>}
          <a href={seeContract(world.counter)} target="_blank" rel="noreferrer">
            The contract that takes letters and claims
          </a>
          <a href={seeContract(world.clerk)} target="_blank" rel="noreferrer">
            The contract that reads certificates
          </a>
          {source && (
            <a href={source} target="_blank" rel="noreferrer">
              The code, and a place to ask
            </a>
          )}
        </nav>
      </footer>
    </section>
  );
}

const ENCLOSED = [
  [
    '/many',
    'For everybody behind your project',
    'Give your package.json. It finds the websites of the people who wrote those packages, and shares a sum between them, twenty letters with one signature. What nobody collects, you take back the same way.',
    'Thank them',
  ],
  [
    '/invoice',
    'An invoice with a new account number',
    'A website can register the invoices it sends. Then you see whether this file is one of them, and can pay it without typing an account number.',
    'Check an invoice',
  ],
  [
    '/card',
    'A card for a colleague or a program',
    'It pays the websites you name, up to a limit a day, and nobody else. A stolen key can do no more, until you take the money back.',
    'Make a card',
  ],
] as const;

const IFS = [
  [
    'nobody ever comes for it?',
    'Take it back whenever you like, unless you promised to leave it for a while. Nobody has to agree.',
  ],
  [
    'somebody breaks into the website?',
    'If it has an owner here, the thief waits seven days, and the owner can object once with their wallet, which makes it four weeks. If nobody has collected yet, whoever controls the site first gets the money.',
  ],
  [
    'the address is sold?',
    'The account goes with it. Papers count for 90 days, and after that new money can be taken back until somebody shows new ones.',
  ],
  [
    'you disappear?',
    'The contracts have no administrator and no off switch. Any wallet can go on using them without this page.',
  ],
  [
    'Let’s Encrypt signs in another way one day?',
    'Then these contracts can check no new papers. What nobody has collected goes back to the senders, and owners have 180 days from their last papers to take their money out.',
  ],
];

const WHY = [
  [
    'pay by bank or PayPal?',
    'Do, if you have the account. Banks in the euro area even compare the name with the number for you. This is for when you know somebody’s website and nothing else: no legal name, no bank, no country.',
  ],
  [
    'use a sponsor page?',
    'If they have one, use it. Most people who write the small packages have none. Here you can send first, and they decide later.',
  ],
  [
    'fund a project that has not joined yet?',
    'There are services for that, mostly for code on GitHub, and one of their servers says who the owner is. Here any website will do, a contract reads the certificate by itself, and as long as nobody has come you can take the money back.',
  ],
  [
    'put an account in stellar.toml?',
    'If the site has done that, use it. It works after the owner has done something, and only for an app that can fetch a page. Here you can pay first, and a contract can check the owner by itself.',
  ],
  [
    'send a link by email?',
    'Whoever opens a link has the money. A forwarded mail or a stolen mailbox is enough. A certificate needs the website.',
  ],
  [
    'trust you?',
    'You do not have to. This page has no server, and the contracts have no administrator. The key of a certificate can stay on your own machine.',
  ],
];

type Trick = { id: keyof typeof refused; say: string; door: string; code: number; mark: string; why: string };
const TRICKS: Trick[] = [
  {
    id: 'other',
    say: 'Use the papers of another website',
    door: 'your-supplier.example',
    code: 5,
    mark: 'Wrong name',
    why: 'The certificate is real, but it is for eff.org. You asked for the money of your-supplier.example.',
  },
  {
    id: 'copy',
    say: 'Use a copy of the right papers',
    door: 'eff.org',
    code: 6,
    mark: 'Too old',
    why: 'Anybody can download a certificate, so a copy proves nothing. The contract takes one made in the last two hours, and wants the signature of its key.',
  },
  {
    id: 'forged',
    say: 'Change one letter in them',
    door: 'efg.org',
    code: 4,
    mark: 'Forged',
    why: 'The name now says efg.org, and the signature of Let’s Encrypt does not fit it any more.',
  },
];
type Said = { t: Trick; code: number | null; ms: number } | null;

/** The visitor attacks the live contract with a real public certificate. What is stamped on it is the network's answer. */
function Cheat() {
  const [cert, setCert] = useState<{ real: Uint8Array; by: Uint8Array } | null>(null);
  const [papers, setPapers] = useState<Papers | null>(null);
  const [busy, setBusy] = useState<Trick | null>(null);
  const [said, setSaid] = useState<Said>(null);
  const [silent, setSilent] = useState(false);
  useEffect(() => {
    void (async () => {
      const read = async (n: string) => new Uint8Array(await (await fetch(`/papers/${n}.der`)).arrayBuffer());
      const [real, signer] = await Promise.all([read('eff.org'), read('ye1')]);
      const m = await import('../lib/papers');
      setCert({ real, by: await m.authority(signer) });
      setPapers(m.readPapers(real));
    })().catch(() => {});
  }, []);
  const go = async (t: Trick) => {
    if (!cert) return;
    setBusy(t);
    setSaid(null);
    setSilent(false);
    const shown = cert.real.slice();
    if (t.id === 'forged') {
      const [from, to] = ['eff.org', 'efg.org'].map((s) => new TextEncoder().encode(s)) as [Uint8Array, Uint8Array];
      for (let i = 0; i + 7 <= shown.length; i++) if (from.every((x, k) => shown[i + k] === x)) shown.set(to, i);
    }
    const [m, p, sdk] = await Promise.all([
      import('../lib/papers'),
      import('../lib/post'),
      import('@stellar/stellar-sdk'),
    ]);
    setPapers(m.readPapers(shown));
    const thief = sdk.StrKey.encodeEd25519PublicKey(new Uint8Array(32) as never);
    const start = performance.now();
    let code = 0;
    try {
      await p.wouldClaim({
        name: t.door,
        cert: shown,
        by: cert.by,
        hint: m.hint(shown),
        to: thief,
        signature: new Uint8Array(64),
      });
    } catch (e) {
      code = codeOf(e);
      if (!code) {
        setBusy(null);
        return setSilent(true);
      }
    }
    setBusy(null);
    setSaid({ t, code, ms: performance.now() - start });
  };
  return (
    <div className="cheat">
      <div>
        <h2>Try to cheat the clerk</h2>
        <p className="cheat__lead">
          Here are the real papers of a real website. Everybody can download them. Use them to take money that is not
          yours: each button asks the live contract, now.
        </p>
        <ul className="cheat__tricks">
          {TRICKS.map((t) => (
            <li key={t.id}>
              <button
                type="button"
                className="label"
                disabled={!!busy || !cert}
                aria-pressed={said?.t === t}
                onClick={() => void go(t)}
              >
                {t.say}
              </button>
            </li>
          ))}
        </ul>
        <div className="cheat__said" role="status">
          {busy && <p>The clerk is reading.</p>}
          {silent && <p>The network did not answer. Try once more.</p>}
          {said && (
            <>
              <p>
                {said.code === said.t.code
                  ? said.t.why
                  : said.code
                    ? 'The contract refused, for a reason we did not expect. This public certificate may have run out.'
                    : 'The contract said yes. That should not happen.'}
              </p>
              <p className="cheat__raw">
                Error(Contract, #{said.code}) after {(said.ms / 1000).toFixed(1)} seconds
              </p>
              {!live && said.code === said.t.code && (
                <p>
                  Your question was only asked, not sent.{' '}
                  <a href={seeTx(refused[said.t.id])} target="_blank" rel="noreferrer">
                    We have sent the same once
                  </a>
                  , and the network has kept the refusal.
                </p>
              )}
            </>
          )}
        </div>
      </div>
      <div className="cheat__desk">
        {papers && (
          <PapersCard
            key={`${papers.name}${said?.t.id ?? ''}${busy?.id ?? ''}`}
            papers={papers}
            no
            mark={said ? (said.code === said.t.code ? said.t.mark : said.code ? 'Refused' : 'Accepted') : ''}
          />
        )}
      </div>
    </div>
  );
}

const CODE = `import { contract } from '@stellar/stellar-sdk';

const counter = await contract.Client.from({
  contractId: '${world.counter}',
  networkPassphrase: '${world.network}',
  rpcUrl: '${world.rpc}',
});

// The account of a website. It can be paid today
const box = (await counter.address({ name: 'your-supplier.com' })).result.unwrap();

// Who keeps it, once they have shown their papers
const keeper = (await counter.resolve({ name: 'your-supplier.com' })).result;`;

/** For people who build wallets. Short, because every word costs. */
function Telegram() {
  return (
    <section className="telegram" id="build" aria-labelledby="telegram">
      <div className="telegram__top">
        <h2 id="telegram">Telegram</h2>
        <p>To: everybody who builds a wallet</p>
      </div>
      <p className="telegram__strip">
        Your wallet can pay a website. Two questions to one contract. No key, no fee, no server of ours. Stop.
      </p>
      <div className="telegram__code">
        <CopyButton text={CODE}>Copy</CopyButton>
        <pre tabIndex={0} aria-label="Code that finds where a website can be paid">
          {CODE}
        </pre>
      </div>
    </section>
  );
}
