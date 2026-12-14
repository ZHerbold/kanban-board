'use client';
import {useCallback, useEffect, useState} from 'react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {supabase} from '@/lib/supabase';
import {useUser} from '@/lib/use-user';
import type {Board} from '@/lib/types';

export default function BoardsPage() {
  const user = useUser();
  const router = useRouter();
  const [boards, setBoards] = useState<Board[] | null>(null);
  const [name, setName] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const {data, error} = await supabase.from('boards').select('*').order('created_at');
    if (error) setError(error.message); else setBoards(data);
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
            <span className="muted">{b.owner_id === user.id ? 'Yours' : 'Shared with you'}</span>
          </li>
        ))}
      </ul>
      <form onSubmit={create} className="inline-form">
        <label className="sr-only" htmlFor="new-board">Board name</label>
        <input id="new-board" placeholder="Board name" value={name} onChange={e => setName(e.target.value)} required maxLength={80} />
        <button className="primary">Create board</button>
      </form>
    </main>
  );
}
