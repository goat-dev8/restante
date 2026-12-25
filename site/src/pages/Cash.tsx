import { useEffect, useRef, useState } from 'react';

import type { Anchor, CashState } from '../lib/anchor';
import { cut, live, money, shelf, world } from '../lib/world';
import { Unsure, inWords } from '../lib/words';
import { usePurse } from '../purse';

/** `paid` is the transaction with the money, from the moment it leaves. `sure`: it has arrived. */
type Open = { id: string; token: string; url: string; amount: number; paid?: string; at?: number; sure?: boolean };
const spot = (name: string) => shelf(`cash.${name}`);
const kept = (name: string): Open | null => {
  try {
    return JSON.parse(sessionStorage.getItem(spot(name)) ?? 'null') as Open | null;
  } catch {
    return null;
  }
};
/** States in which nothing more will happen (SEP-24). */
const OVER = ['completed', 'refunded', 'expired', 'error', 'no_market', 'too_small', 'too_large'];

/** From the account of a website to a bank. The website logs in as itself, and its owner signs for it. */
export function Cash({
  name,
  box,
  dollars,
  onChange,
}: {
  name: string;
  box: string;
  dollars: number;
  onChange: () => void;
}) {
  const purse = usePurse();
  const [amount, setAmount] = useState(String(Math.min(5, Math.floor(dollars))));
  const [job, setJob] = useState(() => kept(name));
  const [state, setState] = useState<CashState | null>(null);
  const [busy, setBusy] = useState('');
  const [why, setWhy] = useState('');
  const anchor = useRef<Anchor>(undefined);
  const put = (j: Open | null) => {
    if (j) sessionStorage.setItem(spot(name), JSON.stringify(j));
    else sessionStorage.removeItem(spot(name));
    setJob(j);
  };
  const find = async () => (anchor.current ??= await (await import('../lib/anchor')).findAnchor(world.anchor));

  useEffect(() => {
    if (!job) return setState(null);
    let wait: ReturnType<typeof setTimeout>;
    let gone = false;
    const look = async () => {
      const s = await (await import('../lib/anchor')).cashState(await find(), job.token, job.id).catch(() => null);
      if (gone) return;
      if (s) setState(s);
      if (!s || !OVER.includes(s.status)) wait = setTimeout(() => void look(), 4000);
    };
    void look();
    return () => {
      gone = true;
      clearTimeout(wait);
    };
  }, [job]);

  // The money has left, and then the page was closed or the line went dead. Nothing is sent again before this is known.
  const paid = job && !job.sure && busy !== 'send' ? job.paid : undefined;
  useEffect(() => {
    if (!paid) return;
    let gone = false;
    let wait: ReturnType<typeof setTimeout>;
    const ask = async () => {
      const j = kept(name);
      const { whatBecameOf } = await import('../lib/stellar');
      // It is good for a minute and a half.
      const fate = await whatBecameOf(paid, Math.floor((j?.at ?? 0) / 1000) + 120).catch(() => null);
      if (gone || j?.paid !== paid) return;
      if (fate?.state === 'failed' || fate?.state === 'never') {
        put({ ...j, paid: undefined });
        setWhy('Your payment to the cash desk did not go through. Nothing has moved.');
      } else if (fate && fate.state !== 'waiting') {
        put({ ...j, sure: true });
        onChange();
      } else wait = setTimeout(() => void ask(), 3000);
    };
    void ask();
    return () => {
      gone = true;
      clearTimeout(wait);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paid]);

  const start = async () => {
    // Opened at once, because browsers do not let a page open a window later on.
    const win = window.open('about:blank', '_blank', 'width=520,height=760');
    // The desk must not be able to change this page through its window.
    if (win) win.opener = null;
    setBusy('start');
    setWhy('');
    try {
      const m = await import('../lib/anchor');
      const a = await find();
      const token = await m.logIn(a, box, await purse.open());
      const c = await m.cashOut(a, token, box, Number(amount));
      if (win) win.location.href = c.url;
      put({ id: c.id, token, url: c.url, amount: Number(amount) });
    } catch (e) {
      win?.close();
      setWhy(inWords(e, 'box'));
    }
    setBusy('');
  };
  const send = async () => {
    if (!job || !state) return;
    setBusy('send');
    setWhy('');
    try {
      const [{ payDesk }, who] = await Promise.all([import('../lib/anchor'), purse.open()]);
      // Written down before it leaves, so that a reload in the middle never offers to pay again.
      const tx = await payDesk(who, name, state, (tx) => put({ ...job, paid: tx, at: Date.now() }));
      put({ ...job, paid: tx, sure: true });
      onChange();
    } catch (e) {
      if (!(e instanceof Unsure)) put({ ...job, paid: undefined });
      setWhy(inWords(e, 'box'));
    }
    setBusy('');
  };

  return (
    <details open={!!job}>
      <summary>Pay out to a bank</summary>
      {!job && (
        <>
          <p>
            Through a cash desk that takes dollars on Stellar,{' '}
            {live
              ? world.anchor
              : 'here the one the Stellar foundation keeps for tests. It takes up to $10 and pays out nothing real'}
            . {name} logs in there as itself, and you sign for it.
          </p>
          <div className="row">
            <label className="field">
              <span>Dollars</span>
              <input
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ''))}
              />
            </label>
            <button
              type="button"
              className="label"
              disabled={!!busy || !(Number(amount) > 0) || Number(amount) > dollars}
              onClick={() => void start()}
            >
              {busy ? 'Logging in' : 'Go to the cash desk'}
            </button>
          </div>
        </>
      )}
      {job && (
        <div role="status" className="own__cash">
          {!state && <p>Asking the cash desk.</p>}
          {state?.status === 'incomplete' && (
            <p>
              Say in its own window where the money should go. This page does not see what you write there.{' '}
              <a href={job.url} target="_blank" rel="noreferrer">
                Open it again
              </a>
            </p>
          )}
          {state?.status === 'pending_user_transfer_start' && !job.paid && (
            <>
              <p>
                It waits for <b>{money(state.amount)}</b> from {name}, at {cut(state.to, 5, 5)}.
                {state.amount !== job.amount &&
                  ` You asked for ${money(job.amount)}, so look at the form again before you send.`}
              </p>
              <button
                type="button"
                className="label is-red"
                disabled={!!busy || state.amount > dollars}
                onClick={() => void send()}
              >
                {busy ? 'Paying' : `Send it ${money(state.amount)}`}
              </button>
            </>
          )}
          {state &&
            !OVER.includes(state.status) &&
            state.status !== 'incomplete' &&
            (job.paid || state.status !== 'pending_user_transfer_start') && (
              <p>
                {job.paid && !job.sure
                  ? 'Your money is on its way to the cash desk.'
                  : 'The cash desk has it and is paying it out.'}
              </p>
            )}
          {state?.status === 'completed' && (
            <p>
              <span className="rubber is-good">Paid out</span> {state.out && `${state.out} went to the bank.`}
            </p>
          )}
          {state && OVER.includes(state.status) && state.status !== 'completed' && (
            <p className="no">The cash desk stopped: {state.message || state.status.replaceAll('_', ' ')}.</p>
          )}
          <div className="row">
            {state?.more && (
              <a href={state.more} target="_blank" rel="noreferrer">
                What the cash desk says
              </a>
            )}
            {(!job.paid || (state && OVER.includes(state.status))) && (
              <button type="button" className="quiet" onClick={() => put(null)}>
                {state && OVER.includes(state.status) ? 'Done' : 'Stop'}
              </button>
            )}
          </div>
        </div>
      )}
      {why && (
        <p className="no" role="alert">
          {why}
        </p>
      )}
    </details>
  );
}
