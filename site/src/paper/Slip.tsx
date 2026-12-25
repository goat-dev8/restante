import { useEffect, useRef, type ReactNode } from 'react';

import './slip.css';

/** A sheet of paper laid over the page. The browser's own dialog keeps the focus and the Escape key right. */
export function Slip({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!box.current?.open) box.current?.showModal();
  }, []);
  return (
    <dialog className="over" ref={box} aria-label={title} onClose={onClose} onClick={(e) => e.target === e.currentTarget && box.current?.close()}>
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
