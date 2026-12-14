'use client';
import {useCallback, useEffect, useRef, useState} from 'react';
import Link from 'next/link';
import {useParams, useRouter} from 'next/navigation';
import {
  DndContext, DragOverlay, KeyboardSensor, MouseSensor, TouchSensor, closestCorners, useSensor, useSensors,
  type DragEndEvent, type DragOverEvent, type DragStartEvent,
} from '@dnd-kit/core';
import {sortableKeyboardCoordinates} from '@dnd-kit/sortable';
import {supabase} from '@/lib/supabase';
import {useUser} from '@/lib/use-user';
import {laneOf, moveItem, type Lanes} from '@/lib/reorder';
import type {Activity, Board, Card, Column, Member, Note} from '@/lib/types';
import {CardFace, Lane, initials} from '@/components/Lane';
import {CardDialog} from '@/components/CardDialog';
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
  const [settling, setSettling] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<Card | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [panel, setPanel] = useState<'team' | 'activity' | null>(null);
  const dragging = useRef(false);

  const load = useCallback(async () => {
    const [b, c, k, m, a, n] = await Promise.all([
      supabase.from('boards').select('*').eq('id', id).maybeSingle(),
      supabase.from('columns').select('*').eq('board_id', id).order('position'),
      supabase.from('cards').select('*').eq('board_id', id).order('position').order('created_at'),
      supabase.from('board_members').select('user_id, role, profiles(id, name, email)').eq('board_id', id),
      supabase.from('activity').select('id, message, created_at').eq('board_id', id).order('created_at', {ascending: false}).limit(50),
      supabase.from('card_notes').select('id, card_id, author_id, body, created_at, profiles(name)').eq('board_id', id).order('created_at'),
    ]);
    const failed = [b, c, k, m, a, n].find(r => r.error);
    if (failed?.error) return setError(failed.error.message);
    setBoard(b.data);
    setColumns(c.data!);
    setCards(Object.fromEntries(k.data!.map(card => [card.id, card])));
    if (!dragging.current) {
      setLanes(Object.fromEntries(c.data!.map(col => [col.id, k.data!.filter(x => x.column_id === col.id).map(x => x.id)])));
    }
    setMembers(m.data as unknown as Member[]);
    setActivity(a.data!);
    setNotes(n.data as unknown as Note[]);
  }, [id]);

  // Load, then refetch whenever a teammate changes this board (Supabase Realtime).
  useEffect(() => {
    if (!user) return;
    void load();
    let timer: ReturnType<typeof setTimeout>;
    const refresh = () => { clearTimeout(timer); timer = setTimeout(() => { if (!dragging.current) void load(); }, 150); };
    const channel = supabase.channel(`board-${id}`);
    for (const table of ['cards', 'columns', 'activity', 'board_members', 'card_notes']) {
      channel.on('postgres_changes', {event: '*', schema: 'public', table, filter: `board_id=eq.${id}`}, refresh);
    }
    channel.subscribe();
    return () => { clearTimeout(timer); void supabase.removeChannel(channel); };
  }, [user, id, load]);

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

  function onDragStart({active}: DragStartEvent) {
    dragging.current = true;
    setActiveId(String(active.id));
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

  if (!user || board === undefined) return <main className="page"><p className="muted">Loading board…</p></main>;
  if (board === null) {
    return (
      <main className="page">
        <p>This board doesn’t exist, or you aren’t a member of it.</p>
        <Link href="/">Back to your boards</Link>
      </main>
    );
  }
  const isOwner = board.owner_id === user.id;
  const noteCounts: Record<string, number> = {};
  for (const n of notes) noteCounts[n.card_id] = (noteCounts[n.card_id] ?? 0) + 1;
  // Progress: cards in the last column out of all cards (live while dragging).
  const total = Object.values(lanes).reduce((n, ids) => n + ids.length, 0);
  const done = columns.length ? lanes[columns[columns.length - 1].id]?.length ?? 0 : 0;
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
    <main className="board-page">
      <header className="topbar">
        <Link href="/" className="brand">Corkboard</Link>
        <h1 className="board-name">{board.name}</h1>
        <span className="spacer" />
        <div className="avatars" aria-label="Board members">
          {members.map(m => <span key={m.user_id} className="avatar" title={m.profiles.name}>{initials(m.profiles.name)}</span>)}
        </div>
        <button aria-pressed={panel === 'team'} onClick={() => setPanel(panel === 'team' ? null : 'team')}>Team</button>
        <button aria-pressed={panel === 'activity'} onClick={() => setPanel(panel === 'activity' ? null : 'activity')}>Activity</button>
      </header>
      {total > 0 && <ProgressTape done={done} total={total} />}
      {error && <p role="alert" className="notice board-notice">{error}</p>}

      <div className="board-body">
        <DndContext sensors={sensors} collisionDetection={closestCorners} accessibility={{announcements}}
          onDragStart={onDragStart} onDragOver={onDragOver} onDragEnd={onDragEnd}
          onDragCancel={() => { setActiveId(null); dragging.current = false; void load(); }}>
          <div className="lanes">
            {columns.map((col, i) => (
              <Lane key={col.id} column={col} tone={tone(i)} cardIds={lanes[col.id] ?? []} cards={cards} members={members}
                noteCounts={noteCounts} settling={settling}
                onOpen={setEditing}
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
                <CardFace card={cards[activeId]} members={members} notes={noteCounts[activeId] ?? 0} />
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

      {editing && (
        <CardDialog key={editing.id} card={editing} members={members} userId={user.id}
          notes={notes.filter(n => n.card_id === editing.id)} onClose={() => setEditing(null)}
          onAddNote={body => run(supabase.from('card_notes').insert({card_id: editing.id, body}))}
          onDeleteNote={noteId => run(supabase.from('card_notes').delete().eq('id', noteId))}
          onSave={async changes => { if (await run(supabase.from('cards').update(changes).eq('id', editing.id))) setEditing(null); }}
          onDelete={async () => { if (await run(supabase.from('cards').delete().eq('id', editing.id))) setEditing(null); }} />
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
