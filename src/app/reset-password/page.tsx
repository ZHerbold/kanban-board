'use client';
import {useState} from 'react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {supabase} from '@/lib/supabase';
import {useUser} from '@/lib/use-user';

// Where the reset email's link lands: the link signs you in, then you choose a new password here.
export default function ResetPasswordPage() {
  const user = useUser({required: false});
  const router = useRouter();
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (password !== again) return setMessage('The two passwords don’t match.');
    setBusy(true); setMessage('');
    const {error} = await supabase.auth.updateUser({password});
    setBusy(false);
    if (error) return setMessage(error.message);
    router.replace('/');
  }

  return (
    <main className="auth">
      <h1 className="brand">Corkboard</h1>
      {user === undefined ? <p className="muted">Checking your link…</p> : user === null ? (
        <>
          <p>This reset link has expired or was already used.</p>
          <p><Link href="/login?reset=1">Send a new link</Link></p>
        </>
      ) : (
        <form onSubmit={submit} className="stack">
          <p className="muted">Choose a new password for {user.email}.</p>
          <label>New password
            <input type="password" value={password} onChange={e => setPassword(e.target.value)} required minLength={6} autoComplete="new-password" />
          </label>
          <label>New password again
            <input type="password" value={again} onChange={e => setAgain(e.target.value)} required minLength={6} autoComplete="new-password" />
          </label>
          {message && <p role="status" className="notice">{message}</p>}
          <button className="primary" disabled={busy}>Save new password</button>
        </form>
      )}
    </main>
  );
}
