import { useState } from 'react';

import type { Posted } from '../lib/drawer';
import { DESKS, notice } from '../lib/notice';
import { Slip } from '../paper/Slip';

/** Money that nobody knows about helps nobody. This is how the owner hears of it. */
export function Tell({ p, small = false }: { p: Posted; small?: boolean }) {
  const [open, setOpen] = useState(false);
  const [said, setSaid] = useState('');
  if (p.number === null) return null;
  const n = notice({ ...p, number: p.number });
  const copy = (what: string, text: string) =>
    void navigator.clipboard.writeText(text).then(() => {
      setSaid(what);
      setTimeout(() => setSaid(''), 1600);
    });
  const mail = (to: string) => `mailto:${to}?subject=${encodeURIComponent(n.subject)}&body=${encodeURIComponent(n.body)}`;
  return (
    <>
      <button type="button" className={small ? undefined : 'label is-red'} onClick={() => setOpen(true)}>
        Tell them
      </button>
      {open && (
        <Slip title={`Tell ${p.name}`} onClose={() => setOpen(false)}>
          <p>The owner does not know yet. Write to somebody there you already know, so that it does not look like a trick.</p>
          <a className="label is-red" href={mail('')}>
            Write an email
          </a>
          <p>
            Nobody there you know? Most sites read one of these:{' '}
            {DESKS.map((d, i) => (
              <span key={d}>
                {i > 0 && ', '}
                <a href={mail(`${d}@${p.name}`)}>
                  {d}@{p.name}
                </a>
              </span>
            ))}
            .
          </p>
          <div className="row">
            <button type="button" className="label" onClick={() => copy('text', n.body)}>
              {said === 'text' ? 'Copied' : 'Copy the text'}
            </button>
            <button type="button" className="label" onClick={() => copy('link', n.link)}>
              {said === 'link' ? 'Copied' : 'Copy the link'}
            </button>
          </div>
        </Slip>
      )}
    </>
  );
}
