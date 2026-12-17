'use client';
import {useEffect, useState} from 'react';
import {useRouter} from 'next/navigation';
import {supabase} from '@/lib/supabase';
import {useUser} from '@/lib/use-user';

export default function LoginPage() {
  const user = useUser({required: false});
  const router = useRouter();
  const [mode, setMode] = useState<'in' | 'up' | 'reset'>('in');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (user) router.replace('/'); }, [user, router]);
  // Next keeps this page in memory between visits, so start fresh each time it's shown: otherwise, after
  // signing out, the form would still hold the last person's password.
  useEffect(() => {
    setMode(new URLSearchParams(location.search).has('reset') ? 'reset' : 'in');
    setName(''); setPassword(''); setMessage('');
  }, []);
  const switchTo = (next: typeof mode) => { setMode(next); setMessage(''); };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setMessage('');
    if (mode === 'reset') {
      const {error} = await supabase.auth.resetPasswordForEmail(email, {redirectTo: `${location.origin}/reset-password`});
      setBusy(false);
      // Same answer whether or not the email has an account, so the form can't be used to look people up.
      return setMessage(error ? error.message : 'If that email has an account, a link to reset the password is on its way.');
    }
    const {data, error} = mode === 'in'
      ? await supabase.auth.signInWithPassword({email, password})
      : await supabase.auth.signUp({email, password, options: {data: {name}, emailRedirectTo: location.origin}});
    setBusy(false);
    if (error) return setMessage(error.message);
    if (mode === 'up' && !data.session) setMessage('Check your email for a confirmation link, then sign in.');
  }

  return (
    <main className="auth">
      <h1 className="brand">Corkboard</h1>
      <p className="muted">A shared board for your team’s work.</p>
      <form onSubmit={submit} className="stack">
        {mode === 'up' && (
          <label>Your name<input value={name} onChange={e => setName(e.target.value)} required autoComplete="name" /></label>
        )}
        <label>Email<input type="email" value={email} onChange={e => setEmail(e.target.value)} required autoComplete="email" /></label>
        {mode !== 'reset' && (
          <label>Password
            <input type="password" value={password} onChange={e => setPassword(e.target.value)} required minLength={6}
              autoComplete={mode === 'in' ? 'current-password' : 'new-password'} />
          </label>
        )}
        {message && <p role="status" className="notice">{message}</p>}
        <button className="primary" disabled={busy}>{{in: 'Sign in', up: 'Create account', reset: 'Send reset link'}[mode]}</button>
      </form>
      <div className="auth-links">
        <button className="link" onClick={() => switchTo(mode === 'in' ? 'up' : 'in')}>
          {mode === 'in' ? 'New here? Create an account' : 'Have an account? Sign in'}
        </button>
        {mode === 'in' && <button className="link" onClick={() => switchTo('reset')}>Forgot your password?</button>}
      </div>
    </main>
  );
}
