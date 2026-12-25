import { authorizeEntry, buildWithDelegatesEntry, Operation, rpc, type Transaction, TransactionBuilder, type xdr } from '@stellar/stellar-sdk';

import type { Signer } from './signer';
import { inTurn, server, submit } from './stellar';
import { world } from './world';

/**
 * Lets the account of a website do anything an account can do: call any contract, in its own name.
 *
 * That account has no key. It asks its keeper, and the keeper's signature is put into the approval as a delegate
 * (CAP-71). `post.ts` has a shorter way for the one thing that every wallet can sign, which is a payment.
 */
export const actAs = (keeper: Signer, contract: string, fn: string, ...args: xdr.ScVal[]): Promise<string> => inTurn(keeper, () => act(keeper, contract, fn, args));

async function act(keeper: Signer, contract: string, fn: string, args: xdr.ScVal[]): Promise<string> {
  const build = async (auth?: xdr.SorobanAuthorizationEntry[]) =>
    new TransactionBuilder(await server.getAccount(keeper.id), { fee: '2000000', networkPassphrase: world.network })
      .addOperation(Operation.invokeContractFunction({ contract, function: fn, args, auth }))
      .setTimeout(90)
      .build();

  // First the network says what has to be approved. Then the keeper approves it in the name of the website.
  const first = await server.simulateTransaction(await build());
  if (rpc.Api.isSimulationError(first)) throw new Error(first.error);
  const until = first.latestLedger + 100;
  const auth = await Promise.all(
    first.result!.auth.map((entry) => {
      const asked = buildWithDelegatesEntry({ entry, validUntilLedgerSeq: until, delegates: [{ address: keeper.id }] });
      return authorizeEntry(asked, async (p) => ({ signature: (await keeper.approve(p)) as never, publicKey: keeper.id }), until, world.network, keeper.id);
    }),
  );
  const signed = await build(auth);
  const checked = await server.simulateTransaction(signed);
  if (rpc.Api.isSimulationError(checked)) throw new Error(checked.error);
  return (await submit(keeper, rpc.assembleTransaction(signed, checked).build() as Transaction)).tx;
}
