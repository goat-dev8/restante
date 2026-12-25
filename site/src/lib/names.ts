/** Reads a web address out of whatever somebody typed or pasted. Empty when there is none. */
export function asAddress(typed: string): string {
  const text = typed.trim();
  if (!text) return '';
  let host: string;
  try {
    host = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`).hostname;
  } catch {
    return '';
  }
  host = host.replace(/\.$/, '');
  return valid(host) ? host : '';
}

/** The same rule as in the contract: small letters, at least two parts, and the last part is not a number. */
export function valid(name: string): boolean {
  const parts = name.split('.');
  return name.length <= 253 && parts.length > 1 && parts.every((p) => /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(p)) && !/^\d+$/.test(parts.at(-1)!);
}

/** True when the address holds letters of another alphabet, which can be made to look like one you know. */
export const lookalike = (name: string) => name.split('.').some((p) => p.startsWith('xn--'));
