import { useEffect, useRef, type ReactNode } from 'react';

import './slip.css';

/** A sheet of paper laid over the page. The browser's own dialog keeps the focus and the Escape key right. */
export function Slip({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!box.current?.open) box.current?.showModal();
  }, []);
  return (
    // A click beside the sheet closes it. With the keyboard the Escape key does, which the browser sees to.
    // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
    <dialog
      className="over"
      ref={box}
      aria-label={title}
      onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && box.current?.close()}
    >
      <div className="over__in">
        <h2>{title}</h2>
        {children}
        <button type="button" className="quiet" onClick={() => box.current?.close()}>
          Close
        </button>
      </div>
    </dialog>
  );
}
