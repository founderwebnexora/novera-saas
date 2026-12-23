import React, { useMemo, useState } from 'react';
import {
  Bot,
  CalendarClock,
  Check,
  Clock,
  Globe2,
  Lock,
  MessageSquarePlus,
  Paperclip,
  Search,
  Send,
  ShieldAlert,
  ShoppingBag,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  StickyNote,
  Tag,
  Unlock,
  UserCheck,
  X,
} from 'lucide-react';
import { useNovera } from '../../context/NoveraContext';
import type { Conversation, ConversationMode, SupportedLanguage } from '../../types/novera';
import { formatRelativeTime, formatTimeShort, getWindowRemaining, langLabel, formatCurrency } from '../../utils/format';
import { LangChip, ModePill, PriorityBadge, StageBadge } from '../ui/Badges';
import { MessageBubble } from './MessageBubble';
import { ProductPickerModal } from './ProductPickerModal';
import { LeadOverrideModal } from './LeadOverrideModal';

type ViewSort = 'priority' | 'recent' | 'general';
type FilterKey = 'all' | 'unread' | 'needs_response' | 'high_priority' | 'autopilot' | 'copilot' | 'human_assigned' | 'booked';

const PRIORITY_RANK = { urgent: 4, high: 3, medium: 2, low: 1 };

export const InboxView: React.FC = () => {
  const {
    activeTenant,
    tenantConversations,
    tenantBookings,
    staff,
    catalog,
    templates,
    selectedConversationId,
    setSelectedConversationId,
    setConversationMode,
    assignConversationStaff,
    sendMessage,
    sendInternalNote,
    sendProductRecommendation,
    approveCopilotDraft,
    rejectCopilotDraft,
    simulateMobileEcho,
    simulateIncomingCustomerMessage,
    toggleConversationLock,
    setCustomerLanguage,
    addTag,
    removeTag,
    overrideLead,
    setActiveTab,
  } = useNovera();

  const [search, setSearch] = useState('');
  const [sortView, setSortView] = useState<ViewSort>('priority');
  const [filter, setFilter] = useState<FilterKey>('all');
  const [composerMode, setComposerMode] = useState<'reply' | 'note'>('reply');
  const [draftInput, setDraftInput] = useState('');
  const [showTemplates, setShowTemplates] = useState(false);
  const [showProductPicker, setShowProductPicker] = useState(false);
  const [showOverrideModal, setShowOverrideModal] = useState(false);
  const [editingCopilot, setEditingCopilot] = useState<string | null>(null);
  const [newTag, setNewTag] = useState('');
  const [showSimulate, setShowSimulate] = useState(false);
  const [simText, setSimText] = useState('నమస్కారం, ₹4,000 లోపు మంచి గిఫ్ట్ సెట్ చూపించండి');
  const [simLang, setSimLang] = useState<SupportedLanguage>('te');

  const bookedConvIds = useMemo(
    () => new Set(tenantBookings.filter((b) => b.status !== 'cancelled').map((b) => b.conversationId).filter(Boolean)),
    [tenantBookings]
  );

  const filteredConversations = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = tenantConversations.filter((c) => {
      if (q && !`${c.customerName} ${c.phone} ${c.lastMessagePreview} ${c.tags.join(' ')}`.toLowerCase().includes(q)) {
        return false;
      }
      if (sortView === 'general' && !c.isGeneralEnquiry) return false;
      if (filter === 'unread' && c.unreadCount === 0) return false;
      if (filter === 'needs_response' && !c.needsResponse) return false;
      if (filter === 'high_priority' && !['urgent', 'high'].includes(c.leadPriority)) return false;
      if (filter === 'autopilot' && c.mode !== 'autopilot') return false;
      if (filter === 'copilot' && c.mode !== 'copilot') return false;
      if (filter === 'human_assigned' && !c.assignedStaffId) return false;
      if (filter === 'booked' && c.leadStage !== 'booked' && !bookedConvIds.has(c.id)) return false;
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortView === 'recent' || sortView === 'general') {
        const diff = new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime();
        return sortView === 'general' ? -diff : diff;
      }
      // Priority view: needs response, priority urgency, unread, lead score
      const score = (c: Conversation) =>
        (c.needsResponse ? 1000 : 0) +
        PRIORITY_RANK[c.leadPriority] * 200 +
        (c.unreadCount > 0 ? 150 : 0) +
        c.leadScore;
      return score(b) - score(a);
    });
  }, [tenantConversations, search, sortView, filter, bookedConvIds]);

  const activeConv =
    tenantConversations.find((c) => c.id === selectedConversationId) ?? filteredConversations[0] ?? null;

  const windowInfo = activeConv ? getWindowRemaining(activeConv.serviceWindowExpiresAt) : null;
  const activeBookings = activeConv ? tenantBookings.filter((b) => b.conversationId === activeConv.id) : [];

  const handleSend = () => {
    if (!activeConv || !draftInput.trim()) return;
    if (composerMode === 'note') {
      sendInternalNote(activeConv.id, draftInput);
    } else {
      sendMessage(activeConv.id, draftInput);
    }
    setDraftInput('');
  };

  return (
    <div className="flex h-full w-full overflow-hidden">
      {/* ================================================================= */}
      {/* PANEL 1 — LEFT CONVERSATION LIST                                  */}
      {/* ================================================================= */}
      <section className="w-[320px] xl:w-[340px] shrink-0 border-r border-novera-border bg-white flex flex-col">
        <div className="p-3 border-b border-novera-border space-y-2.5">
          <div className="flex items-center justify-between">
            <h1 className="text-sm font-bold text-slate-900">WhatsApp Inbox</h1>
            <span className="text-[11px] font-medium text-slate-500 tabular-nums">
              {filteredConversations.length} chats
            </span>
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, phone, message, tag..."
              className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-novera-surface border border-novera-border text-xs focus:border-novera-indigo focus:bg-white focus:outline-none"
            />
          </div>

          {/* Sort View Switcher */}
          <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-0.5 text-[11px] font-semibold">
            {(
              [
                ['priority', 'Priority'],
                ['recent', 'Recent'],
                ['general', 'General'],
              ] as [ViewSort, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setSortView(key)}
                className={`rounded-md py-1 transition-all ${
                  sortView === key ? 'bg-white text-novera-indigo shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Quick Filters */}
          <div className="flex gap-1.5 overflow-x-auto pb-0.5">
            {(
              [
                ['all', 'All'],
                ['unread', 'Unread'],
                ['needs_response', 'Needs Reply'],
                ['high_priority', 'High Priority'],
                ['autopilot', 'AI Active'],
                ['copilot', 'Copilot'],
                ['human_assigned', 'Assigned'],
                ['booked', 'Booked'],
              ] as [FilterKey, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setFilter(key)}
                className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-semibold border transition-colors ${
                  filter === key
                    ? 'bg-novera-indigo border-novera-indigo text-white'
                    : 'bg-white border-novera-border text-slate-600 hover:bg-slate-50'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
          {filteredConversations.map((conv) => {
            const isActive = activeConv?.id === conv.id;
            const assigned = staff.find((s) => s.id === conv.assignedStaffId);
            return (
              <button
                key={conv.id}
                onClick={() => setSelectedConversationId(conv.id)}
                className={`w-full text-left p-3 transition-colors flex gap-2.5 ${
                  isActive ? 'bg-novera-soft border-l-[3px] border-l-novera-indigo' : 'hover:bg-slate-50 border-l-[3px] border-l-transparent'
                }`}
              >
                <div className="relative shrink-0">
                  <div
                    className={`h-10 w-10 rounded-full ${conv.avatarColor} text-white text-xs font-bold flex items-center justify-center`}
                  >
                    {conv.initials}
                  </div>
                  {conv.unreadCount > 0 && (
                    <span className="absolute -top-0.5 -right-0.5 h-4 min-w-[16px] px-1 rounded-full bg-wa-teal text-white text-[9px] font-bold flex items-center justify-center ring-2 ring-white">
                      {conv.unreadCount}
                    </span>
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-xs font-bold text-slate-900 truncate">{conv.customerName}</span>
                      <LangChip lang={conv.detectedLanguage} codeSwitch={conv.codeSwitchingDetected} />
                    </div>
                    <span className="text-[10px] text-slate-400 tabular-nums shrink-0">
                      {formatRelativeTime(conv.lastMessageAt)}
                    </span>
                  </div>

                  <p className="text-[11px] text-slate-600 line-clamp-1 mt-0.5">{conv.lastMessagePreview}</p>

                  {/* Distinct Stage vs Priority + Mode + Assignee */}
                  <div className="mt-1.5 flex items-center gap-1 flex-wrap">
                    <PriorityBadge priority={conv.leadPriority} compact />
                    <StageBadge stage={conv.leadStage} compact />
                    <ModePill mode={conv.mode} compact />
                    {assigned ? (
                      <span className="ml-auto text-[10px] text-slate-500 font-medium truncate max-w-[70px]">
                        {assigned.name.split(' ')[0]}
                      </span>
                    ) : (
                      <span className="ml-auto text-[10px] text-slate-400 italic">Unassigned</span>
                    )}
                  </div>
                </div>
              </button>
            );
          })}

          {filteredConversations.length === 0 && (
            <div className="p-8 text-center text-xs text-slate-400">
              No conversations match this filter inside {activeTenant.name}.
            </div>
          )}
        </div>
      </section>

      {/* ================================================================= */}
      {/* PANEL 2 — CENTER CHAT WORKSPACE                                   */}
      {/* ================================================================= */}
      {activeConv ? (
        <section className="flex-1 min-w-0 flex flex-col bg-wa-canvas">
          {/* Chat Header */}
          <header className="px-4 py-2.5 bg-white border-b border-novera-border flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className={`h-9 w-9 rounded-full ${activeConv.avatarColor} text-white text-xs font-bold flex items-center justify-center shrink-0`}>
                {activeConv.initials}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-slate-900 truncate">{activeConv.customerName}</span>
                  <span className="text-[11px] text-slate-500 hidden sm:inline tabular-nums">{activeConv.phone}</span>
                  {windowInfo && (
                    <span
                      title="Note: An open 24-hour customer service window does NOT make all WhatsApp messages free. Free service quota and template categories still apply."
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        windowInfo.open
                          ? windowInfo.urgent
                            ? 'bg-amber-50 text-amber-700'
                            : 'bg-emerald-50 text-emerald-700'
                          : 'bg-rose-50 text-rose-700'
                      }`}
                    >
                      <Clock className="w-3 h-3" />
                      {windowInfo.label}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2 text-[10px] text-slate-500 mt-0.5">
                  <span>{activeConv.codeSwitchingDetected ? 'Code-switching active' : `Language: ${langLabel(activeConv.preferredLanguage)}`}</span>
                  <button
                    onClick={() => toggleConversationLock(activeConv.id)}
                    className={`inline-flex items-center gap-1 px-1.5 py-0.2 rounded font-medium ${
                      activeConv.lock ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                    }`}
                    title="Concurrency lock prevents AI & human response race conditions"
                  >
                    {activeConv.lock ? <Lock className="w-2.5 h-2.5" /> : <Unlock className="w-2.5 h-2.5" />}
                    {activeConv.lock ? `Locked: ${activeConv.lock.lockedBy}` : 'No Lock'}
                  </button>
                </div>
              </div>
            </div>

            {/* Collaboration Mode Control + Mobile Echo Simulator */}
            <div className="flex items-center gap-2">
              <div className="inline-flex rounded-lg bg-slate-100 p-0.5 border border-novera-border">
                {(
                  [
                    ['autopilot', 'Autopilot', Bot],
                    ['copilot', 'Copilot', Sparkles],
                    ['human_only', 'Human', UserCheck],
                  ] as [ConversationMode, string, React.FC<{ className?: string }>][]
                ).map(([m, label, Icon]) => {
                  const active = activeConv.mode === m;
                  return (
                    <button
                      key={m}
                      onClick={() => setConversationMode(activeConv.id, m, m === 'human_only' ? 'Staff takeover' : undefined)}
                      className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition-all ${
                        active
                          ? m === 'autopilot'
                            ? 'bg-emerald-600 text-white shadow-sm'
                            : m === 'copilot'
                            ? 'bg-novera-indigo text-white shadow-sm'
                            : 'bg-slate-800 text-white shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <Icon className="w-3 h-3" />
                      {label}
                    </button>
                  );
                })}
              </div>

              <button
                onClick={() => simulateMobileEcho(activeConv.id)}
                title="Simulate WhatsApp Business mobile app echo (smb_message_echoes) — auto-switches to Human Only"
                className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-800 hover:bg-amber-100 transition-colors"
              >
                <Smartphone className="w-3.5 h-3.5" />
                <span className="hidden lg:inline">Sim Echo</span>
              </button>

              <button
                onClick={() => setShowSimulate((v) => !v)}
                title="Simulate incoming multilingual message"
                className="inline-flex items-center gap-1 rounded-lg border border-novera-border bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
              >
                <MessageSquarePlus className="w-3.5 h-3.5" />
              </button>
            </div>
          </header>

          {/* Optional Incoming Message Simulator Bar */}
          {showSimulate && (
            <div className="px-4 py-2 bg-indigo-50 border-b border-indigo-200 flex items-center gap-2 flex-wrap">
              <span className="text-[11px] font-semibold text-indigo-800">Test Inbound:</span>
              <select
                value={simLang}
                onChange={(e) => setSimLang(e.target.value as SupportedLanguage)}
                className="rounded border border-indigo-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700"
              >
                <option value="en">EN</option>
                <option value="hi">HI</option>
                <option value="te">TE</option>
              </select>
              <input
                value={simText}
                onChange={(e) => setSimText(e.target.value)}
                className="flex-1 min-w-[180px] rounded border border-indigo-200 bg-white px-2.5 py-1 text-xs"
              />
              <button
                onClick={() => {
                  simulateIncomingCustomerMessage(activeConv.id, simText, simLang);
                  setShowSimulate(false);
                }}
                className="rounded bg-novera-indigo px-3 py-1 text-[11px] font-semibold text-white"
              >
                Receive Message
              </button>
            </div>
          )}

          {/* Message Timeline */}
          <div className="flex-1 overflow-y-auto wa-wallpaper px-4 py-4 space-y-3">
            {activeConv.messages.map((msg) => (
              <MessageBubble key={msg.id} message={msg} catalog={catalog} />
            ))}

            {/* Inline Internal Notes */}
            {activeConv.internalNotes.map((note) => (
              <div key={note.id} className="flex justify-center">
                <div className="max-w-[82%] rounded-xl border border-dashed border-wa-noteBorder bg-wa-note px-3.5 py-2 text-xs text-amber-950 shadow-sm">
                  <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-amber-800 mb-0.5">
                    <StickyNote className="w-3 h-3" />
                    Internal Note · {note.authorName} · {formatTimeShort(note.timestamp)}
                  </div>
                  {note.content}
                </div>
              </div>
            ))}
          </div>

          {/* Copilot / Human-Only Suggested Draft Panel */}
          {activeConv.copilotDraft && (
            <div className="mx-3 mt-2 rounded-xl border border-violet-200 bg-gradient-to-r from-violet-50 to-indigo-50 p-3 shadow-sm">
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-novera-violet">
                  <Sparkles className="w-3.5 h-3.5" />
                  {activeConv.mode === 'human_only'
                    ? 'AI Internal Suggestion (Auto-send blocked in Human Only)'
                    : 'Copilot Draft Ready for Review'}
                  <LangChip lang={activeConv.copilotDraft.language} />
                  <span className="font-mono text-[10px] text-slate-500 font-normal">
                    {Math.round(activeConv.copilotDraft.confidence * 100)}% conf · {activeConv.copilotDraft.model}
                  </span>
                </div>
                <button onClick={() => rejectCopilotDraft(activeConv.id)} className="text-[11px] text-slate-500 hover:text-rose-600 font-medium">
                  Reject
                </button>
              </div>
              {editingCopilot !== null ? (
                <textarea
                  rows={3}
                  value={editingCopilot}
                  onChange={(e) => setEditingCopilot(e.target.value)}
                  className="w-full rounded-lg border border-violet-200 bg-white p-2 text-xs text-slate-800 focus:border-novera-indigo focus:outline-none"
                />
              ) : (
                <p className="text-xs text-slate-800 leading-relaxed">{activeConv.copilotDraft.text}</p>
              )}
              <div className="mt-2 flex items-center justify-between gap-2 flex-wrap">
                <span className="text-[10px] text-slate-500 italic">{activeConv.copilotDraft.reasoning}</span>
                <div className="flex items-center gap-1.5">
                  {editingCopilot !== null ? (
                    <button
                      onClick={() => {
                        approveCopilotDraft(activeConv.id, editingCopilot);
                        setEditingCopilot(null);
                      }}
                      className="rounded-lg novera-gradient px-3 py-1 text-[11px] font-semibold text-white"
                    >
                      Send Edited
                    </button>
                  ) : (
                    <>
                      <button
                        onClick={() => setEditingCopilot(activeConv.copilotDraft?.text ?? '')}
                        className="rounded-lg border border-violet-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-violet-700 hover:bg-violet-50"
                      >
                        Modify
                      </button>
                      <button
                        onClick={() => approveCopilotDraft(activeConv.id)}
                        className="inline-flex items-center gap-1 rounded-lg novera-gradient px-3 py-1 text-[11px] font-semibold text-white shadow-sm"
                      >
                        <Check className="w-3 h-3" />
                        Approve & Send
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Template Selector Popover */}
          {showTemplates && (
            <div className="mx-3 mt-2 rounded-xl border border-novera-border bg-white shadow-elevated p-3 space-y-2 max-h-56 overflow-y-auto">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-900">
                  Approved Meta Templates ({langLabel(activeConv.preferredLanguage)})
                </span>
                <button onClick={() => setShowTemplates(false)} className="text-slate-400 hover:text-slate-600">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              {templates.map((tpl) => {
                const text = tpl.translations[activeConv.preferredLanguage] ?? tpl.translations.en;
                return (
                  <div key={tpl.id} className="rounded-lg border border-novera-border p-2.5 hover:bg-slate-50 flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[11px] font-mono font-semibold text-slate-800">{tpl.name}</span>
                        <span className="text-[9px] uppercase font-bold px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700">
                          {tpl.category}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-600 mt-1">{text}</p>
                    </div>
                    <button
                      onClick={() => {
                        const rendered = text
                          .replace('{{1}}', activeConv.customerName.split(' ')[0])
                          .replace('{{2}}', 'fragrance');
                        sendMessage(activeConv.id, rendered, {
                          templateName: tpl.name,
                          pricingCategory: tpl.category,
                        });
                        setShowTemplates(false);
                      }}
                      className="shrink-0 rounded-lg bg-novera-indigo px-2.5 py-1 text-[11px] font-semibold text-white"
                    >
                      Send
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {/* Composer */}
          <div className="p-3 bg-white border-t border-novera-border">
            {windowInfo && !windowInfo.open && composerMode === 'reply' && (
              <div className="mb-2 flex items-center justify-between gap-2 rounded-lg bg-rose-50 border border-rose-200 px-3 py-1.5 text-[11px] text-rose-800">
                <span className="flex items-center gap-1.5 font-medium">
                  <ShieldAlert className="w-3.5 h-3.5" />
                  24h service window closed — use an approved Meta template translation to reach this customer.
                </span>
                <button
                  onClick={() => setShowTemplates(true)}
                  className="font-bold underline shrink-0"
                >
                  Select Template
                </button>
              </div>
            )}

            <div className="flex items-center justify-between mb-2">
              <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-[11px] font-semibold">
                <button
                  onClick={() => setComposerMode('reply')}
                  className={`rounded-md px-2.5 py-1 ${composerMode === 'reply' ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-600'}`}
                >
                  WhatsApp Reply
                </button>
                <button
                  onClick={() => setComposerMode('note')}
                  className={`rounded-md px-2.5 py-1 ${composerMode === 'note' ? 'bg-amber-100 text-amber-900 shadow-sm' : 'text-slate-600'}`}
                >
                  Internal Note
                </button>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => setShowProductPicker(true)}
                  className="inline-flex items-center gap-1 rounded-lg border border-novera-border bg-novera-soft px-2.5 py-1 text-[11px] font-semibold text-novera-indigo hover:bg-novera-tint"
                >
                  <ShoppingBag className="w-3.5 h-3.5" />
                  Catalog Product
                </button>
                <button
                  onClick={() => setShowTemplates((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-lg border border-novera-border bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Paperclip className="w-3.5 h-3.5" />
                  Templates
                </button>
              </div>
            </div>

            <div className="flex gap-2 items-end">
              <textarea
                rows={2}
                value={draftInput}
                onChange={(e) => setDraftInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSend();
                  }
                }}
                placeholder={
                  composerMode === 'note'
                    ? 'Write a private team note (never visible to customer)...'
                    : `Reply to ${activeConv.customerName} in ${langLabel(activeConv.preferredLanguage)}...`
                }
                className={`flex-1 rounded-xl border p-2.5 text-xs resize-none focus:outline-none focus:ring-2 ${
                  composerMode === 'note'
                    ? 'bg-wa-note border-wa-noteBorder focus:ring-amber-200'
                    : 'bg-novera-surface border-novera-border focus:bg-white focus:border-novera-indigo focus:ring-novera-tint'
                }`}
              />
              <button
                onClick={handleSend}
                className={`h-10 px-4 rounded-xl text-xs font-semibold text-white inline-flex items-center gap-1.5 shadow-sm shrink-0 ${
                  composerMode === 'note' ? 'bg-amber-600 hover:bg-amber-700' : 'novera-gradient hover:opacity-95'
                }`}
              >
                <Send className="w-3.5 h-3.5" />
                {composerMode === 'note' ? 'Save Note' : 'Send'}
              </button>
            </div>
          </div>
        </section>
      ) : (
        <section className="flex-1 flex items-center justify-center bg-wa-canvas text-sm text-slate-500">
          Select a conversation to view history and CRM intelligence.
        </section>
      )}

      {/* ================================================================= */}
      {/* PANEL 3 — RIGHT CRM & AI INTELLIGENCE PANEL                       */}
      {/* ================================================================= */}
      {activeConv && (
        <aside className="w-[300px] xl:w-[320px] shrink-0 border-l border-novera-border bg-white overflow-y-auto p-4 space-y-4">
          {/* Customer Profile */}
          <div className="flex items-start gap-3">
            <div className={`h-11 w-11 rounded-full ${activeConv.avatarColor} text-white text-sm font-bold flex items-center justify-center shrink-0`}>
              {activeConv.initials}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-bold text-slate-900 truncate">{activeConv.customerName}</div>
              <div className="text-[11px] text-slate-500 tabular-nums">{activeConv.phone}</div>
              <div className="text-[11px] text-slate-400 truncate">{activeConv.email}</div>
            </div>
          </div>

          {/* Assigned Staff & Language Preference */}
          <div className="grid grid-cols-1 gap-2.5 pt-2 border-t border-slate-100">
            <div>
              <label className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Assigned Staff</label>
              <select
                value={activeConv.assignedStaffId ?? ''}
                onChange={(e) => assignConversationStaff(activeConv.id, e.target.value || null)}
                className="mt-1 w-full rounded-lg border border-novera-border bg-novera-surface px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-novera-indigo focus:outline-none"
              >
                <option value="">Unassigned</option>
                {staff.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.role})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <div className="flex items-center justify-between">
                <label className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                  <Globe2 className="w-3 h-3" />
                  Customer Language
                </label>
                <label className="text-[10px] text-slate-500 flex items-center gap-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={activeConv.languageAutoDetect}
                    onChange={(e) => setCustomerLanguage(activeConv.id, activeConv.preferredLanguage, e.target.checked)}
                    className="rounded border-slate-300 text-novera-indigo"
                  />
                  Auto
                </label>
              </div>
              <div className="mt-1 grid grid-cols-3 gap-1">
                {(['en', 'hi', 'te'] as SupportedLanguage[]).map((lang) => (
                  <button
                    key={lang}
                    onClick={() => setCustomerLanguage(activeConv.id, lang, activeConv.languageAutoDetect)}
                    className={`rounded-lg py-1 text-[11px] font-semibold border transition-all ${
                      activeConv.preferredLanguage === lang
                        ? 'bg-novera-soft border-novera-indigo text-novera-indigo'
                        : 'bg-white border-novera-border text-slate-600'
                    }`}
                  >
                    {langLabel(lang)}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Lead Score & Qualification */}
          <div className="rounded-xl border border-novera-border bg-novera-surface p-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Lead Score</div>
                <div className="text-2xl font-extrabold text-slate-900 tabular-nums leading-tight">
                  {activeConv.leadScore}
                  <span className="text-xs font-medium text-slate-400"> / 100</span>
                </div>
              </div>
              <button
                onClick={() => setShowOverrideModal(true)}
                className="inline-flex items-center gap-1 rounded-lg border border-novera-border bg-white px-2 py-1 text-[11px] font-semibold text-novera-indigo hover:bg-novera-soft"
              >
                <SlidersHorizontal className="w-3 h-3" />
                Override
              </button>
            </div>
            <div className="h-2 w-full rounded-full bg-slate-200 overflow-hidden">
              <div className="h-full novera-gradient rounded-full transition-all" style={{ width: `${activeConv.leadScore}%` }} />
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              <PriorityBadge priority={activeConv.leadPriority} />
              <StageBadge stage={activeConv.leadStage} />
            </div>
            <p className="text-[11px] text-slate-600 leading-snug">{activeConv.qualificationReason}</p>
            <div className="space-y-1.5 pt-1 border-t border-slate-200/70">
              {activeConv.qualificationFacts.map((fact) => (
                <div key={fact.key} className="flex items-start justify-between gap-2 text-[11px]">
                  <span className="text-slate-500">{fact.label}</span>
                  <span
                    className={`font-medium text-right ${
                      fact.value === 'Not provided' || fact.value === null ? 'text-slate-400 italic' : 'text-slate-800'
                    }`}
                  >
                    {fact.value ?? 'Not provided'}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* AI Customer Summary */}
          <div className="rounded-xl border border-violet-100 bg-violet-50/50 p-3">
            <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-novera-violet mb-1">
              <Sparkles className="w-3 h-3" />
              AI Customer Summary
            </div>
            <p className="text-[11px] leading-relaxed text-slate-700">{activeConv.aiSummary}</p>
          </div>

          {/* Customer Tags */}
          <div>
            <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
              <Tag className="w-3 h-3" />
              Tags
            </div>
            <div className="flex flex-wrap gap-1.5 mb-2">
              {activeConv.tags.map((tag) => (
                <span key={tag} className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-700">
                  {tag}
                  <button onClick={() => removeTag(activeConv.id, tag)} className="hover:text-rose-600">
                    <X className="w-2.5 h-2.5" />
                  </button>
                </span>
              ))}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                addTag(activeConv.id, newTag);
                setNewTag('');
              }}
              className="flex gap-1"
            >
              <input
                value={newTag}
                onChange={(e) => setNewTag(e.target.value)}
                placeholder="Add tag..."
                className="flex-1 rounded-lg border border-novera-border px-2 py-1 text-[11px] focus:border-novera-indigo focus:outline-none"
              />
              <button type="submit" className="rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-200">
                Add
              </button>
            </form>
          </div>

          {/* Interested Products (Meta Catalog) */}
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
              Interested Products (Meta Catalog)
            </div>
            {activeConv.interestedProductIds.length === 0 ? (
              <p className="text-[11px] text-slate-400 italic">No catalog products linked yet.</p>
            ) : (
              <div className="space-y-1.5">
                {activeConv.interestedProductIds.map((pid) => {
                  const p = catalog.find((c) => c.retailerId === pid);
                  if (!p) return null;
                  return (
                    <div key={pid} className="flex items-center gap-2 rounded-lg border border-novera-border p-1.5">
                      <img src={p.imageUrl} alt={p.name} className="w-9 h-9 rounded object-cover shrink-0" />
                      <div className="min-w-0 flex-1">
                        <div className="text-[11px] font-semibold text-slate-800 truncate">{p.name}</div>
                        <div className="text-[10px] text-slate-500 tabular-nums">
                          {formatCurrency(p.priceAmount, p.currency)} · <span className="capitalize">{p.availability}</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Previous Bookings */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                <CalendarClock className="w-3 h-3" />
                Bookings
              </span>
              <button onClick={() => setActiveTab('bookings')} className="text-[10px] font-semibold text-novera-indigo hover:underline">
                Manage
              </button>
            </div>
            {activeBookings.length === 0 ? (
              <p className="text-[11px] text-slate-400 italic">No bookings for this customer.</p>
            ) : (
              <div className="space-y-1.5">
                {activeBookings.map((b) => (
                  <div key={b.id} className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-2">
                    <div className="flex items-center justify-between text-[11px] font-semibold text-emerald-900">
                      <span className="capitalize">{b.status}</span>
                      <span className="font-mono text-[9px] text-emerald-700">{b.syncState}</span>
                    </div>
                    <div className="text-[10px] text-slate-600 mt-0.5">
                      {new Date(b.startsAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Score Override History */}
          {activeConv.scoreHistory.length > 0 && (
            <div className="pt-2 border-t border-slate-100">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                Score History
              </div>
              <div className="space-y-2">
                {activeConv.scoreHistory.slice(0, 3).map((h) => (
                  <div key={h.id} className="text-[10px] text-slate-600 border-l-2 border-novera-indigo pl-2">
                    <div className="font-semibold text-slate-800">
                      {h.previousScore} → {h.newScore} ({h.newStage} · {h.newPriority})
                      {h.isManualOverride ? <span className="ml-1 text-novera-violet">manual</span> : null}
                    </div>
                    <div className="text-slate-500">{h.changedBy} · {formatRelativeTime(h.timestamp)}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </aside>
      )}

      {/* Modals */}
      {activeConv && (
        <>
          <ProductPickerModal
            open={showProductPicker}
            products={catalog}
            catalogId={activeTenant.integration.metaCatalogId}
            customerName={activeConv.customerName}
            onClose={() => setShowProductPicker(false)}
            onSend={(payload) =>
              sendProductRecommendation({
                conversationId: activeConv.id,
                ...payload,
              })
            }
          />
          <LeadOverrideModal
            open={showOverrideModal}
            conversation={activeConv}
            onClose={() => setShowOverrideModal(false)}
            onSave={(score, stage, priority, reason) =>
              overrideLead(activeConv.id, score, stage, priority, reason)
            }
          />
        </>
      )}
    </div>
  );
};
