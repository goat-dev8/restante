import { useState } from 'react';

import type { Posted } from '../lib/drawer';
import { DESKS, notice, onGithub } from '../lib/notice';
import { useCopy } from '../paper/copy';
import { Slip } from '../paper/Slip';

/** Money that nobody knows about helps nobody. This is how the owner hears of it. */
export function Tell({ p, small = false }: { p: Posted; small?: boolean }) {
  const [open, setOpen] = useState(false);
  const { copied, copy } = useCopy();
  if (p.number === null) return null;
  const n = notice({ ...p, number: p.number });
  const github = onGithub(p.name);
  const mail = (to: string) =>
    `mailto:${to}?subject=${encodeURIComponent(n.subject)}&body=${encodeURIComponent(n.body)}`;
  return (
    <>
      <button type="button" className={small ? undefined : 'label is-red'} onClick={() => setOpen(true)}>
        Tell them
      </button>
      {open && (
        <Slip title={`Tell ${p.name}`} onClose={() => setOpen(false)}>
          <p>
            The owner does not know yet. Write to somebody there you already know, so that it does not look like a
            trick.
          </p>
          <a className="label is-red" href={mail('')}>
            Write an email
          </a>
          {github ? (
            <p>
              Nobody there you know? This page belongs to{' '}
              <a href={`https://github.com/${github}`} target="_blank" rel="noreferrer">
                {github} on GitHub
              </a>
              . Look there for the way they like to be asked.
            </p>
          ) : (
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
          )}
          <div className="row">
            <button type="button" className="label" onClick={() => copy(n.body, 'text')}>
              {copied === 'text' ? 'Copied' : 'Copy the text'}
            </button>
            <button type="button" className="label" onClick={() => copy(n.link, 'link')}>
              {copied === 'link' ? 'Copied' : 'Copy the link'}
            </button>
          </div>
        </Slip>
      )}
    </>
  );
}
