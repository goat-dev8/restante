import { useState } from 'react';

import type { Outcome } from '../lib/claim';
import { No, inWords } from '../lib/words';
import { usePurse } from '../purse';
import { Copy } from '../paper/copy';

/** For people whose website runs on a machine of their own. The key of the certificate never leaves it. */
export function ServerWay({
  name,
  keeper,
  onDone,
}: {
  name: string;
  keeper: () => Promise<string>;
  onDone: (o: Outcome) => void;
}) {
  const purse = usePurse();
  const [pem, setPem] = useState('');
  const [ready, setReady] = useState<{ chain: Uint8Array[]; to: string; command: string } | null>(null);
  const [signed, setSigned] = useState('');
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState('');
  const fail = async (e: unknown) => (console.error('server way', e), setWhy(inWords(e)), setBusy(false));

  const read = async () => {
    setWhy('');
    setBusy(true);
    try {
      const [{ atHome, stillFresh }, { fromPem, readPapers }] = await Promise.all([
        import('../lib/claim'),
        import('../lib/papers'),
      ]);
      const chain = fromPem(pem);
      if (!chain.length) throw new No('There is no certificate in this text. Paste the whole file fullchain.pem.');
      const p = readPapers(chain[0]!);
      if (!p.all.includes(name))
        throw new No(`This certificate is for ${p.all.slice(0, 3).join(', ') || 'nobody'}, not for ${name}.`);
      if (!stillFresh(p))
        throw new No('This certificate was made more than two hours ago. Make a new one with the command above.');
      if (p.until.getTime() - p.from.getTime() > 46 * 86_400_000)
        throw new No('This certificate lives too long. Ask for the profile tlsserver, as in the command above.');
      const to = await keeper();
      setReady({ chain, to, command: await atHome(name, chain, to) });
      setBusy(false);
    } catch (e) {
      await fail(e);
    }
  };
  const send = async () => {
    setWhy('');
    setBusy(true);
    try {
      const { fromOpenssl, show } = await import('../lib/claim');
      onDone(await show(name, ready!.chain, ready!.to, fromOpenssl(signed), await purse.open()));
    } catch (e) {
      await fail(e);
    }
  };
  return (
    <div className="server">
      <p>1. On your server, make a fresh certificate. Certbot 4 or newer can do it:</p>
      <Copy
        text={`certbot certonly --force-renewal --key-type ecdsa --elliptic-curve secp256r1 --preferred-profile tlsserver -d ${name}`}
      >
        Command
      </Copy>
      <label className="field">
        <span>2. Paste the file fullchain.pem. It is public, and holds no key</span>
        <textarea
          rows={4}
          value={pem}
          onChange={(e) => (setPem(e.target.value), setReady(null))}
          placeholder={'-----BEGIN CERTIFICATE-----'}
          spellCheck={false}
        />
      </label>
      {!ready && (
        <button type="button" className="label is-red" onClick={() => void read()} disabled={!pem.trim() || busy}>
          {busy ? 'Reading it' : 'Read it'}
        </button>
      )}
      {ready && (
        <>
          <p>3. Let your server sign who gets the account. The key stays where it is:</p>
          <Copy text={ready.command}>Command</Copy>
          <label className="field">
            <span>4. Paste the line it prints</span>
            <input
              value={signed}
              onChange={(e) => setSigned(e.target.value)}
              placeholder="MEUCIQ…"
              autoComplete="off"
              spellCheck={false}
            />
          </label>
          <button type="button" className="label is-red" onClick={() => void send()} disabled={!signed.trim() || busy}>
            {busy ? 'Showing it' : 'Show it to the contract'}
          </button>
        </>
      )}
      {why && (
        <p className="no" role="alert">
          {why}
        </p>
      )}
    </div>
  );
}
