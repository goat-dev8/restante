import { useCallback, useEffect, useState, type FormEvent } from 'react';

import type { Card, Line, Rule } from '../lib/card';
import { readAddress } from '../lib/names';
import { cut, live, money, seeContract, seeTx } from '../lib/world';
import { usePurse } from '../purse';
import './card.css';
import { Copy } from './Collect';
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
const wordsOf = async (e: unknown) => (await import('../lib/stellar')).inWords(e);

/** A wallet for somebody you trust a little. The rule is a website that a person can read. */
export default function CardPage() {
  const purse = usePurse();
  const [card, setCard] = useState<Card | null | undefined>(undefined);
  const [state, setState] = useState<{ lines: Line[]; dollars: number } | null>(null);
  const [why, setWhy] = useState('');
  const look = useCallback(async (id: string) => {
    const k = await import('../lib/card');
    const [lines, dollars] = await Promise.all([k.linesOf(id), k.inCard(id)]);
    setState({ lines, dollars });
  }, []);
  useEffect(() => {
    document.title = 'Card | Restante';
    void import('../lib/card').then((k) => setCard(k.cards()[0] ?? null));
  }, []);
  useEffect(() => {
    if (card) look(card.id).catch(async (e: unknown) => setWhy(await wordsOf(e)));
  }, [card, look]);
  return (
    <main className="desk">
      <h1>A card that works only where you say</h1>
      <p className="desk__lead">
        For a colleague, a script or an AI agent. The key of this card can pay the websites on it, up to a limit a day, and nothing else. Nobody has to watch it: the card is an account on Stellar that says no by itself.
      </p>
      {why && (
        <p className="no" role="alert">
          {why}
        </p>
      )}
      {card === null && <Make onMade={(c) => (setCard(c), purse.look())} />}
      {card && <Mine card={card} state={state} look={() => look(card.id).catch(() => {})} onNew={() => (setCard(null), setState(null))} />}
    </main>
  );
}

function Make({ onMade }: { onMade: (c: Card) => void }) {
  const purse = usePurse();
  const [rows, setRows] = useState(START);
  const [load, setLoad] = useState('20');
  const [busy, setBusy] = useState('');
  const [why, setWhy] = useState('');
  const [wallets, setWallets] = useState(false);
  const put = (i: number, more: Partial<Row>) => setRows(rows.map((r, k) => (k === i ? { ...r, ...more } : r)));
  const rules: Rule[] = rows.map((r) => ({ site: readAddress(r.site).name, limit: Number(r.limit), every: DAY, proved: r.proved }));
  const good = rules.length > 0 && rules.every((r) => r.site && r.limit > 0) && new Set(rules.map((r) => r.site)).size === rules.length;
  const go = async (e: FormEvent) => {
    e.preventDefault();
    if (live && !purse.id) return setWallets(true);
    setWhy('');
    try {
      setBusy('Making the card');
      const who = await purse.open(Number(load));
      const k = await import('../lib/card');
      const card = await k.makeCard(who, rules);
      if (Number(load) > 0) {
        setBusy('Putting money on it');
        await k.load(who, card.id, Number(load)).catch(async (err: unknown) => setWhy(await wordsOf(err)));
      }
      onMade(card);
    } catch (err) {
      console.error('card', err);
      setWhy(await wordsOf(err));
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
            <input value={r.site} onChange={(e) => put(i, { site: e.target.value })} placeholder="api.example.com" autoCapitalize="none" spellCheck={false} />
          </label>
          <label className="field">
            <span>Dollars a day</span>
            <input inputMode="decimal" value={r.limit} onChange={(e) => put(i, { limit: e.target.value.replace(/[^\d.]/g, '') })} />
          </label>
          <label className="tick">
            <input type="checkbox" checked={!r.proved} onChange={(e) => put(i, { proved: !e.target.checked })} />
            <span>also while nobody has shown its papers. That money cannot come back</span>
          </label>
          <button type="button" className="quiet" onClick={() => setRows(rows.filter((_, k) => k !== i))}>
            Remove
          </button>
          {r.site.trim() && !readAddress(r.site).name && <p className="no">{readAddress(r.site).why}</p>}
        </fieldset>
      ))}
      <div className="row">
        <button type="button" className="label" onClick={() => setRows([...rows, { site: '', limit: '5', proved: true }])} disabled={rows.length >= 20}>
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

type Said = { mark: 'Paid' | 'Refused'; text: string; tx?: string };

function Mine({ card, state, look, onNew }: { card: Card; state: { lines: Line[]; dollars: number } | null; look: () => Promise<void>; onNew: () => void }) {
  const purse = usePurse();
  const [to, setTo] = useState('goat-dev8.github.io');
  const [amount, setAmount] = useState('2');
  const [busy, setBusy] = useState('');
  const [said, setSaid] = useState<Said | null>(null);
  const [why, setWhy] = useState('');
  const site = readAddress(to).name;
  const run = async (what: string, work: () => Promise<unknown>) => {
    setBusy(what);
    setWhy('');
    try {
      await work();
      await look();
      purse.look();
    } catch (e) {
      setWhy(await wordsOf(e));
    }
    setBusy('');
  };
  const use = async (e: FormEvent) => {
    e.preventDefault();
    setBusy('use');
    setSaid(null);
    try {
      const k = await import('../lib/card');
      const tx = await k.useCard(await purse.open(), card, site, Number(amount));
      setSaid({ mark: 'Paid', text: `${money(Number(amount))} is in the account of ${site}.`, tx });
      await look();
    } catch (err) {
      setSaid({ mark: 'Refused', text: await wordsOf(err) });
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
              <button type="button" className="quiet" disabled={!!busy} onClick={() => void run(l.site, async () => (await import('../lib/card')).forbid(await purse.open(), card.id, l.site))}>
                {busy === l.site ? 'One moment' : 'Take off'}
              </button>
            </li>
          ))}
          {state?.lines.length === 0 && <li>No website is on this card, so it pays nobody.</li>}
        </ul>
      </figure>
      <div className="use">
        <h2>Try to misuse it</h2>
        <form onSubmit={(e) => void use(e)} className="use__form">
          <label className="field">
            <span>Pay this website with the card</span>
            <input value={to} onChange={(e) => setTo(e.target.value)} autoCapitalize="none" spellCheck={false} />
          </label>
          <label className="field">
            <span>Dollars</span>
            <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ''))} />
          </label>
          <button type="submit" className="label is-red" disabled={!!busy || !site || !(Number(amount) > 0)}>
            {busy === 'use' ? 'Asking the card' : 'Pay'}
          </button>
        </form>
        {!live && <p>Try a website that is not on it, more than is left, or example.org, whose owner has shown no papers.</p>}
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
        <details>
          <summary>Give it to a program</summary>
          <p>
            Whoever has these two lines can use the card, and nothing else of yours. It works with x402, the way programs pay for web pages. The program needs no XLM, because the page pays the fee.
          </p>
          <Copy text={card.id}>Card</Copy>
          <Copy text={card.key}>Key</Copy>
          <Copy text={`CARD=${card.id} KEY=${card.key} npm run pay -- https://a-page-that-costs-money`}>In the code of this page</Copy>
        </details>
        <div className="row">
          <button type="button" className="label" disabled={!!busy || !state?.dollars} onClick={() => void run('take', async () => (await import('../lib/card')).take(await purse.open(), card.id, state!.dollars))}>
            {busy === 'take' ? 'Taking it back' : 'Take the money back'}
          </button>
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
