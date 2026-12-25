/**
 * Some websites name their Stellar accounts themselves, in a file that the network agreed on (SEP-1). If this one does,
 * the sender should know. The list does not say which account takes payments, so nothing is paid from here.
 */
export async function ownAccounts(name: string): Promise<string | null> {
  const url = `https://${name}/.well-known/stellar.toml`;
  const r = await fetch(url, { signal: AbortSignal.timeout(6000) }).catch(() => null);
  if (!r?.ok) return null;
  const text = await r.text();
  return /^\s*ACCOUNTS\s*=\s*\[[^\]]*"G[A-Z2-7]{55}"/m.test(text) ? url : null;
}
