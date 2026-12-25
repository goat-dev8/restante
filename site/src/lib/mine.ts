import { rpc, scValToNative, xdr } from '@stellar/stellar-sdk';

import { forget, keep, posted, type Posted } from './drawer';
import { fromUnits } from './purse';
import { server, val, whatBecameOf } from './stellar';
import { world } from './world';

/** Finds out what became of letters that were sent when the line went dead or the page was closed. */
export async function clearUp(): Promise<void> {
  await Promise.all(
    posted()
      .filter((p) => p.open)
      .map(async (p) => {
        const now = await whatBecameOf<number | null | undefined | (number | null | undefined)[]>(p.tx).catch(() => null);
        if (now?.state === 'done') {
          const { open: _, ...rest } = p;
          keep({ ...rest, number: (Array.isArray(now.value) ? now.value[p.index ?? 0] : now.value) ?? null });
        }
        // A transaction is good for a minute and a half. What has not arrived long after that never will. But the network
        // forgets transactions after a week, and then its silence says nothing.
        const age = Date.now() - p.at;
        if (now?.state === 'failed' || (now?.state === 'waiting' && age > 300_000 && age < 5 * 86_400_000)) forget(p);
      }),
  );
}

type Said = { name: string; number: number | null; token: string; amount: bigint; note: string; firm: bigint };
/** The network keeps what contracts say for about a week. */
const WEEK = 120_000;

/** Letters that this account has posted lately, from any device. */
export async function fromNetwork(id: string): Promise<Posted[]> {
  const { sequence } = await server.getLatestLedger();
  const topics = [[xdr.ScVal.scvSymbol('posted').toXDR('base64'), '*', val.who(id).toXDR('base64')]];
  const ask = (startLedger: number) => server.getEvents({ startLedger, filters: [{ type: 'contract', contractIds: [world.counter], topics }], limit: 1000 });
  const r: rpc.Api.GetEventsResponse = await ask(Math.max(2, sequence - WEEK)).catch((e: Error) => {
    // It says how far back it remembers when it is asked for more than that.
    const from = Number(/range: (\d+)/.exec(e.message)?.[1]);
    if (!from) throw e;
    return ask(from + 20);
  });
  const seen = new Map<string, number>();
  return r.events
    .map((e): Posted | null => {
      const s = scValToNative(e.value) as Said;
      const index = seen.get(e.txHash) ?? 0;
      seen.set(e.txHash, index + 1);
      if (s.token !== world.dollar) return null;
      return { name: s.name, amount: fromUnits(s.amount), note: s.note, at: Date.parse(e.ledgerClosedAt), tx: e.txHash, number: s.number ?? null, firm: Number(s.firm) * 1000, ...(index ? { index } : {}) };
    })
    .filter((p) => p !== null)
    .reverse();
}
