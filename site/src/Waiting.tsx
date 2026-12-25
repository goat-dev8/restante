import { useEffect, useState } from 'react';

import { CHANGED, open, settled, type Open } from './lib/open';
import { clock, seeTx } from './lib/world';

type Said = { tx: string; text: string };

/**
 * Stays with every transaction that was sent and has no answer yet, also after a reload. Nobody has to guess whether to
 * send it again.
 */
export function Waiting() {
  const [list, setList] = useState<Open[]>(open);
  const [said, setSaid] = useState<Said[]>([]);
  // Those that this page has not sent itself since it was loaded. Nobody else asks about them.
  const [left, setLeft] = useState<Open[]>(open);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const look = () => setList(open());
    window.addEventListener(CHANGED, look);
    window.addEventListener('storage', look);
    const tick = setInterval(() => open().length > 0 && setNow(Date.now()), 2000);
    return () => {
      window.removeEventListener(CHANGED, look);
      window.removeEventListener('storage', look);
      clearInterval(tick);
    };
  }, []);
  useEffect(() => {
    if (!left.length) return;
    const wait = setTimeout(() => {
      void (async () => {
        const { whatBecameOf } = await import('./lib/stellar');
        const rest: Open[] = [];
        for (const o of left) {
          const fate = await whatBecameOf(o.tx, o.until).catch(() => null);
          if (!fate || fate.state === 'waiting') {
            rest.push(o);
            continue;
          }
          settled(o.tx);
          setSaid((s) => [
            ...s,
            {
              tx: o.tx,
              text:
                fate.state === 'done'
                  ? `What you sent at ${clock(o.at)} has arrived.`
                  : `What you sent at ${clock(o.at)} did not go through. Nothing has moved.`,
            },
          ]);
        }
        setLeft([...rest]);
      })();
    }, 2500);
    return () => clearTimeout(wait);
  }, [left]);
  const slow = list.filter((o) => now - o.at > 9000);
  if (!slow.length && !said.length) return null;
  return (
    <aside className="waiting" role="status" aria-label="On its way">
      {slow.map((o) => (
        <p key={o.tx}>
          <i aria-hidden /> It was sent, and the network has not said yet whether it arrived. This page goes on asking.{' '}
          <b>Do not send it again.</b>
        </p>
      ))}
      {said.map((s) => (
        <p key={s.tx}>
          {s.text}{' '}
          <a href={seeTx(s.tx)} target="_blank" rel="noreferrer">
            See it
          </a>{' '}
          <button type="button" className="quiet" onClick={() => setSaid(said.filter((x) => x !== s))}>
            Close
          </button>
        </p>
      ))}
    </aside>
  );
}
