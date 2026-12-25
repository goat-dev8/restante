import { useEffect, useRef, useState, type ReactNode } from 'react';

/** Copies a text, and says so for a moment. `copied` is what was copied last, by the name it was given. */
export function useCopy() {
  const [copied, setCopied] = useState('');
  const wait = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(wait.current), []);
  const copy = (text: string, what = text) =>
    void navigator.clipboard.writeText(text).then(() => {
      setCopied(what);
      clearTimeout(wait.current);
      wait.current = setTimeout(() => setCopied(''), 1500);
    });
  return { copied, copy };
}

/** A line to copy, with a name in front. */
export function Copy({ text, children }: { text: string; children: ReactNode }) {
  const { copied, copy } = useCopy();
  return (
    <button type="button" className="copy" onClick={() => copy(text)}>
      <span>{children}</span>
      <code>{text}</code>
      <em aria-live="polite">{copied ? 'Copied' : 'Copy'}</em>
    </button>
  );
}

/** A plain button that copies something. */
export function CopyButton({
  text,
  children,
  className = 'label',
}: {
  text: string;
  children: ReactNode;
  className?: string;
}) {
  const { copied, copy } = useCopy();
  return (
    <button type="button" className={className} onClick={() => copy(text)}>
      {copied ? 'Copied' : children}
    </button>
  );
}
