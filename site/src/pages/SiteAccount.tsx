import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';

import type { Letter } from '../lib/post';
import { base, clock, cut, money, seeContract, seeTx, world } from '../lib/world';
import { No, inWords } from '../lib/words';
import { CopyButton } from '../paper/copy';
import { usePurse } from '../purse';
import { Cash } from './Cash';

/** A date for any calendar, two weeks before the papers run out. */
const reminder = (name: string, until: number) => {
  const day = (ms: number) => new Date(ms).toISOString().slice(0, 10).replaceAll('-', '');
  const at = until - 14 * 86_400_000;
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Restante//EN',
    'BEGIN:VEVENT',
    `UID:${name}-${day(until)}@restante`,
    `DTSTAMP:${day(Date.now())}T000000Z`,
    `DTSTART;VALUE=DATE:${day(at)}`,
    `SUMMARY:Show fresh papers for ${name}`,
    `DESCRIPTION:They run out on ${clock(until)}. ${location.origin}${base}/collect?for=${name}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return `data:text/calendar;charset=utf-8,${encodeURIComponent(lines.join('\r\n'))}`;
};

type Say = { busy?: string; why?: string; tx?: string; done?: string };

/** What the owner of a website can do with it: it has a Stellar account of its own, and that account can pay. */
export function SiteAccount({
  name,
  until,
  box,
  dollars,
  letters,
  onChange,
}: {
  name: string;
  until: number;
  box: string;
  dollars: number;
  letters: Letter[];
  onChange: () => void;
}) {
  const purse = usePurse();
  const [to, setTo] = useState('');
  const [amount, setAmount] = useState('');
  const [next, setNext] = useState('');
  /** A name that looks like a well-known one, which the owner means all the same. */
  const [sure, setSure] = useState('');
  const [say, setSay] = useState<Say>({});
  const run = async (busy: string, done: string, work: () => Promise<string>) => {
    setSay({ busy });
    try {
      const tx = await work();
      setSay({ tx, done });
      purse.look();
      onChange();
    } catch (e) {
      console.error(busy, e);
      setSay({ why: inWords(e, 'box') });
    }
  };
  const pay = (e: FormEvent) => {
    e.preventDefault();
    void run('pay', `${name} paid ${to.trim()} ${money(Number(amount))}.`, async () => {
      const [p, s, { check }, sdk] = await Promise.all([
        import('../lib/post'),
        import('../lib/stellar'),
        import('../lib/check'),
        import('@stellar/stellar-sdk'),
      ]);
      const text = to.trim();
      const account = [
        sdk.StrKey.isValidEd25519PublicKey,
        sdk.StrKey.isValidContract,
        sdk.StrKey.isValidMed25519PublicKey,
      ].some((ok) => ok(text));
      if (account) return (await p.sendFrom(await purse.open(), name, text, Number(amount))).tx;
      const site = await check(text);
      if (site.no) throw new No(site.no);
      if (site.careful && sure !== site.name) {
        setSure(site.name);
        throw new No(`${site.careful} Press Pay again if you mean it.`);
      }
      // This is a plain transfer, which cannot come back. So it goes only to a website that somebody runs here.
      if (!(await p.lookAt(site.name)).keeper)
        throw new No(
          `Nobody has shown papers for ${site.shown} here, so this money could not come back. Write it a letter from your own wallet instead.`,
        );
      return (await p.sendFrom(await purse.open(), name, s.boxOf(site.name), Number(amount))).tx;
    });
  };
  const handOn = async (to: string) => {
    const [p, s, sdk] = await Promise.all([
      import('../lib/post'),
      import('../lib/stellar'),
      import('@stellar/stellar-sdk'),
    ]);
    if (!sdk.StrKey.isValidEd25519PublicKey(to) && !sdk.StrKey.isValidContract(to))
      throw new No('That is not a Stellar account. It starts with G or C and has 56 letters.');
    // An account that does not exist could never use what it is given.
    if (sdk.StrKey.isValidEd25519PublicKey(to)) await s.at(to);
    else if (!(await s.exists(to)))
      throw new No('There is no contract at this address, so nobody could ever use the website again.');
    return (await p.moveTo(await purse.open(), name, to)).tx;
  };
  const badge = `<a href="${location.origin}${base}/?to=${name}"><img src="${location.origin}/badge.svg" alt="Send money to ${name}" width="180" height="56"></a>`;
  return (
    <div className="own">
      <h2>The account of {name}</h2>
      <p>
        <b className="num own__sum">{money(dollars)}</b>{' '}
        <a href={seeContract(box)} target="_blank" rel="noreferrer">
          {cut(box, 6, 6)}
        </a>
      </p>
      <p>It belongs to the website, and you answer for it. Its address never changes, even if you sell the site.</p>
      {letters.length > 0 && (
        <details>
          <summary>
            {letters.length === 1 ? 'One letter came with it' : `${letters.length} letters came with it`}
          </summary>
          <ul className="own__letters">
            {letters.map((l) => (
              <li key={l.number}>
                <b className="num">{money(l.amount)}</b> {l.note || 'no note'}, from {cut(l.from)} on {clock(l.at)}
              </li>
            ))}
          </ul>
        </details>
      )}
      <form className="own__pay" onSubmit={pay}>
        <label className="field">
          <span>Pay from it to</span>
          <input
            required
            value={to}
            onChange={(e) => setTo(e.target.value)}
            placeholder="another-site.com, or G… C… M…"
            autoCapitalize="none"
            spellCheck={false}
          />
        </label>
        <label className="field">
          <span>Dollars</span>
          <input
            required
            inputMode="decimal"
            pattern="\d{1,9}(\.\d{1,2})?"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="0.00"
          />
        </label>
        <button
          className="label"
          type="submit"
          disabled={!!say.busy || !(Number(amount) > 0) || Number(amount) > dollars}
        >
          {say.busy === 'pay' ? 'Paying' : 'Pay'}
        </button>
      </form>
      <div className="row">
        {dollars > 0 && (
          <button
            type="button"
            className="label is-red"
            disabled={!!say.busy}
            onClick={() =>
              void run(
                'empty',
                'It is in your wallet.',
                async () =>
                  (
                    await (
                      await import('../lib/post')
                    ).sendFrom(await purse.open(), name, (await purse.open()).id, dollars)
                  ).tx,
              )
            }
          >
            {say.busy === 'empty' ? 'Moving it' : `Move ${money(dollars)} to my wallet`}
          </button>
        )}
        <Link className="label" to={`/invoice?do=register&for=${name}`}>
          Register an invoice
        </Link>
      </div>
      {world.anchor && <Cash name={name} box={box} dollars={dollars} onChange={onChange} />}
      <div role="status">
        {say.done && (
          <p>
            {say.done}{' '}
            <a href={seeTx(say.tx!)} target="_blank" rel="noreferrer">
              See it on Stellar
            </a>
          </p>
        )}
        {say.why && <p className="no">{say.why}</p>}
      </div>
      <p>
        Your papers are good until {clock(until)}. Show fresh ones before that.{' '}
        <a href={reminder(name, until)} download={`${name}.ics`}>
          Put it in my calendar
        </a>
      </p>
      <details>
        <summary>A button for your website</summary>
        <img src="/badge.svg" alt="" width="180" height="56" />
        <pre className="own__code">{badge}</pre>
        <CopyButton text={badge}>Copy it</CopyButton>
      </details>
      <details>
        <summary>Hand it on</summary>
        <label className="field">
          <span>Another Stellar account of yours, or of the new owner</span>
          <input value={next} onChange={(e) => setNext(e.target.value.trim())} placeholder="G…" spellCheck={false} />
        </label>
        <p>
          Everything goes with the website: its account, {money(dollars)} in it, and whatever comes later. You cannot
          take it back.
        </p>
        {dollars > 0 && (
          <p>To stop using it here, take the money out first. What stays belongs to whoever shows papers next.</p>
        )}
        <div className="row">
          <button
            type="button"
            className="label"
            disabled={!!say.busy || next.length !== 56}
            onClick={() => setSure(sure === next ? '' : next)}
          >
            {say.busy === 'move' ? 'Handing over' : sure === next && next ? 'No, keep it' : 'Hand it to them'}
          </button>
          <button
            type="button"
            className="label"
            disabled={!!say.busy || dollars > 0}
            onClick={() =>
              void run(
                'release',
                'Nobody runs it here now. New money will be held.',
                async () => (await (await import('../lib/post')).release(await purse.open(), name)).tx,
              )
            }
          >
            {say.busy === 'release' ? 'One moment' : 'Stop using it here'}
          </button>
        </div>
        {/* In another place than the first button, so that a double click can never give a website away. */}
        {sure === next && next && !say.busy && (
          <div className="own__sure">
            <p>
              Compare all 56 letters. This gives <b>{name}</b> to:
            </p>
            <p className="num">{next}</p>
            <button
              type="button"
              className="label is-red"
              onClick={() => (
                setSure(''),
                void run('move', `${name} belongs to ${cut(next)} now.`, () => handOn(next))
              )}
            >
              Yes, hand over {name} and {money(dollars)}
            </button>
          </div>
        )}
      </details>
    </div>
  );
}
