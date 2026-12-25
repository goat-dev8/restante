import { describe, expect, it } from 'vitest';

import { asAddress, mistakenFor, readAddress, valid } from '../src/lib/names';

const why = (s: string) => (readAddress(s) as { why: string }).why;

describe('what somebody types', () => {
  it('finds the address in what people paste', () => {
    expect(asAddress(' https://Example.com/pay?x=1 ')).toBe('example.com');
    expect(asAddress('https://www.example.com/')).toBe('example.com');
    expect(asAddress('www.example.co.uk')).toBe('example.co.uk');
    expect(asAddress('example.com.')).toBe('example.com');
  });
  it('leaves a site alone whose name only begins like that', () => {
    expect(asAddress('www.com')).toBe('www.com');
    expect(asAddress('www2.example.com')).toBe('www2.example.com');
  });
  it('never sends the money for a person to their mail company', () => {
    for (const s of ['anna@gmail.com', 'mailto:anna@gmail.com', 'https://anna@gmail.com', 'anna@gmail.com/x'])
      expect(asAddress(s), s).toBe('');
    expect(why('anna@gmail.com')).toContain('email');
  });
  it('says why something is no web address', () => {
    expect(why('ftp://example.com')).toContain('ftp');
    expect(why('example.com:8080')).toContain('number after the colon');
    expect(why('10.0.0.1')).toContain('number of a machine');
    expect(why('[::1]')).toContain('number of a machine');
    expect(why('example')).toContain('Keep going');
    for (const s of ['a..b', '-a.com', 'a b.com', 'a_b.com', `${'a'.repeat(64)}.com`]) expect(asAddress(s), s).toBe('');
  });
  it('keeps to the rule of the contract', () => {
    expect(valid('example.com')).toBe(true);
    for (const s of ['Example.com', 'example', 'a.1', 'a.b-', `${'a'.repeat(64)}.com`]) expect(valid(s), s).toBe(false);
  });
});

describe('names that look like others', () => {
  it('writes other languages the way people do', () => {
    for (const [typed, name] of [
      ['bücher.example', 'xn--bcher-kva.example'],
      ['münchen.de', 'xn--mnchen-3ya.de'],
      ['東京.jp', 'xn--1lqs71d.jp'],
    ] as const) {
      const r = readAddress(typed);
      expect(r).toMatchObject({ name, shown: typed, odd: false });
      expect(readAddress(name)).toMatchObject({ shown: typed });
    }
  });
  it('sees letters of another alphabet that are drawn like ours', () => {
    expect(readAddress('аpple.com')).toMatchObject({ odd: true });
    expect(readAddress('gооgle.com')).toMatchObject({ odd: true });
  });
  it('sees a well-known name with one letter wrong', () => {
    expect(mistakenFor('paypa1.com')).toBe('paypal');
    expect(mistakenFor('paypa1.co.uk')).toBe('paypal');
    expect(mistakenFor('rnicrosoft.com')).toBe('microsoft');
    expect(mistakenFor('gogle.com')).toBe('google');
    expect(mistakenFor('gihtub.com')).toBe('github');
  });
  it('does not trouble the real ones', () => {
    for (const s of [
      'paypal.com',
      'google.co.uk',
      'example.com',
      'apple.com',
      'eff.org',
      'stellar.org',
      'pages.github.io',
    ])
      expect(mistakenFor(s), s).toBe('');
  });
});

it('the address of an account on GitHub is the page of that account, and never GitHub itself', () => {
  for (const s of ['github.com/Tj', 'https://github.com/tj/', 'https://www.github.com/tj/commander.js?tab=readme'])
    expect(readAddress(s).name, s).toBe('tj.github.io');
  for (const s of ['github.com/sponsors/tj', 'github.com/-x', 'https://github.com/features'])
    expect(readAddress(s).name, s).toBe('');
  expect(readAddress('github.com.evil.example/tj').name).toBe('github.com.evil.example');
});
