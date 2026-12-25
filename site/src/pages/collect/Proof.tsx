import { useState } from 'react';

import type { Claiming } from '../../lib/pocket';
import { Copy } from '../../paper/copy';

/** The one thing the owner does outside this page: put a line of text where only they can. */
export function Proof({
  c,
  why,
  onShow,
  onStop,
}: {
  c: Claiming;
  why?: string;
  onShow: (c: Claiming, by: 'http-01' | 'dns-01') => Promise<void>;
  onStop: () => void;
}) {
  const [by, setBy] = useState<'http-01' | 'dns-01'>('http-01');
  const [busy, setBusy] = useState(false);
  const pages = c.name.endsWith('.github.io');
  const repo = `https://github.com/${c.name.split('.')[0]}/${c.name}`;
  const file = c.proof.path.slice(1);
  const go = () => (setBusy(true), void onShow(c, by).finally(() => setBusy(false)));
  const save = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([c.proof.text], { type: 'text/plain' }));
    a.download = c.proof.token;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const say = why && (
    <p className="no" role="alert">
      {why}
    </p>
  );
  const stop = (
    <button type="button" className="quiet" onClick={onStop}>
      Start again
    </button>
  );
  if (c.pem)
    return (
      <>
        <h1>Your papers are ready</h1>
        <p>
          Let&rsquo;s Encrypt has made the certificate for {c.name}. Only the last step is missing, and it can be tried
          again for two hours.
        </p>
        {say}
        <div className="slip__go">
          <button type="button" className="label is-red" disabled={busy} onClick={go}>
            {busy ? 'Showing them' : 'Show them again'}
          </button>
          {stop}
        </div>
      </>
    );
  return (
    <>
      <h1>Put this on {c.name}</h1>
      {!pages && (
        <div className="two" role="tablist" aria-label="How to prove it">
          <button type="button" role="tab" aria-selected={by === 'http-01'} onClick={() => setBy('http-01')}>
            As a file
          </button>
          <button type="button" role="tab" aria-selected={by === 'dns-01'} onClick={() => setBy('dns-01')}>
            As a name record
          </button>
        </div>
      )}
      {pages ? (
        <ol className="todo">
          <li>
            <a
              className="label is-red"
              href={`${repo}/new/HEAD?filename=${encodeURIComponent(file)}&value=${encodeURIComponent(c.proof.text)}`}
              target="_blank"
              rel="noreferrer"
            >
              Add the file on GitHub
            </a>
            <span>It opens filled in. Press “Commit changes”.</span>
          </li>
          <li>
            <a
              className="label"
              href={`${repo}/new/HEAD?filename=.nojekyll&value=yes`}
              target="_blank"
              rel="noreferrer"
            >
              Add .nojekyll
            </a>
            <span>Only if your page does not have it. Without it GitHub hides the first file.</span>
          </li>
        </ol>
      ) : by === 'http-01' ? (
        <>
          <p>Save this file and put it here, so that anybody can open it:</p>
          <Copy text={`http://${c.name}${c.proof.path}`}>Place</Copy>
          <Copy text={c.proof.text}>Text in it</Copy>
          <button type="button" className="label" onClick={save}>
            Save the file
          </button>
        </>
      ) : (
        <>
          <p>Add this where your web address is managed. It can take a few minutes to be seen.</p>
          <Copy text={c.proof.record}>TXT record</Copy>
          <Copy text={c.proof.value}>Value</Copy>
        </>
      )}
      {say}
      <div className="slip__go">
        <button type="button" className={`label ${pages ? '' : 'is-red'}`} disabled={busy} onClick={go}>
          {busy ? 'Looking' : 'It is there'}
        </button>
        {stop}
      </div>
    </>
  );
}
