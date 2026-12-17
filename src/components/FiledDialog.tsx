'use client';
import {useEffect, useRef} from 'react';
import type {Card} from '@/lib/types';

// The envelope: finished cards filed off the board, newest first. "Put back" pins one back up in its column;
// "Put all back" empties the envelope.
export function FiledDialog({cards, onPutBack, onPutBackAll, onClose}: {
  cards: Card[]; onPutBack: (id: string) => void; onPutBackAll: () => void; onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  const sorted = [...cards].sort((a, b) => (b.filed_at ?? '').localeCompare(a.filed_at ?? ''));
  return (
    <dialog ref={ref} className="card-dialog envelope-dialog" onClose={onClose} aria-labelledby="filed-title">
      <h2 id="filed-title">Filed cards</h2>
      {sorted.length === 0 ? <p className="muted">The envelope is empty.</p> : (
        <ul className="filed-list">
          {sorted.map(c => (
            <li key={c.id}>
              <span>{c.title}<br /><span className="muted">Filed {new Date(c.filed_at!).toLocaleDateString(undefined, {month: 'short', day: 'numeric'})}</span></span>
              <button type="button" onClick={() => onPutBack(c.id)}>Put back<span className="sr-only"> {c.title}</span></button>
            </li>
          ))}
        </ul>
      )}
      <div className="row actions">
        {sorted.length > 1 && <button type="button" onClick={onPutBackAll}>Put all {sorted.length} back</button>}
        <span className="spacer" />
        <button type="button" onClick={() => ref.current?.close()}>Close</button>
      </div>
    </dialog>
  );
}
