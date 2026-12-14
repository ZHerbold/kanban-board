'use client';
import {useEffect, useRef, useState} from 'react';
import type {Card, Member} from '@/lib/types';

type Props = {
  card: Card; members: Member[];
  onSave: (changes: Pick<Card, 'title' | 'description' | 'assignee_id' | 'due_date'>) => void;
  onDelete: () => void; onClose: () => void;
};

export function CardDialog({card, members, onSave, onDelete, onClose}: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [title, setTitle] = useState(card.title);
  const [description, setDescription] = useState(card.description);
  const [assignee, setAssignee] = useState(card.assignee_id ?? '');
  const [due, setDue] = useState(card.due_date ?? '');

  useEffect(() => { ref.current?.showModal(); }, []);

  return (
    <dialog ref={ref} className="card-dialog" onClose={onClose} aria-labelledby="card-dialog-title">
      <form method="dialog" className="stack" onSubmit={e => {
        e.preventDefault();
        onSave({title: title.trim(), description, assignee_id: assignee || null, due_date: due || null});
      }}>
        <h2 id="card-dialog-title">Edit card</h2>
        <label>Title<input value={title} onChange={e => setTitle(e.target.value)} required maxLength={120} /></label>
        <label>Description<textarea rows={5} value={description} onChange={e => setDescription(e.target.value)} /></label>
        <div className="row">
          <label>Assignee
            <select value={assignee} onChange={e => setAssignee(e.target.value)}>
              <option value="">Nobody</option>
              {members.map(m => <option key={m.user_id} value={m.user_id}>{m.profiles.name}</option>)}
            </select>
          </label>
          <label>Due date<input type="date" value={due} onChange={e => setDue(e.target.value)} /></label>
        </div>
        <div className="row actions">
          <button type="button" className="danger" onClick={() => { if (confirm(`Delete "${card.title}"? This can't be undone.`)) onDelete(); }}>
            Delete card
          </button>
          <span className="spacer" />
          <button type="button" onClick={onClose}>Cancel</button>
          <button className="primary">Save card</button>
        </div>
      </form>
    </dialog>
  );
}
