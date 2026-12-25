import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

import { cameBack, posted, type Posted } from '../lib/drawer';
import { clock, seeTx } from '../lib/world';
import { Small } from '../paper/Small';
import { usePurse } from '../purse';
import './sent.css';

/** The cabinet behind the counter, with the letters this browser has posted. What it says is read from the network. */
export default function Sent() {
  const [list, setList] = useState(posted);
  const [held, setHeld] = useState<Record<string, number[]> | null>(null);
  const [busy, setBusy] = useState('');
  const [why, setWhy] = useState('');
  const purse = usePurse();
  const look = useCallback(async () => {
    const names = [...new Set(posted().filter((p) => p.number !== null && !p.back).map((p) => p.name))];
    const { heldFor } = await import('../lib/post');
    setHeld(Object.fromEntries(await Promise.all(names.map(async (n) => [n, (await heldFor(n)).map((l) => l.number)] as const))));
  }, []);
  useEffect(() => {
    document.title = 'Sent | Restante';
    look().catch(async (e: unknown) => setWhy((await import('../lib/stellar')).inWords(e)));
  }, [look]);
  const back = async (p: Posted) => {
    setBusy(p.tx);
    setWhy('');
    try {
      const { recall } = await import('../lib/post');
      cameBack(p.tx, (await recall(await purse.open(), p.name, p.number!)).tx);
      setList(posted());
      purse.look();
    } catch (e) {
      setWhy((await import('../lib/stellar')).inWords(e));
      void look().catch(() => {});
    }
    setBusy('');
  };
  const state = (p: Posted) => (p.back ? 'Returned' : p.number === null ? 'Delivered' : !held ? '' : held[p.name]?.includes(p.number) ? 'Held' : 'Collected');
  const empty = Math.max(0, 8 - list.length);
  return (
    <main className="cabinet">
      <div className="cabinet__top">
        <h1>{list.length ? 'What you have posted' : 'You have not posted anything yet'}</h1>
        {!list.length && (
          <Link className="label is-red" to="/">
            Write an envelope
          </Link>
        )}
        {why && (
          <p className="cabinet__why" role="alert">
            {why}
          </p>
        )}
      </div>
      <ul className="cabinet__holes">
        {list.map((p) => (
          <li key={p.tx} className="cell">
            <div className="cell__in">
              <Small name={p.name} amount={p.amount} note={p.note} mark={state(p) === 'Held' ? '' : state(p)} />
            </div>
            <div className="cell__tag">
              <span>
                <b>{state(p) || 'Looking'}</b> {clock(p.at)}
              </span>
              {state(p) === 'Held' ? (
                <button type="button" onClick={() => void back(p)} disabled={!!busy}>
                  {busy === p.tx ? 'One moment' : 'Take back'}
                </button>
              ) : (
                <a href={seeTx(p.back ?? p.tx)} target="_blank" rel="noreferrer">
                  On Stellar
                </a>
              )}
            </div>
          </li>
        ))}
        {Array.from({ length: empty }, (_, i) => (
          <li key={i} className="cell is-empty" aria-hidden>
            <div className="cell__in" />
          </li>
        ))}
      </ul>
    </main>
  );
}
