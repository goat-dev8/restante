import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';

import type { Letter } from '../lib/post';
import { readRound } from '../lib/round';
import { live, money } from '../lib/world';
import './invoice.css';
import './many.css';

type State = Letter | 'none' | 'asleep' | 'silent';

/**
 * All letters of one round behind one link, for a README or a discussion. The link only says which letters. What is in
 * them, and whether they are still there, is read from the network.
 */
export default function RoundPage() {
  const { hash } = useLocation();
  const list = useMemo(() => readRound(hash), [hash]);
  const [states, setStates] = useState<Record<string, State>>({});
  useEffect(() => {
    document.title = 'A round of letters | Restante';
    let left = false;
    const todo = [...list];
    for (let i = 0; i < Math.min(6, todo.length); i++)
      void (async () => {
        const { letterTo } = await import('../lib/post');
        for (let l = todo.shift(); l && !left; l = todo.shift()) {
          const { name, number } = l;
          const s = await letterTo(name, number).then(
            (x): State => x ?? 'none',
            (): State => 'silent',
          );
          if (!left) setStates((all) => ({ ...all, [name + number]: s }));
        }
      })();
    return () => {
      left = true;
    };
  }, [list]);
  const known = list.flatMap((l) => {
    const s = states[l.name + l.number];
    return typeof s === 'object' && s.dollars ? [s] : [];
  });
  const waiting = known.filter((l) => !l.back && !l.theirs);
  const sum = waiting.reduce((n, l) => n + l.amount, 0);
  /** Everything was looked at, and nothing is there for anybody. */
  const over = !waiting.length && list.every((l) => (states[l.name + l.number] ?? 'silent') !== 'silent');
  if (!list.length)
    return (
      <main className="desk">
        <h1>There are no letters in this link</h1>
        <p className="desk__lead">It may have been cut off. Ask whoever gave it to you for the whole one.</p>
        <Link className="label is-red" to="/collect">
          Look for your own website
        </Link>
      </main>
    );
  return (
    <main className="desk">
      <h1>{waiting.length ? `${money(sum)} is waiting for the people behind these pages` : 'A round of letters'}</h1>
      {over ? (
        <p className="desk__lead">
          Nothing is waiting here now. What was, has been collected or taken back. Somebody may have written to your
          page all the same: <Link to="/collect">look for it</Link>.
        </p>
      ) : (
        <p className="desk__lead">
          Somebody uses their work and has sent each of them a letter. Is one of these pages yours? Then open it: you
          show that you run the page, and the money is in an account of your own. Nobody will ask you for a password, a
          fee or a card.
          {!live && ' This is a trial on the test network of Stellar, so the dollars are worth nothing.'}
        </p>
      )}
      <table className="ledger">
        <thead>
          <tr>
            <th>Page</th>
            <th>For</th>
            <th>Now</th>
            <th>Amount</th>
          </tr>
        </thead>
        <tbody>
          {list.map(({ name, number }) => {
            const s = states[name + number];
            const l = typeof s === 'object' ? s : null;
            return (
              <tr key={name + number} className={l?.theirs ? 'is-done' : ''}>
                <td>
                  <Link to={`/letter/${name}/${number}`}>{name}</Link>
                </td>
                <td>{l?.note}</td>
                <td>
                  {!s && 'looking'}
                  {s === 'none' && 'there is no such letter'}
                  {s === 'silent' && 'the network did not answer'}
                  {s === 'asleep' && 'asleep, but safe'}
                  {l &&
                    (l.back ? (
                      'taken back'
                    ) : l.theirs ? (
                      'collected'
                    ) : (
                      <Link to={`/collect?for=${name}`}>It is mine</Link>
                    ))}
                </td>
                <td className="num">{l && (l.dollars ? money(l.amount) : 'no dollars')}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p>
        This page takes the letters from its link and the rest from the network. It does not know who made the link.
      </p>
    </main>
  );
}
