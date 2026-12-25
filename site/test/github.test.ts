import { expect, it } from 'vitest';

import { links, proofFile } from '../src/lib/github';

const proof = {
  token: 'abcdefghij_K-1',
  path: '/.well-known/acme-challenge/abcdefghij_K-1',
  text: 'abcdefghij_K-1.print',
  record: '',
  value: '',
};

it('an ordinary page gets one ordinary file that says where it wants to be', () => {
  const f = proofFile(proof, { page: true, raw: false, built: false });
  expect(f.name).toBe('restante-abcdefgh.html');
  expect(f.text.split('\n')).toEqual(['---', 'layout: null', `permalink: ${proof.path}`, '---', proof.text]);
});
it('a page that is published as it is gets the file at its place', () => {
  expect(proofFile(proof, { page: true, raw: true, built: true })).toEqual({
    name: proof.path.slice(1),
    text: proof.text,
  });
  expect(proofFile(proof, { page: true, raw: false, built: true }).name).toBe(`public${proof.path}`);
});
it('GitHub opens with everything filled in, also in a new and empty repository', () => {
  const file = proofFile(proof, { page: false, raw: false, built: false });
  const add = new URL(links.add('someone.github.io', file, { page: false, raw: false, built: false }));
  expect(add.pathname).toBe('/someone/someone.github.io/new/main');
  expect(add.searchParams.get('value')).toBe(file.text);
  expect(new URL(links.make('someone.github.io')).searchParams.get('name')).toBe('someone.github.io');
});
