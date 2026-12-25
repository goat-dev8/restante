import { motion } from 'framer-motion';

import type { Letter, Site } from '../../lib/post';
import { money, seeContract } from '../../lib/world';
import { Small } from '../../paper/Small';

/** What an account of a website holds. */
export type Pile = { name: string; site: Site; letters: Letter[]; dollars: number };

/** What lies in the pigeonhole of this address, newest on top. */
export function Hole({ name, pile }: { name: string; pile: Pile | null }) {
  const show = pile ? pile.letters.slice(0, 5).reverse() : [];
  const n = pile?.letters.length ?? 0;
  return (
    <div className="hole">
      <div className="hole__in">
        {show.map((l, i) => (
          <motion.div
            key={l.number}
            className="hole__letter"
            style={{ rotate: `${Number(BigInt(l.number) % 9n) - 4}deg`, bottom: `${8 + i * 11}%` }}
            initial={{ y: -90, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ delay: i * 0.08, type: 'spring', stiffness: 260, damping: 24 }}
          >
            <Small name={name} amount={l.amount} note={l.note} />
          </motion.div>
        ))}
        {pile && !show.length && <p>{pile.dollars > 0 ? 'No letters, only money' : 'Empty'}</p>}
      </div>
      <p className="hole__tag">
        <b>{name || 'your-site.com'}</b>
        {pile && (
          <a href={seeContract(pile.site.box)} target="_blank" rel="noreferrer">
            {n === 1 ? '1 letter' : `${n} letters`}, {money(pile.dollars)}
          </a>
        )}
      </p>
    </div>
  );
}
