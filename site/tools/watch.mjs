#!/usr/bin/env node
// Looks after websites, because nobody can look at this page every day. It asks the network about each one and speaks up
// when something needs a person: somebody else has shown papers, the papers run out soon, or money is waiting.
// It needs no key and sends nothing to the network. Run it once a day, for example from cron. It is silent when all is
// well, and it speaks up as well when it could not find out:
//
//   0 9 * * * cd /opt/restante/site && O=$(npm run --silent watch -- mainnet example.com 2>&1) || echo "$O" | mail -s Restante you@example.com
//
//   npm run watch -- testnet example.com other.org     prints, and ends with 1 when something needs a person
//   WEBHOOK=https://… npm run watch -- …               also posts the same text there as JSON, { "text": "…" }
import { Keypair } from '@stellar/stellar-sdk';

import { boxOf, DAY, deployments, desk, NETWORKS, siteOf, v } from './lib.mjs';

const [network, ...typed] = process.argv.slice(2);
const at = network === 'practice' ? deployments().practice : NETWORKS[network] && deployments()[network];
if (!at || !typed.length) {
  console.error('Use: npm run watch -- testnet | mainnet web addresses');
  process.exit(2);
}
// A name that is written wrong is a website that nobody watches, so this must not be silent about it.
const sites = typed.map((name) => {
  try {
    return siteOf(name);
  } catch (e) {
    console.error(e.message);
    process.exit(2);
  }
});
const net = network === 'practice' ? 'testnet' : network;
// Only to ask with. Nobody has to know this key, and it owns nothing.
const me = desk(net, Keypair.random().secret());
const day = (s) => new Date(Number(s) * 1000).toISOString().slice(0, 16).replace('T', ' ');
const now = Date.now() / 1000;

const found = await Promise.all(
  sites.map(async (site) => {
    const r = await me.ask(at.counter, 'record', v.text(site));
    if (r?.next)
      return `${site}: SOMEBODY ELSE HAS SHOWN PAPERS. ${r.next} takes over on ${day(r.at)} UTC. If that is not you, object on the Collect page, repair the website, and show fresh papers.`;
    const box = boxOf(net, at.counter, site);
    const state = await me.ask(box, 'state').catch(() => null);
    let letters = 0;
    // Each page of twenty letters knows the one before it.
    for (let next, more = !!state; more;) {
      const page = await me.ask(box, 'letters', next == null ? v.none() : v.u64(next), v.u32(20));
      letters += page.filter(([, l]) => !l.back && l.round === state.round).length;
      next = page.at(-1)?.[1].prev;
      more = page.length === 20 && next != null;
    }
    const waits = letters ? ` ${letters === 1 ? 'One letter waits' : `${letters} letters wait`} for papers.` : '';
    if (!r || !r.proved) return waits && `${site}: nobody runs it here.${waits}`;
    const left = Math.floor((Number(r.proved) + 90 * DAY - now) / DAY);
    if (left < 0)
      return `${site}: the papers have run out. Show fresh ones, or take the money out before ${day(Number(r.proved) + 180 * DAY)} UTC.${waits}`;
    return left < 15 ? `${site}: the papers run out in ${left} days. Show fresh ones.` : '';
  }),
);
const said = found.filter(Boolean);
if (said.length) console.log(said.join('\n'));
if (said.length && process.env.WEBHOOK)
  await fetch(process.env.WEBHOOK, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text: said.join('\n') }),
  });
process.exitCode = said.length ? 1 : 0;
