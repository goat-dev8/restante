import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';

import { forget, keep, posted, type Posted } from '../lib/drawer';
import { mistakenFor, readAddress, someShop } from '../lib/names';
import { clock, live, practice } from '../lib/world';
import { Unsure, inWords } from '../lib/words';
import { Postmark } from '../paper/Postmark';
import { Stamp } from '../paper/Stamp';
import { Typed } from '../paper/Typed';
import { usePurse } from '../purse';
import { Letter } from './Letter';
import { Wallets } from './Wallets';
import './write.css';
import { begun, DRAFT, type Draft, MOST, type Now, type Seen } from './write/envelope';
import { After, Box, From } from './write/Foot';
import { Postage } from './write/Postage';
import { Remark } from './write/Remark';

/** What the test market gives for the coins of a new test wallet, less what may change. */
const TEST_MONEY = 100;

const DAY = 86_400_000;
/** A sender can promise to leave the money for this long. */
const PROMISE = 30 * DAY;
/** Reserved for examples, so they belong to nobody. */
const GHOSTS = ['a-tool-you-use.example', 'free-fonts.example', 'the-choir.example'];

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
function useSize() {
  const measure = () => (innerHeight <= 700 ? 56 : innerHeight <= 840 ? 76 : 104);
  const [size, setSize] = useState(measure);
  useEffect(() => {
    const look = () => setSize(measure());
    addEventListener('resize', look);
    return () => removeEventListener('resize', look);
  }, []);
  return size;
}

/** The whole window is one envelope. Write an address on it, stick money on it, post it. */
export function Write() {
  const [params] = useSearchParams();
  const [d, setD] = useState(() => begun(params));
  const [now, setNow] = useState<Now>({ at: 'writing' });
  const put = (more: Partial<Draft>) => {
    setD((x) => ({ ...x, ...more }));
    // What went wrong with the last envelope says nothing about this one, and must not hide what does.
    setNow((n) => (n.at === 'failed' ? { at: 'writing' } : n));
  };
  const [seen, setSeen] = useState<Seen | null>(null);
  const [round, setRound] = useState(0);
  const [sure, setSure] = useState('');
  const [wallets, setWallets] = useState(false);
  const [hint, setHint] = useState(false);
  const purse = usePurse();
  const top = useRef<HTMLElement>(null);
  const read = readAddress(d.typed);
  const { name } = read;
  const ghost = useGhost(!d.typed);
  const size = useSize();
  const locked = now.at !== 'writing' && now.at !== 'failed';
  const p = 'p' in now ? now.p : null;

  useEffect(() => {
    document.title = 'Restante: send money to a website';
  }, []);
  useEffect(() => sessionStorage.setItem(DRAFT, JSON.stringify(d)), [d]);
  useEffect(() => {
    if (!name) return setSeen(null);
    let gone = false;
    setSeen({ name });
    const wait = setTimeout(() => {
      const tell = (more: Partial<Seen>) => !gone && setSeen((s) => ({ ...s!, ...more }));
      import('../lib/post')
        .then((m) => m.lookAt(name))
        .then(
          (site) => tell({ site }),
          () => tell({ site: null }),
        );
      import('../lib/dns')
        .then((m) => m.lookUp(name))
        .then(
          (known) => tell({ known }),
          () => tell({ known: null }),
        );
      import('../lib/age')
        .then((m) => m.ageOf(name))
        .then(
          (age) => tell({ age }),
          () => {},
        );
      if (!practice)
        import('../lib/toml')
          .then((m) => m.ownAccounts(name))
          .then(
            (toml) => tell({ toml }),
            () => {},
          );
    }, 320);
    return () => {
      gone = true;
      clearTimeout(wait);
    };
  }, [name, round]);

  const claimed = !!seen?.site?.keeper;
  const like = name ? mistakenFor(name) : '';
  // A test wallet begins with about this much.
  const has = purse.dollars ?? (live ? Infinity : TEST_MONEY);
  const poor = has < d.value;
  const much = d.value > MOST;
  // Somebody runs it here, and somebody else says so too.
  const torn = !!seen?.site?.record?.next;
  // Nothing can be posted until every question has its answer. No answer is not a yes.
  const good = !!seen?.site && !!seen.known?.exists && !seen.known.doubt && (seen.known.takes || claimed);
  const ready =
    !!name &&
    d.value > 0 &&
    good &&
    !('odd' in read && read.odd) &&
    ((!like && !torn) || sure === name) &&
    !poor &&
    !much;

  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (locked) return;
    if (!ready) {
      // The button is never silent: it leads to what is missing, and the line below says what that is.
      if (!name) setHint(true);
      if (!name || !d.value)
        top.current?.querySelector<HTMLInputElement>(name ? '.postage__other input' : '.address input')?.focus();
      return;
    }
    if (live && !purse.id) return setWallets(true);
    // The very same letter may be on its way, from before a reload or a dead line. Then it is asked about, not sent again.
    const twin = posted().find(
      (x) => x.open && x.name === name && x.amount === d.value && x.note === d.note.trim() && !x.index,
    );
    if (twin) {
      setNow({ at: 'posting', wallet: false });
      await import('../lib/mine').then((m) => m.clearUp()).catch(() => {});
      const known = posted().find((x) => x.tx === twin.tx && x.name === name);
      if (known?.open)
        return setNow({
          at: 'failed',
          unsure: true,
          why: `You sent exactly this on ${clock(twin.at)}, and the network has not said yet whether it arrived. So it was not sent again.`,
        });
      if (known && !known.lost) return setNow({ at: 'posted', p: known });
    }
    setNow({ at: 'posting', wallet: !purse.id });
    const until = d.firm && !claimed ? Date.now() + PROMISE : 0;
    let p: Posted = { name, amount: d.value, note: d.note.trim(), at: Date.now(), tx: '', number: null, firm: until };
    try {
      const who = await purse.open(d.value);
      setNow({ at: 'posting', wallet: false });
      const { post } = await import('../lib/post');
      // Written down before it leaves, so that a closed page or a dead line never loses it.
      const r = await post(who, name, p.amount, p.note, until, (tx, open) =>
        keep((p = { ...p, from: who.id, tx, open, at: Date.now() })),
      );
      const { open: _, ...sent } = { ...p, number: r.number, firm: r.number === null ? 0 : until };
      keep(sent);
      purse.look();
      sessionStorage.removeItem(DRAFT);
      setNow({ at: 'posted', p: sent });
    } catch (err) {
      console.error('post', err);
      const unsure = err instanceof Unsure;
      if (!unsure && p.tx) forget(p);
      purse.look();
      setNow({ at: 'failed', why: inWords(err), unsure });
    }
  };
  const back = async (p: Posted) => {
    setNow({ at: 'returning', p });
    try {
      const { recall } = await import('../lib/post');
      const r = await recall(await purse.open(), p.name, p.number!);
      const home = { ...p, back: r.tx, returned: Date.now() };
      keep(home);
      purse.look();
      setNow({ at: 'returned', p: home });
    } catch (err) {
      // It is still in the account of the website, and the page says so, unless nobody knows.
      setNow({ at: 'posted', p, why: inWords(err, 'box'), unsure: err instanceof Unsure });
    }
  };
  const again = () => {
    setNow({ at: 'writing' });
    put({ typed: '', note: '', firm: false });
    top.current?.querySelector<HTMLInputElement>('.address input')?.focus();
  };

  return (
    <>
      <main className={`envelope is-${now.at}`} ref={top}>
        <form className="envelope__in" onSubmit={send}>
          <div className="title">
            <h1>Send money to a website</h1>
            <p>{live ? 'Dollars (USDC) on Stellar' : 'Test dollars (USDC) on Stellar'}</p>
          </div>

          {!locked && <Postage d={d} name={name} put={put} />}
          <div className="corner">
            <span className="corner__place">Stamp</span>
            <AnimatePresence mode="popLayout">
              <motion.div
                key={d.free ? 'other' : d.value}
                className="corner__stamp"
                initial={{ x: -90, y: 46, rotate: 9, scale: 0.72, opacity: 0 }}
                animate={{ x: 0, y: 0, rotate: 2.2, scale: 1, opacity: 1 }}
                exit={{ opacity: 0, scale: 0.9 }}
                transition={{ type: 'spring', stiffness: 300, damping: 24 }}
              >
                <Stamp value={d.value} seed={name} />
              </motion.div>
            </AnimatePresence>
            {p && (
              <motion.div
                className="corner__mark"
                initial={{ scale: 1.7, opacity: 0, rotate: -13 }}
                animate={{ scale: 1, opacity: 1, rotate: -9 }}
                transition={{ duration: 0.2, ease: [0.3, 0, 1, 0.7] }}
              >
                <Postmark name={p.name} tx={p.tx} at={p.at} word={p.number === null ? 'Delivered' : 'Held'} />
              </motion.div>
            )}
          </div>

          <div className="address">
            <p className="address__to">To the person who runs</p>
            <div className="address__line">
              <Typed
                label="Web address"
                value={d.typed}
                onValue={(typed) => put({ typed })}
                sizes={[size, 13]}
                ghost={ghost}
                inputMode="url"
                enterKeyHint="next"
                readOnly={locked}
              />
            </div>
            <div className="address__line is-note">
              <span aria-hidden>For</span>
              <Typed
                label="What it is for. Everybody can read this. It may stay empty."
                value={d.note}
                onValue={(note) => put({ note })}
                sizes={[34, 15]}
                ghost="Thank you"
                maxLength={80}
                readOnly={locked}
              />
              <small aria-hidden>public</small>
            </div>
            {!claimed && !locked && (
              <label className="promise">
                <input type="checkbox" checked={d.firm} onChange={(e) => put({ firm: e.target.checked })} />
                <span>I will not take it back for 30 days</span>
              </label>
            )}
            <div className="address__say" role="status">
              <Remark
                hint={hint}
                typed={d.typed}
                read={read}
                seen={seen}
                claimed={claimed}
                like={like}
                sure={sure === name}
                poor={poor ? has : null}
                much={much}
                now={now}
                onSure={() => setSure(name)}
                onRetry={() => setRound(round + 1)}
                onName={() => put({ typed: someShop() })}
              />
            </div>
          </div>

          <div className="foot">
            <From id={purse.id} dollars={purse.dollars} onChange={() => setWallets(true)} />
            {good && seen?.site && <Box box={seen.site.box} claimed={claimed} />}
          </div>

          <div className="act">
            {p ? (
              <After now={now} p={p} onBack={() => void back(p)} onAgain={again} />
            ) : (
              <button
                className="press"
                type="submit"
                disabled={locked || (now.at === 'failed' && now.unsure)}
                aria-disabled={!ready}
              >
                <svg viewBox="0 0 160 160" aria-hidden>
                  <defs>
                    <path id="ring" d="M80 80m-61 0a61 61 0 1 1 122 0a61 61 0 1 1-122 0" />
                  </defs>
                  <circle cx="80" cy="80" r="78" />
                  <circle cx="80" cy="80" r="46" className="press__in" />
                  <text>
                    <textPath href="#ring" startOffset="1%" textLength="372">
                      {live ? 'HELD UNTIL CALLED FOR · POSTE RESTANTE ·' : 'HELD UNTIL CALLED FOR · TEST DOLLARS ·'}
                    </textPath>
                  </text>
                </svg>
                <span>{now.at === 'posting' ? <i aria-label="On its way" /> : 'Post it'}</span>
              </button>
            )}
          </div>
          <AnimatePresence>
            {now.at === 'returned' && (
              <motion.div
                className="returned"
                initial={{ scale: 1.5, opacity: 0, rotate: -9 }}
                animate={{ scale: 1, opacity: 1, rotate: -6 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18, ease: [0.3, 0, 1, 0.7] }}
              >
                <span className="rubber">Returned to sender</span>
              </motion.div>
            )}
          </AnimatePresence>
        </form>
        {!practice && (
          <a className="peek" href="#how">
            How it works
          </a>
        )}
      </main>
      {wallets && <Wallets onClose={() => setWallets(false)} />}
      {!practice && <Letter />}
    </>
  );
}
