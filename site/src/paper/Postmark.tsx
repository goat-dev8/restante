import { useId } from 'react';

const waves = Array.from({ length: 6 }, (_, i) => {
  let d = `M0 ${i * 13}`;
  for (let x = 0; x < 230; x += 46) d += ` q11.5 -11 23 0 t23 0`;
  return d;
});

/** The mark that says when and where. Everything on it is true: the time, the website and the transaction. */
export function Postmark({ name, tx, at, word = 'Held' }: { name: string; tx: string; at: number; word?: string }) {
  const id = useId();
  const d = new Date(at);
  const day = d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).toUpperCase();
  const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const long = name.length > 22 ? `${name.slice(0, 21)}…` : name;
  return (
    <svg className="postmark" viewBox="0 0 400 190" aria-hidden>
      <g fill="none" stroke="currentColor" strokeWidth="4" transform="translate(172 62)">
        {waves.map((w, i) => (
          <path key={i} d={w} />
        ))}
      </g>
      <g transform="translate(95 95)">
        <circle r="88" fill="none" stroke="currentColor" strokeWidth="4.5" />
        <circle r="59" fill="none" stroke="currentColor" strokeWidth="2.4" />
        <path id={`${id}a`} d="M-67.5 0a67.5 67.5 0 0 1 135 0" fill="none" />
        <path id={`${id}b`} d="M-79.5 0a79.5 79.5 0 0 0 159 0" fill="none" />
        <g fill="currentColor" fontFamily="var(--label)" fontWeight="800" textAnchor="middle">
          <text fontSize={long.length > 16 ? 17 : 20} letterSpacing="1.6">
            <textPath href={`#${id}a`} startOffset="50%">
              {long.toUpperCase()}
            </textPath>
          </text>
          <text fontSize="16" letterSpacing="2">
            <textPath href={`#${id}b`} startOffset="50%">
              TX {tx.slice(0, 10).toUpperCase()}
            </textPath>
          </text>
          <text y="-17" fontSize="20" letterSpacing="1.5">
            {word.toUpperCase()}
          </text>
          <text y="8" fontSize="25">
            {day}
          </text>
          <text y="32" fontSize="23">
            {time}
          </text>
        </g>
      </g>
    </svg>
  );
}
