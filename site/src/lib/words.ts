import { world } from './world';

/** Every contract numbers its refusals from one, so the number alone does not say what it means. */
type Desk = 'counter' | 'clerk' | 'invoice' | 'box' | 'dollar';
const REASONS: Record<Desk, Record<number, string>> = {
  counter: {
    1: 'This is not a web address that the counter accepts.',
    2: 'The amount must be more than zero.',
    3: 'The note is too long. There is room for 80 letters.',
    4: 'The certificate cannot be read, or its signature is wrong.',
    5: 'This certificate belongs to another website.',
    6: 'This certificate was not made just now, or it lives too long.',
    7: 'Nobody runs this website here now.',
    8: 'The owner of this website is changing. Wait until that is settled.',
    9: 'Nobody has asked for a change of owner.',
    10: 'The waiting time is not over yet.',
    11: 'A promise can last a year at most.',
    12: 'This certificate was signed by an authority that is new here.',
    13: 'This certificate, or a newer one, was shown before. Each works once.',
    14: 'This token did not arrive in full.',
    15: 'A website cannot be kept by its own account.',
    17: 'The waiting time is over. Only fresh papers help now.',
    16: 'You have objected to this change once already. Show fresh papers to end it.',
  },
  clerk: {
    1: 'The certificate cannot be read.',
    2: 'The authority that signed this is not known here.',
    3: 'The signature on the certificate is wrong.',
    4: 'The certificate is not valid now.',
    5: 'This is not the certificate of an authority.',
    6: 'The certificate is not for this website.',
  },
  invoice: {
    1: 'Nobody runs this website here yet. Collect it first.',
    2: 'The amount must be more than zero.',
    3: 'The note is too long. There is room for 80 letters.',
    4: 'You have registered this file before.',
    5: 'This website has not registered this file.',
    6: 'This invoice has been paid.',
    7: 'The website has withdrawn this invoice.',
    8: 'Too many websites claim this file.',
  },
  box: {
    1: 'Nobody can use this account now. The website is unclaimed, its owner is changing, or the last proof is too old.',
    2: 'Only the one who runs the website can use its account.',
    3: 'There is no such letter here, or it was taken back before.',
    4: 'The owner has shown their papers, so this money is theirs now.',
    5: 'You promised to leave this letter for longer.',
    20: 'This letter was posted before.',
    7: 'The account of a website gives nobody an allowance, because that would outlive its owner.',
    8: 'Your papers have run out, and this money is in letters that their senders can still take back.',
  },
  dollar: {
    8: 'There is not enough money for that.',
    10: 'There is not enough money for that.',
    11: 'This account may not hold these dollars.',
    13: 'That account cannot hold these dollars yet. It needs a trustline for USDC first.',
  },
};

/** Something the network said no to, in words a person can use. */
export class No extends Error {
  constructor(
    message: string,
    readonly code = 0,
  ) {
    super(message);
  }
}

/** A contract said no. `at` is the one that did, which need not be the one that was asked. */
export class Refused extends Error {
  constructor(
    message: string,
    readonly code: number,
    readonly at: string,
  ) {
    super(message);
  }
}
export const codeOf = (e: unknown) => (e instanceof No || e instanceof Refused ? e.code : 0);

const DESKS: [string, Desk][] = [
  [world.dollar, 'dollar'],
  [world.counter, 'counter'],
  [world.clerk, 'clerk'],
  [world.invoice, 'invoice'],
];

/** `desk` is the contract that was asked, for reports that do not name one. */
export function inWords(e: unknown, desk: Desk = 'counter'): string {
  if (e instanceof No || e instanceof Unsure) return e.message;
  const text = String((e as Error)?.message ?? e);
  if (/balance is not sufficient|resulting balance/i.test(text)) return 'There is not enough money in this wallet.';
  const own = e instanceof Refused ? DESKS.find(([id]) => id === e.at)?.[1] : undefined;
  const reason = REASONS[own ?? desk][codeOf(e)];
  if (reason) return reason;
  if (/Error\(Auth/.test(text)) return 'This wallet is not allowed to do that. Nothing has moved.';
  if (e instanceof Refused) return 'The network refused this. Nothing has moved.';
  if (/fetch|network|timed? ?out|429|50\d/i.test(text))
    return 'The Stellar network did not answer. Nothing has moved. Please try again.';
  return 'The network refused this. Nothing has moved.';
}

/** Sent, and then the network was silent for minutes. It may have arrived, so nobody may be told to try again. */
export class Unsure extends Error {
  constructor(readonly tx: string) {
    super(
      'It was sent, but the network has been silent since. It may have arrived, so do not send it again. This page goes on asking, and says here what became of it.',
    );
  }
}
