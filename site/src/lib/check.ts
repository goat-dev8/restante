import { lookUp } from './dns';
import { mistakenFor, readAddress } from './names';

/**
 * The same look at a website everywhere on this page. `no` is a reason not to pay it. `careful` is something that only a
 * person can judge.
 */
export type Verdict = { name: string; shown: string; no: string; careful: string };
const refuse = (no: string): Verdict => ({ name: '', shown: '', no, careful: '' });

/** What the address alone says. */
export function look(typed: string): Verdict {
  const read = readAddress(typed);
  if (!read.name) return refuse(('why' in read && read.why) || 'Write a web address.');
  const { name, shown, odd } = read as Extract<typeof read, { shown: string }>;
  if (odd)
    return refuse(`${shown} uses letters of another alphabet that look like ours. It may not be the one you know.`);
  const like = mistakenFor(name);
  return { name, shown, no: '', careful: like && `This is not ${like}. It is ${shown}, which only looks like it.` };
}

/** What the address and the public name service say. */
export async function check(typed: string): Promise<Verdict> {
  const v = look(typed);
  if (v.no) return v;
  const known = await lookUp(v.name).catch(() => null);
  if (!known)
    return refuse(
      'The public name service did not answer, so nobody knows whether this website exists. Please try again.',
    );
  if (known.doubt)
    return refuse(
      `GitHub did not say whether there is an account for ${v.shown}. It answers 60 questions an hour. Please try again later.`,
    );
  return known.exists ? v : refuse(`There is no website at ${v.shown}.`);
}
