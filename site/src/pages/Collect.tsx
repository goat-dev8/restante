import { motion } from 'framer-motion';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';

import type { Outcome, Stage } from '../lib/claim';
import { asAddress } from '../lib/names';
import type { Papers } from '../lib/papers';
import type { Claiming } from '../lib/pocket';
import type { Letter, Site } from '../lib/post';
import { clock, cut, money, seeAccount, seeTx } from '../lib/world';
import { Small } from '../paper/Small';
import { Typed } from '../paper/Typed';
import { usePurse } from '../purse';
import './collect.css';
import { PapersCard } from './Papers';

type Now =
  | { at: 'slip'; why?: string; busy?: boolean }
  | { at: 'proof'; c: Claiming; there?: boolean | null; why?: string }
  | { at: 'counter'; name: string; stage: Stage; papers?: Papers }
  | { at: 'done'; name: string; o: Outcome };
type Pile = { name: string; site: Site; letters: Letter[]; box: number };

const words = async (e: unknown) => {
  const { Turned } = await import('../lib/acme');
  if (e instanceof Turned) {
    if (e.kind === 'rateLimited') return 'Let’s Encrypt has made enough certificates for this address for now. It allows five a week.';
    if (e.kind === 'proof') return `Let’s Encrypt could not see the proof. It said: ${e.message}`;
    return `Let’s Encrypt said no: ${e.message}`;
  }
  return (await import('../lib/stellar')).inWords(e);
};

/** The other side of the counter: the one who runs the website shows its papers and gets the money. */
export default function Collect() {
  const [params] = useSearchParams();
  const [typed, setTyped] = useState(params.get('for') ?? '');
  const [pile, setPile] = useState<Pile | null>(null);
  const [now, setNow] = useState<Now>({ at: 'slip' });
  const [other, setOther] = useState('');
  const [agreed, setAgreed] = useState(false);
  const purse = usePurse();
  const name = asAddress(now.at === 'slip' ? typed : now.at === 'proof' ? now.c.name : now.name);

  const count = useCallback(async (n: string) => {
    const p = await import('../lib/post');
    const site = await p.lookAt(n);
    const [letters, box] = await Promise.all([p.heldFor(n), p.inBox(site.box)]);
    setPile({ name: n, site, letters, box });
  }, []);
  useEffect(() => {
    document.title = 'Collect | Restante';
    // Somebody who left to put the proof on the website comes back to where they were.
    if (!params.get('for')) void import('../lib/pocket').then((m) => m.pocket.last()).then((c) => c && setNow({ at: 'proof', c }), () => {});
  }, [params]);
  useEffect(() => {
    setPile(null);
    if (!name) return;
    const wait = setTimeout(() => void count(name).catch(() => {}), 320);
    return () => clearTimeout(wait);
  }, [name, count]);

  const start = async () => {
    setNow({ at: 'slip', busy: true });
    try {
      const { StrKey } = await import('@stellar/stellar-sdk');
      const to = other.trim() || (await purse.open()).publicKey();
      if (!StrKey.isValidEd25519PublicKey(to)) return setNow({ at: 'slip', why: 'That is not a Stellar account. It starts with G and has 56 letters.' });
      const { lookUp } = await import('../lib/dns');
      const known = await lookUp(name).catch(() => null);
      if (known && !known.exists) return setNow({ at: 'slip', why: `There is no website at ${name}.` });
      if (known && !known.takes) return setNow({ at: 'slip', why: `${name} takes certificates only from ${known.only.join(', ')}. Its name records have to allow letsencrypt.org first.` });
      const { begin } = await import('../lib/claim');
      setNow({ at: 'proof', c: await begin(name, to) });
    } catch (e) {
      console.error('begin', e);
      setNow({ at: 'slip', why: await words(e) });
    }
  };
  const show = async (c: Claiming, by: 'http-01' | 'dns-01') => {
    try {
      const { finish, fileIsThere } = await import('../lib/claim');
      if (by === 'http-01' && (await fileIsThere(c)) === false) return setNow({ at: 'proof', c, why: 'The file is not there yet. GitHub needs about a minute after you save it.' });
      setNow({ at: 'counter', name: c.name, stage: 'look' });
      const o = await finish(c, by, await purse.open(), (stage, papers) => setNow({ at: 'counter', name: c.name, stage, papers }));
      purse.look();
      setNow({ at: 'done', name: c.name, o });
    } catch (e) {
      console.error('finish', e);
      // A failed look uses the order up. The next try starts with new papers.
      await import('../lib/pocket').then((m) => m.pocket.drop(c.name)).catch(() => {});
      setTyped(c.name);
      setNow({ at: 'slip', why: await words(e) });
    }
  };
  const fetchOnly = async () => {
    setNow({ at: 'slip', busy: true });
    try {
      const { fetchMoney } = await import('../lib/claim');
      await fetchMoney(name, await purse.open());
      await count(name);
      setNow({ at: 'slip' });
    } catch (e) {
      setNow({ at: 'slip', why: await words(e) });
    }
  };

  const mine = pile?.name === name ? pile : null;
  const total = mine ? mine.letters.reduce((n, l) => n + l.amount, mine.box) : 0;
  const claimed = mine?.site.claimed;
  const moving = mine?.site.record?.next;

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
            {!typed.trim() && <p>Every site has a counter, whether anybody has written to it or not. A page on GitHub works too: your-name.github.io.</p>}
            {typed.trim() && !name && <p>Keep going. It looks like example.com.</p>}
            {name && !mine && <p>Looking through the pigeonholes.</p>}
            {mine && (
              <>
                <p className="slip__sum">
                  {total > 0 ? (
                    <>
                      <b className="num">{money(total)}</b> {claimed ? 'has not been handed over yet.' : 'is held for you.'}
                    </>
                  ) : claimed ? (
                    'Nothing is held. New money goes straight to the owner.'
                  ) : (
                    'Nothing is held yet. You can show your papers now, and money will come straight to you.'
                  )}
                </p>
                {mine.site.record && (
                  <p>
                    Claimed {clock(Number(mine.site.record.since) * 1000)} for{' '}
                    <a href={seeAccount(mine.site.record.account)} target="_blank" rel="noreferrer">
                      {cut(mine.site.record.account, 5, 5)}
                    </a>
                    {moving && <>. Somebody else has shown papers too, and takes over on {clock(Number(mine.site.record.at) * 1000)} unless the owner shows them again</>}.
                  </p>
                )}
                {claimed && total > 0 && (
                  <button type="button" className="label is-red" onClick={() => void fetchOnly()} disabled={now.busy}>
                    {now.busy ? 'Handing it over' : 'Hand it over'}
                  </button>
                )}
                <details open={!mine.site.record || other !== ''}>
                  <summary>{mine.site.record ? 'I run this site, and I want to show my papers' : 'How I want it'}</summary>
                  <label className="field">
                    <span>Pay it to this Stellar account</span>
                    <input value={other} onChange={(e) => setOther(e.target.value)} placeholder="G…  or leave it empty for a test wallet in this browser" autoComplete="off" spellCheck={false} />
                  </label>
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
                  <button type="button" className={`label ${claimed && total > 0 ? '' : 'is-red'}`} onClick={() => void start()} disabled={!agreed || now.busy}>
                    {now.busy ? 'One moment' : 'Get my papers'}
                  </button>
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
        {now.at === 'counter' && now.papers ? (
          <PapersCard papers={now.papers} mark={now.stage === 'money' ? 'Accepted' : ''} />
        ) : now.at === 'done' ? (
          <PapersCard papers={now.o.papers} mark={now.o.record.next ? 'Wait 7 days' : 'Accepted'} />
        ) : (
          <Hole name={name} pile={mine} />
        )}
      </aside>
    </main>
  );
}

/** What lies in the pigeonhole of this address, newest on top. */
function Hole({ name, pile }: { name: string; pile: Pile | null }) {
  const show = pile ? pile.letters.slice(-5) : [];
  return (
    <div className="hole">
      <div className="hole__in">
        {show.map((l, i) => (
          <motion.div key={l.number} className="hole__letter" style={{ rotate: `${((l.number * 37) % 9) - 4}deg`, bottom: `${8 + i * 11}%` }} initial={{ y: -90, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: i * 0.08, type: 'spring', stiffness: 260, damping: 24 }}>
            <Small name={name} amount={l.amount} note={l.note} />
          </motion.div>
        ))}
        {pile && !show.length && <p>Empty</p>}
      </div>
      <p className="hole__tag">
        <b>{name || 'your-site.com'}</b>
        {pile && (
          <span>
            {pile.letters.length} {pile.letters.length === 1 ? 'letter' : 'letters'}
            {pile.box > 0 && `, and ${money(pile.box)} from other wallets`}
          </span>
        )}
      </p>
    </div>
  );
}

function Copy({ text, children }: { text: string; children: ReactNode }) {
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
  const save = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([c.proof.text], { type: 'text/plain' }));
    a.download = c.proof.token;
    a.click();
    URL.revokeObjectURL(a.href);
  };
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
      {why && (
        <p className="no" role="alert">
          {why}
        </p>
      )}
      <div className="slip__go">
        <button type="button" className={`label ${pages ? '' : 'is-red'}`} disabled={busy} onClick={() => (setBusy(true), void onShow(c, by).finally(() => setBusy(false)))}>
          {busy ? 'Looking' : 'It is there'}
        </button>
        <button type="button" className="quiet" onClick={onStop}>
          Start again
        </button>
      </div>
    </>
  );
}

const STAGES: [Stage, string][] = [
  ['look', 'Let’s Encrypt looks at your website'],
  ['paper', 'It makes a certificate for you'],
  ['clerk', 'The contract reads it, line by line'],
  ['money', 'The money is handed over'],
];
function Stages({ stage }: { stage: Stage }) {
  const at = STAGES.findIndex(([s]) => s === stage);
  return (
    <>
      <h1>Showing your papers</h1>
      <ol className="stages">
        {STAGES.map(([s, text], i) => (
          <li key={s} className={i < at ? 'is-done' : i === at ? 'is-now' : ''} aria-current={i === at ? 'step' : undefined}>
            <i aria-hidden />
            {text}
          </li>
        ))}
      </ol>
      <p>About half a minute. Please keep this page open.</p>
    </>
  );
}

function Done({ o, name }: { o: Outcome; name: string }) {
  if (o.record.next)
    return (
      <>
        <h1>Your papers are good, but somebody was here before you</h1>
        <p>
          The present owner has until {clock(Number(o.record.at) * 1000)} to show papers again. If they do not, {name} is yours. Until then new money is held for whoever it turns out to be.
        </p>
        <a href={seeTx(o.claimTx)} target="_blank" rel="noreferrer">
          See it on Stellar
        </a>
      </>
    );
  return (
    <>
      <h1>{o.amount > 0 ? `Here is your ${money(o.amount)}` : 'You are known here now'}</h1>
      <p>
        It went to{' '}
        <a href={seeAccount(o.record.account)} target="_blank" rel="noreferrer">
          {cut(o.record.account, 5, 5)}
        </a>
        . From now on, money for {name} goes straight there.
      </p>
      <p>
        <a href={seeTx(o.claimTx)} target="_blank" rel="noreferrer">
          The certificate on Stellar
        </a>
        {o.tx && (
          <>
            {' '}
            and{' '}
            <a href={seeTx(o.tx)} target="_blank" rel="noreferrer">
              the money
            </a>
          </>
        )}
      </p>
      <p>You can delete the file from your website. Show papers again once a year.</p>
    </>
  );
}
