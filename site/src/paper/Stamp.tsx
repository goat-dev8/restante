import { useMemo } from 'react';

import { live, money } from '../lib/world';
import './stamp.css';

export const VALUES = [1, 5, 20] as const;
/** Green for small change, red for a letter, violet for what you would send by registered mail. */
const inkOf = (value: number) => (value < 5 ? '#0b5f51' : value < 20 ? '#c9330f' : '#4a1d50');

/** A small, steady source of numbers from a name, so that every web address gets its own engraving. */
function dice(seed: string) {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

/** The lines on banknotes and stamps: one pen that goes round and round while it swings in and out. */
function engraving(seed: string) {
  const roll = dice(seed);
  const pick = (from: number, to: number) => from + Math.floor(roll() * (to - from + 1));
  return [46, 33, 20].map((size, layer) => {
    const [petals, swing, turns] = [pick(5, 13), 5 + roll() * 9, pick(2, 4)];
    const phase = roll() * Math.PI;
    let d = '';
    const steps = 420;
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * Math.PI * 2 * turns;
      const r =
        size +
        Math.sin((petals * a) / turns + phase) * swing +
        Math.cos(((petals + 3 + layer) * a) / turns) * swing * 0.4;
      d += `${i ? 'L' : 'M'}${(60 + r * Math.cos(a)).toFixed(1)} ${(66 + r * Math.sin(a)).toFixed(1)}`;
    }
    return `${d}Z`;
  });
}

/** The same engraving on its own, for the papers of a website. */
export function Engraving({ seed }: { seed: string }) {
  const lines = useMemo(() => engraving(seed), [seed]);
  return (
    <svg viewBox="0 6 120 120" aria-hidden fill="none" stroke="currentColor" strokeWidth="0.6">
      {lines.map((d, i) => (
        <path key={i} d={d} />
      ))}
    </svg>
  );
}

/** The paper with its torn teeth: a small bite out of the edge, again and again, all the way round. */
const TEETH = (() => {
  const [w, h, bite] = [120, 148, 2.9];
  const side = (length: number, count: number, x: number, y: number) => {
    const flat = (length - count * bite * 2) / (count + 1);
    const step = (n: number) => `l${(x * n).toFixed(2)} ${(y * n).toFixed(2)}`;
    return (step(flat) + `a${bite} ${bite} 0 0 0 ${x * bite * 2} ${y * bite * 2}`).repeat(count) + step(flat);
  };
  return `M0 0${side(w, 12, 1, 0)}${side(h, 15, 0, 1)}${side(w, 12, -1, 0)}${side(h, 15, 0, -1)}Z`;
})();

/** A postage stamp. Its price is the amount, and its engraving is worked out from the web address. */
export function Stamp({ value, seed, className = '' }: { value: number; seed: string; className?: string }) {
  const lines = useMemo(() => engraving(seed || 'restante'), [seed]);
  const price = value ? money(value) : 'Other';
  const ink = value ? inkOf(value) : '#5b4a5e';
  return (
    <span className={`stamp ${className}`} style={{ '--stamp': ink } as React.CSSProperties}>
      <svg viewBox="0 0 120 148" aria-hidden>
        <path d={TEETH} fill="var(--sheet)" />
        <rect x="9" y="9" width="102" height="130" fill="var(--stamp)" />
        <g fill="none" stroke="var(--sheet)" strokeWidth="0.55" opacity="0.92">
          {lines.map((d, i) => (
            <path key={i} d={d} />
          ))}
        </g>
        {price.length < 5 ? (
          <circle cx="60" cy="66" r="25" fill="var(--stamp)" stroke="var(--sheet)" />
        ) : (
          <rect x="13" y="49" width="94" height="34" rx="4" fill="var(--stamp)" stroke="var(--sheet)" />
        )}
        <text x="60" y="78" className="stamp__price" fontSize={Math.min(36, 104 / (price.length * 0.46))}>
          {price}
        </text>
        <text x="60" y="133" className="stamp__line">
          {live ? 'DOLLARS' : 'TEST DOLLARS'}
        </text>
      </svg>
    </span>
  );
}
