'use client';
import {useEffect, useState} from 'react';
import {useRouter} from 'next/navigation';
import type {User} from '@supabase/supabase-js';
import {supabase} from './supabase';

// undefined while loading, null when signed out. Pages that need an account send you to /login.
export function useUser({required = true} = {}) {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const router = useRouter();
  useEffect(() => {
    supabase.auth.getSession().then(({data}) => setUser(data.session?.user ?? null));
    const {data} = supabase.auth.onAuthStateChange((_event, session) => setUser(session?.user ?? null));
    return () => data.subscription.unsubscribe();
  }, []);
  useEffect(() => {
    if (required && user === null) router.replace('/login');
  }, [required, user, router]);
  return user;
}
