import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';

import { cameBack, keep, type Posted } from '../lib/drawer';
import type { Known } from '../lib/dns';
import { asAddress, lookalike } from '../lib/names';
import type { Site } from '../lib/post';
import { clock, cut, money, seeAccount, seeTx } from '../lib/world';
import { Postmark } from '../paper/Postmark';
import { Stamp, VALUES } from '../paper/Stamp';
import { Typed } from '../paper/Typed';
import { usePurse } from '../purse';
import { Letter } from './Letter';
import './write.css';

type Now = { at: 'writing' } | { at: 'posting'; wallet: boolean } | { at: 'posted'; p: Posted } | { at: 'returning'; p: Posted } | { at: 'returned'; p: Posted } | { at: 'failed'; why: string };
type Seen = { name: string; site?: Site; known?: Known; silent?: boolean };

/** Reserved for examples, so they belong to nobody. */
const GHOSTS = ['your-supplier.example', 'the-choir.example', 'free-fonts.example'];

/** A name written into the empty line by itself, letter by letter, until somebody starts to write. */
function useGhost(on: boolean) {
  const [text, setText] = useState(GHOSTS[0]!);
  useEffect(() => {
    if (!on || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let [n, i] = [0, 0];
    setText('');
    const tick = setInterval(() => {
      const word = GHOSTS[n % GHOSTS.length]!;
      i += 1;
      if (i <= word.length) setText(word.slice(0, i));
      else if (i > word.length + 26) [n, i] = [n + 1, 0];
    }, 92);
    return () => clearInterval(tick);
  }, [on]);
  return text;
}

/** A laptop with a low window. Everything must still fit, down to the button. */
function useLow() {
  const [low, setLow] = useState(() => innerHeight < 760);
  useEffect(() => {
    const look = () => setLow(innerHeight < 760);
    addEventListener('resize', look);
    return () => removeEventListener('resize', look);
  }, []);
  return low;
}

/** The whole window is one envelope. Write an address on it, stick money on it, post it. */
export function Write() {
  const [params] = useSearchParams();
  const [typed, setTyped] = useState(params.get('to') ?? '');
  const [note, setNote] = useState(params.get('note') ?? '');
  const [value, setValue] = useState<number>(VALUES.includes(Number(params.get('amount')) as 5) ? Number(params.get('amount')) : 5);
  const [now, setNow] = useState<Now>({ at: 'writing' });
  const [seen, setSeen] = useState<Seen | null>(null);
  const purse = usePurse();
  const top = useRef<HTMLElement>(null);
  const name = asAddress(typed);
  const ghost = useGhost(!typed);
  const low = useLow();
  const locked = now.at !== 'writing' && now.at !== 'failed';

  useEffect(() => {
    document.title = 'Restante: send money to a website';
  }, []);
  useEffect(() => {
    if (!name) return setSeen(null);
    let gone = false;
    setSeen({ name });
    const wait = setTimeout(() => {
      const tell = (more: Partial<Seen>) => !gone && setSeen((s) => ({ ...s!, ...more }));
      import('../lib/post').then((m) => m.lookAt(name)).then((site) => tell({ site }), () => tell({ silent: true }));
      import('../lib/dns').then((m) => m.lookUp(name)).then((known) => tell({ known }), () => {});
    }, 320);
    return () => {
      gone = true;
      clearTimeout(wait);
    };
  }, [name]);

  const claimed = !!seen?.site?.claimed;
  const unknown = seen?.known?.exists === false;
  const refuses = !!seen?.known && seen.known.exists && !seen.known.takes && !claimed;
  const odd = !!name && lookalike(name);
  const ready = !!name && !unknown && !refuses && !odd;

  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (!ready || locked) return;
    setNow({ at: 'posting', wallet: !purse.id });
    try {
      const key = await purse.open(value);
      setNow({ at: 'posting', wallet: false });
      const { post } = await import('../lib/post');
      const r = await post(key, name, value, note.trim());
      const p: Posted = { name, amount: value, note: note.trim(), at: Date.now(), ...r };
      keep(p);
      purse.look();
      setNow({ at: 'posted', p });
    } catch (err) {
      console.error('post', err);
      setNow({ at: 'failed', why: (await import('../lib/stellar')).inWords(err) });
    }
  };
  const back = async (p: Posted) => {
    setNow({ at: 'returning', p });
    try {
      const { recall } = await import('../lib/post');
      const r = await recall(await purse.open(), p.name, p.number!);
      cameBack(p.tx, r.tx);
      purse.look();
      setNow({ at: 'returned', p: { ...p, back: r.tx } });
    } catch (err) {
      setNow({ at: 'failed', why: (await import('../lib/stellar')).inWords(err) });
    }
  };
  const again = () => {
    setNow({ at: 'writing' });
    setTyped('');
    setNote('');
    top.current?.querySelector('input')?.focus();
  };
  const p = 'p' in now ? now.p : null;

  return (
    <>
      <main className={`envelope is-${now.at}`} ref={top}>
        <form className="envelope__in" onSubmit={send}>
          <h1>Send money to a website</h1>

          <div className="postage" role="radiogroup" aria-label="How much, in test dollars">
            {!locked &&
              VALUES.map((v) => (
                <button key={v} type="button" role="radio" aria-checked={v === value} aria-label={money(v)} onClick={() => setValue(v)}>
                  <Stamp value={v} seed={name} />
                </button>
              ))}
          </div>
          <div className="corner">
            <span className="corner__place">Stamp</span>
            <AnimatePresence mode="popLayout">
              <motion.div key={value} className="corner__stamp" initial={{ x: -90, y: 46, rotate: 9, scale: 0.72, opacity: 0 }} animate={{ x: 0, y: 0, rotate: 2.2, scale: 1, opacity: 1 }} exit={{ opacity: 0, scale: 0.9 }} transition={{ type: 'spring', stiffness: 300, damping: 24 }}>
                <Stamp value={value} seed={name} />
              </motion.div>
            </AnimatePresence>
            {p && (
              <motion.div className="corner__mark" initial={{ scale: 1.7, opacity: 0, rotate: -13 }} animate={{ scale: 1, opacity: 1, rotate: -9 }} transition={{ duration: 0.2, ease: [0.3, 0, 1, 0.7] }}>
                <Postmark name={p.name} tx={p.tx} at={p.at} word={p.number === null ? 'Delivered' : 'Held'} />
              </motion.div>
            )}
          </div>

          <div className="address">
            <p className="address__to">To the person who runs</p>
            <div className="address__line">
              <Typed label="Web address" value={typed} onValue={setTyped} sizes={[low ? 80 : 104, 21]} ghost={ghost} inputMode="url" enterKeyHint="next" readOnly={locked} />
            </div>
            <div className="address__line is-note">
              <span aria-hidden>For</span>
              <Typed label="What it is for. Everybody can read this. It may stay empty." value={note} onValue={setNote} sizes={[34, 19]} ghost="Invoice 1042" maxLength={80} readOnly={locked} />
            </div>
            <div className="address__say" role="status">
              <Remark typed={typed} name={name} seen={seen} claimed={claimed} unknown={unknown} refuses={refuses} odd={odd} now={now} />
            </div>
          </div>

          <div className="foot">
            <From id={purse.id} dollars={purse.dollars} />
            {seen?.site && !unknown && !refuses && <Box box={seen.site.box} />}
          </div>

          <div className="act">
            {p ? (
              <After now={now} p={p} onBack={() => void back(p)} onAgain={again} />
            ) : (
              <button className="press" type="submit" disabled={!ready || locked}>
                <svg viewBox="0 0 160 160" aria-hidden>
                  <defs>
                    <path id="ring" d="M80 80m-61 0a61 61 0 1 1 122 0a61 61 0 1 1-122 0" />
                  </defs>
                  <circle cx="80" cy="80" r="78" />
                  <circle cx="80" cy="80" r="46" className="press__in" />
                  <text>
                    <textPath href="#ring" startOffset="1%" textLength="372">
                      HELD UNTIL CALLED FOR · TEST DOLLARS ·
                    </textPath>
                  </text>
                </svg>
                <span>{now.at === 'posting' ? <i aria-label="On its way" /> : 'Post it'}</span>
              </button>
            )}
          </div>
          <AnimatePresence>
            {now.at === 'returned' && (
              <motion.div className="returned" initial={{ scale: 1.5, opacity: 0, rotate: -9 }} animate={{ scale: 1, opacity: 1, rotate: -6 }} exit={{ opacity: 0 }} transition={{ duration: 0.18, ease: [0.3, 0, 1, 0.7] }}>
                <span className="rubber">Returned to sender</span>
              </motion.div>
            )}
          </AnimatePresence>
        </form>
        <a className="peek" href="#how">
          There is a letter inside
        </a>
      </main>
      <Letter />
    </>
  );
}

function Remark({ typed, name, seen, claimed, unknown, refuses, odd, now }: { typed: string; name: string; seen: Seen | null; claimed: boolean; unknown: boolean; refuses: boolean; odd: boolean; now: Now }) {
  if (now.at === 'failed') return <p className="no">{now.why}</p>;
  if (now.at === 'posting') return <p>{now.wallet ? 'Opening a test wallet in this browser. That takes about 20 seconds, once.' : 'The network is writing it down. About 7 seconds.'}</p>;
  if (now.at === 'posted') return <p>{now.p.number === null ? <>The owner has it. It went straight to their account.</> : <>Held at the counter. It is yours until the owner calls for it.</>}</p>;
  if (now.at === 'returning') return <p>Bringing it back.</p>;
  if (now.at === 'returned') return <p>{money(now.p.amount)} is back in your wallet.</p>;
  if (!typed.trim()) return <p>Any site you know. The owner needs no wallet and no sign-up yet.</p>;
  if (!name) return <p>Keep going. It looks like example.com.</p>;
  if (unknown)
    return (
      <>
        <span className="rubber">Address unknown</span>
        <p className="no">There is no website at {name}.</p>
      </>
    );
  if (odd) return <p className="no">This address uses letters of another alphabet. It may only look like the one you know.</p>;
  if (refuses)
    return (
      <>
        <span className="rubber">Cannot deliver</span>
        <p className="no">
          {name} takes papers only from {seen!.known!.only.join(', ') || 'nobody'}, so its owner could not collect this.
        </p>
      </>
    );
  if (!seen?.site) return <p>{seen?.silent ? 'The test network is slow to answer. You can still post it.' : 'Looking it up.'}</p>;
  return claimed ? <p>The owner has called here before. Money goes straight to them, and cannot be returned.</p> : <p>Nobody has called for it yet. It will be held, and you can take it back.</p>;
}

function From({ id, dollars }: { id: string | null; dollars: number | null }) {
  return (
    <div className="from">
      <b>From</b>
      {id ? (
        <span>
          <a href={seeAccount(id)} target="_blank" rel="noreferrer">
            {cut(id, 5, 5)}
          </a>
          <br />
          <span className="num">{dollars === null ? 'a wallet in this browser' : `${money(dollars)} in test dollars`}</span>
        </span>
      ) : (
        <span>
          a test wallet,
          <br />
          made when you post
        </span>
      )}
    </div>
  );
}

/** The sorting code that machines print on real mail. Here it spells the site's Stellar address. */
function Box({ box }: { box: string }) {
  const [said, setSaid] = useState(false);
  const copy = () =>
    void navigator.clipboard.writeText(box).then(() => {
      setSaid(true);
      setTimeout(() => setSaid(false), 1500);
    });
  return (
    <button type="button" className="box" onClick={copy} title={box}>
      <svg viewBox="0 0 224 26" preserveAspectRatio="none" aria-hidden>
        {[...box].map((c, i) => {
          const n = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c);
          return <rect key={i} x={i * 4} y={n & 1 ? 0 : 8} width="1.7" height={(n & 1 ? 8 : 0) + 10 + (n & 2 ? 8 : 0)} />;
        })}
      </svg>
      <span>
        {said ? 'Copied' : 'Its Stellar address, for any wallet'} <b>{cut(box, 6, 6)}</b>
      </span>
    </button>
  );
}

function After({ now, p, onBack, onAgain }: { now: Now; p: Posted; onBack: () => void; onAgain: () => void }) {
  return (
    <motion.div className="after" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.35 }}>
      <p>
        <b>{money(p.amount)}</b> {clock(p.at)}
        <br />
        <a href={seeTx(p.back ?? p.tx)} target="_blank" rel="noreferrer">
          See it on Stellar
        </a>
      </p>
      <button type="button" className="label is-red" onClick={onAgain}>
        Write another
      </button>
      {p.number !== null && now.at !== 'returned' && (
        <button type="button" className="label" onClick={onBack} disabled={now.at === 'returning'}>
          {now.at === 'returning' ? 'One moment' : 'Return to sender'}
        </button>
      )}
    </motion.div>
  );
}
