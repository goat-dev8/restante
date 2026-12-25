import { authorizeEntry, buildWithDelegatesEntry, Operation, rpc, type Transaction, TransactionBuilder } from '@stellar/stellar-sdk';

import { toUnits } from './purse';
import type { Signer } from './signer';
import { server, submit, val } from './stellar';
import { world } from './world';

/**
 * Pays from the account of a website. That account has no key: it asks its keeper, and the keeper's signature is put
 * into the approval as a delegate (CAP-71).
 */
export async function payFrom(box: string, keeper: Signer, to: string, amount: number): Promise<string> {
  const me = keeper.id;
  const source = await server.getAccount(me);
  const op = (auth?: Parameters<typeof Operation.invokeContractFunction>[0]['auth']) =>
    Operation.invokeContractFunction({ contract: world.dollar, function: 'transfer', args: [val.who(box), val.who(to), val.amount(toUnits(amount))], auth });
  const build = (auth?: Parameters<typeof op>[0]) => new TransactionBuilder(source, { fee: '2000000', networkPassphrase: world.network }).addOperation(op(auth)).setTimeout(90).build();

  // First the network says what has to be approved. Then the keeper approves it in the name of the website.
  const first = await server.simulateTransaction(build());
  if (rpc.Api.isSimulationError(first)) throw new Error(first.error);
  const until = first.latestLedger + 100;
  const auth = await Promise.all(
    first.result!.auth.map(async (entry) => {
      const asked = buildWithDelegatesEntry({ entry, validUntilLedgerSeq: until, delegates: [{ address: me }] });
      return authorizeEntry(asked, async (preimage) => ({ signature: (await keeper.approve(preimage)) as never, publicKey: me }), until, world.network, me);
    }),
  );
  const again = await server.getAccount(me);
  const signed = new TransactionBuilder(again, { fee: '2000000', networkPassphrase: world.network }).addOperation(op(auth)).setTimeout(90).build();
  const checked = await server.simulateTransaction(signed);
  if (rpc.Api.isSimulationError(checked)) throw new Error(checked.error);
  return (await submit(keeper, rpc.assembleTransaction(signed, checked).build() as Transaction)).tx;
}
