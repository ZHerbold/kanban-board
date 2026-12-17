'use client';
import {useCallback, useEffect, useRef, useState} from 'react';
import Link from 'next/link';
import {useParams, useRouter} from 'next/navigation';
import {
  DndContext, DragOverlay, KeyboardSensor, MouseSensor, TouchSensor, closestCorners, useSensor, useSensors,
  type DragEndEvent, type DragOverEvent, type DragStartEvent,
} from '@dnd-kit/core';
import {sortableKeyboardCoordinates} from '@dnd-kit/sortable';
import type {RealtimeChannel} from '@supabase/supabase-js';
import {supabase} from '@/lib/supabase';
import {useUser} from '@/lib/use-user';
import {laneOf, moveItem, type Lanes} from '@/lib/reorder';
import {LABELS, type Activity, type Board, type Card, type Check, type Column, type Label, type Member, type Note} from '@/lib/types';
import {CardFace, Lane, initials, type Extras} from '@/components/Lane';
import {CardDialog} from '@/components/CardDialog';
import {FiledDialog} from '@/components/FiledDialog';
import {BLANKS, BoardSkeleton} from '@/components/BoardSkeleton';
import {ProgressTape} from '@/components/ProgressTape';

export default function BoardView() {
  const {id} = useParams<{id: string}>();
  const user = useUser();
  const router = useRouter();
  const [board, setBoard] = useState<Board | null | undefined>(undefined);
  const [columns, setColumns] = useState<Column[]>([]);
  const [cards, setCards] = useState<Record<string, Card>>({});
  const [lanes, setLanes] = useState<Lanes>({});
  const [members, setMembers] = useState<Member[]>([]);
  const [activity, setActivity] = useState<Activity[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [checks, setChecks] = useState<Check[]>([]);
  const [settling, setSettling] = useState<string | null>(null);
  const [falling, setFalling] = useState<string | null>(null);
  const [undo, setUndo] = useState<Card | null>(null);
  const [showFiled, setShowFiled] = useState(false);
  const [mine, setMine] = useState(false);
  const [label, setLabel] = useState<Label | null>(null);
  // Who else has the board open, and which card each is dragging (Supabase Realtime presence).
  const [here, setHere] = useState<Record<string, string | null>>({});
  const presence = useRef<RealtimeChannel | null>(null);
  // A deleted card waits out the undo window here, hidden from the board, before it is really deleted.
  const pending = useRef<Card | null>(null);
  const deleteTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<Card | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [panel, setPanel] = useState<'team' | 'activity' | null>(null);
  const dragging = useRef(false);

  const load = useCallback(async () => {
    const [b, c, k, m, a, n, x] = await Promise.all([
      supabase.from('boards').select('*').eq('id', id).maybeSingle(),
      supabase.from('columns').select('*').eq('board_id', id).order('position'),
      supabase.from('cards').select('*').eq('board_id', id).order('position').order('created_at'),
      supabase.from('board_members').select('user_id, role, profiles(id, name, email)').eq('board_id', id),
      supabase.from('activity').select('id, message, created_at').eq('board_id', id).order('created_at', {ascending: false}).limit(50),
      supabase.from('card_notes').select('id, card_id, author_id, body, created_at, profiles(name)').eq('board_id', id).order('created_at'),
      supabase.from('card_checks').select('id, card_id, body, done, created_at').eq('board_id', id).order('created_at'),
    ]);
    const failed = [b, c, k, m, a, n, x].find(r => r.error);
    if (failed?.error) return setError(failed.error.message);
    setBoard(b.data);
    setColumns(c.data!);
    setCards(Object.fromEntries(k.data!.map(card => [card.id, card])));
    if (!dragging.current) {
      // Filed cards and a card waiting out its undo window stay off the board.
      const shown = k.data!.filter(card => !card.filed_at && card.id !== pending.current?.id);
      setLanes(Object.fromEntries(c.data!.map(col => [col.id, shown.filter(card => card.column_id === col.id).map(card => card.id)])));
    }
    setMembers(m.data as unknown as Member[]);
    setActivity(a.data!);
    setNotes(n.data as unknown as Note[]);
    setChecks(x.data!);
  }, [id]);

  // Load, then refetch whenever a teammate changes this board (Supabase Realtime).
  // The loading board stays up for at least a second each time a board opens, so its pins get to drop in.
  const [shownFor, setShownFor] = useState<string | null>(null);
  useEffect(() => {
    const t = setTimeout(() => setShownFor(id), 1000);
    return () => clearTimeout(t);
  }, [id]);
  // Then, for about a second, the real board grows out of the loading one (see .arriving in globals.css).
  const ready = !!user && !!board && shownFor === id;
  // Spare blank cards fade out and are gone at 350 ms, before "Add a card" fades in, so nothing has to move.
  const [arrived, setArrived] = useState(false);
  const [blanksGone, setBlanksGone] = useState(false);
  useEffect(() => {
    if (!ready) return;
    const gone = setTimeout(() => setBlanksGone(true), 350);
    const done = setTimeout(() => setArrived(true), 1400);
    return () => { clearTimeout(gone); clearTimeout(done); };
  }, [ready]);

  const uid = user?.id;
  useEffect(() => {
    if (!uid) return;
    void load();
    let timer: ReturnType<typeof setTimeout>;
    const refresh = () => { clearTimeout(timer); timer = setTimeout(() => { if (!dragging.current) void load(); }, 150); };
    // Presence carries only the user id (the key) and the id of the card being dragged; names come from the member list.
    const channel = supabase.channel(`board-${id}`, {config: {presence: {key: uid}}});
    for (const table of ['cards', 'columns', 'activity', 'board_members', 'card_notes', 'card_checks']) {
      channel.on('postgres_changes', {event: '*', schema: 'public', table, filter: `board_id=eq.${id}`}, refresh);
    }
    channel.on('presence', {event: 'sync'}, () => {
      const state = channel.presenceState<{dragging: string | null}>();
      setHere(Object.fromEntries(Object.entries(state).map(([who, tabs]) => [who, tabs.find(t => t.dragging)?.dragging ?? null])));
    });
    channel.subscribe(status => { if (status === 'SUBSCRIBED') void channel.track({dragging: null}); });
    presence.current = channel;
    return () => { clearTimeout(timer); presence.current = null; void supabase.removeChannel(channel); };
  }, [uid, id, load]);

  // Leaving the page ends the undo window: the delete goes through.
  // shortcut: a tab closed mid-window may drop the request; fine for a 6-second window.
  useEffect(() => {
    const flush = () => {
      const card = pending.current;
      if (!card) return;
      pending.current = null;
      clearTimeout(deleteTimer.current);
      void supabase.from('cards').delete().eq('id', card.id).then();
    };
    window.addEventListener('pagehide', flush);
    return () => { window.removeEventListener('pagehide', flush); flush(); };
  }, []);

  const run = async (op: PromiseLike<{error: {message: string} | null}>) => {
    const {error} = await op;
    if (error) setError(error.message); else setError('');
    await load();
    return !error;
  };

  const sensors = useSensors(
    useSensor(MouseSensor, {activationConstraint: {distance: 5}}),
    useSensor(TouchSensor, {activationConstraint: {delay: 200, tolerance: 6}}),
    useSensor(KeyboardSensor, {coordinateGetter: sortableKeyboardCoordinates}),
  );

  const holding = (cardId: string | null) => void presence.current?.track({dragging: cardId});

  function onDragStart({active}: DragStartEvent) {
    dragging.current = true;
    setActiveId(String(active.id));
    holding(String(active.id));
  }

  // Delete with an undo window: the card drops off the board now and is deleted 6 seconds later.
  function deleteCard(card: Card) {
    finishDelete();                      // one undo at a time
    setEditing(null);
    pending.current = card;
    setUndo(card);
    setFalling(card.id);
    setTimeout(() => {
      setFalling(f => (f === card.id ? null : f));
      if (pending.current?.id === card.id) setLanes(l => Object.fromEntries(Object.entries(l).map(([k, ids]) => [k, ids.filter(i => i !== card.id)])));
    }, 450);
    deleteTimer.current = setTimeout(finishDelete, 6000);
  }
  function finishDelete() {
    clearTimeout(deleteTimer.current);
    const card = pending.current;
    if (!card) return;
    pending.current = null;
    setUndo(null);
    void run(supabase.from('cards').delete().eq('id', card.id));
  }
  function undoDelete() {
    clearTimeout(deleteTimer.current);
    pending.current = null;
    setUndo(null);
    setFalling(null);
    void load();
  }

  // Checklist ticks show at once, then save.
  function toggleCheck(checkId: string, done: boolean) {
    setChecks(cs => cs.map(c => (c.id === checkId ? {...c, done} : c)));
    void run(supabase.from('card_checks').update({done}).eq('id', checkId));
  }

  // While dragging over another lane, move the card there on screen so the lane opens a gap.
  function onDragOver({active, over}: DragOverEvent) {
    if (!over) return;
    const from = laneOf(lanes, String(active.id)), to = laneOf(lanes, String(over.id));
    if (!from || !to || from === to) return;
    const index = over.id in lanes ? lanes[to].length : lanes[to].indexOf(String(over.id));
    setLanes(l => moveItem(l, String(active.id), to, index));
  }

  async function onDragEnd({active, over}: DragEndEvent) {
    setActiveId(null);
    holding(null);
    const cardId = String(active.id);
    const to = over && laneOf(lanes, String(over.id));
    if (!over || !to) { dragging.current = false; return void load(); }
    const index = over.id in lanes ? Math.max(lanes[to].indexOf(cardId), 0) : lanes[to].indexOf(String(over.id));
    const next = moveItem(lanes, cardId, to, index === -1 ? lanes[to].length : index);
    setLanes(next);
    dragging.current = false;
    setSettling(cardId);
    setTimeout(() => setSettling(s => (s === cardId ? null : s)), 700);
    await run(supabase.rpc('move_card', {p_card: cardId, p_column: to, p_index: next[to].indexOf(cardId)}));
  }

  if (!user || board === undefined || shownFor !== id) return <BoardSkeleton error={error} />;
  if (board === null) {
    return (
      <main className="page">
        <p>This board doesn’t exist, or you aren’t a member of it.</p>
        <Link href="/">Back to your boards</Link>
      </main>
    );
  }
  const isOwner = board.owner_id === user.id;
  const nameOf = (who: string) => members.find(m => m.user_id === who)?.profiles.name ?? 'A teammate';
  const others = Object.keys(here).filter(who => who !== user.id);
  const lastColumn = columns[columns.length - 1];
  const filed = Object.values(cards).filter(c => c.filed_at);
  // Notes, checklist counts, who is dragging the card, and whether a filter fades it.
  const extras: Record<string, Extras> = {};
  for (const card of Object.values(cards)) {
    extras[card.id] = {notes: 0, dimmed: (mine && card.assignee_id !== user.id) || (label !== null && !card.labels?.includes(label))};
  }
  for (const n of notes) if (extras[n.card_id]) extras[n.card_id].notes++;
  for (const c of checks) {
    const e = extras[c.card_id];
    if (e) e.checks = {done: (e.checks?.done ?? 0) + (c.done ? 1 : 0), total: (e.checks?.total ?? 0) + 1};
  }
  for (const who of others) {
    const held = here[who];
    if (held && extras[held]) extras[held].heldBy = nameOf(who);
  }
  // Progress: cards in the last column out of all cards (live while dragging). Filed cards count as done.
  const filedDone = filed.filter(c => c.column_id === lastColumn?.id).length;
  const total = Object.values(lanes).reduce((n, ids) => n + ids.length, 0) + filed.length;
  const done = (lastColumn ? lanes[lastColumn.id]?.length ?? 0 : 0) + filedDone;
  const labelName = LABELS.find(([value]) => value === label)?.[1];
  const tone = (i: number) => (i === 0 ? 'start' : i === columns.length - 1 ? 'end' : 'mid');
  // Screen readers hear card and column names, not dnd-kit's default internal IDs.
  const cardName = (cid: string | number) => `"${cards[String(cid)]?.title ?? 'card'}"`;
  const laneName = (oid: string | number) => columns.find(c => c.id === laneOf(lanes, String(oid)))?.title ?? 'a column';
  const announcements = {
    onDragStart: ({active}: DragStartEvent) => `Picked up ${cardName(active.id)}.`,
    onDragOver: ({active, over}: DragOverEvent) =>
      over ? `${cardName(active.id)} is over ${laneName(over.id)}.` : `${cardName(active.id)} is not over a column.`,
    onDragEnd: ({active, over}: DragEndEvent) =>
      over ? `Dropped ${cardName(active.id)} in ${laneName(over.id)}.` : `Dropped ${cardName(active.id)}.`,
    onDragCancel: ({active}: {active: DragStartEvent['active']}) => `Cancelled. ${cardName(active.id)} went back to where it was.`,
  };

  return (
    <main className={`board-page${arrived ? '' : ' arriving'}`}>
      <header className="topbar">
        <Link href="/" className="brand">Corkboard</Link>
        <h1 className="board-name">{board.name}</h1>
        <span className="spacer" />
        {/* A green pin on a teammate who has the board open right now. */}
        <div className="avatars" role="group" aria-label={`Board members, ${others.length} ${others.length === 1 ? 'other' : 'others'} here now`}>
          {members.map(m => {
            const isHere = m.user_id !== user.id && others.includes(m.user_id);
            return (
              <span key={m.user_id} className={`avatar${isHere ? ' here' : ''}`} title={`${m.profiles.name}${isHere ? ' (here now)' : ''}`}>
                {initials(m.profiles.name)}{isHere && <span className="sr-only"> {m.profiles.name} is here now</span>}
              </span>
            );
          })}
        </div>
        {label && (
          <button className="filter-chip" data-label={label} onClick={() => setLabel(null)} aria-label={`Showing ${labelName} cards. Show all cards`}>
            {labelName} <span aria-hidden>✕</span>
          </button>
        )}
        <button aria-pressed={mine} onClick={() => setMine(!mine)}>My cards</button>
        <button aria-pressed={panel === 'team'} onClick={() => setPanel(panel === 'team' ? null : 'team')}>Team</button>
        <button aria-pressed={panel === 'activity'} onClick={() => setPanel(panel === 'activity' ? null : 'activity')}>Activity</button>
      </header>
      {total > 0 && <ProgressTape done={done} total={total} />}
      {error && <p role="alert" className="notice board-notice">{error}</p>}

      <div className="board-body">
        <DndContext sensors={sensors} collisionDetection={closestCorners} accessibility={{announcements}}
          onDragStart={onDragStart} onDragOver={onDragOver} onDragEnd={onDragEnd}
          onDragCancel={() => { setActiveId(null); holding(null); dragging.current = false; void load(); }}>
          <div className="lanes">
            {columns.map((col, i) => (
              <Lane key={col.id} column={col} tone={tone(i)} cardIds={lanes[col.id] ?? []} cards={cards} members={members}
                extras={extras} settling={settling} falling={falling} arriving={arrived ? null : {col: i, blanks: BLANKS[i] ?? 0, blanksGone}}
                filedCount={filed.filter(c => c.column_id === col.id).length}
                onOpen={setEditing} onLabel={value => setLabel(label === value ? null : value)}
                onFile={() => run(supabase.from('cards').update({filed_at: new Date().toISOString()}).in('id', lanes[col.id] ?? []))}
                onOpenFiled={() => setShowFiled(true)}
                onAdd={title => run(supabase.from('cards').insert({column_id: col.id, title, position: lanes[col.id]?.length ?? 0}))}
                onRename={title => run(supabase.from('columns').update({title}).eq('id', col.id))}
                onSetLimit={wip_limit => run(supabase.from('columns').update({wip_limit}).eq('id', col.id))} />
            ))}
            <form className="add-lane" onSubmit={e => {
              e.preventDefault();
              const input = e.currentTarget.elements.namedItem('lane') as HTMLInputElement;
              if (!input.value.trim()) return;
              void run(supabase.from('columns').insert({board_id: id, title: input.value.trim(), position: columns.length}));
              input.value = '';
            }}>
              <label className="sr-only" htmlFor="new-lane">New column name</label>
              <input id="new-lane" name="lane" placeholder="+ New column" maxLength={40} />
            </form>
          </div>
          <DragOverlay>
            {activeId && cards[activeId] && (
              <div className="card lifted" data-color={cards[activeId].color}>
                <CardFace card={cards[activeId]} members={members} extras={extras[activeId]} />
              </div>
            )}
          </DragOverlay>
        </DndContext>

        {panel === 'team' && (
          <TeamPanel boardId={id} isOwner={isOwner} members={members} userId={user.id} run={run}
            onLeft={() => router.push('/')} />
        )}
        {panel === 'activity' && (
          <aside className="panel" aria-label="Activity">
            <h2>Activity</h2>
            {activity.length === 0 && <p className="muted">Changes to cards show up here.</p>}
            <ol className="activity">
              {activity.map(a => (
                <li key={a.id}>{a.message}<time dateTime={a.created_at}>{new Date(a.created_at).toLocaleString()}</time></li>
              ))}
            </ol>
          </aside>
        )}
      </div>

      {undo && (
        <div className="undo-note" role="status">
          Deleted “{undo.title}”. <button onClick={undoDelete}>Undo</button>
        </div>
      )}
      {showFiled && (
        <FiledDialog cards={filed} onClose={() => setShowFiled(false)}
          onPutBack={cardId => run(supabase.from('cards').update({filed_at: null}).eq('id', cardId))}
          onPutBackAll={() => run(supabase.from('cards').update({filed_at: null}).in('id', filed.map(c => c.id)))} />
      )}
      {editing && (
        <CardDialog key={editing.id} card={editing} members={members} userId={user.id}
          notes={notes.filter(n => n.card_id === editing.id)} checks={checks.filter(c => c.card_id === editing.id)}
          onClose={() => setEditing(null)}
          onAddCheck={body => run(supabase.from('card_checks').insert({card_id: editing.id, body}))}
          onToggleCheck={toggleCheck}
          onDeleteCheck={checkId => run(supabase.from('card_checks').delete().eq('id', checkId))}
          onAddNote={body => run(supabase.from('card_notes').insert({card_id: editing.id, body}))}
          onDeleteNote={noteId => run(supabase.from('card_notes').delete().eq('id', noteId))}
          onSave={async changes => { if (await run(supabase.from('cards').update(changes).eq('id', editing.id))) setEditing(null); }}
          onDelete={() => deleteCard(editing)} />
      )}
    </main>
  );
}

type TeamProps = {
  boardId: string; isOwner: boolean; members: Member[]; userId: string;
  run: (op: PromiseLike<{error: {message: string} | null}>) => Promise<boolean>; onLeft: () => void;
};

function TeamPanel({boardId, isOwner, members, userId, run, onLeft}: TeamProps) {
  const [email, setEmail] = useState('');
  return (
    <aside className="panel" aria-label="Team">
      <h2>Team</h2>
      <ul className="members">
        {members.map(m => (
          <li key={m.user_id}>
            <span className="avatar">{initials(m.profiles.name)}</span>
            <span>{m.profiles.name}<br /><span className="muted">{m.profiles.email}</span></span>
            {m.role === 'owner' ? <span className="muted">Owner</span>
              : (isOwner || m.user_id === userId) && (
                <button className="link" onClick={async () => {
                  if (await run(supabase.from('board_members').delete().eq('board_id', boardId).eq('user_id', m.user_id)) && m.user_id === userId) onLeft();
                }}>{m.user_id === userId ? 'Leave' : 'Remove'}</button>
              )}
          </li>
        ))}
      </ul>
      {isOwner && (
        <>
          <form className="stack" onSubmit={async e => {
            e.preventDefault();
            if (await run(supabase.rpc('invite_member', {p_board: boardId, p_email: email}))) setEmail('');
          }}>
            <label>Invite a teammate by email
              <input type="email" value={email} onChange={e => setEmail(e.target.value)} required placeholder="They need an account first" />
            </label>
            <button className="primary">Invite</button>
          </form>
          <button className="danger" onClick={async () => {
            if (confirm('Delete this board and all its cards for everyone? This can’t be undone.')
              && await run(supabase.from('boards').delete().eq('id', boardId))) onLeft();
          }}>Delete board</button>
        </>
      )}
    </aside>
  );
}
