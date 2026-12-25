import { motion } from 'framer-motion';
import { Link } from 'react-router-dom';

import type { Posted } from '../../lib/drawer';
import { someShop } from '../../lib/names';
import { clock, cut, live, money, practice, seeTx } from '../../lib/world';
import { useCopy } from '../../paper/copy';
import { Tell } from '../Tell';
import type { Now } from './envelope';

/** Whose money it is. */
export function From({ id, dollars, onChange }: { id: string | null; dollars: number | null; onChange: () => void }) {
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
export function Box({ box, claimed }: { box: string; claimed: boolean }) {
  const { copied, copy } = useCopy();
  return (
    <button type="button" className="box" onClick={() => copy(box)} title={box}>
      <svg viewBox="0 0 224 26" preserveAspectRatio="none" aria-hidden>
        {[...box].map((c, i) => {
          const n = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c);
          return (
            <rect key={i} x={i * 4} y={n & 1 ? 0 : 8} width="1.7" height={(n & 1 ? 8 : 0) + 10 + (n & 2 ? 8 : 0)} />
          );
        })}
      </svg>
      <span>
        {copied ? 'Copied' : 'Its Stellar account:'} <b>{cut(box, 6, 6)}</b>
        {!claimed && (
          <>
            <br />
            For other apps. What they send there cannot be taken back.
          </>
        )}
      </span>
    </button>
  );
}

/** What can be done with a letter that is on its way. */
export function After({ now, p, onBack, onAgain }: { now: Now; p: Posted; onBack: () => void; onAgain: () => void }) {
  const held = p.number !== null && now.at !== 'returned';
  return (
    <motion.div
      className="after"
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.35 }}
    >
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
      {held && !p.firm && !('unsure' in now && now.unsure) && (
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
