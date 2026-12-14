'use client';
import {useLayoutEffect, useRef, useState} from 'react';
import {useDroppable} from '@dnd-kit/core';
import {SortableContext, rectSortingStrategy, useSortable} from '@dnd-kit/sortable';
import {CSS} from '@dnd-kit/utilities';
import {LABELS, type Card, type Column, type Label, type Member} from '@/lib/types';
import {dueStatus} from '@/lib/due';
import {paperAge} from '@/lib/age';
import {BlankCard, blankTilt} from '@/components/BoardSkeleton';

// What the board knows about a card beyond its own row.
export type Extras = {notes: number; checks?: {done: number; total: number}; heldBy?: string; dimmed?: boolean};

type LaneProps = {
  column: Column; tone: 'start' | 'mid' | 'end'; cardIds: string[]; cards: Record<string, Card>;
  members: Member[]; extras: Record<string, Extras>; settling: string | null; falling: string | null; filedCount: number;
  // Just after loading: which column this is and how many blank cards the loading board showed in it.
  arriving: {col: number; blanks: number; blanksGone: boolean} | null;
  onOpen: (card: Card) => void; onAdd: (title: string) => void; onRename: (title: string) => void;
  onSetLimit: (limit: number | null) => void; onLabel: (label: Label) => void;
  onFile: () => void; onOpenFiled: () => void;
};

export function Lane({column, tone, cardIds, cards, members, extras, settling, falling, filedCount, arriving,
  onOpen, onAdd, onRename, onSetLimit, onLabel, onFile, onOpenFiled}: LaneProps) {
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
          {cardIds.map((id, index) => cards[id] && (
            <SortableCard key={id} card={cards[id]} members={members} extras={extras[id] ?? {notes: 0}}
              settling={settling === id} falling={falling === id} finished={tone === 'end'} onOpen={onOpen} onLabel={onLabel}
              arrive={arriving && (index < arriving.blanks
                ? {kind: 'stay', k: 0, fromTilt: blankTilt(arriving.col, index)}
                : {kind: 'new', k: index - arriving.blanks})} />
          ))}
          {/* Blank cards the loading board showed that this column doesn't need fade away. */}
          {arriving && !arriving.blanksGone && Array.from({length: Math.max(0, arriving.blanks - cardIds.length)}, (_, k) => {
            const index = cardIds.length + k;
            return <BlankCard key={`blank-${index}`} i={index} tilt={blankTilt(arriving.col, index)} leaving />;
          })}
        </ol>
      </SortableContext>
      <form className="add-card" onSubmit={e => { e.preventDefault(); if (title.trim()) { onAdd(title.trim()); setTitle(''); } }}>
        <label className="sr-only" htmlFor={`add-${column.id}`}>New card in {column.title}</label>
        <input id={`add-${column.id}`} placeholder="+ Add a card" value={title} maxLength={120} onChange={e => setTitle(e.target.value)} />
      </form>
      {/* Finished cards can be filed into an envelope: off the board, still counted as done. */}
      {tone === 'end' && (cardIds.length > 0 || filedCount > 0) && (
        <div className="filing">
          {cardIds.length > 0 && (
            <button className="file-away" onClick={onFile}>File away {cardIds.length} finished</button>
          )}
          {filedCount > 0 && (
            <button className="envelope" onClick={onOpenFiled} aria-label={`Open the envelope: ${filedCount} filed ${filedCount === 1 ? 'card' : 'cards'}`}>
              {filedCount} filed
            </button>
          )}
        </div>
      )}
    </section>
  );
}

// arrive: just after loading. "stay" cards take over a blank card's place, so only their writing fades in;
// "new" cards are extra and fade in first, k-th in line.
type Arrive = {kind: 'stay' | 'new'; k: number; fromTilt?: number};

function SortableCard({card, members, extras, settling, falling, finished, onOpen, onLabel, arrive}: {
  card: Card; members: Member[]; extras: Extras; settling: boolean; falling: boolean; finished: boolean;
  onOpen: (card: Card) => void; onLabel: (label: Label) => void; arrive: Arrive | null;
}) {
  const {attributes, listeners, setNodeRef, transform, transition, isDragging} = useSortable({id: card.id});
  // A card taking over a blank card's place stretches from the blank's height to its own.
  // Measure the real height before the first paint, then start the stretch (see [data-grow] in globals.css).
  const li = useRef<HTMLLIElement | null>(null);
  const stays = arrive?.kind === 'stay';
  useLayoutEffect(() => {
    const el = li.current;
    if (!el || !stays) return;
    el.style.setProperty('--h', `${el.offsetHeight}px`);
    el.dataset.grow = '';
  }, [stays]);
  // Finished cards don't age: sitting in Done is where they belong.
  const {age, days} = finished ? {age: 'fresh' as const, days: 0} : paperAge(card.moved_at, Date.now());
  const classes = ['card', isDragging && 'ghost', settling && 'settle', falling && 'falling', extras.dimmed && 'dimmed', extras.heldBy && 'held'];
  return (
    <li ref={el => { setNodeRef(el); li.current = el; }} style={{transform: CSS.Transform.toString(transform), transition, '--tilt': `${tiltOf(card.id)}deg`,
        '--k': arrive?.k ?? 0, '--from-tilt': `${arrive?.fromTilt ?? 0}deg`} as React.CSSProperties}
      className={classes.filter(Boolean).join(' ')} data-color={card.color} data-age={age} data-arrive={arrive?.kind} {...attributes} {...listeners}
      aria-roledescription="draggable card" onClick={() => onOpen(card)}>
      <CardFace card={card} members={members} extras={extras} finished={finished} onLabel={onLabel} />
      {age !== 'fresh' && <span className="sr-only">Not moved in {days} days.</span>}
      {extras.heldBy && <span className="held-tag">{extras.heldBy} is moving this</span>}
      <button className="edit" onClick={e => { e.stopPropagation(); onOpen(card); }} aria-label={`Edit ${card.title}`}>Edit</button>
    </li>
  );
}

// finished: the card is in the last column, so its due date no longer matters and is hidden.
// onLabel: given on the board, so a flag filters by its label; the drag preview leaves it out.
export function CardFace({card, members, extras = {notes: 0}, finished = false, onLabel}: {
  card: Card; members: Member[]; extras?: Extras; finished?: boolean; onLabel?: (label: Label) => void;
}) {
  const assignee = members.find(m => m.user_id === card.assignee_id)?.profiles;
  const today = new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD in local time
  const due = card.due_date && !finished ? dueStatus(card.due_date, today) : null;
  const kind = due?.kind;
  const {notes, checks} = extras;
  const flags = LABELS.filter(([value]) => card.labels?.includes(value));
  return (
    <>
      {flags.length > 0 && (
        <span className="flags">
          {flags.map(([value, name]) => onLabel ? (
            <button key={value} className="flag" data-label={value} title={`Show only ${name} cards`}
              onPointerDown={e => e.stopPropagation()} onClick={e => { e.stopPropagation(); onLabel(value); }}>{name}</button>
          ) : <span key={value} className="flag" data-label={value}>{name}</span>)}
        </span>
      )}
      <span className="card-title">{card.title}</span>
      {(due || assignee || notes > 0 || checks) && (
        <span className="card-meta">
          {due && kind === 'soon' && (
            <span className="clip-tag">
              <svg className="paperclip" viewBox="0 0 12 30" aria-hidden>
                <path d="M3 9 V23 a3 3 0 0 0 6 0 V6 a3.5 3.5 0 0 0 -7 0 V21 a1.5 1.5 0 0 0 3 0 V9" />
              </svg>
              {due.label}
            </span>
          )}
          {due && kind !== 'soon' && <span className={kind === 'overdue' ? 'due overdue' : 'due'}>{due.label}</span>}
          {checks && (
            <span className={`check-count${checks.done === checks.total ? ' complete' : ''}`}
              aria-label={`${checks.done} of ${checks.total} checklist items done`}>
              <span aria-hidden>☑</span> {checks.done}/{checks.total}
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
