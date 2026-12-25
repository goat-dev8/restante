import { motion } from 'framer-motion';

import type { Papers } from '../lib/papers';
import { cut } from '../lib/world';
import { Engraving } from '../paper/Stamp';
import './papers.css';

/** The certificate, the way papers look when somebody holds them up at a counter. Every line is read from the real one. */
export function PapersCard({ papers, mark = '', no = false }: { papers: Papers; mark?: string; no?: boolean }) {
  const day = (d: Date) =>
    d.toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  return (
    <motion.figure
      className="papers"
      initial={{ y: 50, opacity: 0, rotate: 3 }}
      animate={{ y: 0, opacity: 1, rotate: -1.2 }}
      transition={{ type: 'spring', stiffness: 210, damping: 22 }}
    >
      <div className="papers__back">
        <Engraving seed={papers.name} />
      </div>
      <figcaption>Certificate of a website</figcaption>
      <b
        className="papers__name"
        style={{ fontSize: `clamp(17px, ${(150 / Math.max(8, papers.name.length)).toFixed(1)}cqi, 46px)` }}
      >
        {papers.name}
      </b>
      <dl>
        <div>
          <dt>Vouched for by</dt>
          <dd>{papers.issuer}</dd>
        </div>
        <div>
          <dt>Good from</dt>
          <dd>{day(papers.from)}</dd>
        </div>
        <div>
          <dt>Until</dt>
          <dd>{day(papers.until)}</dd>
        </div>
        <div>
          <dt>Number</dt>
          <dd>{cut(papers.serial, 10, 8)}</dd>
        </div>
      </dl>
      {mark && <span className={`rubber papers__mark ${no ? '' : 'is-good'}`}>{mark}</span>}
    </motion.figure>
  );
}
