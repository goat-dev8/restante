import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

import { forget, keep, posted, type Posted } from '../lib/drawer';
import { clock, cut, seeTx } from '../lib/world';
import { inWords } from '../lib/words';
import { Small } from '../paper/Small';
import { usePurse } from '../purse';
import './sent.css';
import { Tell } from './Tell';

type State = 'On its way' | 'Not sent' | 'Held' | 'Asleep' | 'Collected' | 'Delivered' | 'Returned';
const key = (p: Posted) => `${p.tx}/${p.name}/${p.index ?? 0}`;

/** The cabinet behind the counter, with the letters of this wallet. What it says is read from the network. */
export default function Sent() {
  const [list, setList] = useState(posted);
  const [states, setStates] = useState<Record<string, State>>({});
  const [busy, setBusy] = useState('');
  const [why, setWhy] = useState('');
  const purse = usePurse();
  const { id } = purse;
  const look = useCallback(async () => {
    const [{ clearUp, fromNetwork }, { letterTo }] = await Promise.all([import('../lib/mine'), import('../lib/post')]);
    await clearUp();
    const own = posted();
    // Letters that this wallet has sent from another browser are only on the network.
    const more = id ? await fromNetwork(id).catch(() => []) : [];
    const all = [...own, ...more.filter((m) => !own.some((p) => p.tx === m.tx && p.name === m.name))].sort(
      (a, b) => b.at - a.at,
    );
    setList(all);
    // Every letter is asked for by its own number, so nothing that others send can hide it.
    const found = await Promise.all(
      all.map(async (p): Promise<[string, State]> => {
        if (p.lost) return [key(p), 'Not sent'];
        if (p.open) return [key(p), 'On its way'];
        if (p.back) return [key(p), 'Returned'];
        if (p.number === null) return [key(p), 'Delivered'];
        const l = await letterTo(p.name, p.number);
        return [key(p), !l || l === 'asleep' ? 'Asleep' : l.back ? 'Returned' : l.theirs ? 'Collected' : 'Held'];
      }),
    );
    setStates(Object.fromEntries(found));
    return all.some((p) => p.open);
  }, [id]);
  useEffect(() => {
    document.title = 'Sent | Restante';
    let wait: ReturnType<typeof setTimeout>;
    let left = false;
    // While something is on its way, this asks again until the network has said what became of it. A silent network is no
    // reason to stop.
    const watch = async () => {
      let more = true;
      try {
        more = await look();
        if (!left) setWhy('');
      } catch (e) {
        if (!left) setWhy(inWords(e));
      }
      if (more && !left) wait = setTimeout(() => void watch(), 4000);
    };
    void watch();
    return () => {
      left = true;
      clearTimeout(wait);
    };
  }, [look]);
  const back = async (p: Posted) => {
    setBusy(key(p));
    setWhy('');
    try {
      const { recall } = await import('../lib/post');
      keep({ ...p, back: (await recall(await purse.open(), p.name, p.number!)).tx, returned: Date.now() });
      purse.look();
    } catch (e) {
      setWhy(inWords(e, 'box'));
    }
    await look().catch(() => {});
    setBusy('');
  };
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
      {list.length > 0 && (
        <ul className="cabinet__holes">
          {list.map((p) => {
            const state = states[key(p)];
            const held = state === 'Held' || state === 'Asleep';
            return (
              <li key={key(p)} className="cell">
                <div className="cell__in">
                  <Small name={p.name} amount={p.amount} note={p.note} mark={!state || held ? '' : state} />
                </div>
                <div className="cell__tag">
                  <span>
                    <b>{state ?? 'Looking'}</b> {clock(p.returned ?? p.at)}
                    {state === 'Not sent' && <>, it never arrived and nothing was paid</>}
                    {state === 'Asleep' && <>, safe, but nobody has touched this account for months</>}
                    {held && p.firm! > Date.now() && <>, promised until {clock(p.firm!)}</>}
                  </span>
                  <span className="cell__do">
                    {held && <Tell p={p} small />}
                    {held && p.from && p.from !== id && <span>from {cut(p.from)}</span>}
                    {held && !(p.firm! > Date.now()) && (!p.from || p.from === id) ? (
                      <button type="button" onClick={() => void back(p)} disabled={!!busy}>
                        {busy === key(p) ? 'One moment' : 'Take back'}
                      </button>
                    ) : state === 'Not sent' ? (
                      <button type="button" onClick={() => (forget(p), setList(posted()))}>
                        Remove
                      </button>
                    ) : (
                      !held && (
                        <a href={seeTx(p.back ?? p.tx)} target="_blank" rel="noreferrer">
                          On Stellar
                        </a>
                      )
                    )}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
