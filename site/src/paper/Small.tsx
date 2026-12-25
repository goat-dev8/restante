import { Struck } from './Typed';
import { Stamp } from './Stamp';
import './small.css';

/** One posted letter, small enough to lie in a pigeonhole. */
export function Small({
  name,
  amount,
  note,
  mark = '',
}: {
  name: string;
  amount: number;
  note?: string;
  mark?: string;
}) {
  return (
    <span className="small">
      <span className="small__stamp">
        <Stamp value={amount} seed={name} />
      </span>
      <span className="small__name" style={{ fontSize: `${Math.min(19, 232 / (name.length * 0.602))}px` }}>
        <Struck text={name} />
        <span className="sr">{name}</span>
      </span>
      <span className="small__note">{note}</span>
      {mark && <span className="rubber small__mark">{mark}</span>}
    </span>
  );
}
