import { useRef, useState } from 'react';

import type { Kind } from '../lib/signer';
import { cut, live, money, seeAccount } from '../lib/world';
import { inWords } from '../lib/words';
import { Slip } from '../paper/Slip';
import { usePurse } from '../purse';
import { Copy } from '../paper/copy';
import './wallets.css';

const NAMES: Record<Kind, [string, string]> = {
  varial: ['Varial', 'The browser extension that was called Freighter'],
  albedo: ['Albedo', 'Opens a small window. Nothing to install'],
  test: ['A test wallet', 'Made in this browser, with free test dollars'],
};

/** Whose money it is. */
export function Wallets({ onClose }: { onClose: () => void }) {
  const purse = usePurse();
  const [busy, setBusy] = useState<Kind | null>(null);
  const [why, setWhy] = useState('');
  const [key, setKey] = useState('');
  const latest = useRef<Kind>(undefined);
  const take = async (k: Kind) => {
    latest.current = k;
    setBusy(k);
    setWhy('');
    try {
      await purse.use(k);
      onClose();
    } catch (e) {
      // Some wallets do not say that their window was closed. So another one may have been chosen in the meantime.
      if (latest.current !== k) return;
      setWhy(inWords(e));
      setBusy(null);
    }
  };
  const able = async () => {
    setBusy(purse.kind);
    setWhy('');
    try {
      await (await import('../lib/purse')).trust(await purse.open());
      purse.look();
    } catch (e) {
      setWhy(inWords(e));
    }
    setBusy(null);
  };
  return (
    <Slip title="Pay from" onClose={onClose}>
      {purse.id && (
        <p>
          Now:{' '}
          <a href={seeAccount(purse.id)} target="_blank" rel="noreferrer">
            {cut(purse.id, 6, 6)}
          </a>
          , {NAMES[purse.kind!][0]}
          {purse.dollars !== null && `, ${money(purse.dollars)}`}
          {purse.dollars === null && '. It cannot hold USDC yet'}
        </p>
      )}
      {purse.id && purse.dollars === null && purse.kind !== 'test' && (
        <button type="button" className="label is-red" disabled={!!busy} onClick={() => void able()}>
          {busy ? 'Waiting for your wallet' : 'Let it hold USDC'}
        </button>
      )}
      <ul className="wallets">
        {(['varial', 'albedo', 'test'] as Kind[])
          .filter((k) => !(live && k === 'test'))
          .map((k) => (
            <li key={k}>
              <button
                type="button"
                onClick={() => void take(k)}
                disabled={busy === k}
                aria-current={purse.kind === k || undefined}
              >
                <b>{NAMES[k][0]}</b>
                <span>
                  {busy === k
                    ? k === 'test'
                      ? 'Opening it. About 20 seconds'
                      : 'Waiting for your wallet'
                    : NAMES[k][1]}
                </span>
              </button>
            </li>
          ))}
      </ul>
      {why && (
        <p className="no" role="alert">
          {why}
        </p>
      )}
      {purse.kind === 'test' && (
        <>
          <p>
            The key of a test wallet stays in this browser. If you clear it, the wallet is gone, and with it every
            website it keeps.
          </p>
          {key ? (
            <Copy text={key}>Key</Copy>
          ) : (
            <button
              type="button"
              className="label"
              onClick={() => void import('../lib/purse').then((m) => setKey(m.testKey()))}
            >
              Show its key, to keep a copy
            </button>
          )}
        </>
      )}
      {purse.id && (
        <button
          type="button"
          className="quiet"
          onClick={() => {
            purse.leave();
            onClose();
          }}
        >
          Disconnect
        </button>
      )}
    </Slip>
  );
}
