import { useEffect, useState } from 'react';

import { CHANGED, open, settled, unattended, type Open } from './lib/open';
import { clock, seeTx } from './lib/world';

type Said = { tx: string; text: string };
const WHAT = {
  done: (o: Open) => `What you sent at ${clock(o.at)} has arrived.`,
  failed: (o: Open) => `What you sent at ${clock(o.at)} did not go through. Nothing has moved.`,
  never: (o: Open) => `What you sent at ${clock(o.at)} did not go through. Nothing has moved.`,
  forgotten: (o: Open) =>
    `Nobody can say any more what became of what you sent on ${clock(o.at)}, because the network forgets after a week. Look at your account before you send it again.`,
};

/**
 * Stays with every transaction that was sent and has no answer yet, also after a reload. Nobody has to guess whether to
 * send it again.
 */
export function Waiting() {
  const [list, setList] = useState<Open[]>(open);
  const [said, setSaid] = useState<Said[]>([]);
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
    let left = false;
    let wait: ReturnType<typeof setTimeout>;
    // It asks about those for which nothing else on this page is waiting: from before a reload, or given up since.
    const ask = async () => {
      const todo = unattended();
      if (todo.length) {
        const { whatBecameOf } = await import('./lib/stellar');
        for (const o of todo) {
          const fate = await whatBecameOf(o.tx, o.until).catch(() => null);
          if (left) return;
          if (!fate || fate.state === 'waiting') continue;
          settled(o.tx);
          const text = WHAT[fate.state](o);
          setSaid((s) => [...s, { tx: o.tx, text }]);
        }
      }
      wait = setTimeout(() => void ask().catch(() => {}), 2500);
    };
    wait = setTimeout(() => void ask().catch(() => {}), 2500);
    return () => {
      left = true;
      clearTimeout(wait);
    };
  }, []);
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
