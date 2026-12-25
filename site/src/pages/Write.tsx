import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

import type { Age } from '../lib/age';
import type { Known } from '../lib/dns';
import { forget, keep, type Posted } from '../lib/drawer';
import { mistakenFor, readAddress, someShop } from '../lib/names';
import type { Site } from '../lib/post';
import { clock, cut, live, money, practice, seeTx, shelf } from '../lib/world';
import { Unsure, inWords } from '../lib/words';
import { useCopy } from '../paper/copy';
import { Postmark } from '../paper/Postmark';
import { Stamp, VALUES } from '../paper/Stamp';
import { Typed } from '../paper/Typed';
import { usePurse } from '../purse';
import { Letter } from './Letter';
import { Tell } from './Tell';
import { Wallets } from './Wallets';
import './write.css';

type Now = { at: 'writing' } | { at: 'posting'; wallet: boolean } | { at: 'posted'; p: Posted; why?: string } | { at: 'returning'; p: Posted } | { at: 'returned'; p: Posted } | { at: 'failed'; why: string; unsure?: boolean };
/** What is known about the website. The two that decide whether it can be paid say so when they could not be asked. */
type Seen = { name: string; site?: Site | null; known?: Known | null; age?: Age | null; toml?: string | null };

/** What the test market gives for the coins of a new test wallet, less what may change. */
const TEST_MONEY = 100;

const DAY = 86_400_000;
/** A sender can promise to leave the money for this long. */
const PROMISE = 30 * DAY;
/** The most that fits on a stamp. */
const MOST = 99_999.99;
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

/** An envelope that somebody began stays written while they look at another page. */
const DRAFT = shelf('draft');
type Draft = { typed: string; note: string; other: string; free: boolean; value: number; firm: boolean };
function begun(params: URLSearchParams): Draft {
  const asked = Number(params.get('amount'));
  const amount = asked >= 0.01 && asked <= MOST ? Math.floor(asked * 100 + 1e-6) / 100 : 0;
  const none: Draft = { typed: params.get('to') ?? '', note: params.get('note') ?? '', value: amount || 5, free: !!amount && !VALUES.includes(amount as 5), other: amount && !VALUES.includes(amount as 5) ? String(amount) : '', firm: false };
  if (none.typed || none.note || amount) return none;
  try {
    return { ...none, ...(JSON.parse(sessionStorage.getItem(DRAFT) ?? '{}') as Partial<Draft>) };
  } catch {
    return none;
  }
}

/** The whole window is one envelope. Write an address on it, stick money on it, post it. */
export function Write() {
  const [params] = useSearchParams();
  const [d, setD] = useState(() => begun(params));
  const put = (more: Partial<Draft>) => setD((x) => ({ ...x, ...more }));
  const [now, setNow] = useState<Now>({ at: 'writing' });
  const [seen, setSeen] = useState<Seen | null>(null);
  const [round, setRound] = useState(0);
  const [sure, setSure] = useState('');
  const [wallets, setWallets] = useState(false);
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
      import('../lib/post').then((m) => m.lookAt(name)).then((site) => tell({ site }), () => tell({ site: null }));
      import('../lib/dns').then((m) => m.lookUp(name)).then((known) => tell({ known }), () => tell({ known: null }));
      import('../lib/age').then((m) => m.ageOf(name)).then((age) => tell({ age }), () => {});
      if (!practice) import('../lib/toml').then((m) => m.ownAccounts(name)).then((toml) => tell({ toml }), () => {});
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
  const good = !!seen?.site && !!seen.known?.exists && (seen.known.takes || claimed);
  const ready = !!name && d.value > 0 && good && !('odd' in read && read.odd) && ((!like && !torn) || sure === name) && !poor && !much;

  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (!ready || locked || (now.at === 'failed' && now.unsure)) return;
    if (live && !purse.id) return setWallets(true);
    setNow({ at: 'posting', wallet: !purse.id });
    const until = d.firm && !claimed ? Date.now() + PROMISE : 0;
    let p: Posted = { name, amount: d.value, note: d.note.trim(), at: Date.now(), tx: '', number: null, firm: until };
    try {
      const who = await purse.open(d.value);
      setNow({ at: 'posting', wallet: false });
      const { post } = await import('../lib/post');
      // Written down before it leaves, so that a closed page or a dead line never loses it.
      const r = await post(who, name, p.amount, p.note, until, (tx, open) => keep((p = { ...p, from: who.id, tx, open, at: Date.now() })));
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
      // It is still in the account of the website, and the page says so.
      setNow({ at: 'posted', p, why: inWords(err, 'box') });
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
              <motion.div key={d.free ? 'other' : d.value} className="corner__stamp" initial={{ x: -90, y: 46, rotate: 9, scale: 0.72, opacity: 0 }} animate={{ x: 0, y: 0, rotate: 2.2, scale: 1, opacity: 1 }} exit={{ opacity: 0, scale: 0.9 }} transition={{ type: 'spring', stiffness: 300, damping: 24 }}>
                <Stamp value={d.value} seed={name} />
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
              <Typed label="Web address" value={d.typed} onValue={(typed) => put({ typed })} sizes={[size, 13]} ghost={ghost} inputMode="url" enterKeyHint="next" readOnly={locked} />
            </div>
            <div className="address__line is-note">
              <span aria-hidden>For</span>
              <Typed label="What it is for. Everybody can read this. It may stay empty." value={d.note} onValue={(note) => put({ note })} sizes={[34, 15]} ghost="Invoice 1042" maxLength={80} readOnly={locked} />
              <small aria-hidden>public</small>
            </div>
            {!claimed && !locked && (
              <label className="promise">
                <input type="checkbox" checked={d.firm} onChange={(e) => put({ firm: e.target.checked })} />
                <span>I promise to leave it for 30 days</span>
              </label>
            )}
            <div className="address__say" role="status">
              <Remark typed={d.typed} read={read} seen={seen} claimed={claimed} like={like} sure={sure === name} poor={poor ? has : null} much={much} now={now} onSure={() => setSure(name)} onRetry={() => setRound(round + 1)} onName={() => put({ typed: someShop() })} />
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
              <button className="press" type="submit" disabled={!ready || locked || (now.at === 'failed' && now.unsure)}>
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
              <motion.div className="returned" initial={{ scale: 1.5, opacity: 0, rotate: -9 }} animate={{ scale: 1, opacity: 1, rotate: -6 }} exit={{ opacity: 0 }} transition={{ duration: 0.18, ease: [0.3, 0, 1, 0.7] }}>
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

/** A small sheet of stamps to choose from, with a blank one for any other amount. */
function Postage({ d, name, put }: { d: Draft; name: string; put: (d: Partial<Draft>) => void }) {
  const all = [...VALUES, 0] as const;
  const at = d.free ? all.length - 1 : VALUES.indexOf(d.value as 5);
  const choose = (i: number) => (all[i] ? put({ free: false, value: all[i] }) : put({ free: true, value: Number(d.other) || 0 }));
  const move = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step || (e.target as HTMLElement).tagName === 'INPUT') return;
    e.preventDefault();
    const to = (at + step + all.length) % all.length;
    choose(to);
    e.currentTarget.querySelectorAll<HTMLButtonElement>('[role=radio]')[to]?.focus();
  };
  return (
    <div className="postage" role="radiogroup" aria-label={`How much, in ${live ? '' : 'test '}dollars`} onKeyDown={move}>
      {all.map((v, i) => (
        <button key={v} type="button" role="radio" aria-checked={i === at} tabIndex={i === Math.max(0, at) ? 0 : -1} aria-label={v ? money(v) : 'Another amount'} onClick={() => choose(i)}>
          <Stamp value={v} seed={name} />
        </button>
      ))}
      {d.free && (
        <label className="postage__other">
          <span aria-hidden>$</span>
          <input
            aria-label="How much, in dollars"
            inputMode="decimal"
            autoFocus={!d.other}
            value={d.other}
            placeholder="0.00"
            onChange={(e) => {
              const v = e.target.value.replace(',', '.').replace(/[^\d.]/g, '');
              if (/^\d{0,8}(\.\d{0,2})?$/.test(v)) put({ other: v, value: Number(v) || 0 });
            }}
          />
        </label>
      )}
    </div>
  );
}

type RemarkProps = { typed: string; read: ReturnType<typeof readAddress>; seen: Seen | null; claimed: boolean; like: string; sure: boolean; poor: number | null; much: boolean; now: Now; onSure: () => void; onRetry: () => void; onName: () => void };

/** One answer at a time to: can I pay this, and what will happen? */
function Remark({ typed, read, seen, claimed, like, sure, poor, much, now, onSure, onRetry, onName }: RemarkProps) {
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
  if (now.at === 'posting') return <p>{now.wallet ? 'Opening a test wallet in this browser. That takes about 15 seconds, once.' : 'The network is writing it down. A few seconds.'}</p>;
  if (now.at === 'posted' && now.why) return <p className="no">{now.why} The letter is still in the account of the website.</p>;
  if (now.at === 'posted') {
    if (now.p.number === null) return <p>It is theirs. The owner of this website has shown their papers here before.</p>;
    return <p>{now.p.firm ? `It is in the account of the website, and you promised to leave it there until ${day(now.p.firm)}.` : 'It is in the account of the website. You can take it back until the owner shows their papers.'} They do not know yet, so tell them.</p>;
  }
  if (now.at === 'returning') return <p>Bringing it back.</p>;
  if (now.at === 'returned') return <p>{money(now.p.amount)} is back in your wallet.</p>;
  if (!typed.trim())
    return (
      <p>
        For the people behind something you use, or anybody whose address you know and whose account you do not. They need no wallet yet.{' '}
        {practice ? (
          <button type="button" className="quiet" onClick={onName}>
            Give me a name
          </button>
        ) : <Link to="/many">Thank everybody in your package.json</Link>}
        {!practice && !live && (
          <>
            {' '}
            or <a href={`/practice/?to=${someShop()}&note=Invoice%207`}>try both sides in a minute</a>
          </>
        )}
        .
      </p>
    );
  if (!read.name) return <p className={read.why.startsWith('Keep') ? '' : 'no'}>{read.why}</p>;
  const { name, shown, odd } = read as Extract<typeof read, { shown: string }>;
  if (odd) return bad('Cannot deliver', `${shown} uses letters of another alphabet that look like ours. It may not be the one you know.`);
  if (seen?.known && !seen.known.exists) return bad('Address unknown', `There is no website at ${shown}.`);
  if (seen?.known && !seen.known.takes && !claimed) return bad('Cannot deliver', `${shown} takes certificates only from ${seen.known.only.join(', ') || 'nobody'}, so its owner could not collect this.`);
  if (seen?.known === null || seen?.site === null)
    return (
      <p className="no">
        {seen.known === null ? 'The public name service' : 'The Stellar network'} did not answer, so nobody knows yet whether {shown} can be paid.{' '}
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
          <b>Two people say that they run {shown}.</b> Somebody may have broken into it. It is settled on {clock(Number(seen.site.record!.at) * 1000)}, so better wait.{' '}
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
        <p>{claimed ? 'The owner has shown their papers here. Money is theirs at once, and cannot be taken back.' : 'Nobody has collected here yet. The money waits in the account of the website, and you can take it back.'}</p>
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
          {seen.age && (young ? `Careful: ${seen.age.name} was registered only ${ago(seen.age.since)} ago.` : `Registered since ${seen.age.since.getFullYear()}.`)}
        </p>
      )}
      {much && <p className="no">No more than {money(MOST)} fits on one envelope.</p>}
      {poor !== null && !much && <p className="no">There is only {money(Math.floor(poor * 100) / 100)} in {live ? 'this' : 'the test'} wallet.</p>}
    </>
  );
}

const day = (t: number) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
const ago = (d: Date) => {
  const n = Math.max(1, Math.round((Date.now() - d.getTime()) / DAY));
  return n === 1 ? 'one day' : `${n} days`;
};

function From({ id, dollars, onChange }: { id: string | null; dollars: number | null; onChange: () => void }) {
  return (
    <div className="from">
      <b>From</b>
      <span>
        {id ? cut(id, 5, 5) : live ? 'no wallet yet' : 'a test wallet, made when you post'}
        <br />
        {id && <span className="num">{dollars === null ? 'no dollars yet' : money(dollars)}, </span>}
        <button type="button" onClick={onChange}>
          {id ? 'change' : 'use my own'}
        </button>
      </span>
    </div>
  );
}

/** The sorting code that machines print on real mail. Here it spells the Stellar account of the website. */
function Box({ box, claimed }: { box: string; claimed: boolean }) {
  const { copied, copy } = useCopy();
  return (
    <button type="button" className="box" onClick={() => copy(box)} title={box}>
      <svg viewBox="0 0 224 26" preserveAspectRatio="none" aria-hidden>
        {[...box].map((c, i) => {
          const n = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c);
          return <rect key={i} x={i * 4} y={n & 1 ? 0 : 8} width="1.7" height={(n & 1 ? 8 : 0) + 10 + (n & 2 ? 8 : 0)} />;
        })}
      </svg>
      <span>
        {copied ? 'Copied' : 'The website’s own Stellar account'} <b>{cut(box, 6, 6)}</b>
        {!claimed && (
          <>
            <br />
            Sent there by another app, money cannot come back.
          </>
        )}
      </span>
    </button>
  );
}

function After({ now, p, onBack, onAgain }: { now: Now; p: Posted; onBack: () => void; onAgain: () => void }) {
  const held = p.number !== null && now.at !== 'returned';
  return (
    <motion.div className="after" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.35 }}>
      <p>
        <b>{money(p.amount)}</b> {clock(p.returned ?? p.at)}
        <br />
        <a href={seeTx(p.back ?? p.tx)} target="_blank" rel="noreferrer">
          See it on Stellar
        </a>
        {held && (
          <>
            {' or '}
            <Link to={`/letter/${p.name}/${p.number}`}>its own page</Link>
          </>
        )}
      </p>
      {held ? (
        <Tell p={p} />
      ) : (
        <button type="button" className="label is-red" onClick={onAgain}>
          Write another
        </button>
      )}
      {held && !p.firm && (
        <button type="button" className="label" onClick={onBack} disabled={now.at === 'returning'}>
          {now.at === 'returning' ? 'One moment' : 'Return to sender'}
        </button>
      )}
      {held && practice && (
        <Link className="label is-red" to={`/collect?for=${p.name}`}>
          Now be the owner
        </Link>
      )}
      {held && !practice && !live && (
        <a className="label" href={`/practice/?to=${someShop()}&amount=${p.amount}&note=${encodeURIComponent(p.note)}`}>
          See the owner’s side
        </a>
      )}
      {held && (
        <button type="button" className="quiet" onClick={onAgain}>
          Write another
        </button>
      )}
    </motion.div>
  );
}
