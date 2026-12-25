import { useLayoutEffect, useMemo, useRef, useState, type InputHTMLAttributes } from 'react';

import './typed.css';

const wobble = (i: number, c: string) => {
  const n = Math.sin(i * 12.9898 + c.charCodeAt(0) * 78.233) * 43758.5453;
  return n - Math.floor(n);
};

/** What a typewriter leaves on paper: every letter struck on its own, a little high or low, a little dark or pale. */
export function Struck({ text }: { text: string }) {
  return (
    <span className="struck" aria-hidden>
      {[...text].map((c, i) => {
        const w = wobble(i, c);
        return (
          <span
            key={`${i}${c}`}
            style={
              {
                '--y': `${(w - 0.5) * 0.055}em`,
                '--r': `${(wobble(i + 9, c) - 0.5) * 3}deg`,
                '--k': 0.84 + w * 0.16,
              } as React.CSSProperties
            }
          >
            {c}
          </span>
        );
      })}
    </span>
  );
}

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & {
  label: string;
  value: string;
  onValue: (v: string) => void;
  /** Largest and smallest size of the letters, in pixels. */
  sizes: [number, number];
  /** Typed when nobody is writing yet, to show what belongs here. */
  ghost?: string;
};

/** One line on the envelope that you type on. The letters shrink until the line fits. */
export function Typed({ label, value, onValue, sizes: [most, least], ghost = '', ...rest }: Props) {
  const box = useRef<HTMLLabelElement>(null);
  const [wide, setWide] = useState(600);
  useLayoutEffect(() => {
    const eye = new ResizeObserver(([e]) => setWide(e!.contentRect.width));
    if (box.current) eye.observe(box.current);
    return () => eye.disconnect();
  }, []);
  // Every letter of this face is 0.6 of its size wide, so the fit can be worked out instead of measured.
  const size = useMemo(
    () => Math.max(least, Math.min(most, wide / (Math.max(9, (value || ghost).length + 0.6) * 0.602))),
    [value, ghost, wide, most, least],
  );
  return (
    <label className="typed" ref={box} style={{ fontSize: size }}>
      <span className="sr">{label}</span>
      {value ? (
        <Struck text={value} />
      ) : (
        ghost && (
          <span className="typed__ghost" aria-hidden>
            {ghost}
          </span>
        )
      )}
      <input
        {...rest}
        value={value}
        onChange={(e) => onValue(e.target.value)}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="none"
        spellCheck={false}
      />
    </label>
  );
}
