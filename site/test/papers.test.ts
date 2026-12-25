import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { request } from '../src/lib/acme';
import { hex, inside, whole, wrap } from '../src/lib/der';
import { issuer } from '../src/lib/dns';
import { asAddress, lookalike, valid } from '../src/lib/names';
import { authority, hint, readPapers } from '../src/lib/papers';
import { boxOf } from '../src/lib/stellar';

const real = new Uint8Array(readFileSync('public/papers/eff.org.der'));
const signer = new Uint8Array(readFileSync('public/papers/ye1.der'));

describe('web addresses', () => {
  it('finds the address in what people paste', () => {
    expect(asAddress(' https://Example.com/pay?x=1 ')).toBe('example.com');
    expect(asAddress('shop.example.com:8080')).toBe('shop.example.com');
    expect(asAddress('bücher.example')).toBe('xn--bcher-kva.example');
  });
  it('refuses what is not one', () => {
    for (const s of ['', 'example', '10.0.0.1', 'a..b', '-a.com', 'a b.com', 'localhost']) expect(asAddress(s), s).toBe('');
  });
  it('keeps to the rule of the contract', () => {
    expect(valid('example.com')).toBe(true);
    expect(valid('Example.com')).toBe(false);
    expect(valid(`${'a'.repeat(64)}.com`)).toBe(false);
  });
  it('sees letters of another alphabet', () => expect(lookalike(asAddress('аpple.com'))).toBe(true));
});

describe('certificates', () => {
  it('reads a real one', () => {
    const p = readPapers(real);
    expect([p.name, p.names, p.issuer]).toEqual(['eff.org', 1, "Let's Encrypt YE1"]);
    expect(p.until.getTime() - p.from.getTime()).toBeGreaterThan(80 * 86_400_000);
  });
  it('gives the contract a hint of 48 bytes and an authority of 32', async () => {
    expect(hint(real)).toHaveLength(48);
    expect(await authority(signer)).toHaveLength(32);
  });
  it('says so when one is cut short', () => expect(() => readPapers(real.slice(0, 300))).toThrow());
});

describe('asking for a certificate', () => {
  it('signs a request that carries the address and its own key', async () => {
    const key = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify'])) as CryptoKeyPair;
    const csr = await request('shop.example', key);
    const [body, , signature] = inside(csr);
    expect(new TextDecoder().decode(csr)).toContain('shop.example');
    const [r, s] = inside(csr, signature!.at + 1).map((p) => csr.slice(p.at, p.to)).map((b) => b.slice(-32));
    const raw = new Uint8Array(64);
    raw.set(r!, 32 - r!.length);
    raw.set(s!, 64 - s!.length);
    expect(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key.publicKey, raw, csr.slice(body!.from, body!.to))).toBe(true);
  });
  it('writes whole numbers and long parts the way DER wants them', () => {
    expect(hex(whole(new Uint8Array([0, 0, 200])))).toBe('020200c8');
    expect(hex(whole(new Uint8Array([0, 5])))).toBe('020105');
    expect([...wrap(0x30, new Uint8Array(300)).slice(0, 4)]).toEqual([0x30, 0x82, 1, 44]);
  });
});

describe('the outside world', () => {
  it('reads who may make certificates, in both spellings', () => {
    expect(issuer('0 issue "letsencrypt.org"')).toBe('letsencrypt.org');
    expect(issuer('0 issuewild "digicert.com"')).toBe(null);
    expect(issuer('\\# 22 00 05 69 73 73 75 65 6c 65 74 73 65 6e 63 72 79 70 74 2e 6f 72 67')).toBe('letsencrypt.org');
  });
  it('gives every web address one Stellar address', () => {
    expect(boxOf('example.com')).toMatch(/^C[A-Z2-7]{55}$/);
    expect(boxOf('example.com')).not.toBe(boxOf('example.org'));
  });
});
