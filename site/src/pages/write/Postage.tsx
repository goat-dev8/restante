import type { KeyboardEvent } from 'react';

import { live, money } from '../../lib/world';
import { Stamp, VALUES } from '../../paper/Stamp';
import type { Draft } from './envelope';

/** A small sheet of stamps to choose from, with a blank one for any other amount. */
export function Postage({ d, name, put }: { d: Draft; name: string; put: (d: Partial<Draft>) => void }) {
  const all = [...VALUES, 0] as const;
  const at = d.free ? all.length - 1 : VALUES.indexOf(d.value as 5);
  const choose = (i: number) =>
    all[i] ? put({ free: false, value: all[i] }) : put({ free: true, value: Number(d.other) || 0 });
  const move = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step || (e.target as HTMLElement).tagName === 'INPUT') return;
    e.preventDefault();
    const to = (at + step + all.length) % all.length;
    choose(to);
    e.currentTarget.querySelectorAll<HTMLButtonElement>('[role=radio]')[to]?.focus();
  };
  return (
    <div
      className="postage"
      role="radiogroup"
      aria-label={`How much, in ${live ? '' : 'test '}dollars`}
      onKeyDown={move}
    >
      {all.map((v, i) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={i === at}
          tabIndex={i === Math.max(0, at) ? 0 : -1}
          aria-label={v ? money(v) : 'Another amount'}
          onClick={() => choose(i)}
        >
          <Stamp value={v} seed={name} />
        </button>
      ))}
      {d.free && (
        <label className="postage__other">
          <span aria-hidden>$</span>
          <input
            aria-label="How much, in dollars"
            inputMode="decimal"
            autoFocus={!d.other}
            value={d.other}
            placeholder="0.00"
            onChange={(e) => {
              const v = e.target.value.replace(',', '.').replace(/[^\d.]/g, '');
              if (/^\d{0,8}(\.\d{0,2})?$/.test(v)) put({ other: v, value: Number(v) || 0 });
            }}
          />
        </label>
      )}
    </div>
  );
}
