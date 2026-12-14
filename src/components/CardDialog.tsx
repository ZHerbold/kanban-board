'use client';
import {useEffect, useRef, useState} from 'react';
import type {Card, Member, Note, Paper} from '@/lib/types';

const PAPERS: [Paper, string][] = [['white', 'White'], ['yellow', 'Yellow'], ['blue', 'Blue'], ['manila', 'Manila']];

type Props = {
  card: Card; members: Member[]; notes: Note[]; userId: string;
  onSave: (changes: Pick<Card, 'title' | 'description' | 'assignee_id' | 'due_date' | 'color'>) => void;
  onDelete: () => void; onClose: () => void;
  onAddNote: (body: string) => Promise<boolean>; onDeleteNote: (id: string) => void;
};

export function CardDialog({card, members, notes, userId, onSave, onDelete, onClose, onAddNote, onDeleteNote}: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [title, setTitle] = useState(card.title);
  const [description, setDescription] = useState(card.description);
  const [assignee, setAssignee] = useState(card.assignee_id ?? '');
  const [due, setDue] = useState(card.due_date ?? '');
  const [color, setColor] = useState<Paper>(card.color);
  const [note, setNote] = useState('');

  useEffect(() => { ref.current?.showModal(); }, []);

  async function addNote() {
    if (note.trim() && await onAddNote(note.trim())) setNote('');
  }

  return (
    <dialog ref={ref} className="card-dialog" data-color={color} onClose={onClose} aria-labelledby="card-dialog-title">
      <form method="dialog" className="stack" onSubmit={e => {
        e.preventDefault();
        onSave({title: title.trim(), description, assignee_id: assignee || null, due_date: due || null, color});
      }}>
        <h2 id="card-dialog-title">Edit card</h2>
        <label>Title<input value={title} onChange={e => setTitle(e.target.value)} required maxLength={120} /></label>
        <label>Description<textarea rows={4} value={description} onChange={e => setDescription(e.target.value)} /></label>
        <div className="row">
          <label>Assignee
            <select value={assignee} onChange={e => setAssignee(e.target.value)}>
              <option value="">Nobody</option>
              {members.map(m => <option key={m.user_id} value={m.user_id}>{m.profiles.name}</option>)}
            </select>
          </label>
          <label>Due date<input type="date" value={due} onChange={e => setDue(e.target.value)} /></label>
        </div>
        <fieldset className="swatches">
          <legend>Paper</legend>
          {PAPERS.map(([value, name]) => (
            <label key={value} data-color={value}>
              <input type="radio" name="paper" value={value} checked={color === value} onChange={() => setColor(value)} />
              <span className="swatch" aria-hidden />{name}
            </label>
          ))}
        </fieldset>

        {/* Notes save on their own, straight away; a textarea so Enter adds a line instead of saving the card. */}
        <section className="notes" aria-labelledby="notes-title">
          <h3 id="notes-title">Notes</h3>
          {notes.length > 0 && (
            <ol className="note-list">
              {notes.map(n => (
                <li key={n.id} className="note">
                  {n.body}
                  <footer>
                    <span>{n.profiles?.name ?? 'Someone'}</span>
                    <time dateTime={n.created_at}>{new Date(n.created_at).toLocaleString(undefined, {month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'})}</time>
                    {n.author_id === userId && (
                      <button type="button" className="link" onClick={() => onDeleteNote(n.id)}>Delete<span className="sr-only"> this note</span></button>
                    )}
                  </footer>
                </li>
              ))}
            </ol>
          )}
          <label>
            <span className="sr-only">New note</span>
            <textarea rows={2} aria-label="New note" value={note} maxLength={500} onChange={e => setNote(e.target.value)}
              placeholder={notes.length ? 'Add a note' : 'No notes yet. Leave one for your team.'} />
          </label>
          <div><button type="button" disabled={!note.trim()} onClick={addNote}>Add note</button></div>
        </section>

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
