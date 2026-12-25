import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

import { look } from '../lib/check';
import type { Sample } from '../lib/pdf';
import { ageOf, type Age } from '../lib/age';
import type { Bill } from '../lib/bills';
import type { Site } from '../lib/post';
import { asAddress, someShop } from '../lib/names';
import { base, cut, live, money, seeTx, practice } from '../lib/world';
import { inWords } from '../lib/words';
import { Typed } from '../paper/Typed';
import { usePurse } from '../purse';
import { Wallets } from './Wallets';
import './invoice.css';

const day = (t: number) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
type File_ = { name: string; print: Uint8Array };

/** The desk for invoices: ask whether one is real, or register your own. */
export default function Invoice() {
  const [params, setParams] = useSearchParams();
  const mine = params.get('do') === 'register';
  /** A file that goes from one side of the desk to the other, for somebody who plays both. */
  const [passed, setPassed] = useState<File_ | null>(null);
  useEffect(() => {
    document.title = 'Invoice | Restante';
  }, []);
  return (
    <main className="desk">
      <div className="two" role="group" aria-label="What do you want to do">
        <button type="button" aria-pressed={!mine} onClick={() => setParams({})}>
          I got an invoice
        </button>
        <button type="button" aria-pressed={mine} onClick={() => setParams({ do: 'register' })}>
          I am sending one
        </button>
      </div>
      {mine ? <Register onShow={(f) => (setPassed(f), setParams({}))} /> : <Check given={passed} />}
    </main>
  );
}

const read = async (name: string, file: Blob): Promise<File_> => ({
  name,
  print: await (await import('../lib/bills')).printOf(file),
});

/** Hands on the file at once, before it is read. A small one may be read before a large one that was chosen earlier. */
function Drop({
  onFile,
  title,
  children,
}: {
  onFile: (f: Promise<File_>) => void;
  title: string;
  children?: ReactNode;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const take = (f?: File) => f && onFile(read(f.name, f));
  return (
    <div
      className={`tray ${over ? 'is-over' : ''}`}
      onDragOver={(e) => (e.preventDefault(), setOver(true))}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => (e.preventDefault(), setOver(false), take(e.dataTransfer.files[0]))}
    >
      <button type="button" className="label is-red" onClick={() => input.current?.click()}>
        {title}
      </button>
      <p>or drop it here. The file stays in your browser. Only its fingerprint is compared.</p>
      {children}
      <input ref={input} type="file" hidden onChange={(e) => (take(e.target.files?.[0]), (e.target.value = ''))} />
    </div>
  );
}

const SAMPLES: [string, string][] = [
  ['invoice-1042.pdf', 'one that is registered'],
  ['invoice-1042-changed.pdf', 'the same with another account number'],
  ['invoice-1041.pdf', 'one that is paid already'],
];

/** The payer's side. One question, one answer, and a stamp. */
function Check({ given }: { given: File_ | null }) {
  const [file, setFile] = useState<File_ | null>(null);
  const [found, setFound] = useState<Bill[] | null>(null);
  const [why, setWhy] = useState('');
  const [paid, setPaid] = useState('');
  const latest = useRef(0);
  const ask = async (given: Promise<File_>) => {
    const turn = ++latest.current;
    setFile(null);
    setFound(null);
    setWhy('');
    try {
      const f = await given;
      if (turn !== latest.current) return;
      setFile(f);
      const bills = await (await import('../lib/bills')).whoSent(f.print);
      // An answer about another file, which came late, must not stand under this one.
      if (turn === latest.current) setFound(bills);
    } catch (e) {
      if (turn === latest.current) setWhy(inWords(e, 'invoice'));
    }
  };
  useEffect(() => void (given && ask(Promise.resolve(given))), [given]);
  const sample = (n: string) => ask(fetch(`/samples/${n}`).then(async (r) => read(n, await r.blob())));
  return (
    <>
      <h1>Did they really send this?</h1>
      <p className="desk__lead">
        An invoice in an email can be changed on its way: one new account number, and the money is gone. A website can
        register the invoices it sends. Show the file here, and you see whether this is one of them.
      </p>
      <Drop title="Choose the invoice" onFile={(f) => void ask(f)}>
        {!live && !practice && (
          <p>
            Nothing at hand? Try{' '}
            {SAMPLES.map(([n, say], i) => (
              <span key={n}>
                {i > 0 && ' or '}
                <button type="button" className="quiet" onClick={() => void sample(n)}>
                  {say}
                </button>
              </span>
            ))}
            .
          </p>
        )}
        {practice && (
          <p>
            Nothing at hand? <Link to="/invoice?do=register">Send one yourself first</Link>. Then show it here.
          </p>
        )}
      </Drop>
      <div className="desk__say" role="status">
        {!file && why && <p className="no">{why}</p>}
        <AnimatePresence mode="wait">
          {file && (
            <motion.div
              key={file.name + (found ? found.length : '')}
              ref={(e) => found && e?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })}
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
            >
              {!found && !why && <p>Asking about {file.name}</p>}
              {why && <p className="no">{why}</p>}
              {found?.length === 0 && (
                <div className="answer is-bad">
                  <span className="rubber">Not registered</span>
                  <div>
                    <h2>No website has registered this file</h2>
                    <p>
                      Most companies do not register theirs, so this alone says nothing about them. If this one does,
                      the file was changed after it was sent. Either way, call them before you pay a new account number,
                      on a number you already had.
                    </p>
                  </div>
                </div>
              )}
              {found?.map((b) => (
                <Answer
                  key={b.site}
                  b={b}
                  file={file}
                  tx={paid}
                  again={(tx = '') => (setPaid(tx), void ask(Promise.resolve(file)))}
                />
              ))}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </>
  );
}

function Answer({
  b,
  file,
  tx,
  again,
}: {
  b: Bill;
  file: File_;
  /** The payment, if it was made here just now. */
  tx: string;
  again: (tx?: string) => void;
}) {
  const purse = usePurse();
  const [age, setAge] = useState<Age | null>(null);
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState('');
  const [wallets, setWallets] = useState(false);
  /** Who runs the website today. It may have changed hands since this invoice was registered. */
  const [site, setSite] = useState<Site | null>(null);
  useEffect(() => void import('../lib/post').then((m) => m.lookAt(b.site)).then(setSite, () => {}), [b.site]);
  /** The one who looks at it may be the one who sent it. */
  const mine = !!purse.id && site?.keeper === purse.id;
  const until = site?.record?.next ? day(Number(site.record.at) * 1000) : '';
  const nobody = !!site && !site.keeper;
  useEffect(() => void ageOf(b.site).then(setAge, () => {}), [b.site]);
  // Only a person can say whether this name is the one they deal with. Until they have, nothing here says "real".
  const [sure, setSure] = useState(false);
  const seen = look(b.site);
  const doubt =
    seen.no ||
    seen.careful ||
    (b.state === 'open' && until
      ? `Two people say that they run ${b.site}. Somebody may have broken into it. That is settled on ${until}, so do not pay before.`
      : b.state === 'open' && nobody
        ? `Nobody has shown fresh papers for ${b.site}, so nobody can be paid there now. Ask them.`
        : '');
  const short = b.amount > (purse.dollars ?? (live ? Infinity : 115));
  const pay = async () => {
    if (live && !purse.id) return setWallets(true);
    setBusy(true);
    setWhy('');
    try {
      const { payBill } = await import('../lib/bills');
      const { tx } = await payBill(await purse.open(b.amount), b.site, file.print);
      purse.look();
      again(tx);
    } catch (e) {
      setWhy(inWords(e, 'invoice'));
    }
    setBusy(false);
  };
  const cancel = async () => {
    setBusy(true);
    setWhy('');
    try {
      const { withdraw } = await import('../lib/bills');
      await withdraw(await purse.open(), b.site, file.print);
      again();
    } catch (e) {
      setWhy(inWords(e, 'invoice'));
    }
    setBusy(false);
  };
  return (
    <div
      className={`answer ${b.state === 'withdrawn' || (doubt && !sure) ? 'is-bad' : b.state === 'open' && !sure ? '' : 'is-good'}`}
    >
      <span className="rubber">
        {b.state === 'paid'
          ? 'Paid'
          : b.state === 'withdrawn'
            ? 'Withdrawn'
            : sure
              ? 'Real'
              : doubt
                ? 'Careful'
                : 'Registered'}
      </span>
      <div>
        <h2>
          <b>{seen.name === b.site ? seen.shown : b.site}</b> sent this
        </h2>
        <p className="answer__sum">
          {b.dollars ? money(b.amount) : `${b.amount} of another token`}
          {b.note && <span>{b.note}</span>}
        </p>
        <p>
          Registered {day(b.at)}
          {b.due > 0 && `, due ${day(b.due)}`}.{age && ` ${age.name} has existed since ${age.since.getFullYear()}.`}
        </p>
        {doubt && <p className="no">{doubt}</p>}
        {b.state === 'open' && !sure && (
          <>
            <p>
              <b>Is {b.site} who you deal with?</b> Compare every letter with an address you already had, and not with
              one in the invoice.
            </p>
            <button type="button" className="label" onClick={() => setSure(true)}>
              Yes, that is them
            </button>
          </>
        )}
        {b.state === 'open' && sure && <p>The money goes to whoever runs {b.site}, and to nobody else.</p>}
        {b.state === 'paid' && (
          <p>
            Paid by {b.by === purse.id ? 'you' : cut(b.by!, 5, 5)} on {day(b.when!)}.{' '}
            {tx && (
              <a href={seeTx(tx)} target="_blank" rel="noreferrer">
                See it on Stellar
              </a>
            )}
          </p>
        )}
        {b.state === 'withdrawn' && <p>The website took it back on {day(b.when!)}. Do not pay it.</p>}
        {b.state === 'open' && sure && b.dollars && !nobody && (
          <button type="button" className="label is-red" onClick={() => void pay()} disabled={busy || short}>
            {busy ? 'Paying' : `Pay ${b.site} ${money(b.amount)}`}
          </button>
        )}
        {b.state === 'open' && mine && (
          <p>
            You run {b.site}.{' '}
            <button type="button" className="quiet" onClick={() => void cancel()} disabled={busy}>
              Take this invoice back
            </button>
            , so that nobody can pay it any more.
          </p>
        )}
        {b.state === 'open' && sure && short && (
          <p>
            There{' '}
            {purse.kind === 'test' || !purse.id
              ? 'is about $100 in a test wallet'
              : `is ${money(purse.dollars ?? 0)} in this wallet`}
            , so this one cannot be paid from it.{' '}
            {!live && !practice && <a href="/practice/invoice?do=register">Make one of your own and pay it</a>}
          </p>
        )}
        {why && <p className="no">{why}</p>}
      </div>
      {wallets && <Wallets onClose={() => setWallets(false)} />}
    </div>
  );
}

/** The sender's side: a fingerprint under the name of the website. */
function Register({ onShow }: { onShow: (f: File_) => void }) {
  const purse = usePurse();
  const [params] = useSearchParams();
  const [file, setFile] = useState<File_ | null>(null);
  const [typed, setTyped] = useState(() => params.get('for') ?? (practice ? someShop() : ''));
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [due, setDue] = useState(() => new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10));
  const [state, setState] = useState<{ busy?: boolean; why?: string; tx?: string }>({});
  const [keeper, setKeeper] = useState<{ name: string; account: string | null } | null>(null);
  const site = asAddress(typed);
  useEffect(() => {
    setKeeper(null);
    if (!site) return;
    const wait = setTimeout(
      () =>
        void import('../lib/post')
          .then((m) => m.lookAt(site))
          .then(
            (s) => setKeeper({ name: site, account: s.keeper }),
            () => {},
          ),
      320,
    );
    return () => clearTimeout(wait);
  }, [site]);
  const [made, setMade] = useState<Sample | null>(null);
  const latest = useRef<Promise<File_>>(undefined);
  const take = async (given: Promise<File_>) => {
    latest.current = given;
    const f = await given.catch(() => null);
    if (latest.current === given && f) setFile(f);
  };
  const sample = async (s: Sample): Promise<File_> => {
    const [{ sampleInvoice }, { printOf }] = await Promise.all([import('../lib/pdf'), import('../lib/bills')]);
    return { name: `invoice-${s.number}.pdf`, print: await printOf(sampleInvoice(s)) };
  };
  const begin = async () => {
    const name = site || 'your-company.example';
    const s = {
      site: name,
      number: 1000 + Math.floor(Math.random() * 9000),
      dollars: 24,
      account: (await import('../lib/stellar')).boxOf(name),
    };
    setMade(s);
    setFile(await sample(s));
    setAmount('24.00');
    setNote(`Invoice ${s.number}`);
  };
  const own = !!keeper && keeper.name === site && !!purse.id && keeper.account === purse.id;
  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (!file) return;
    setState({ busy: true });
    try {
      const { issue } = await import('../lib/bills');
      setState({
        tx: (
          await issue(await purse.open(), site, file.print, Number(amount), Date.parse(`${due}T23:59:59Z`), note.trim())
        ).tx,
      });
    } catch (err) {
      setState({ why: inWords(err, 'invoice') });
    }
  };
  if (state.tx)
    return (
      <>
        <h1>Now it can be checked</h1>
        <p className="desk__lead">
          Send {file!.name} the way you always do, and tell them to show it at{' '}
          <b>
            {location.host}
            {base}/invoice
          </b>{' '}
          before they pay. Send exactly this file: saving it again makes another one.
        </p>
        <p>
          <a href={seeTx(state.tx)} target="_blank" rel="noreferrer">
            See it on Stellar
          </a>
        </p>
        <div className="row">
          <button type="button" className="label is-red" onClick={() => onShow(file!)}>
            Now be the customer
          </button>
          {made && (
            <button
              type="button"
              className="label"
              onClick={() =>
                void sample({ ...made, account: 'GDX9KQ7T2M4VZLWJ5PH8RNC3YBEF6SAUDOGI2XQ4T7M9KVLWZ5PH41QK' }).then(
                  onShow,
                )
              }
            >
              Show it with another account number
            </button>
          )}
          <button
            type="button"
            className="quiet"
            onClick={() => (setState({}), setFile(null), setMade(null), setAmount(''), setNote(''))}
          >
            Register another
          </button>
        </div>
      </>
    );
  return (
    <form onSubmit={(e) => void send(e)} className="reg">
      <h1>Let them check that it is yours</h1>
      <p className="desk__lead">
        Register the finished file before you send it. Its fingerprint goes under the name of your website, and only you
        can put it there.
      </p>
      <div className="line">
        <p>My website</p>
        <Typed
          label="Your web address"
          value={typed}
          onValue={setTyped}
          sizes={[44, 18]}
          ghost="your-company.com"
          inputMode="url"
        />
      </div>
      {site && keeper && !own && (
        <p className="no">
          {keeper.account
            ? purse.id
              ? `${site} belongs to ${cut(keeper.account, 5, 5)} here. Use that wallet to register an invoice.`
              : `${site} is known here. Connect the wallet it belongs to.`
            : `Nobody runs ${site} here yet. `}
          {!keeper.account && (
            <Link to={`/collect?for=${site}&then=invoice`}>{practice ? 'Be its owner first' : 'Collect it first'}</Link>
          )}
        </p>
      )}
      <Drop title={file ? 'Choose another file' : 'Choose the invoice'} onFile={(f) => void take(f)}>
        {file && (
          <p>
            <b>{file.name}</b>
          </p>
        )}
        {!live && !file && (
          <p>
            Nothing at hand?{' '}
            <button type="button" className="quiet" onClick={() => void begin()}>
              Make a sample invoice
            </button>
          </p>
        )}
      </Drop>
      <div className="reg__row">
        <label className="field">
          <span>Amount in dollars</span>
          <input
            required
            inputMode="decimal"
            pattern="\d{1,9}(\.\d{1,2})?"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="2400.00"
          />
        </label>
        <label className="field">
          <span>Due</span>
          <input required type="date" value={due} onChange={(e) => setDue(e.target.value)} />
        </label>
        <label className="field">
          <span>Note, public</span>
          <input value={note} maxLength={80} onChange={(e) => setNote(e.target.value)} placeholder="Invoice 1042" />
        </label>
      </div>
      {state.why && (
        <p className="no" role="alert">
          {state.why}
        </p>
      )}
      <button className="label is-red" type="submit" disabled={!own || !file || !amount || state.busy}>
        {state.busy ? 'Registering' : 'Register it'}
      </button>
    </form>
  );
}
