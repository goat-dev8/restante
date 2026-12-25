import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';

import type { Card, Line, Rule } from '../lib/card';
import { look } from '../lib/check';
import { clock, cut, live, money, seeContract, seeTx } from '../lib/world';
import { Unsure, inWords } from '../lib/words';
import { usePurse } from '../purse';
import './card.css';
import { Copy } from '../paper/copy';
import './invoice.css';
import { Wallets } from './Wallets';

const DAY = 86_400;
type Row = { site: string; limit: string; proved: boolean };
const START: Row[] = live
  ? [{ site: '', limit: '5', proved: true }]
  : [
      { site: 'goat-dev8.github.io', limit: '5', proved: true },
      { site: 'example.org', limit: '3', proved: true },
    ];

/** A wallet for somebody you trust a little. The rule is a website that a person can read. */
export default function CardPage() {
  const purse = usePurse();
  const [cards, setCards] = useState<Card[]>([]);
  const [card, setCard] = useState<Card | null | undefined>(undefined);
  const [state, setState] = useState<{ lines: Line[]; dollars: number } | null>(null);
  const [why, setWhy] = useState('');
  const latest = useRef('');
  const read = useCallback(async (id: string) => {
    const k = await import('../lib/card');
    const [lines, dollars] = await Promise.all([k.linesOf(id), k.inCard(id)]);
    // The answer about one card may come after another was chosen.
    if (latest.current === id) setState({ lines, dollars });
  }, []);
  useEffect(() => {
    document.title = 'Card | Restante';
    void import('../lib/card').then((k) => (setCards(k.cards()), setCard(k.cards()[0] ?? null)));
  }, []);
  useEffect(() => {
    latest.current = card?.id ?? '';
    if (card) read(card.id).catch((e: unknown) => latest.current === card.id && setWhy(inWords(e)));
  }, [card, read]);
  return (
    <main className="desk">
      <h1>A card that works only where you say</h1>
      <p className="desk__lead">
        For a colleague, a script or an AI agent. The key of this card can pay the websites on it, up to a limit a day,
        and nothing else. Nobody has to watch it: the card is an account on Stellar that says no by itself.
      </p>
      {why && (
        <p className="no" role="alert">
          {why}
        </p>
      )}
      {cards.length > 0 && (cards.length > 1 || !card) && (
        <nav className="cards" aria-label="Your cards">
          {cards.map((c) => (
            <button
              key={c.id}
              type="button"
              aria-current={c.id === card?.id || undefined}
              onClick={() => (setState(null), setWhy(''), setCard(c))}
            >
              {cut(c.id, 5, 5)}
              <small>{clock(c.at)}</small>
            </button>
          ))}
        </nav>
      )}
      {card === null && (
        <Make
          onMade={(c, trouble) => {
            void import('../lib/card').then((k) => setCards(k.cards()));
            setState(null);
            setCard(c);
            setWhy(trouble);
            purse.look();
          }}
        />
      )}
      {!card && card !== undefined && (
        <Given
          onGiven={(c) => {
            void import('../lib/card').then((k) => setCards(k.cards()));
            setWhy('');
            setCard(c);
          }}
        />
      )}
      {card && (
        <Mine
          key={card.id}
          card={card}
          state={state}
          refresh={() => read(card.id).catch(() => {})}
          onNew={() => (setCard(null), setState(null), setWhy(''))}
        />
      )}
    </main>
  );
}

function Make({ onMade }: { onMade: (c: Card, trouble: string) => void }) {
  const purse = usePurse();
  const [rows, setRows] = useState(START);
  const [load, setLoad] = useState('20');
  const [busy, setBusy] = useState('');
  const [why, setWhy] = useState('');
  const [wallets, setWallets] = useState(false);
  const put = (i: number, more: Partial<Row>) => setRows(rows.map((r, k) => (k === i ? { ...r, ...more } : r)));
  const rules: Rule[] = rows.map((r) => ({
    site: look(r.site).name,
    limit: Number(r.limit),
    every: DAY,
    proved: r.proved,
  }));
  const good =
    rules.length > 0 &&
    rules.every((r) => r.site && r.limit > 0) &&
    new Set(rules.map((r) => r.site)).size === rules.length;
  const go = async (e: FormEvent) => {
    e.preventDefault();
    if (live && !purse.id) return setWallets(true);
    setWhy('');
    try {
      setBusy('Making the card');
      const who = await purse.open(Number(load));
      const k = await import('../lib/card');
      const card = await k.makeCard(who, rules);
      let trouble = '';
      if (Number(load) > 0) {
        setBusy('Putting money on it');
        // The card is there now, whatever happens to the money. So the reason goes with it to the next screen.
        await k
          .load(who, card.id, Number(load))
          .catch((err: unknown) => (trouble = `The card is made, but there is no money on it. ${inWords(err)}`));
      }
      onMade(card, trouble);
    } catch (err) {
      console.error('card', err);
      setWhy(inWords(err));
    }
    setBusy('');
  };
  return (
    <form className="make" onSubmit={(e) => void go(e)}>
      {rows.map((r, i) => (
        <fieldset key={i} className="make__row">
          <legend className="sr">Website {i + 1}</legend>
          <label className="field">
            <span>Website</span>
            <input
              value={r.site}
              onChange={(e) => put(i, { site: e.target.value })}
              placeholder="api.example.com"
              autoCapitalize="none"
              spellCheck={false}
            />
          </label>
          <label className="field">
            <span>Dollars a day</span>
            <input
              inputMode="decimal"
              value={r.limit}
              onChange={(e) => put(i, { limit: e.target.value.replace(/[^\d.]/g, '') })}
            />
          </label>
          <label className="tick">
            <input type="checkbox" checked={!r.proved} onChange={(e) => put(i, { proved: !e.target.checked })} />
            <span>also while nobody has shown its papers. That money cannot come back</span>
          </label>
          <button type="button" className="quiet" onClick={() => setRows(rows.filter((_, k) => k !== i))}>
            Remove
          </button>
          {r.site.trim() && (look(r.site).no || look(r.site).careful) && (
            <p className="no">{look(r.site).no || look(r.site).careful}</p>
          )}
        </fieldset>
      ))}
      <div className="row">
        <button
          type="button"
          className="label"
          onClick={() => setRows([...rows, { site: '', limit: '5', proved: true }])}
          disabled={rows.length >= 20}
        >
          Another website
        </button>
      </div>
      <label className="field make__load">
        <span>Dollars to put on it</span>
        <input inputMode="decimal" value={load} onChange={(e) => setLoad(e.target.value.replace(/[^\d.]/g, ''))} />
      </label>
      {why && (
        <p className="no" role="alert">
          {why}
        </p>
      )}
      <button type="submit" className="label is-red" disabled={!good || !!busy}>
        {busy || 'Make the card'}
      </button>
      {wallets && <Wallets onClose={() => setWallets(false)} />}
    </form>
  );
}

/** The other end of a card: somebody was given its two lines and wants to pay with it. */
function Given({ onGiven }: { onGiven: (c: Card) => void }) {
  const [id, setId] = useState('');
  const [key, setKey] = useState('');
  const [why, setWhy] = useState('');
  const take = async (e: FormEvent) => {
    e.preventDefault();
    try {
      onGiven((await import('../lib/card')).adopt(id.trim(), key.trim()));
    } catch (err) {
      setWhy(inWords(err));
    }
  };
  return (
    <details className="given">
      <summary>Somebody gave me a card</summary>
      <form onSubmit={(e) => void take(e)}>
        <label className="field">
          <span>Card</span>
          <input
            required
            value={id}
            onChange={(e) => setId(e.target.value)}
            placeholder="C…"
            autoComplete="off"
            spellCheck={false}
          />
        </label>
        <label className="field">
          <span>Its key. It stays in this browser</span>
          <input
            required
            type="password"
            value={key}
            onChange={(e) => setKey(e.target.value)}
            placeholder="S…"
            autoComplete="off"
            spellCheck={false}
          />
        </label>
        <button type="submit" className="label">
          Use it
        </button>
        {why && <p className="no">{why}</p>}
      </form>
    </details>
  );
}

/** The owner puts a website on a card that exists, or changes what it may pay there. */
function Another({ busy, onAdd }: { busy: boolean; onAdd: (r: Rule) => Promise<void> }) {
  const [site, setSite] = useState('');
  const [limit, setLimit] = useState('5');
  const seen = look(site);
  const add = (e: FormEvent) => {
    e.preventDefault();
    void onAdd({ site: seen.name, limit: Number(limit), every: DAY, proved: true }).then(() => setSite(''));
  };
  return (
    <details>
      <summary>Put another website on it</summary>
      <form className="use__form" onSubmit={add}>
        <label className="field">
          <span>Website to add</span>
          <input
            value={site}
            onChange={(e) => setSite(e.target.value)}
            placeholder="api.example.com"
            autoCapitalize="none"
            spellCheck={false}
          />
        </label>
        <label className="field">
          <span>Dollars a day there</span>
          <input inputMode="decimal" value={limit} onChange={(e) => setLimit(e.target.value.replace(/[^\d.]/g, ''))} />
        </label>
        <button type="submit" className="label" disabled={busy || !seen.name || !(Number(limit) > 0)}>
          {busy ? 'One moment' : 'Put it on'}
        </button>
      </form>
      {site.trim() && (seen.no || seen.careful) && <p className="no">{seen.no || seen.careful}</p>}
      <p>A website that is on it already gets the new limit. The card pays it once its owner has shown their papers.</p>
    </details>
  );
}

type Said = { mark: 'Paid' | 'Refused' | 'Not known yet'; text: string; tx?: string };

function Mine({
  card,
  state,
  refresh,
  onNew,
}: {
  card: Card;
  state: { lines: Line[]; dollars: number } | null;
  refresh: () => Promise<void>;
  onNew: () => void;
}) {
  const purse = usePurse();
  const [to, setTo] = useState('goat-dev8.github.io');
  const [amount, setAmount] = useState('2');
  const [busy, setBusy] = useState('');
  const [said, setSaid] = useState<Said | null>(null);
  const [why, setWhy] = useState('');
  const site = look(to).name;
  const run = async (what: string, work: () => Promise<unknown>) => {
    setBusy(what);
    setWhy('');
    try {
      await work();
      await refresh();
      purse.look();
    } catch (e) {
      setWhy(inWords(e));
    }
    setBusy('');
  };
  const spend = async (e: FormEvent) => {
    e.preventDefault();
    setBusy('use');
    setSaid(null);
    try {
      const k = await import('../lib/card');
      const tx = await k.useCard(await purse.open(), card, site, Number(amount));
      setSaid({ mark: 'Paid', text: `${money(Number(amount))} is in the account of ${site}.`, tx });
      await refresh();
    } catch (err) {
      setSaid({ mark: err instanceof Unsure ? 'Not known yet' : 'Refused', text: inWords(err) });
    }
    setBusy('');
  };
  return (
    <div className="mine">
      <figure className="book">
        <figcaption>
          <b>{state ? money(state.dollars) : '…'}</b>
          <a href={seeContract(card.id)} target="_blank" rel="noreferrer">
            {cut(card.id, 6, 6)}
          </a>
        </figcaption>
        <ul>
          {state?.lines.map((l) => (
            <li key={l.site}>
              <b>{l.site}</b>
              <span>
                {money(l.left)} of {money(l.limit)} left today{!l.proved && ', proved or not'}
              </span>
              <i aria-hidden style={{ '--left': l.left / l.limit } as React.CSSProperties} />
              {!card.given && (
                <button
                  type="button"
                  className="quiet"
                  disabled={!!busy}
                  onClick={() =>
                    void run(l.site, async () =>
                      (await import('../lib/card')).forbid(await purse.open(), card.id, l.site),
                    )
                  }
                >
                  {busy === l.site ? 'One moment' : 'Take off'}
                </button>
              )}
            </li>
          ))}
          {state?.lines.length === 0 && <li>No website is on this card, so it pays nobody.</li>}
        </ul>
      </figure>
      <div className="use">
        <h2>{card.given ? 'Pay with it' : 'Try to misuse it'}</h2>
        <form onSubmit={(e) => void spend(e)} className="use__form">
          <label className="field">
            <span>Pay this website with the card</span>
            <input value={to} onChange={(e) => setTo(e.target.value)} autoCapitalize="none" spellCheck={false} />
          </label>
          <label className="field">
            <span>Dollars</span>
            <input
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ''))}
            />
          </label>
          <button type="submit" className="label is-red" disabled={!!busy || !site || !(Number(amount) > 0)}>
            {busy === 'use' ? 'Asking the card' : 'Pay'}
          </button>
        </form>
        {card.given && <p>Somebody else has made this card. Only they can change it or take the money back.</p>}
        {!live && !card.given && (
          <p>Try a website that is not on it, more than is left, or example.org, whose owner has shown no papers.</p>
        )}
        <div className="use__said" role="status">
          {said && (
            <>
              <span className={`rubber ${said.mark === 'Paid' ? 'is-good' : ''}`}>{said.mark}</span>
              <p>
                {said.text}{' '}
                {said.tx && (
                  <a href={seeTx(said.tx)} target="_blank" rel="noreferrer">
                    See it on Stellar
                  </a>
                )}
              </p>
            </>
          )}
        </div>
        {!card.given && (
          <Another
            busy={!!busy}
            onAdd={(r) => run('add', async () => (await import('../lib/card')).allow(await purse.open(), card.id, r))}
          />
        )}
        <details>
          <summary>Give it to a program</summary>
          <p>
            Whoever has these two lines can use the card, and nothing else of yours. It works with x402, the way
            programs pay for web pages. The program needs no XLM, because the page pays the fee.
          </p>
          <Copy text={card.id}>Card</Copy>
          <Copy text={card.key}>Key</Copy>
          <Copy text={`CARD=${card.id} KEY=${card.key} npm run pay -- https://a-page-that-costs-money`}>
            In the code of this page
          </Copy>
        </details>
        <div className="row">
          {!card.given && (
            <button
              type="button"
              className="label"
              disabled={!!busy || !state?.dollars}
              onClick={() =>
                void run('take', async () =>
                  (await import('../lib/card')).take(await purse.open(), card.id, state!.dollars),
                )
              }
            >
              {busy === 'take' ? 'Taking it back' : 'Take the money back'}
            </button>
          )}
          <button type="button" className="quiet" onClick={onNew}>
            Make another card
          </button>
        </div>
        {why && (
          <p className="no" role="alert">
            {why}
          </p>
        )}
      </div>
    </div>
  );
}
