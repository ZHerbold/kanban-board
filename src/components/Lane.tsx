'use client';
import {useState} from 'react';
import {useDroppable} from '@dnd-kit/core';
import {SortableContext, useSortable, verticalListSortingStrategy} from '@dnd-kit/sortable';
import {CSS} from '@dnd-kit/utilities';
import type {Card, Column, Member} from '@/lib/types';

type LaneProps = {
  column: Column; tone: 'start' | 'mid' | 'end'; cardIds: string[]; cards: Record<string, Card>;
  members: Member[]; noteCounts: Record<string, number>; settling: string | null;
  onOpen: (card: Card) => void; onAdd: (title: string) => void; onRename: (title: string) => void;
};

export function Lane({column, tone, cardIds, cards, members, noteCounts, settling, onOpen, onAdd, onRename}: LaneProps) {
  const {setNodeRef, isOver} = useDroppable({id: column.id});
  const [renaming, setRenaming] = useState(false);
  const [title, setTitle] = useState('');

  function saveTitle(value: string) {
    setRenaming(false);
    if (value.trim() && value.trim() !== column.title) onRename(value.trim());
  }

  return (
    <section className="lane" data-tone={tone} aria-labelledby={`lane-${column.id}`}>
      <header className="lane-head">
        {renaming ? (
          <input autoFocus defaultValue={column.title} maxLength={40} aria-label="Column name"
            onBlur={e => saveTitle(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') saveTitle(e.currentTarget.value); if (e.key === 'Escape') setRenaming(false); }} />
        ) : (
          <h2 id={`lane-${column.id}`}>
            <button className="lane-title" onClick={() => setRenaming(true)} title="Rename column">{column.title}</button>
          </h2>
        )}
        <span className="count" aria-label={`${cardIds.length} cards`}>{cardIds.length}</span>
      </header>
      <SortableContext items={cardIds} strategy={verticalListSortingStrategy}>
        <ol ref={setNodeRef} className={`cards${isOver ? ' over' : ''}`}>
          {cardIds.map(id => cards[id] && (
            <SortableCard key={id} card={cards[id]} members={members} notes={noteCounts[id] ?? 0} settling={settling === id} onOpen={onOpen} />
          ))}
        </ol>
      </SortableContext>
      <form className="add-card" onSubmit={e => { e.preventDefault(); if (title.trim()) { onAdd(title.trim()); setTitle(''); } }}>
        <label className="sr-only" htmlFor={`add-${column.id}`}>New card in {column.title}</label>
        <input id={`add-${column.id}`} placeholder="Add a card" value={title} maxLength={120} onChange={e => setTitle(e.target.value)} />
      </form>
    </section>
  );
}

function SortableCard({card, members, notes, settling, onOpen}: {
  card: Card; members: Member[]; notes: number; settling: boolean; onOpen: (card: Card) => void;
}) {
  const {attributes, listeners, setNodeRef, transform, transition, isDragging} = useSortable({id: card.id});
  return (
    <li ref={setNodeRef} style={{transform: CSS.Transform.toString(transform), transition, '--tilt': `${tiltOf(card.id)}deg`} as React.CSSProperties}
      className={`card${isDragging ? ' ghost' : ''}${settling ? ' settle' : ''}`} data-color={card.color} {...attributes} {...listeners}
      aria-roledescription="draggable card" onClick={() => onOpen(card)}>
      <CardFace card={card} members={members} notes={notes} />
      <button className="edit" onClick={e => { e.stopPropagation(); onOpen(card); }} aria-label={`Edit ${card.title}`}>Edit</button>
    </li>
  );
}

export function CardFace({card, members, notes = 0}: {card: Card; members: Member[]; notes?: number}) {
  const assignee = members.find(m => m.user_id === card.assignee_id)?.profiles;
  const today = new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD in local time
  const overdue = card.due_date !== null && card.due_date < today;
  return (
    <>
      <span className="card-title">{card.title}</span>
      {(card.due_date || assignee || notes > 0) && (
        <span className="card-meta">
          {card.due_date && (
            <span className={overdue ? 'due overdue' : 'due'}>
              {overdue ? 'Overdue ' : 'Due '}
              {new Date(card.due_date + 'T00:00').toLocaleDateString(undefined, {month: 'short', day: 'numeric'})}
            </span>
          )}
          {notes > 0 && <span className="note-count">{notes} {notes === 1 ? 'note' : 'notes'}</span>}
          {assignee && <span className="avatar" title={assignee.name}>{initials(assignee.name)}</span>}
        </span>
      )}
    </>
  );
}

// Each card is pinned at its own slight angle, the same on every screen and every reload.
export function tiltOf(id: string) {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return ((Math.abs(h) % 7) - 3) * 0.45;   // -1.35° to 1.35°
}

export const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('');
