import { motion, useReducedMotion, useScroll, useTransform } from 'framer-motion';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';

import type { Papers } from '../lib/papers';
import { seeContract, world } from '../lib/world';
import './letter.css';
import { PapersCard } from './Papers';

/** One third of the letter. It is folded away until it is reached, and then it opens flat. */
function Fold({ children, id, className = '' }: { children: ReactNode; id: string; className?: string }) {
  const ref = useRef<HTMLElement>(null);
  const still = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start 1.02', 'start 0.55'] });
  const rotateX = useTransform(scrollYProgress, [0, 1], [-62, 0]);
  const shade = useTransform(scrollYProgress, [0, 1], [0.34, 0]);
  return (
    <motion.section ref={ref} id={id} className={`fold ${className}`} style={still ? undefined : { rotateX, transformPerspective: 1500 }}>
      {children}
      {!still && <motion.i className="fold__shade" aria-hidden style={{ opacity: shade }} />}
    </motion.section>
  );
}

const STEPS = [
  ['You write a web address and post the money.', 'An account number in an email can be swapped for another. The web address is the one you know.'],
  ['A contract on Stellar holds it.', 'It is not in our hands, and you can take it back until the owner calls for it.'],
  ['The owner shows the certificate of the website.', 'It is the one behind the padlock in your browser, made fresh. Only the person who runs the site can get it.'],
  ['The contract reads it and hands the money over.', 'It checks the signature of Let’s Encrypt by itself. From then on, money goes straight to the owner.'],
];

export function Letter() {
  return (
    <div className="letter">
      <Fold id="how">
        <h2>Dear reader,</h2>
        <div className="letter__two">
          <div className="letter__text">
            <p>For a hundred years you could write to somebody without knowing where they lived. You wrote their name and two words, <em>poste restante</em>. The post office held the letter until they came with their papers.</p>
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
          <b>What it cannot do.</b> It proves who runs a website. It does not prove that the website belongs to the company you have in mind. Take the address from somewhere you trust.
        </p>
      </Fold>
      <Telegram />
      <footer className="letter__end">
        <p>
          Everything here runs on the Stellar test network with test dollars. It has not been audited. Restante has no connection with Let&rsquo;s Encrypt or with any website named on this page.
        </p>
        <nav aria-label="More">
          <Link to="/collect">Collect what is held for you</Link>
          <a href={seeContract(world.counter)} target="_blank" rel="noreferrer">
            The contract that holds the money
          </a>
          <a href={seeContract(world.clerk)} target="_blank" rel="noreferrer">
            The contract that reads certificates
          </a>
        </nav>
      </footer>
    </div>
  );
}

const IFS = [
  ['nobody ever calls for it?', 'Take it back whenever you like. Nobody has to agree.'],
  ['somebody steals the website?', 'If it has an owner here, a new one waits seven days, and new money is held. The first owner stops it by showing fresh papers.'],
  ['the address is given up?', 'Papers count for one year. After that, new money is held again until somebody shows new ones.'],
  ['you disappear?', 'The contracts have no administrator and no off switch. Any wallet can go on using them without this page.'],
];

type Trick = { id: string; say: string; door: string; code: number; mark: string; why: string };
const TRICKS: Trick[] = [
  { id: 'other', say: 'Use the papers of another website', door: 'your-supplier.example', code: 5, mark: 'Wrong name', why: 'The certificate is real, but it is for eff.org. You asked for the money of your-supplier.example.' },
  { id: 'copy', say: 'Use a copy of the right papers', door: 'eff.org', code: 6, mark: 'Too old', why: 'Anybody can download a certificate, so a copy proves nothing. The contract takes one made in the last two hours, and wants the signature of its key.' },
  { id: 'forged', say: 'Change one letter in them', door: 'efg.org', code: 4, mark: 'Forged', why: 'The name now says efg.org, and the signature of Let’s Encrypt does not fit it any more.' },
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
    const [m, p, s, sdk] = await Promise.all([import('../lib/papers'), import('../lib/post'), import('../lib/stellar'), import('@stellar/stellar-sdk')]);
    setPapers(m.readPapers(shown));
    const thief = sdk.StrKey.encodeEd25519PublicKey(new Uint8Array(32) as never);
    const start = performance.now();
    let code = 0;
    try {
      await p.wouldClaim({ name: t.door, cert: shown, by: cert.by, hint: m.hint(shown), to: thief, signature: new Uint8Array(64) });
    } catch (e) {
      code = s.codeOf(e);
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
        <p className="cheat__lead">Here are the real papers of a real website. Everybody can download them. Use them to take money that is not yours: each button asks the live contract, now.</p>
        <ul className="cheat__tricks">
          {TRICKS.map((t) => (
            <li key={t.id}>
              <button type="button" className="label" disabled={!!busy || !cert} aria-pressed={said?.t === t} onClick={() => void go(t)}>
                {t.say}
              </button>
            </li>
          ))}
        </ul>
        <div className="cheat__said" role="status">
          {busy && <p>The clerk is reading.</p>}
          {silent && <p>The test network did not answer. Try once more.</p>}
          {said && (
            <>
              <p>{said.code === said.t.code ? said.t.why : said.code ? 'The contract refused, for a reason we did not expect. This public certificate may have run out.' : 'The contract said yes. That should not happen.'}</p>
              <p className="cheat__raw">
                Error(Contract, #{said.code}) after {(said.ms / 1000).toFixed(1)} seconds
              </p>
            </>
          )}
        </div>
      </div>
      <div className="cheat__desk">{papers && <PapersCard key={`${papers.name}${said?.t.id ?? ''}${busy?.id ?? ''}`} papers={papers} no mark={said ? (said.code === said.t.code ? said.t.mark : said.code ? 'Refused' : 'Accepted') : ''} />}</div>
    </div>
  );
}

const CODE = `import { contract } from '@stellar/stellar-sdk';

const counter = await contract.Client.from({
  contractId: '${world.counter}',
  networkPassphrase: '${world.network}',
  rpcUrl: '${world.rpc}',
});

// Where any wallet can pay a website, today
await counter.address({ name: 'your-supplier.com' });

// The owner's own account, once they have shown their papers
await counter.resolve({ name: 'your-supplier.com' });`;

/** For people who build wallets. Short, because every word costs. */
function Telegram() {
  const [said, setSaid] = useState(false);
  return (
    <section className="telegram" id="build" aria-labelledby="telegram">
      <div className="telegram__top">
        <h2 id="telegram">Telegram</h2>
        <p>To: everybody who builds a wallet</p>
      </div>
      <p className="telegram__strip">Your wallet can pay a website. Two questions to one contract. No key, no fee, no server of ours. Stop.</p>
      <div className="telegram__code">
        <button
          type="button"
          className="label"
          onClick={() =>
            void navigator.clipboard.writeText(CODE).then(() => {
              setSaid(true);
              setTimeout(() => setSaid(false), 1500);
            })
          }
        >
          {said ? 'Copied' : 'Copy'}
        </button>
        <pre tabIndex={0} aria-label="Code that finds where a website can be paid">
          {CODE}
        </pre>
      </div>
    </section>
  );
}
