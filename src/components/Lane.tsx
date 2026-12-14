'use client';
import {useState} from 'react';
import {useDroppable} from '@dnd-kit/core';
import {SortableContext, rectSortingStrategy, useSortable} from '@dnd-kit/sortable';
import {CSS} from '@dnd-kit/utilities';
import type {Card, Column, Member} from '@/lib/types';
import {dueStatus} from '@/lib/due';

type LaneProps = {
  column: Column; tone: 'start' | 'mid' | 'end'; cardIds: string[]; cards: Record<string, Card>;
  members: Member[]; noteCounts: Record<string, number>; settling: string | null;
  onOpen: (card: Card) => void; onAdd: (title: string) => void; onRename: (title: string) => void;
  onSetLimit: (limit: number | null) => void;
};

export function Lane({column, tone, cardIds, cards, members, noteCounts, settling, onOpen, onAdd, onRename, onSetLimit}: LaneProps) {
  const {setNodeRef, isOver} = useDroppable({id: column.id});
  const [renaming, setRenaming] = useState(false);
  const [title, setTitle] = useState('');
  const [settingLimit, setSettingLimit] = useState(false);
  const limit = column.wip_limit;
  const over = limit !== null && cardIds.length > limit;

  // Blank clears the limit; anything else is rounded into 1 to 99.
  function saveLimit(value: string) {
    setSettingLimit(false);
    const n = value.trim() === '' ? null : Math.min(99, Math.max(1, Math.round(Number(value))));
    if (!Number.isNaN(n) && n !== limit) onSetLimit(n);
  }

  function saveTitle(value: string) {
    setRenaming(false);
    if (value.trim() && value.trim() !== column.title) onRename(value.trim());
  }

  return (
    <section className={`lane${over ? ' over-limit' : ''}`} data-tone={tone} aria-labelledby={`lane-${column.id}`}>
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
        {/* The count doubles as the work-in-progress limit: "4/3" in red when the column is over. */}
        {settingLimit ? (
          <input className="limit-input" type="number" min={1} max={99} autoFocus defaultValue={limit ?? ''}
            aria-label={`Card limit for ${column.title}, blank for none`} placeholder="none"
            onBlur={e => saveLimit(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') saveLimit(e.currentTarget.value); if (e.key === 'Escape') setSettingLimit(false); }} />
        ) : (
          <button className="count" onClick={() => setSettingLimit(true)} title={limit ? 'Change the card limit' : 'Set a card limit'}
            aria-label={`${cardIds.length} ${cardIds.length === 1 ? 'card' : 'cards'}${limit ? `, limit ${limit}${over ? ', over the limit' : ''}` : ''}. Set a card limit`}>
            {cardIds.length}{limit !== null && <span className="limit">/{limit}</span>}
          </button>
        )}
      </header>
      <SortableContext items={cardIds} strategy={rectSortingStrategy}>
        <ol ref={setNodeRef} className={`cards${isOver ? ' over' : ''}`}>
          {cardIds.map(id => cards[id] && (
            <SortableCard key={id} card={cards[id]} members={members} notes={noteCounts[id] ?? 0} settling={settling === id}
              finished={tone === 'end'} onOpen={onOpen} />
          ))}
        </ol>
      </SortableContext>
      <form className="add-card" onSubmit={e => { e.preventDefault(); if (title.trim()) { onAdd(title.trim()); setTitle(''); } }}>
        <label className="sr-only" htmlFor={`add-${column.id}`}>New card in {column.title}</label>
        <input id={`add-${column.id}`} placeholder="+ Add a card" value={title} maxLength={120} onChange={e => setTitle(e.target.value)} />
      </form>
    </section>
  );
}

function SortableCard({card, members, notes, settling, finished, onOpen}: {
  card: Card; members: Member[]; notes: number; settling: boolean; finished: boolean; onOpen: (card: Card) => void;
}) {
  const {attributes, listeners, setNodeRef, transform, transition, isDragging} = useSortable({id: card.id});
  return (
    <li ref={setNodeRef} style={{transform: CSS.Transform.toString(transform), transition, '--tilt': `${tiltOf(card.id)}deg`} as React.CSSProperties}
      className={`card${isDragging ? ' ghost' : ''}${settling ? ' settle' : ''}`} data-color={card.color} {...attributes} {...listeners}
      aria-roledescription="draggable card" onClick={() => onOpen(card)}>
      <CardFace card={card} members={members} notes={notes} finished={finished} />
      <button className="edit" onClick={e => { e.stopPropagation(); onOpen(card); }} aria-label={`Edit ${card.title}`}>Edit</button>
    </li>
  );
}

// finished: the card is in the last column, so its due date no longer needs a warning.
export function CardFace({card, members, notes = 0, finished = false}: {card: Card; members: Member[]; notes?: number; finished?: boolean}) {
  const assignee = members.find(m => m.user_id === card.assignee_id)?.profiles;
  const today = new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD in local time
  const due = card.due_date ? dueStatus(card.due_date, today) : null;
  const kind = finished ? 'later' : due?.kind;
  return (
    <>
      <span className="card-title">{card.title}</span>
      {(due || assignee || notes > 0) && (
        <span className="card-meta">
          {due && kind === 'soon' && (
            <span className="clip-tag">
              <svg className="paperclip" viewBox="0 0 12 30" aria-hidden>
                <path d="M3 9 V23 a3 3 0 0 0 6 0 V6 a3.5 3.5 0 0 0 -7 0 V21 a1.5 1.5 0 0 0 3 0 V9" />
              </svg>
              {due.label}
            </span>
          )}
          {due && kind !== 'soon' && <span className={kind === 'overdue' ? 'due overdue' : 'due'}>{finished ? due.label.replace(/^Overdue/, 'Due') : due.label}</span>}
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
