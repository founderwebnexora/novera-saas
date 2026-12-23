'use client';

import { FormEvent, ReactNode, useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../../lib/supabase';
import { WhatsAppSetup } from './WhatsAppSetup';

export type DashboardPage = 'inbox' | 'catalogue' | 'leads' | 'bookings' | 'settings' | 'analytics';

export function AuthGate({ page = 'inbox' }: { page?: DashboardPage }) {
  const [session, setSession] = useState<Session | null>(null);
  const [mode, setMode] = useState<'signin' | 'signup'>('signup');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [workspace, setWorkspace] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => data.subscription.unsubscribe();
  }, []);

  async function submitAuth(event: FormEvent) {
    event.preventDefault();
    if (!supabase) return setNotice('Authentication is not configured. Set the public Supabase URL and publishable key in .env.');
    setBusy(true); setNotice('');
    const result = mode === 'signup'
      ? await supabase.auth.signUp({ email, password })
      : await supabase.auth.signInWithPassword({ email, password });
    setBusy(false);
    if (result.error) return setNotice(result.error.message);
    if (mode === 'signup' && !result.data.session) setNotice('Check your email to confirm your account, then sign in.');
  }

  async function createWorkspace(event: FormEvent): Promise<string | null> {
    event.preventDefault();
    if (!supabase || !session?.user) return null;
    setBusy(true); setNotice('');
    const slug = workspace.trim().toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48);
    const { data, error } = await supabase.from('tenants').insert({ name: workspace.trim(), slug: `${slug}-${session.user.id.slice(0, 6)}`, created_by: session.user.id, status: 'onboarding' }).select('id').single();
    setBusy(false);
    if (error) { setNotice(error.message); return null; }
    return data.id;
  }

  if (!supabase) return <AuthLayout notice="Authentication is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY in .env." />;
  if (session) return <WorkspaceGate session={session} page={page} workspace={workspace} setWorkspace={setWorkspace} busy={busy} notice={notice} createWorkspace={createWorkspace} />;

  return <AuthLayout>
    <h1 className="text-2xl font-bold text-slate-900">{mode === 'signup' ? 'Create your Novera account' : 'Welcome back'}</h1>
    <p className="mt-2 text-sm text-slate-600">Sign in to set up your business workspace.</p>
    <form onSubmit={submitAuth} className="mt-6 space-y-3">
      <input type="email" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="Email" className="w-full rounded-xl border px-3 py-3 text-sm" />
      <input type="password" required minLength={8} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} value={password} onChange={e => setPassword(e.target.value)} placeholder="Password (at least 8 characters)" className="w-full rounded-xl border px-3 py-3 text-sm" />
      <button disabled={busy} className="w-full rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white disabled:opacity-50">{busy ? 'Working…' : mode === 'signup' ? 'Sign up with email' : 'Sign in'}</button>
    </form>
    <button onClick={() => { setMode(mode === 'signup' ? 'signin' : 'signup'); setNotice(''); }} className="mt-4 text-sm text-indigo-700">{mode === 'signup' ? 'Already have an account? Sign in' : 'New to Novera? Create an account'}</button>
    {notice && <p role="status" className="mt-4 text-sm text-amber-800">{notice}</p>}
  </AuthLayout>;
}

function WorkspaceGate({ session, page, workspace, setWorkspace, busy, notice, createWorkspace }: { session: Session; page: DashboardPage; workspace: string; setWorkspace: (value: string) => void; busy: boolean; notice: string; createWorkspace: (event: FormEvent) => Promise<string | null> }) {
  const [tenantId, setTenantId] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);
  useEffect(() => {
    supabase?.from('tenant_memberships').select('tenant_id').eq('user_id', session.user.id).eq('active', true).limit(1).then(({ data, error }) => { setTenantId(!error ? data?.[0]?.tenant_id ?? null : null); setChecked(true); });
  }, [session.user.id]);
  async function handleCreateWorkspace(event: FormEvent) {
    const createdTenantId = await createWorkspace(event);
    if (createdTenantId) setTenantId(createdTenantId);
  }
  if (!checked) return <AuthLayout notice="Loading your workspace…" />;
  if (tenantId) return <WhatsAppSetup tenantId={tenantId} email={session.user.email ?? ''} page={page} />;
  return <AuthLayout>
    <h1 className="text-2xl font-bold text-slate-900">Create your business workspace</h1>
    <p className="mt-2 text-sm text-slate-600">Signed in as {session.user.email}. Your workspace will be isolated from other clients.</p>
    <form onSubmit={handleCreateWorkspace} className="mt-6 space-y-3">
      <input required minLength={2} value={workspace} onChange={e => setWorkspace(e.target.value)} placeholder="Business name" className="w-full rounded-xl border px-3 py-3 text-sm" />
      <button disabled={busy} className="w-full rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white disabled:opacity-50">{busy ? 'Creating…' : 'Create workspace'}</button>
    </form>
    <button onClick={() => void supabase?.auth.signOut()} className="mt-4 text-sm text-slate-500">Sign out</button>
    {notice && <p role="status" className="mt-4 text-sm text-amber-800">{notice}</p>}
  </AuthLayout>;
}

function AuthLayout({ children, notice }: { children?: ReactNode; notice?: string }) {
  return <main className="flex min-h-screen items-center justify-center bg-slate-50 p-4"><section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-7 shadow-sm"><div className="mb-5 text-sm font-bold tracking-wide text-indigo-700">NOVERA</div>{children}{notice && <p role="status" className="mt-4 text-sm text-amber-800">{notice}</p>}</section></main>;
}
