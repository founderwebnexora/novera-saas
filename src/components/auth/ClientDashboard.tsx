'use client';

import { Availability } from './Availability';
import { ThemeSwitch } from '../Site';
import { api, issue } from '../../lib/api';
import { Settings, Calendar, Pipeline, Templates, Analytics, ServiceList } from './Modules';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import Link from 'next/link';
import * as XLSX from 'xlsx';
import {
  BarChart3,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  MessageSquareText,
  Settings2,
  Target,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import type { DashboardPage } from './AuthGate';

type ConversationItem = {
  human_until?: string;
  id: string;
  mode: 'autopilot' | 'copilot' | 'human_only';
  last_message_preview: string | null;
  last_message_at: string;
  service_window_expires_at: string | null;
  unread_count: number;
  needs_response: boolean;
  contacts: {
    full_name: string;
    wa_id: string;
    email: string | null;
    tags: string[];
    ai_summary: string | null;
    profile_photo_url: string | null;
  } | null;
};
type InboxMessage = {
  is_test: boolean;
  id: string;
  conversation_id: string;
  body: string | null;
  sender_type: string;
  message_type: string;
  created_at: string;
  delivery_status: string;
};
type StaffNote = { id: string; content: string; created_at: string };
type ToolJob = { id: string; job_type: string; status: string; updated_at: string };

const defaults: Array<{ id: DashboardPage; label: string; href: string; icon: typeof MessageSquareText }> = [
  { id: 'inbox', label: 'Inbox', href: '/inbox', icon: MessageSquareText },
  { id: 'catalogue', label: 'Catalogue', href: '/catalogue', icon: BookOpen },
  { id: 'leads', label: 'Leads', href: '/leads', icon: Target },
  { id: 'bookings', label: 'Bookings', href: '/bookings', icon: CalendarDays },
  { id: 'settings', label: 'Settings', href: '/settings', icon: Settings2 },
  { id: 'analytics', label: 'Analytics', href: '/analytics', icon: BarChart3 },
];

export function ClientDashboard({
  email,
  tenantId,
  page,
  onManageWhatsApp,
  setup,
}: {
  setup: any;
  email: string;
  tenantId: string;
  page: DashboardPage;
  onManageWhatsApp: () => void;
}) {
  const NAV = defaults.map((item) => {
    const specialty: Record<string, string[]> = {
      Clinic: ['Patients', 'Services', 'Appointments'],
      Restaurant: ['Customers', 'Menu', 'Reservations'],
      Services: ['Leads', 'Services', 'Consultations'],
      Salon: ['Customers', 'Services', 'Appointments'],
      Education: ['Students', 'Courses', 'Sessions'],
      'Real estate': ['Leads', 'Properties', 'Visits'],
    };
    const labels = specialty[setup.business.industry] || ['Customers', 'Catalogue', 'Bookings'];
    return {
      ...item,
      href: '/app/' + (item.id === 'leads' ? 'customers' : item.id),
      label:
        ({ leads: labels[0], catalogue: labels[1], bookings: labels[2] } as Record<string, string>)[
          item.id
        ] || item.label,
    };
  });
  const [showThread, openThread] = useState(false);
  const [pauseMinutes, pauseFor] = useState('0');
  const [filter, search] = useState('');
  const [suggestion, suggest] = useState<any>();
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [messages, setMessages] = useState<InboxMessage[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [inboxLoading, setInboxLoading] = useState(true);
  const [inboxError, setInboxError] = useState('');
  const [replyBody, setReplyBody] = useState('');
  const [replyBusy, setReplyBusy] = useState(false);
  const [replyError, setReplyError] = useState('');
  const [notes, setNotes] = useState<StaffNote[]>([]);
  const [noteDraft, setNoteDraft] = useState('');
  const [noteError, setNoteError] = useState('');
  const [noteBusy, setNoteBusy] = useState(false);
  const [toolJobs, setToolJobs] = useState<ToolJob[]>([]);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    if (page !== 'inbox') return;
    let stopped = false;
    async function loadInbox() {
      const { data } = await supabase!.auth.getSession();
      if (!data.session) {
        location.assign('/login');
        return;
      }
      try {
        const params = new URLSearchParams({ tenantId });
        if (selectedId) params.set('conversationId', selectedId);
        const response = await fetch(`/api/inbox?${params.toString()}`, {
          headers: { Authorization: `Bearer ${data.session.access_token}` },
          cache: 'no-store',
        });
        const body = (await response.json()) as {
          conversations?: ConversationItem[];
          messages?: InboxMessage[];
          toolActivity?: ToolJob[];
          suggestion?: any;
          error?: string;
        };
        if (stopped) return;
        if (response.status === 401 || response.status === 403) {
          setConversations([]);
          setMessages([]);
          setNotes([]);
          suggest(null);
          setReplyBody('');
          setSelectedId(null);
          location.replace('/workspaces?switch');
          return;
        }
        if (!response.ok) throw new Error(body.error ?? 'Could not load the inbox.');
        if (stopped) return;
        setConversations(body.conversations ?? []);
        setMessages(body.messages ?? []);
        setToolJobs(body.toolActivity ?? []);
        suggest(body.suggestion);
        setSelectedId((current) => current ?? body.conversations?.[0]?.id ?? null);
        setInboxError('');
      } catch (error) {
        if (!stopped) setInboxError(error instanceof Error ? error.message : 'Could not load the inbox.');
      } finally {
        if (!stopped) setInboxLoading(false);
      }
    }
    void loadInbox();
    const timer = window.setInterval(() => void loadInbox(), 5000);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [tenantId, page, selectedId]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (page !== 'inbox' || !selectedId || !supabase) return;
    let stopped = false;
    setNotes([]);
    async function loadExtras() {
      const noteResult = await supabase!
        .from('internal_notes')
        .select('id,content,created_at')
        .eq('tenant_id', tenantId)
        .eq('conversation_id', selectedId!)
        .order('created_at', { ascending: false })
        .limit(30);
      if (stopped) return;
      setNotes(noteResult.data ?? []);
    }
    void loadExtras();
    return () => {
      stopped = true;
    };
  }, [page, selectedId, tenantId]);

  const selectedConversation = conversations.find((conversation) => conversation.id === selectedId);
  const selectedMessages = messages
    .filter((message) => message.conversation_id === selectedId)
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
  const replyWindowOpen = Boolean(
    selectedConversation?.service_window_expires_at &&
    new Date(selectedConversation.service_window_expires_at).getTime() > Date.now(),
  );
  const replySecondsLeft = selectedConversation?.service_window_expires_at
    ? Math.max(
        0,
        Math.floor((new Date(selectedConversation.service_window_expires_at).getTime() - now) / 1000),
      )
    : 0;
  const replyCountdown = `${Math.floor(replySecondsLeft / 3600)}h ${Math.floor((replySecondsLeft % 3600) / 60)}m ${replySecondsLeft % 60}s`;

  const mostRecent = selectedMessages.at(-1)?.id;
  useEffect(() => {
    const pane = document.querySelector('.historyPane');
    if (pane) pane.scrollTop = pane.scrollHeight;
  }, [mostRecent, showThread]);
  async function setConversationMode(mode: ConversationItem['mode']) {
    if (!selectedId || !supabase) return;
    try {
      await api('workspace', {
        action: 'mode',
        id: selectedId,
        value: mode,
        until:
          mode === 'human_only' && Number(pauseMinutes)
            ? new Date(Date.now() + Number(pauseMinutes) * 60000).toISOString()
            : null,
        tenantId,
      });
      setConversations((current) =>
        current.map((conversation) =>
          conversation.id === selectedId ? { ...conversation, mode } : conversation,
        ),
      );
    } catch (e) {
      setInboxError(issue(e));
    }
  }

  async function addInternalNote(event: FormEvent) {
    event.preventDefault();
    if (!selectedId || !supabase || !noteDraft.trim()) return;
    setNoteBusy(true);
    setNoteError('');
    const { data: sessionData } = await supabase.auth.getSession();
    if (!sessionData.session) {
      setNoteBusy(false);
      setNoteError('Your session expired. Sign in again to add a note.');
      return;
    }
    try {
      const response = await fetch('/api/inbox/notes', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessionData.session.access_token}`,
        },
        body: JSON.stringify({ tenantId, conversationId: selectedId, content: noteDraft.trim() }),
      });
      const result = (await response.json()) as { note?: StaffNote; error?: string };
      if (!response.ok || !result.note) throw new Error(result.error ?? 'Could not save note.');
      setNotes((current) => [result.note!, ...current]);
      setNoteDraft('');
    } catch (error) {
      setNoteError(error instanceof Error ? error.message : 'Could not save note.');
    } finally {
      setNoteBusy(false);
    }
  }

  async function sendReply(event: FormEvent) {
    event.preventDefault();
    if (!selectedId || !replyBody.trim()) return;
    setReplyBusy(true);
    setReplyError('');
    const { data } = await supabase!.auth.getSession();
    if (!data.session) {
      setReplyBusy(false);
      setReplyError('Your session expired. Sign in again to reply.');
      return;
    }
    try {
      const response = await fetch('/api/inbox/reply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session.access_token}` },
        body: JSON.stringify({ tenantId, conversationId: selectedId, body: replyBody.trim() }),
      });
      const result = (await response.json()) as { message?: InboxMessage; error?: string };
      if (!response.ok || !result.message) throw new Error(result.error ?? 'Could not send the reply.');
      setMessages((current) => [...current, result.message!]);
      setConversations((current) =>
        current.map((conversation) =>
          conversation.id === selectedId
            ? {
                ...conversation,
                last_message_preview: replyBody.trim(),
                last_message_at: result.message!.created_at,
                needs_response: false,
              }
            : conversation,
        ),
      );
      setReplyBody('');
    } catch (error) {
      setReplyError(error instanceof Error ? error.message : 'Could not send the reply.');
    } finally {
      setReplyBusy(false);
    }
  }

  const title = NAV.find((item) => item.id === page)?.label ?? 'Inbox';
  return (
    <div className="client min-h-screen bg-slate-50 text-slate-900 md:flex">
      <aside className="hidden w-64 shrink-0 border-r border-slate-200 bg-white p-4 md:flex md:flex-col">
        <Link href="/app/inbox" aria-label="Novera home" className="flex h-16 items-center px-3 py-3">
          <span className="word">novera</span>
        </Link>
        <Link className="link block truncate p-3" href="/workspaces?switch">
          {setup.business.name} ⇄
        </Link>
        <div className="mb-2 px-3 pt-6 text-[11px] font-bold uppercase tracking-wider text-slate-400">
          Workspace
        </div>
        <nav className="space-y-1">
          {NAV.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.id}
                href={item.href}
                className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold ${page === item.id ? 'bg-indigo-50 text-indigo-700' : 'text-slate-600 hover:bg-slate-50'}`}
              >
                <Icon className="h-4 w-4" />
                {item.label}
              </Link>
            );
          })}
        </nav>
        <div className="mt-auto border-t border-slate-100 px-3 pt-4 text-xs text-slate-500">
          <div className="truncate">{email}</div>
          <button
            onClick={() => void supabase?.auth.signOut()}
            className="mt-2 font-semibold text-indigo-700"
          >
            Sign out
          </button>
        </div>
      </aside>
      <main className="min-w-0 flex-1 pb-20 md:pb-0">
        <header className="sticky top-0 z-10 flex h-14 items-center justify-between border-b border-slate-200 bg-white/95 px-4 backdrop-blur md:px-8">
          <Link href="/app/inbox" aria-label="Novera home" className="flex items-center md:hidden">
            <span className="word">novera</span>
          </Link>
          <h1 className="text-sm font-bold text-slate-800 md:text-base">{title}</h1>
          <ThemeSwitch />
          <Link href="/workspaces?switch" className="link md:hidden">
            Switch
          </Link>
          <span className="hidden max-w-64 truncate text-xs text-slate-500 sm:block">{email}</span>
          <button
            onClick={() => void supabase?.auth.signOut()}
            className="text-xs font-semibold text-indigo-700 md:hidden"
          >
            Sign out
          </button>
        </header>
        <div className="mx-auto max-w-7xl p-4 md:p-8">
          {(page === 'settings' || page === 'inbox') && <Availability setup={setup} />}
          {setup.legacy && (
            <p className="mb-4" role="status">
              Database update pending. New workspace features will be available after migration.
            </p>
          )}
          {page === 'inbox' ? (
            <>
              <div className="mb-5">
                <h2 className="text-2xl font-bold">Customer inbox</h2>
                <p className="mt-1 text-sm text-slate-500">
                  {setup.wa?.webhook_subscribed ? (
                    'WhatsApp connected · ' + (setup.assistant?.deployment || 'Human replies')
                  ) : (
                    <Link className="link" href="/app/settings">
                      Connect WhatsApp in Settings →
                    </Link>
                  )}
                </p>
              </div>
              <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                {inboxError && (
                  <p role="alert" className="m-4 rounded-lg bg-rose-50 p-3 text-sm text-rose-800">
                    {inboxError}
                  </p>
                )}
                <div className={'inboxLayout ' + (showThread ? 'reading' : '')}>
                  <div className="threadList">
                    <input
                      className="field mb-2"
                      placeholder="Search conversations"
                      aria-label="Search conversations"
                      value={filter}
                      onChange={(e) => search(e.target.value)}
                    />
                    {inboxLoading && !conversations.length ? (
                      <p className="p-5 text-sm text-slate-500">Loading messages…</p>
                    ) : conversations.length ? (
                      conversations
                        .filter((c) =>
                          (c.contacts?.full_name + ' ' + c.contacts?.wa_id + ' ' + c.last_message_preview)
                            .toLowerCase()
                            .includes(filter.toLowerCase()),
                        )
                        .map((conversation) => (
                          <button
                            key={conversation.id}
                            disabled={replyBusy || noteBusy}
                            onClick={() => {
                              openThread(true);
                              pauseFor('0');
                              if (conversation.id !== selectedId) {
                                setReplyBody('');
                                setNoteDraft('');
                                setToolJobs([]);
                                setNotes([]);
                                suggest(null);
                                setSelectedId(conversation.id);
                              }
                            }}
                            className={`block w-full border-b border-slate-100 p-4 text-left ${selectedId === conversation.id ? 'bg-indigo-50' : 'hover:bg-slate-50'}`}
                          >
                            <span className="flex items-center justify-between gap-2">
                              <span className="block truncate text-sm font-semibold">
                                {conversation.contacts?.full_name ??
                                  conversation.contacts?.wa_id ??
                                  'WhatsApp customer'}
                              </span>
                              {conversation.unread_count > 0 && (
                                <span className="rounded-full bg-indigo-600 px-2 py-0.5 text-[10px] font-bold text-white">
                                  {conversation.unread_count}
                                </span>
                              )}
                            </span>
                            <span className="mt-1 block truncate text-xs text-slate-500">
                              {conversation.last_message_preview ?? 'No message preview'}
                            </span>
                            <span className="mt-1 flex items-center justify-between gap-2 text-[11px] text-slate-400">
                              <span className="truncate">{conversation.contacts?.wa_id ?? ''}</span>
                              <span className="shrink-0">
                                {conversation.mode === 'human_only' ? 'Human' : 'AI'}
                              </span>
                            </span>
                          </button>
                        ))
                    ) : (
                      <p className="p-5 text-sm text-slate-500">No customer messages received yet.</p>
                    )}
                  </div>
                  <div className="threadView flex min-h-[45vh] flex-col gap-3 p-4 md:p-5">
                    <button className="backList link" onClick={() => openThread(false)}>
                      ← Conversations
                    </button>
                    {selectedConversation ? (
                      <>
                        <div className="border-b border-slate-100 pb-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <p className="font-semibold">
                                {selectedConversation.contacts?.full_name ??
                                  selectedConversation.contacts?.wa_id ??
                                  'WhatsApp customer'}
                              </p>
                              <p className="text-xs text-slate-500">
                                {selectedConversation.contacts?.wa_id ?? ''}
                                {selectedConversation.contacts?.email
                                  ? ` · ${selectedConversation.contacts.email}`
                                  : ''}
                              </p>
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs capitalize">
                                {selectedConversation.mode === 'human_only'
                                  ? 'Human'
                                  : selectedConversation.mode === 'copilot'
                                    ? 'AI copilot'
                                    : 'AI autopilot'}
                              </span>
                              {selectedConversation.mode === 'human_only' ? (
                                selectedConversation.human_until && (
                                  <small>
                                    Return to Copilot on next message after{' '}
                                    {new Date(selectedConversation.human_until).toLocaleString()}
                                  </small>
                                )
                              ) : (
                                <select
                                  className="takeDuration"
                                  aria-label="Takeover duration"
                                  value={pauseMinutes}
                                  onChange={(e) => pauseFor(e.target.value)}
                                >
                                  {[
                                    ['0', 'Until resumed'],
                                    ['15', '15 minutes'],
                                    ['60', '1 hour'],
                                    ['240', '4 hours'],
                                    ['1440', '24 hours'],
                                    ['2880', '48 hours'],
                                  ].map(([n, label]) => (
                                    <option key={n} value={n}>
                                      {label}
                                    </option>
                                  ))}
                                </select>
                              )}
                              {setup.owner &&
                                setup.assistant?.deployment === 'autopilot' &&
                                selectedConversation.mode === 'copilot' && (
                                  <button className="link" onClick={() => setConversationMode('autopilot')}>
                                    Allow auto
                                  </button>
                                )}
                              <button
                                onClick={() =>
                                  void setConversationMode(
                                    selectedConversation.mode === 'human_only' ? 'copilot' : 'human_only',
                                  )
                                }
                                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold"
                              >
                                {selectedConversation.mode === 'human_only'
                                  ? 'Return to copilot'
                                  : 'Take over'}
                              </button>
                            </div>
                          </div>
                          {selectedConversation.service_window_expires_at && (
                            <p className="mt-2 text-xs text-slate-500">
                              Customer service window:{' '}
                              {replyWindowOpen ? `${replyCountdown} remaining` : 'closed'}
                            </p>
                          )}
                        </div>
                        <div className="threadContent">
                          <div className="flex min-h-56 flex-col gap-3">
                            <div className="historyPane flex-1 space-y-3">
                              {selectedMessages.map((message) => (
                                <div
                                  key={message.id}
                                  className={`max-w-xl rounded-xl p-3 text-sm ${message.sender_type === 'customer' ? 'bg-slate-100' : 'ml-auto bg-indigo-600 text-white'}`}
                                >
                                  <p>
                                    {message.is_test && <strong>Private test · </strong>}
                                    {message.body ?? `[${message.message_type}]`}
                                  </p>
                                  <time className="mt-1 block text-[11px] opacity-70">
                                    {new Date(message.created_at).toLocaleString()} ·{' '}
                                    {message.sender_type === 'customer'
                                      ? 'Customer'
                                      : message.delivery_status || 'Status pending'}
                                  </time>
                                </div>
                              ))}
                            </div>
                            {replyWindowOpen &&
                              suggestion &&
                              suggestion.message_id === selectedMessages.at(-1)?.id &&
                              selectedConversation.mode !== 'human_only' && (
                                <div className="rounded-xl bg-indigo-50 p-4 text-sm">
                                  <b>Copilot suggestion</b>
                                  <p>{suggestion.body}</p>
                                  <div className="flexline mt-3">
                                    <button className="link" onClick={() => setReplyBody(suggestion.body)}>
                                      Edit reply
                                    </button>
                                    <button
                                      onClick={() =>
                                        api('workspace', { action: 'dismiss', tenantId, id: suggestion.id })
                                          .then(() => suggest(null))
                                          .catch((e) => setReplyError(issue(e)))
                                      }
                                    >
                                      Dismiss
                                    </button>
                                  </div>
                                </div>
                              )}
                            {replyWindowOpen ? (
                              <form onSubmit={sendReply} className="border-t border-slate-200 pt-3">
                                <label
                                  htmlFor="reply-body"
                                  className="mb-2 block text-xs font-semibold text-slate-600"
                                >
                                  Reply to customer
                                </label>
                                <div className="flex gap-2">
                                  <textarea
                                    id="reply-body"
                                    value={replyBody}
                                    onChange={(event) => setReplyBody(event.target.value)}
                                    maxLength={4096}
                                    rows={2}
                                    placeholder="Write a WhatsApp reply…"
                                    className="min-w-0 flex-1 resize-y rounded-xl border border-slate-300 p-3 text-sm focus:border-indigo-500 focus:outline-none"
                                  />
                                  <button
                                    disabled={replyBusy || !replyBody.trim()}
                                    className="self-end rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white disabled:opacity-50"
                                  >
                                    {replyBusy ? 'Sending…' : 'Send'}
                                  </button>
                                </div>
                                {replyError && (
                                  <p role="alert" className="mt-2 text-sm text-rose-700">
                                    {replyError}
                                  </p>
                                )}
                                <p className="mt-2 text-xs text-slate-500">
                                  Free-form replies until{' '}
                                  {new Date(selectedConversation.service_window_expires_at!).toLocaleString()}
                                  .
                                </p>
                              </form>
                            ) : (
                              <Templates
                                tenantId={tenantId}
                                key={selectedConversation.id}
                                id={selectedConversation.id}
                              />
                            )}
                          </div>
                          <aside className="space-y-3 border-t border-slate-100 pt-3 xl:border-l xl:border-t-0 xl:pl-4 xl:pt-0">
                            <section>
                              <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                                Customer
                              </h3>
                              <p className="mt-2 text-sm font-semibold">
                                {selectedConversation.contacts?.full_name ?? 'Name not provided'}
                              </p>
                              {selectedConversation.contacts?.email && (
                                <p className="text-xs text-slate-500">
                                  {selectedConversation.contacts.email}
                                </p>
                              )}
                              <p className="text-xs text-slate-500">{selectedConversation.contacts?.wa_id}</p>
                              {selectedConversation.contacts?.tags?.length ? (
                                <div className="mt-2 flex flex-wrap gap-1">
                                  {selectedConversation.contacts.tags.map((tag) => (
                                    <span
                                      key={tag}
                                      className="rounded-full bg-slate-100 px-2 py-1 text-[10px]"
                                    >
                                      {tag}
                                    </span>
                                  ))}
                                </div>
                              ) : null}
                              {selectedConversation.contacts?.ai_summary && (
                                <p className="mt-2 text-xs leading-relaxed text-slate-600">
                                  {selectedConversation.contacts.ai_summary}
                                </p>
                              )}
                            </section>
                            <section className="border-t border-slate-100 pt-3">
                              <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                                Staff notes
                              </h3>
                              <form onSubmit={addInternalNote} className="mt-2 space-y-2">
                                <textarea
                                  value={noteDraft}
                                  onChange={(event) => setNoteDraft(event.target.value)}
                                  maxLength={2000}
                                  rows={2}
                                  placeholder="Add a private note…"
                                  className="w-full rounded-lg border border-slate-300 p-2 text-xs"
                                />
                                <button
                                  disabled={noteBusy || !noteDraft.trim()}
                                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold"
                                >
                                  {noteBusy ? 'Saving…' : 'Add note'}
                                </button>
                              </form>
                              {noteError && (
                                <p role="alert" className="mt-2 text-xs text-rose-700">
                                  {noteError}
                                </p>
                              )}
                              <div className="mt-2 max-h-32 space-y-2 overflow-y-auto">
                                {notes.map((note) => (
                                  <article key={note.id} className="rounded-lg bg-amber-50 p-2 text-xs">
                                    <p>{note.content}</p>
                                    <time className="mt-1 block text-[10px] text-slate-500">
                                      {new Date(note.created_at).toLocaleString()}
                                    </time>
                                  </article>
                                ))}
                                {!notes.length && (
                                  <p className="text-xs text-slate-400">No staff notes yet.</p>
                                )}
                              </div>
                            </section>
                            <section className="border-t border-slate-100 pt-3">
                              <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                                Tool activity
                              </h3>
                              <div className="mt-2 space-y-2">
                                {toolJobs.map((job) => (
                                  <article key={job.id} className="text-xs">
                                    <p className="font-semibold">{job.job_type.replaceAll('_', ' ')}</p>
                                    <p className="text-slate-500">
                                      {job.status} · {new Date(job.updated_at).toLocaleString()}
                                    </p>
                                  </article>
                                ))}
                                {!toolJobs.length && (
                                  <p className="text-xs text-slate-400">
                                    No tool activity recorded for this conversation.
                                  </p>
                                )}
                              </div>
                            </section>
                          </aside>
                        </div>
                      </>
                    ) : (
                      <div className="grid flex-1 place-items-center text-sm text-slate-500">
                        Select a conversation to view messages.
                      </div>
                    )}
                  </div>
                </div>
              </section>
            </>
          ) : page === 'analytics' ? (
            <Analytics tenantId={tenantId} />
          ) : page === 'settings' ? (
            <Settings setup={setup} connect={onManageWhatsApp} />
          ) : page === 'bookings' ? (
            <Calendar tenantId={tenantId} manage={setup.manage} />
          ) : page === 'catalogue' && ['Courses', 'Services'].includes(title) ? (
            <ServiceList title={title} tenantId={tenantId} manage={setup.manage} />
          ) : (
            <WorkspaceModule
              page={page}
              tenantId={tenantId}
              title={title}
              onManageWhatsApp={onManageWhatsApp}
            />
          )}
        </div>
      </main>
      <nav className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-6 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] md:hidden">
        {NAV.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.id}
              href={item.href}
              aria-current={page === item.id ? 'page' : undefined}
              className={`flex flex-col items-center gap-1 px-1 py-2 text-[10px] font-semibold ${page === item.id ? 'text-indigo-700' : 'text-slate-500'}`}
            >
              <Icon className="h-4 w-4" />
              {item.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

function WorkspaceModule({
  page,
  tenantId,
  title,
  onManageWhatsApp,
}: {
  title: string;
  page: Exclude<DashboardPage, 'inbox'>;
  tenantId: string;
  onManageWhatsApp: () => void;
}) {
  const [rows, setRows] = useState<any[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    async function load() {
      if (!supabase) return;
      setLoading(true);
      setError('');
      let query: PromiseLike<{ data: any; error: any }> | null = null;
      if (page === 'catalogue')
        query = supabase
          .from('meta_catalog_cache')
          .select(
            'id,meta_product_id,retailer_id,name,description,category,currency,price_amount,availability,image_url,product_url,inventory,additional_image_urls,last_sync_status,last_sync_error,meta_synced_at,meta_catalog_id',
          )
          .eq('tenant_id', tenantId)
          .order('name')
          .limit(1000);
      if (page === 'leads')
        query = supabase
          .from('conversations')
          .select(
            'id,lead_score,lead_priority,lead_stage,qualification_data,qualification_reason,needs_response,last_message_preview,last_message_at,contacts(full_name,wa_id,tags,ai_summary)',
          )
          .eq('tenant_id', tenantId)
          .order('last_message_at', { ascending: false })
          .limit(200);

      if (query) {
        const { data, error: queryError } = await query;
        if (!active) return;
        if (queryError) setError(queryError.message);
        else setRows(data ?? []);
      }
      if (active) setLoading(false);
    }
    void load();
    return () => {
      active = false;
    };
  }, [page, tenantId]);

  return (
    <section>
      <div className="mb-5">
        <h2 className="text-2xl font-bold">{title}</h2>
        <p className="mt-1 text-sm text-slate-500"></p>
      </div>
      {loading ? (
        <Panel>Loading {title.toLowerCase()}…</Panel>
      ) : error ? (
        <Panel>
          <p role="alert" className="text-sm text-rose-700">
            Could not load this section: {error}
          </p>
        </Panel>
      ) : page === 'catalogue' ? (
        <CatalogueModule rows={rows} tenantId={tenantId} />
      ) : page === 'leads' ? (
        <Pipeline tenantId={tenantId} rows={rows} />
      ) : null}
    </section>
  );
}

function Panel({ children }: { children: React.ReactNode }) {
  return <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">{children}</div>;
}

type CatalogueItem = {
  id: string;
  meta_product_id: string | null;
  retailer_id: string;
  name: string;
  description: string;
  category: string;
  currency: string;
  price_amount: number;
  availability: string;
  image_url: string;
  product_url: string | null;
  inventory: number | null;
  additional_image_urls: string[];
  last_sync_status: string;
  last_sync_error: string | null;
  meta_synced_at: string;
  meta_catalog_id: string;
};
type CatalogueDraft = {
  retailerId: string;
  name: string;
  description: string;
  category: string;
  currency: string;
  priceAmount: string;
  availability: string;
  imageUrl: string;
  productUrl: string;
  inventory: string;
};
const EMPTY_CATALOGUE_DRAFT: CatalogueDraft = {
  retailerId: '',
  name: '',
  description: '',
  category: '',
  currency: 'INR',
  priceAmount: '',
  availability: 'in stock',
  imageUrl: '',
  productUrl: '',
  inventory: '',
};

function CatalogueModule({ rows: initialRows, tenantId }: { rows: CatalogueItem[]; tenantId: string }) {
  const [rows, setRows] = useState<CatalogueItem[]>(initialRows);
  const [catalogId, setCatalogId] = useState<string | null>(null);
  const [canManage, setCanManage] = useState(false);
  const [search, setSearch] = useState('');
  const [availability, setAvailability] = useState('all');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [catalogChoices, setCatalogChoices] = useState<Array<{ id: string; name: string }>>([]);
  const [selectedCatalog, setSelectedCatalog] = useState('');
  const [manualCatalogId, setManualCatalogId] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<CatalogueItem | null>(null);
  const [draft, setDraft] = useState<CatalogueDraft>(EMPTY_CATALOGUE_DRAFT);
  const [importRows, setImportRows] = useState<CatalogueDraft[]>([]);
  const [importFileName, setImportFileName] = useState('');
  const [importOpen, setImportOpen] = useState(false);

  useEffect(() => setRows(initialRows), [initialRows]);
  useEffect(() => {
    let stopped = false;
    async function loadCatalogLink() {
      if (!supabase) return;
      const { data } = await supabase.auth.getSession();
      if (!data.session) return;
      const response = await fetch(`/api/catalogue?tenantId=${encodeURIComponent(tenantId)}`, {
        headers: { Authorization: `Bearer ${data.session.access_token}` },
        cache: 'no-store',
      });
      const body = (await response.json()) as {
        catalogId?: string | null;
        canManage?: boolean;
        error?: string;
      };
      if (!stopped && response.ok) {
        setCatalogId(body.catalogId ?? null);
        setCanManage(body.canManage === true);
      } else if (!stopped) setError(body.error ?? 'Could not read the Meta catalog connection.');
    }
    void loadCatalogLink();
    return () => {
      stopped = true;
    };
  }, [tenantId]);

  async function postAction(payload: Record<string, unknown>) {
    if (!supabase) throw new Error('Supabase authentication is not configured.');
    const { data } = await supabase.auth.getSession();
    if (!data.session) throw new Error('Your session expired. Sign in again.');
    const response = await fetch('/api/catalogue', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session.access_token}` },
      body: JSON.stringify({ ...payload, tenantId }),
    });
    const body = (await response.json()) as {
      error?: string;
      catalogs?: Array<{ id: string; name: string }>;
      catalogId?: string;
      synced?: number;
      skipped?: number;
      removed?: number;
      partial?: boolean;
      imported?: number;
      failed?: number;
      results?: Array<{ row: number; retailerId?: string; error?: string }>;
    };
    if (!response.ok) {
      if (body.catalogs) {
        setCatalogChoices(body.catalogs);
        setSelectedCatalog(body.catalogs[0]?.id ?? '');
      }
      throw new Error(body.error ?? 'Meta catalog request failed.');
    }
    return body;
  }

  async function refreshRows() {
    if (!supabase) return;
    const loaded: CatalogueItem[] = [];
    for (let start = 0; start < 2000; start += 1000) {
      const { data, error: queryError } = await supabase
        .from('meta_catalog_cache')
        .select(
          'id,meta_product_id,retailer_id,name,description,category,currency,price_amount,availability,image_url,product_url,inventory,additional_image_urls,last_sync_status,last_sync_error,meta_synced_at,meta_catalog_id',
        )
        .eq('tenant_id', tenantId)
        .order('name')
        .range(start, start + 999);
      if (queryError)
        throw new Error(
          'Meta was updated, but Novera could not refresh the product list. Reload the page to retry.',
        );
      loaded.push(...((data ?? []) as CatalogueItem[]));
      if ((data?.length ?? 0) < 1000) break;
    }
    setRows(loaded);
  }

  async function findCatalog() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await postAction({ action: 'discover_catalogs' });
      const options = result.catalogs ?? [];
      if (!options.length) {
        setCatalogChoices([]);
        setError(
          'No catalog is linked to this WhatsApp Messaging Account. Link one in Meta Commerce Manager, then try again.',
        );
      } else if (options.length === 1) {
        const selected = await postAction({ action: 'select_catalog', catalogId: options[0].id });
        setCatalogId(selected.catalogId ?? options[0].id);
        setCatalogChoices([]);
        setNotice(`Connected ${options[0].name} to this workspace.`);
      } else {
        setCatalogChoices(options);
        setSelectedCatalog(options[0].id);
      }
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : 'Could not find a Meta catalog.');
    } finally {
      setBusy(false);
    }
  }

  async function connectSelectedCatalog() {
    setBusy(true);
    setError('');
    try {
      const result = await postAction({ action: 'select_catalog', catalogId: selectedCatalog });
      setCatalogId(result.catalogId ?? selectedCatalog);
      setCatalogChoices([]);
      setNotice(
        `Meta verified access to catalog ${result.catalogId ?? selectedCatalog}. Sync it to load the current products.`,
      );
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : 'Could not connect this catalog.');
    } finally {
      setBusy(false);
    }
  }

  async function connectManualCatalog() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await postAction({ action: 'select_catalog', catalogId: manualCatalogId.trim() });
      setCatalogId(result.catalogId ?? manualCatalogId.trim());
      setManualCatalogId('');
      setNotice(
        `Meta verified access and connected catalog ${result.catalogId ?? manualCatalogId.trim()}. Click Sync from Meta to load its products.`,
      );
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : 'Could not connect this catalog.');
    } finally {
      setBusy(false);
    }
  }

  async function syncFromMeta() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await postAction({ action: 'sync' });
      setCatalogId(result.catalogId ?? catalogId);
      await refreshRows();
      setNotice(
        `Synced ${result.synced ?? 0} products from Meta${result.removed ? `; removed ${result.removed} stale items` : ''}.${result.skipped ? ` Skipped ${result.skipped} incomplete items.` : ''}${result.partial ? ' Meta returned more than the 2,000-item sync limit; this is a partial import.' : ''}`,
      );
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : 'Could not sync the Meta catalog.');
    } finally {
      setBusy(false);
    }
  }

  function beginCreate() {
    setEditing(null);
    setFormOpen(true);
    setDraft(EMPTY_CATALOGUE_DRAFT);
    setError('');
    setNotice('');
  }
  function beginEdit(item: CatalogueItem) {
    setEditing(item);
    setFormOpen(true);
    setDraft({
      retailerId: item.retailer_id,
      name: item.name,
      description: item.description,
      category: item.category,
      currency: item.currency,
      priceAmount: String(item.price_amount),
      availability: item.availability,
      imageUrl: item.image_url,
      productUrl: item.product_url ?? '',
      inventory: item.inventory == null ? '' : String(item.inventory),
    });
    setError('');
    setNotice('');
  }

  async function saveProduct(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await postAction({
        action: 'save_product',
        product: {
          ...draft,
          inventory: draft.inventory === '' ? null : Number(draft.inventory),
          priceAmount: Number(draft.priceAmount),
        },
      });
      setEditing(null);
      setFormOpen(false);
      setDraft(EMPTY_CATALOGUE_DRAFT);
      await refreshRows();
      setNotice('Product saved to Meta and refreshed in Novera.');
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : 'Could not save the Meta product.');
    } finally {
      setBusy(false);
    }
  }

  async function readProductFile(file?: File) {
    setError('');
    setNotice('');
    setImportRows([]);
    setImportFileName('');
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setError('Choose a spreadsheet smaller than 5 MB.');
      return;
    }
    try {
      const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: false });
      const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
      if (!firstSheet) throw new Error('The file has no worksheet.');
      const values = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, {
        defval: '',
        raw: false,
        blankrows: false,
      });
      if (!values.length) throw new Error('The first worksheet is empty.');
      if (values.length > 100)
        throw new Error('This import has more than 100 product rows. Split it into smaller files.');
      const key = (value: string) =>
        value
          .toLowerCase()
          .trim()
          .replace(/[^a-z0-9]+/g, '');
      const aliases: Record<string, string[]> = {
        retailerId: ['retailerid', 'sku', 'id', 'itemid'],
        name: ['name', 'title', 'productname'],
        description: ['description'],
        category: ['category', 'producttype', 'type'],
        currency: ['currency'],
        priceAmount: ['price', 'priceamount'],
        availability: ['availability', 'stockstatus'],
        inventory: ['inventory', 'quantity', 'stock'],
        imageUrl: ['imageurl', 'image', 'imagelink'],
        productUrl: ['producturl', 'url', 'link'],
      };
      const headers = Object.keys(values[0]).reduce<Record<string, string>>((result, header) => {
        result[key(header)] = header;
        return result;
      }, {});
      const column = (field: string) => aliases[field].map((keyName) => headers[keyName]).find(Boolean);
      const missing = ['retailerId', 'name', 'priceAmount', 'currency', 'imageUrl'].filter(
        (field) => !column(field),
      );
      if (missing.length)
        throw new Error(
          `Missing required columns: ${missing.join(', ')}. Use headers SKU, Name, Price, Currency, and Image URL.`,
        );
      const parsed = values.map((row, index) => {
        const value = (field: string, fallback = '') => {
          const header = column(field);
          return header ? String(row[header] ?? '').trim() : fallback;
        };
        return {
          retailerId: value('retailerId'),
          name: value('name'),
          description: value('description'),
          category: value('category', 'Uncategorized'),
          currency: value('currency').toUpperCase(),
          priceAmount: value('priceAmount'),
          availability: value('availability', 'in stock').toLowerCase(),
          imageUrl: value('imageUrl'),
          productUrl: value('productUrl'),
          inventory: value('inventory'),
        };
      });
      const invalid = parsed.findIndex(
        (product) =>
          !product.retailerId ||
          !product.name ||
          !product.priceAmount ||
          !/^[A-Z]{3}$/.test(product.currency) ||
          !/^https:\/\//i.test(product.imageUrl),
      );
      if (invalid >= 0)
        throw new Error(
          `Row ${invalid + 2} needs SKU, name, price, 3-letter currency, and a public HTTPS image URL.`,
        );
      const duplicateSku = parsed.findIndex(
        (product, index) => parsed.findIndex((other) => other.retailerId === product.retailerId) !== index,
      );
      if (duplicateSku >= 0)
        throw new Error(`Duplicate SKU in row ${duplicateSku + 2}. Each file must contain unique SKUs.`);
      setImportRows(parsed);
      setImportFileName(file.name);
      setNotice(
        `Loaded ${parsed.length} products from ${file.name}. Review the required columns before sending to Meta.`,
      );
    } catch (readError) {
      setError(readError instanceof Error ? readError.message : 'Could not read this spreadsheet.');
    }
  }

  async function publishImport() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await postAction({ action: 'bulk_import', products: importRows });
      await refreshRows();
      const failures = (result.results ?? [])
        .filter((row) => row.error)
        .slice(0, 4)
        .map((row) => `row ${row.row}: ${row.error}`)
        .join(' · ');
      setNotice(
        `Meta import complete: ${result.imported ?? 0} saved, ${result.failed ?? 0} failed.${failures ? ` ${failures}` : ''}`,
      );
      if (!result.failed) {
        setImportRows([]);
        setImportFileName('');
        setImportOpen(false);
      }
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : 'Could not import products to Meta.');
    } finally {
      setBusy(false);
    }
  }

  async function deleteProduct(item: CatalogueItem) {
    if (
      !window.confirm(
        `Delete “${item.name}” from the Meta catalog? This also removes it from this workspace’s catalog view.`,
      )
    )
      return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await postAction({ action: 'delete_product', retailerId: item.retailer_id });
      await refreshRows();
      setNotice('Product deleted from Meta and Novera.');
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : 'Could not delete the Meta product.');
    } finally {
      setBusy(false);
    }
  }

  const filtered = rows.filter(
    (item) =>
      `${item.name} ${item.category} ${item.retailer_id}`.toLowerCase().includes(search.toLowerCase()) &&
      (availability === 'all' || item.availability === availability),
  );
  return (
    <div>
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center">
        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search products or SKU"
          className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
        />
        <select
          value={availability}
          onChange={(event) => setAvailability(event.target.value)}
          className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
        >
          <option value="all">All stock</option>
          {['in stock', 'out of stock', 'preorder', 'available for order', 'discontinued'].map((value) => (
            <option key={value}>{value}</option>
          ))}
        </select>
        {catalogId ? (
          <>
            <button
              disabled={busy}
              onClick={() => void syncFromMeta()}
              className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold disabled:opacity-50"
            >
              {busy ? 'Working…' : 'Sync from Meta'}
            </button>
            <button
              disabled={!canManage || busy}
              onClick={() => {
                setImportOpen((value) => !value);
                setError('');
              }}
              className="rounded-xl border border-indigo-200 px-4 py-2.5 text-sm font-semibold text-indigo-700 disabled:opacity-50"
            >
              Import spreadsheet
            </button>
            <button
              disabled={!canManage || busy}
              onClick={beginCreate}
              className="rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
            >
              Add product
            </button>
          </>
        ) : (
          <button
            disabled={!canManage || busy}
            onClick={() => void findCatalog()}
            className="rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
          >
            {busy ? 'Checking Meta…' : 'Find connected Meta catalog'}
          </button>
        )}
      </div>
      {importOpen && catalogId && (
        <Panel>
          <h3 className="font-semibold">Import products from Excel or CSV</h3>
          <p className="mt-1 text-sm text-slate-600">
            Choose an .xlsx, .xls, or .csv file. The first worksheet is read in your browser; only validated
            product rows are sent to Meta. Up to 100 products per import.
          </p>
          <label className="mt-3 block text-sm font-medium">
            Product spreadsheet
            <input
              type="file"
              accept=".xlsx,.xls,.csv,.tsv"
              disabled={busy}
              onChange={(event) => void readProductFile(event.target.files?.[0])}
              className="mt-2 block w-full text-sm"
            />
          </label>
          <p className="mt-2 text-xs text-slate-500">
            Required headers: SKU, Name, Price, Currency, Image URL. Optional: Description, Category/Product
            Type, Availability, Inventory/Quantity, Product URL. Image URLs must be publicly reachable HTTPS
            URLs.
          </p>
          {importFileName && (
            <p className="mt-3 text-sm font-medium">
              {importFileName} · {importRows.length} rows ready
            </p>
          )}
          {importRows.length > 0 && (
            <>
              <div className="mt-3 max-h-48 overflow-auto rounded-lg border border-slate-200">
                <table className="w-full min-w-[600px] text-left text-xs">
                  <thead className="sticky top-0 bg-slate-50">
                    <tr>
                      {['SKU', 'Name', 'Price', 'Currency', 'Availability'].map((header) => (
                        <th key={header} className="p-2">
                          {header}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {importRows.slice(0, 10).map((product, index) => (
                      <tr key={`${product.retailerId}-${index}`} className="border-t">
                        <td className="p-2">{product.retailerId}</td>
                        <td className="p-2">{product.name}</td>
                        <td className="p-2">{product.priceAmount}</td>
                        <td className="p-2">{product.currency}</td>
                        <td className="p-2">{product.availability}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-2 text-xs text-slate-500">
                Showing up to 10 rows. Matching SKUs update existing Meta items; new SKUs create items.
              </p>
              <button
                disabled={busy || !canManage}
                onClick={() => void publishImport()}
                className="mt-3 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
              >
                {busy ? 'Publishing products…' : `Publish ${importRows.length} products to Meta`}
              </button>
            </>
          )}
        </Panel>
      )}
      {catalogId && (
        <p
          role="status"
          className="mb-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900"
        >
          Meta confirmed Novera can access catalog <code>{catalogId}</code>. Sync imports Meta changes;
          product saves and deletes are sent to Meta first.
        </p>
      )}
      {!canManage && (
        <p className="mb-3 text-xs text-slate-500">
          Only a workspace owner or admin can sync or change Meta catalog products.
        </p>
      )}
      {error && (
        <p role="alert" className="mb-3 rounded-lg bg-rose-50 p-3 text-sm text-rose-800">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="mb-3 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">
          {notice}
        </p>
      )}
      {catalogChoices.length > 1 && (
        <Panel>
          <h3 className="font-semibold">Choose the catalog connected to this Messaging Account</h3>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <select
              value={selectedCatalog}
              onChange={(event) => setSelectedCatalog(event.target.value)}
              className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              {catalogChoices.map((catalog) => (
                <option key={catalog.id} value={catalog.id}>
                  {catalog.name} · {catalog.id}
                </option>
              ))}
            </select>
            <button
              disabled={busy || !selectedCatalog}
              onClick={() => void connectSelectedCatalog()}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
            >
              Connect catalog
            </button>
          </div>
        </Panel>
      )}
      {!catalogId && canManage && (
        <Panel>
          <h3 className="font-semibold">Connect by Catalog ID</h3>
          <p className="mt-2 text-sm text-slate-600">
            If Meta cannot list catalogs for this SMB account, paste the ID from Commerce Manager. Novera
            checks that the saved tenant token can access it before connecting.
          </p>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void connectManualCatalog();
            }}
            className="mt-3 flex flex-col gap-2 sm:flex-row"
          >
            <input
              required
              inputMode="numeric"
              pattern="[0-9]{5,30}"
              value={manualCatalogId}
              onChange={(event) => setManualCatalogId(event.target.value)}
              placeholder="Meta Catalog ID"
              aria-label="Meta Catalog ID"
              className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2.5 text-sm"
            />
            <button
              disabled={busy || !manualCatalogId.trim()}
              className="rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
            >
              {busy ? 'Verifying…' : 'Verify and connect'}
            </button>
          </form>
          <ol className="mt-4 list-decimal space-y-1 pl-5 text-xs text-slate-500">
            <li>
              Open{' '}
              <a
                href="https://business.facebook.com/commerce/"
                target="_blank"
                rel="noreferrer"
                className="font-semibold text-indigo-700 underline"
              >
                Meta Commerce Manager
              </a>{' '}
              and select the client’s business and catalog.
            </li>
            <li>
              Copy the numeric Catalog ID from the catalog’s details/settings or its Commerce Manager URL.
            </li>
            <li>
              Give the Meta system user access to that catalog and ensure the app/token has{' '}
              <code>catalog_management</code>.
            </li>
            <li>Enter the ID above, verify it, then sync the products.</li>
          </ol>
          <p className="mt-3 text-xs text-slate-500">
            Catalog access and WhatsApp product-message availability are separate. If you use product
            messages, also confirm the catalog is connected to the client’s WhatsApp number in Meta.
          </p>
        </Panel>
      )}
      {rows.length ? (
        filtered.length ? (
          <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {filtered.map((item) => (
              <article key={item.id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
                <span className="sr-only">Product</span>
                <div className="p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-semibold">{item.name}</h3>
                      <p className="text-xs text-slate-500">
                        SKU {item.retailer_id} · {item.category}
                      </p>
                    </div>
                    <span
                      className={`rounded-full px-2 py-1 text-[10px] capitalize ${item.last_sync_status === 'failed' ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-700'}`}
                    >
                      {item.last_sync_status}
                    </span>
                  </div>
                  <p className="mt-2 line-clamp-2 text-sm text-slate-500">{item.description}</p>
                  <div className="mt-3 flex items-center justify-between gap-2 text-sm">
                    <strong>
                      {item.currency} {Number(item.price_amount).toFixed(2)}
                    </strong>
                    <span className="capitalize">{item.availability.replaceAll('_', ' ')}</span>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    {item.inventory == null
                      ? 'Stock quantity not supplied by Meta'
                      : `Inventory: ${item.inventory}`}
                  </p>
                  {item.product_url && (
                    <a
                      href={item.product_url}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-2 block truncate text-xs text-indigo-700"
                    >
                      Open product page
                    </a>
                  )}
                  <p className="mt-2 text-[11px] text-slate-400">
                    Meta sync {new Date(item.meta_synced_at).toLocaleString()}
                    {item.additional_image_urls?.length
                      ? ` · ${item.additional_image_urls.length + 1} images`
                      : ''}
                  </p>
                  {item.last_sync_error && (
                    <p className="mt-2 text-xs text-rose-700">{item.last_sync_error}</p>
                  )}
                  <div className="mt-3 flex gap-2">
                    <button
                      disabled={!canManage || busy}
                      onClick={() => beginEdit(item)}
                      className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold disabled:opacity-50"
                    >
                      Edit / stock
                    </button>
                    <button
                      disabled={!canManage || busy}
                      onClick={() => void deleteProduct(item)}
                      className="rounded-lg border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700 disabled:opacity-50"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <Panel>No products match these filters.</Panel>
        )
      ) : (
        <Panel>
          {catalogId
            ? 'The connected Meta catalog is empty. Add your first product here or sync again after adding products in Commerce Manager.'
            : 'Connect a catalog already linked to this WhatsApp Messaging Account. Novera will use the tenant’s saved Meta token on the server; it is never sent to the browser.'}
        </Panel>
      )}
      {formOpen && (
        <div className="fixed inset-0 z-40 grid place-items-center overflow-y-auto bg-slate-950/40 p-4">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="catalogue-product-title"
            className="my-6 w-full max-w-xl rounded-2xl bg-white p-5 shadow-xl sm:p-6"
          >
            <div className="flex items-center justify-between gap-3">
              <h2 id="catalogue-product-title" className="text-lg font-bold">
                {editing ? 'Edit Meta product' : 'Add Meta product'}
              </h2>
              <button
                onClick={() => {
                  setFormOpen(false);
                  setEditing(null);
                }}
                className="text-sm text-slate-500"
              >
                Cancel
              </button>
            </div>
            <form onSubmit={saveProduct} className="mt-4 grid gap-3 sm:grid-cols-2">
              <label className="text-xs font-semibold">
                Product name
                <input
                  required
                  maxLength={200}
                  value={draft.name}
                  onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm font-normal"
                />
              </label>
              <label className="text-xs font-semibold">
                Retailer ID / SKU
                <input
                  required
                  maxLength={100}
                  disabled={Boolean(editing)}
                  value={draft.retailerId}
                  onChange={(event) =>
                    setDraft((current) => ({ ...current, retailerId: event.target.value }))
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm font-normal disabled:bg-slate-50"
                />
              </label>
              <label className="text-xs font-semibold">
                Price
                <input
                  required
                  min="0"
                  step="0.01"
                  type="number"
                  value={draft.priceAmount}
                  onChange={(event) =>
                    setDraft((current) => ({ ...current, priceAmount: event.target.value }))
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm font-normal"
                />
              </label>
              <label className="text-xs font-semibold">
                Currency (ISO 4217)
                <input
                  required
                  minLength={3}
                  maxLength={3}
                  value={draft.currency}
                  onChange={(event) =>
                    setDraft((current) => ({ ...current, currency: event.target.value.toUpperCase() }))
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm font-normal uppercase"
                />
              </label>
              <label className="text-xs font-semibold">
                Availability
                <select
                  value={draft.availability}
                  onChange={(event) =>
                    setDraft((current) => ({ ...current, availability: event.target.value }))
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm font-normal"
                >
                  {['in stock', 'out of stock', 'preorder', 'available for order', 'discontinued'].map(
                    (value) => (
                      <option key={value}>{value}</option>
                    ),
                  )}
                </select>
              </label>
              <label className="text-xs font-semibold">
                Inventory count
                <input
                  min="0"
                  step="1"
                  type="number"
                  value={draft.inventory}
                  onChange={(event) => setDraft((current) => ({ ...current, inventory: event.target.value }))}
                  placeholder="Optional"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm font-normal"
                />
              </label>
              <label className="text-xs font-semibold sm:col-span-2">
                Public HTTPS image URL
                <input
                  required
                  type="url"
                  value={draft.imageUrl}
                  onChange={(event) => setDraft((current) => ({ ...current, imageUrl: event.target.value }))}
                  placeholder="https://…"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm font-normal"
                />
              </label>
              <label className="text-xs font-semibold sm:col-span-2">
                Product page URL
                <input
                  type="url"
                  value={draft.productUrl}
                  onChange={(event) =>
                    setDraft((current) => ({ ...current, productUrl: event.target.value }))
                  }
                  placeholder="https://… (optional)"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm font-normal"
                />
              </label>
              <label className="text-xs font-semibold sm:col-span-2">
                Category
                <input
                  maxLength={750}
                  value={draft.category}
                  onChange={(event) => setDraft((current) => ({ ...current, category: event.target.value }))}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm font-normal"
                />
              </label>
              <label className="text-xs font-semibold sm:col-span-2">
                Description
                <textarea
                  maxLength={5000}
                  rows={4}
                  value={draft.description}
                  onChange={(event) =>
                    setDraft((current) => ({ ...current, description: event.target.value }))
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm font-normal"
                />
              </label>
              {error && (
                <p role="alert" className="sm:col-span-2 rounded-lg bg-rose-50 p-3 text-sm text-rose-800">
                  {error}
                </p>
              )}
              <button
                disabled={busy}
                className="sm:col-span-2 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white disabled:opacity-50"
              >
                {busy ? 'Saving to Meta…' : 'Save to Meta catalog'}
              </button>
            </form>
            <p className="mt-3 text-xs text-slate-500">
              Meta requires an image URL that is publicly reachable over HTTPS. Saving publishes the change to
              the connected Meta catalog.
            </p>
          </section>
        </div>
      )}
    </div>
  );
}
