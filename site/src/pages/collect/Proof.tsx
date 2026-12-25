import { useEffect, useRef, useState } from 'react';

import { homeOn, links, proofFile, type Home } from '../../lib/github';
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
        <div className="two" role="group" aria-label="How to prove it">
          <button type="button" aria-pressed={by === 'http-01'} onClick={() => setBy('http-01')}>
            As a file
          </button>
          <button type="button" aria-pressed={by === 'dns-01'} onClick={() => setBy('dns-01')}>
            As a name record
          </button>
        </div>
      )}
      {pages ? (
        <OnGithub c={c} busy={busy} onFound={go} />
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
        {!pages && (
          <button type="button" className="label is-red" disabled={busy} onClick={go}>
            {busy ? 'Looking' : 'It is there'}
          </button>
        )}
        {stop}
      </div>
    </>
  );
}

/**
 * For somebody whose page is on GitHub. They press two or three buttons there, and this page sees by itself when the file
 * has arrived. So nobody has to know what a certificate is, or when to come back.
 */
function OnGithub({ c, busy, onFound }: { c: Claiming; busy: boolean; onFound: () => void }) {
  const [home, setHome] = useState<Home | null>(null);
  const [opened, setOpened] = useState(0);
  const [now, setNow] = useState(Date.now());
  const found = useRef(false);
  useEffect(() => void homeOn(c.name).then(setHome), [c.name]);
  const arrived = useRef(onFound);
  useEffect(() => void (arrived.current = onFound));
  useEffect(() => {
    let left = false;
    let wait: ReturnType<typeof setTimeout>;
    const look = async () => {
      setNow(Date.now());
      const yes = await import('../../lib/claim').then((m) => m.fileIsThere(c)).catch(() => false);
      if (left) return;
      if (yes && !found.current) {
        found.current = true;
        return arrived.current();
      }
      wait = setTimeout(() => void look(), 5000);
    };
    void look();
    return () => {
      left = true;
      clearTimeout(wait);
    };
  }, [c]);
  if (!home) return <p>Looking at your page.</p>;
  const file = proofFile(c.proof, home);
  const slow = opened > 0 && now - opened > 150_000;
  return (
    <>
      <ol className="todo">
        {!home.page && (
          <li>
            <a className="label is-red" href={links.make(c.name)} target="_blank" rel="noreferrer">
              Make your page
            </a>
            <span>
              There is nothing at {c.name} yet. GitHub opens with the name filled in. Press “Create repository”, and
              come back here.
            </span>
          </li>
        )}
        <li>
          <a
            className={`label ${home.page ? 'is-red' : ''}`}
            href={links.add(c.name, file, home)}
            target="_blank"
            rel="noreferrer"
            onClick={() => setOpened(Date.now())}
          >
            Add the file on GitHub
          </a>
          <span>It opens filled in. Press “Commit changes”, and once more in the small window.</span>
        </li>
      </ol>
      <p className="todo__wait" role="status">
        <i aria-hidden />
        {busy
          ? 'It is there. Going on by itself.'
          : opened
            ? 'Waiting for GitHub. That takes about a minute, and then this goes on by itself.'
            : 'This page sees by itself when the file is there. Leave it open.'}
      </p>
      {slow && !busy && (
        <p className="fine">
          Longer than usual. Look whether{' '}
          <a href={links.settings(c.name)} target="_blank" rel="noreferrer">
            Pages is switched on
          </a>{' '}
          for the branch with the file. If a workflow builds your page, the file belongs into its folder for fixed
          files, as <b>{c.proof.path.slice(1)}</b>, with only <b>{c.proof.text}</b> in it.
        </p>
      )}
    </>
  );
}
