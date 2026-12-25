import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';

import { look } from '../lib/check';
import type { Known } from '../lib/dns';
import { forget, keep, posted as allPosted, type Posted } from '../lib/drawer';
import { mistakenFor } from '../lib/names';
import { alreadyOut, readPackages, readTable, type Round, type Row, share } from '../lib/round';
import { base, clock, live, money, seeTx } from '../lib/world';
import { Unsure, inWords } from '../lib/words';
import { CopyButton } from '../paper/copy';
import { usePurse } from '../purse';
import { Wallets } from './Wallets';
import './invoice.css';
import './many.css';

/** So many letters fit into one signature. A longer round is cut into several. */
const BAG = 20;
const DAY = 86_400_000;
const letters = (n: number) => (n === 1 ? 'one letter' : `${n} letters`);
const EXAMPLE =
  'website, amount, note\nexample.com, 2.50, Invoice 77\nexample.org, 1, Hosting in December\nexample.net, 0.75, Thank you';

type Look = { known?: Known; claimed?: boolean; asked: true };
type Now =
  | { at: 'write' }
  | { at: 'post'; done: number; of: number }
  | { at: 'done'; txs: string[]; posted: Posted[] }
  | { at: 'failed'; why: string; posted: Posted[] };

/** One round of the postman: a list of websites, one signature. */
export default function Many() {
  const purse = usePurse();
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState('');
  const [packages, setPackages] = useState<{ sites: Map<string, string[]>; left: Round['left']; file: string } | null>(
    null,
  );
  const [total, setTotal] = useState('10');
  const [busy, setBusy] = useState('');
  const [looks, setLooks] = useState<Record<string, Look>>({});
  const [now, setNow] = useState<Now>({ at: 'write' });
  const [wallets, setWallets] = useState(false);
  /** What went out since then counts for this list. Lines that are posted already never go out a second time. */
  const [since, setSince] = useState(() => Date.now() - DAY);
  useEffect(() => {
    document.title = 'Many at once | Restante';
  }, []);

  const round = useMemo<Round>(() => {
    if (!packages) return readTable(text);
    const rows = Number(total) > 0 ? share(Number(total), packages.sites) : [];
    const none = [...packages.sites.keys()].slice(rows.length);
    return {
      rows,
      left: [...packages.left, ...(rows.length ? none : []).map((what) => ({ what, why: 'less than a cent is left' }))],
    };
  }, [packages, total, text]);
  // Asked of the list of everything that was ever posted here, so that neither a reload nor a corrected line forgets it.
  const gone = alreadyOut(
    round.rows,
    allPosted().filter((p) => p.at > since && !p.lost && !p.back),
  );
  const names = round.rows.map((r) => r.name).join(' ');
  useEffect(() => {
    let left = false;
    const wait = setTimeout(() => {
      const todo = names.split(' ').filter((n) => n && !looks[n]);
      // A few at a time, so that a long list does not knock on every door at once.
      for (let i = 0; i < Math.min(6, todo.length); i++)
        void (async () => {
          for (let n = todo.shift(); n && !left; n = todo.shift()) {
            const at = n;
            const known = await import('../lib/dns').then((m) => m.lookUp(at)).catch(() => undefined);
            const site = await import('../lib/post').then((m) => m.lookAt(at)).catch(() => undefined);
            if (!left)
              setLooks((l) => ({
                ...l,
                [at]: { known: site ? known : undefined, claimed: !!site?.keeper, asked: true },
              }));
          }
        })();
    }, 500);
    return () => {
      left = true;
      clearTimeout(wait);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [names]);

  const bad = (r: Row) => {
    const { known: k, asked } = looks[r.name] ?? {};
    if (look(r.name).no) return look(r.name).no;
    if (mistakenFor(r.name)) return `looks like ${mistakenFor(r.name)}. Post it on its own if you mean it`;
    if (!k) return asked ? 'could not be looked up' : '';
    if (!k.exists) return 'no such website';
    return !k.takes && !looks[r.name]?.claimed ? 'its owner could not collect' : '';
  };
  const good = round.rows.map((r, i) => ({ ...r, i })).filter((r) => !gone[r.i] && !bad(r));
  const sum = Math.round(good.reduce((n, r) => n + r.amount * 100, 0)) / 100;
  const waiting = round.rows.some((r) => !looks[r.name]);
  /** While it goes out, the list stays as it is. */
  const busyNow = now.at === 'post';
  const out = gone.filter((p) => p !== undefined);
  const again = async () => {
    // What nobody knows yet has to be known first, or it could be paid twice after all.
    await (await import('../lib/mine')).clearUp();
    if (allPosted().some((p) => p.open && p.at > since && out.some((o) => o.tx === p.tx)))
      return setNow({
        at: 'failed',
        why: 'The network has not said yet whether all of it arrived. Try again in a minute.',
        posted: [],
      });
    setNow({ at: 'write' });
    setSince(Date.now());
  };

  const take = async (f?: File) => {
    if (!f || busyNow) return;
    const t = await f.text();
    setNow({ at: 'write' });
    if (!f.name.endsWith('.json')) {
      setPackages(null);
      return setText(t);
    }
    setBusy('Looking for the people behind your packages');
    try {
      setPackages({ ...(await readPackages(t)), file: f.name });
    } catch {
      setNow({ at: 'failed', why: 'That file is not a package.json that can be read.', posted: [] });
    }
    setBusy('');
  };
  const send = async () => {
    if (live && !purse.id) return setWallets(true);
    const posted: Posted[] = [];
    const txs: string[] = [];
    const all = good;
    setNow({ at: 'post', done: 0, of: all.length });
    let bag: typeof all = [];
    try {
      const who = await purse.open(sum);
      const { postMany } = await import('../lib/post');
      for (let i = 0; i < all.length; i += BAG) {
        bag = all.slice(i, i + BAG);
        const written = (tx: string): Posted[] =>
          bag.map((l, k) => ({
            name: l.name,
            amount: l.amount,
            note: l.note,
            from: who.id,
            at: Date.now(),
            tx,
            number: null,
            ...(k ? { index: k } : {}),
          }));
        let open: Posted[] = [];
        try {
          const r = await postMany(who, bag, 0, (tx, numbers) =>
            (open = written(tx).map((p, k) => ({ ...p, open: numbers[k]! }))).forEach(keep),
          );
          txs.push(r.tx);
          for (const [k, p] of written(r.tx).entries()) {
            const sent = { ...p, number: r.numbers[k]! };
            posted.push(sent);
            keep(sent);
          }
        } catch (e) {
          if (!(e instanceof Unsure)) open.forEach(forget);
          throw e;
        }
        setNow({ at: 'post', done: posted.length, of: all.length });
      }
      setNow({ at: 'done', txs, posted });
    } catch (e) {
      console.error('round', e);
      setNow({ at: 'failed', why: inWords(e), posted });
    }
    purse.look();
  };
  const links = (l: Posted[]) =>
    l.filter((p) => p.number !== null).map((p) => `${p.name}, ${location.origin}${base}/letter/${p.name}/${p.number}`);

  if (now.at === 'done')
    return (
      <main className="desk">
        <h1>
          {letters(now.posted.length)} {now.posted.length === 1 ? 'is' : 'are'} posted
        </h1>
        <p className="desk__lead">
          {money(now.posted.reduce((n, p) => n + p.amount, 0))} in{' '}
          {now.txs.length === 1 ? 'one signature' : `${now.txs.length} signatures`}.{' '}
          {now.posted.filter((p) => p.number === null).length > 0 &&
            `${now.posted.filter((p) => p.number === null).length} went straight to the owner. `}
          The rest is held until somebody calls for it.
        </p>
        <div className="row">
          <CopyButton className="label is-red" text={links(now.posted).join('\n')}>
            Copy the links for the owners
          </CopyButton>
          <Link className="label" to="/sent">
            See them
          </Link>
          <a href={seeTx(now.txs[0]!)} target="_blank" rel="noreferrer">
            On Stellar
          </a>
        </div>
      </main>
    );
  return (
    <main className="desk">
      <h1>Many at once</h1>
      <p className="desk__lead">
        A list of suppliers, or everybody whose work your project is built on. Give a table with a website and an amount
        on each line, or a <b>package.json</b>. One signature posts them all.
      </p>
      <div
        className="tray"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => (e.preventDefault(), void take(e.dataTransfer.files[0]))}
      >
        <div className="row">
          <button
            type="button"
            className="label is-red"
            onClick={() => input.current?.click()}
            disabled={!!busy || busyNow}
          >
            {busy || 'Choose a file'}
          </button>
          {!packages && (
            <button type="button" className="label" disabled={busyNow} onClick={() => setText(EXAMPLE)}>
              Fill in an example
            </button>
          )}
        </div>
        <input
          ref={input}
          type="file"
          accept=".csv,.txt,.tsv,.json"
          hidden
          onChange={(e) => (void take(e.target.files?.[0]), (e.target.value = ''))}
        />
        {packages ? (
          <div className="many__packages">
            <p>
              <b>{packages.file}</b>: {packages.sites.size} websites stand behind it.
            </p>
            <label className="field">
              <span>Dollars to share between them</span>
              <input
                inputMode="decimal"
                readOnly={busyNow}
                value={total}
                onChange={(e) => setTotal(e.target.value.replace(/[^\d.]/g, ''))}
              />
            </label>
            <button type="button" className="quiet" disabled={busyNow} onClick={() => setPackages(null)}>
              Use a table instead
            </button>
          </div>
        ) : (
          <label className="field">
            <span>or write it here</span>
            <textarea
              rows={6}
              readOnly={busyNow}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={EXAMPLE}
              spellCheck={false}
            />
          </label>
        )}
      </div>
      {now.at === 'failed' && (
        <p className="no" role="alert">
          {now.posted.length > 0
            ? `${letters(now.posted.length)} went out before it stopped. Look under Sent. ${now.why}`
            : now.why}
        </p>
      )}
      {round.rows.length > 0 && (
        <>
          <table className="ledger">
            <thead>
              <tr>
                <th>Website</th>
                <th>For</th>
                <th>Now</th>
                <th>Amount</th>
              </tr>
            </thead>
            <tbody>
              {round.rows.map((r, i) => (
                <tr key={`${r.name}${i}`} className={gone[i] ? 'is-done' : bad(r) ? 'is-out' : ''}>
                  <td>{r.name}</td>
                  <td>{r.note}</td>
                  <td>
                    {(gone[i] &&
                      (gone[i].open
                        ? `sent on ${clock(gone[i].at)}, and nobody knows yet whether it arrived`
                        : `posted ${gone[i].amount === r.amount ? '' : `with ${money(gone[i].amount)} `}on ${clock(gone[i].at)}`)) ||
                      bad(r) ||
                      (looks[r.name]
                        ? looks[r.name]!.claimed
                          ? 'goes straight to the owner'
                          : 'will be held'
                        : 'looking')}
                  </td>
                  <td className="num">{money(r.amount)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={3}>{letters(good.length)}</td>
                <td className="num">{money(sum)}</td>
              </tr>
            </tfoot>
          </table>
          <button
            type="button"
            className="label is-red"
            onClick={() => void send()}
            disabled={now.at === 'post' || waiting || !good.length}
          >
            {now.at === 'post'
              ? now.done
                ? `${now.done} of ${now.of} posted`
                : 'Posting'
              : waiting
                ? 'Looking at the websites'
                : `Post ${letters(good.length)}`}
          </button>
          {out.length > 0 && !busyNow && (
            <p>
              {out.length === 1 ? 'One line went' : `${out.length} lines went`} out in the last day and will not be paid
              again.{' '}
              <button type="button" className="quiet" onClick={() => void again()}>
                Pay them once more
              </button>
            </p>
          )}
        </>
      )}
      {round.left.length > 0 && (
        <details className="many__left">
          <summary>{round.left.length} left out</summary>
          <ul>
            {round.left.map((l, i) => (
              <li key={i}>
                <b>{l.what}</b> {l.why}
              </li>
            ))}
          </ul>
        </details>
      )}
      {wallets && <Wallets onClose={() => setWallets(false)} />}
    </main>
  );
}
