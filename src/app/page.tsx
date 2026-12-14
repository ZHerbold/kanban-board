'use client';
import {useCallback, useEffect, useState} from 'react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {supabase} from '@/lib/supabase';
import {useUser} from '@/lib/use-user';
import type {Board} from '@/lib/types';
import {ProgressTape} from '@/components/ProgressTape';

export default function BoardsPage() {
  const user = useUser();
  const router = useRouter();
  const [boards, setBoards] = useState<Board[] | null>(null);
  const [progress, setProgress] = useState<Record<string, {done: number; total: number}>>({});
  const [name, setName] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const [b, c, k] = await Promise.all([
      supabase.from('boards').select('*').order('created_at'),
      supabase.from('columns').select('id, board_id, position'),
      supabase.from('cards').select('column_id'),
    ]);
    const failed = [b, c, k].find(r => r.error);
    if (failed?.error) return setError(failed.error.message);
    setBoards(b.data);
    // Each board's progress: cards in its last column out of all its cards.
    const last = new Map<string, {id: string; position: number}>();
    for (const col of c.data!) if ((last.get(col.board_id)?.position ?? -1) < col.position) last.set(col.board_id, col);
    const boardOf = new Map(c.data!.map(col => [col.id, col.board_id]));
    const next: Record<string, {done: number; total: number}> = {};
    for (const card of k.data!) {
      const board = boardOf.get(card.column_id)!;
      next[board] ??= {done: 0, total: 0};
      next[board].total++;
      if (last.get(board)?.id === card.column_id) next[board].done++;
    }
    setProgress(next);
  }, []);
  useEffect(() => { if (user) void load(); }, [user, load]);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    const {data, error} = await supabase.rpc('create_board', {p_name: name});
    if (error) return setError(error.message);
    router.push(`/board/${data}`);
  }

  if (!user) return null;
  return (
    <main className="page">
      <header className="topbar">
        <span className="brand">Corkboard</span>
        <span className="muted">{user.email}</span>
        <button className="link" onClick={() => supabase.auth.signOut()}>Sign out</button>
      </header>
      <h1>Your boards</h1>
      {error && <p role="alert" className="notice">{error}</p>}
      {boards?.length === 0 && <p className="muted">No boards yet. Name your first one below.</p>}
      <ul className="board-list">
        {boards?.map(b => (
          <li key={b.id}>
            <Link href={`/board/${b.id}`}>{b.name}</Link>
            {progress[b.id] && <ProgressTape small done={progress[b.id].done} total={progress[b.id].total} />}
            <span className="muted">{b.owner_id === user.id ? 'Yours' : 'Shared with you'}</span>
          </li>
        ))}
      </ul>
      <form onSubmit={create} className="inline-form">
        <label className="sr-only" htmlFor="new-board">Board name</label>
        <input id="new-board" placeholder="Name a new board" value={name} onChange={e => setName(e.target.value)} required maxLength={80} />
        <button className="primary">Create board</button>
      </form>
    </main>
  );
}
