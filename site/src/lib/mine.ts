import { rpc, scValToNative, xdr } from '@stellar/stellar-sdk';

import { keep, posted, type Posted } from './drawer';
import { letterTo } from './post';
import { fromUnits } from './purse';
import { server, whatBecameOf } from './stellar';
import { val } from './values';
import { world } from './world';

const HOUR = 3_600_000;

/** Finds out what became of letters that were sent when the line went dead or the page was closed. */
export async function clearUp(): Promise<void> {
  await Promise.all(
    posted()
      .filter((p) => p.open)
      .map(async (p) => {
        const { open: number, ...rest } = p;
        const now = await whatBecameOf<Told | Told[]>(p.tx).catch(() => null);
        if (now?.state === 'done')
          return keep({
            ...rest,
            number: (Array.isArray(now.value) ? now.value[p.index ?? 0] : now.value)?.toString() ?? null,
          });
        if (now?.state === 'failed') return keep({ ...rest, lost: true });
        // A transaction is good for a minute and a half. If the network does not know it long after that, it never came.
        // But the network forgets transactions after a week. Then the letter itself is the witness.
        const age = Date.now() - p.at;
        if (now?.state !== 'waiting' || age < HOUR / 12) return;
        const letter = await letterTo(p.name, number!).catch(() => 'asleep' as const);
        if (letter && letter !== 'asleep') keep({ ...rest, number: number! });
        else if (age < 120 * HOUR) keep({ ...rest, lost: true });
      }),
  );
}

type Told = bigint | null | undefined;
type Said = { name: string; number: bigint | null; token: string; amount: bigint; note: string; firm: bigint };
/** The network keeps what contracts say for about a week. */
const WEEK = 120_000;

/** The ledger in which a cursor stands. It is the upper half of the number in front. */
const ledgerOf = (cursor: string) => Number(BigInt(cursor.split('-')[0]!) >> 32n);

/** Letters that this account has posted lately, from any device. */
export async function fromNetwork(id: string): Promise<Posted[]> {
  const { sequence } = await server.getLatestLedger();
  const topics = [[xdr.ScVal.scvSymbol('posted').toXDR('base64'), '*', val.who(id).toXDR('base64')]];
  const filters: rpc.Api.EventFilter[] = [{ type: 'contract', contractIds: [world.counter], topics }];
  let page: rpc.Api.GetEventsResponse = await server
    .getEvents({ startLedger: Math.max(2, sequence - WEEK), filters, limit: 1000 })
    .catch((e: Error) => {
      // It says how far back it remembers when it is asked for more than that.
      const from = Number(/range: (\d+)/.exec(e.message)?.[1]);
      if (!from) throw e;
      return server.getEvents({ startLedger: from + 20, filters, limit: 1000 });
    });
  const events = [...page.events];
  // One answer covers only a part of the week, so it goes on from there until there is nothing more.
  for (let i = 0; i < 40 && page.cursor && ledgerOf(page.cursor) < sequence; i++) {
    page = await server.getEvents({ cursor: page.cursor, filters, limit: 1000 });
    events.push(...page.events);
  }
  const seen = new Map<string, number>();
  return events
    .map((e): Posted | null => {
      const s = scValToNative(e.value) as Said;
      const index = seen.get(e.txHash) ?? 0;
      seen.set(e.txHash, index + 1);
      if (s.token !== world.dollar) return null;
      return {
        name: s.name,
        from: id,
        amount: fromUnits(s.amount),
        note: s.note,
        at: Date.parse(e.ledgerClosedAt),
        tx: e.txHash,
        number: s.number?.toString() ?? null,
        firm: Number(s.firm) * 1000,
        ...(index ? { index } : {}),
      };
    })
    .filter((p) => p !== null)
    .reverse();
}
