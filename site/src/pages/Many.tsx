import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';

import { forget, keep, posted as allPosted, type Posted } from '../lib/drawer';
import { roundNotice } from '../lib/notice';
import { alreadyOut, readTable, roundLink } from '../lib/round';
import { base, clock, live, money, seeTx } from '../lib/world';
import { Unsure, inWords } from '../lib/words';
import { CopyButton } from '../paper/copy';
import { usePurse } from '../purse';
import { useLooks } from './many/Look';
import { usePeople } from './many/people';
import { Wallets } from './Wallets';
import './invoice.css';
import './many.css';

/** So many letters fit into one signature. A longer round is cut into several. */
const BAG = 20;
const DAY = 86_400_000;
/** What the network takes for a letter, in XLM: the first to a website pays for its account and four months of storage. */
const FEE = { first: 0.151, later: 0.001 };
const letters = (n: number) => (n === 1 ? 'one letter' : `${n} letters`);
const EXAMPLE =
  'website, amount, note\nexample.com, 2.50, Invoice 77\nexample.org, 1, Hosting in December\nexample.net, 0.75, Thank you';

type Now =
  | { at: 'write' }
  | { at: 'post'; done: number; of: number }
  | { at: 'done'; txs: string[]; posted: Posted[] }
  | { at: 'failed'; why: string; posted: Posted[] };

/** One round of the postman: a list of websites, and one signature for every twenty. */
export default function Many() {
  const purse = usePurse();
  const people = usePeople();
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState('');
  const [now, setNow] = useState<Now>({ at: 'write' });
  const [wallets, setWallets] = useState(false);
  /** What went out since then counts for this list. Lines that are posted already never go out a second time. */
  const [since, setSince] = useState(() => Date.now() - DAY);
  useEffect(() => {
    document.title = 'Many at once | Restante';
  }, []);

  const table = useMemo(() => readTable(text), [text]);
  const rows = people.file ? people.rows : table.rows;
  const left = people.file ? people.file.left : table.left;
  const { looks, bad: seen } = useLooks(rows.map((r) => r.name));
  // Asked of the list of everything that was ever posted here, so that neither a reload nor a corrected line forgets it.
  const gone = alreadyOut(
    rows,
    allPosted().filter((p) => p.at > since && !p.lost && !p.back),
  );
  const bad = (name: string) => (people.file && people.doubt(name)) || seen(name);
  const good = rows.map((r, i) => ({ ...r, i })).filter((r) => !gone[r.i] && !bad(r.name));
  const sum = Math.round(good.reduce((n, r) => n + r.amount * 100, 0)) / 100;
  const waiting = rows.some((r) => !looks[r.name] || (people.file && people.doubt(r.name) === undefined));
  const fee = good.reduce((n, r) => n + (looks[r.name]?.claimed ? FEE.later : FEE.first), 0);
  const signatures = Math.ceil(good.length / BAG);
  /** While it goes out, the list stays as it is. */
  const posting = now.at === 'post';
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
    if (!f || posting) return;
    const t = await f.text();
    setNow({ at: 'write' });
    if (!f.name.endsWith('.json')) {
      people.close();
      return setText(t);
    }
    setBusy('Looking for the people behind your packages');
    try {
      await people.read(f.name, t, (done, of) => setBusy(`Looking at package ${done} of ${of}`));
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
    try {
      const who = await purse.open(sum);
      const { postMany } = await import('../lib/post');
      for (let i = 0; i < all.length; i += BAG) {
        const bag = all.slice(i, i + BAG);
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

  if (now.at === 'done') {
    const held = now.posted.flatMap((p) => (p.number === null ? [] : [{ ...p, number: p.number }]));
    const straight = now.posted.length - held.length;
    const link = `${location.origin}${base}/round#${roundLink(held)}`;
    const total = held.reduce((n, p) => n + p.amount, 0);
    return (
      <main className="desk">
        <h1>
          {letters(now.posted.length)} {now.posted.length === 1 ? 'is' : 'are'} posted
        </h1>
        <p className="desk__lead">
          {money(now.posted.reduce((n, p) => n + p.amount, 0))} in{' '}
          {now.txs.length === 1 ? 'one signature' : `${now.txs.length} signatures`}.{' '}
          {straight > 0 && `${straight} went straight to the owner. `}
          {held.length > 0 &&
            `${straight > 0 ? 'The rest' : 'It'} is held until somebody calls for it. They do not know yet, so tell them.`}
        </p>
        {held.length > 0 && (
          <>
            <p>
              One link has all of these letters. Put it where these people read, such as the README of your project, a
              discussion, or a release note. Whoever finds their own page in it can open the letter.
            </p>
            <div className="row">
              <CopyButton className="label is-red" text={roundNotice(link, total, held.length)}>
                Copy a text for GitHub
              </CopyButton>
              <CopyButton className="label" text={link}>
                Copy the link
              </CopyButton>
              <a className="label" href={link} target="_blank" rel="noreferrer">
                See it as they do
              </a>
            </div>
          </>
        )}
        <div className="row">
          <Link to="/sent">What you have posted, and how to take it back</Link>
          <a href={seeTx(now.txs[0]!)} target="_blank" rel="noreferrer">
            On Stellar
          </a>
        </div>
      </main>
    );
  }
  return (
    <main className="desk">
      <h1>Many at once</h1>
      <p className="desk__lead">
        A list of suppliers, or everybody whose work your project is built on. Give a table with a website and an amount
        on each line, or a <b>package.json</b>. One signature posts up to {BAG} of them, and what nobody collects comes
        back the same way.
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
            disabled={!!busy || posting}
          >
            {busy || 'Choose a file'}
          </button>
          {!people.file && (
            <button type="button" className="label" disabled={posting} onClick={() => setText(EXAMPLE)}>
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
        {people.file ? (
          <div className="many__packages">
            <p>
              <b>{people.file.name}</b>: {people.file.people.length} websites stand behind it.
            </p>
            <div className="many__sums">
              {(
                [
                  ['Dollars to share between them', people.total, people.setTotal],
                  ['At least so much for each', people.least, people.setLeast],
                ] as const
              ).map(([say, value, set]) => (
                <label className="field" key={say}>
                  <span>{say}</span>
                  <input
                    inputMode="decimal"
                    readOnly={posting}
                    value={value}
                    onChange={(e) => set(e.target.value.replace(/[^\d.]/g, ''))}
                  />
                </label>
              ))}
            </div>
            {people.missed > 0 && (
              <p>
                It reaches {rows.length}, those with the most packages first. {people.missed} get nothing this time,
                because nobody comes for a few cents.
              </p>
            )}
            <button type="button" className="quiet" disabled={posting} onClick={people.close}>
              Use a table instead
            </button>
          </div>
        ) : (
          <label className="field">
            <span>or write it here</span>
            <textarea
              rows={6}
              readOnly={posting}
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
      {rows.length > 0 && (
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
              {rows.map((r, i) => {
                const was = gone[i];
                const why = bad(r.name);
                return (
                  <tr key={`${r.name}${i}`} className={was ? 'is-done' : why ? 'is-out' : ''}>
                    <td>{r.name}</td>
                    <td>{r.note}</td>
                    <td>
                      {was
                        ? was.open
                          ? `sent on ${clock(was.at)}, and nobody knows yet whether it arrived`
                          : `posted ${was.amount === r.amount ? '' : `with ${money(was.amount)} `}on ${clock(was.at)}`
                        : why ||
                          (looks[r.name]
                            ? looks[r.name]!.claimed
                              ? 'goes straight to the owner'
                              : 'will be held'
                            : 'looking')}{' '}
                      {people.file && !was && !posting && (
                        <button
                          type="button"
                          className="quiet"
                          onClick={() => people.setSkip([...people.skip, r.name])}
                          aria-label={`Leave out ${r.name}`}
                        >
                          leave out
                        </button>
                      )}
                    </td>
                    <td className="num">{money(r.amount)}</td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={3}>{letters(good.length)}</td>
                <td className="num">{money(sum)}</td>
              </tr>
            </tfoot>
          </table>
          {people.silent > 0 && !posting && (
            <p className="no">
              GitHub answers 60 questions an hour, and it did not say whose {people.silent} of these are today. A
              package names the account that its code had when it was written. Try again in an hour, or{' '}
              <button type="button" className="quiet" onClick={people.trust}>
                take the word of the packages
              </button>
              . You can take the money back until somebody collects.
            </p>
          )}
          {people.skip.length > 0 && !posting && (
            <p>
              You have left out {people.skip.join(', ')}.{' '}
              <button type="button" className="quiet" onClick={() => people.setSkip([])}>
                Put them back
              </button>
            </p>
          )}
          {good.length > 0 && !waiting && !posting && (
            <p>
              {signatures === 1 ? 'One signature' : `${signatures} signatures, one for every ${BAG} letters`}, and about{' '}
              {fee < 0.1 ? 'a hundredth of an XLM' : `${fee.toFixed(1)} XLM`} for the network
              {live ? '' : ', of test money'}. The first letter to a website costs most, because it pays for the account
              of the website.
            </p>
          )}
          <button
            type="button"
            className="label is-red"
            onClick={() => void send()}
            disabled={posting || waiting || !good.length}
          >
            {now.at === 'post'
              ? now.done
                ? `${now.done} of ${now.of} posted`
                : 'Posting'
              : waiting
                ? 'Looking at the websites'
                : `Post ${letters(good.length)}`}
          </button>
          {out.length > 0 && !posting && (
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
      {left.length > 0 && (
        <details className="many__left">
          <summary>{left.length} left out</summary>
          <ul>
            {left.map((l, i) => (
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
