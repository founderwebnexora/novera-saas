import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  SEED_AI_USAGE_ROWS,
  SEED_AUDIT_LOGS,
  SEED_BOOKINGS,
  SEED_CALENDARS,
  SEED_CATALOG,
  SEED_CONVERSATIONS,
  SEED_JOBS,
  SEED_RETENTION_REQUESTS,
  SEED_SERVICES,
  SEED_STAFF,
  SEED_TEMPLATES,
  SEED_TENANTS,
  SEED_USAGE_DAYS,
} from '../data/seedData';
import type {
  AiUsageRow,
  AuditLogEntry,
  BackgroundJob,
  BookingCalendar,
  BookingMode,
  BookingRecord,
  BookingService,
  CatalogProduct,
  ChatMessage,
  Conversation,
  ConversationMode,
  DataRetentionRequest,
  LeadPriority,
  LeadStage,
  MetaTemplate,
  NavTab,
  StaffMember,
  SupportedLanguage,
  TenantIntegration,
  TenantRecord,
  UsageDayPoint,
  UserRole,
} from '../types/novera';

interface NoveraState {
  tenants: TenantRecord[];
  activeTenantId: string;
  activeRole: UserRole;
  activeTab: NavTab;
  staff: StaffMember[];
  catalog: CatalogProduct[];
  templates: MetaTemplate[];
  services: BookingService[];
  calendars: BookingCalendar[];
  bookings: BookingRecord[];
  conversations: Conversation[];
  selectedConversationId: string | null;
  usageDays: UsageDayPoint[];
  aiUsageRows: AiUsageRow[];
  auditLogs: AuditLogEntry[];
  jobs: BackgroundJob[];
  retentionRequests: DataRetentionRequest[];
}

interface ToastMessage {
  id: string;
  text: string;
  tone: 'success' | 'info' | 'warning' | 'error';
}

interface SendProductPayload {
  conversationId: string;
  productIds: string[];
  bodyExplanation: string;
  followUpQuestion: string;
  deliveryMode: 'single_interactive' | 'two_message_detailed';
}

interface CreateBookingPayload {
  customerName: string;
  phone: string;
  conversationId?: string;
  serviceId: string;
  calendarId: string;
  startsAt: string;
  notes: string;
}

interface NoveraContextValue extends NoveraState {
  activeTenant: TenantRecord;
  tenantConversations: Conversation[];
  tenantBookings: BookingRecord[];
  tenantAuditLogs: AuditLogEntry[];
  tenantJobs: BackgroundJob[];
  tenantRetention: DataRetentionRequest[];
  toasts: ToastMessage[];
  dismissToast: (id: string) => void;
  pushToast: (text: string, tone?: ToastMessage['tone']) => void;
  setActiveTab: (tab: NavTab) => void;
  setActiveTenantId: (tenantId: string) => void;
  setActiveRole: (role: UserRole) => void;
  setSelectedConversationId: (id: string | null) => void;
  setConversationMode: (id: string, mode: ConversationMode, reason?: string) => void;
  assignConversationStaff: (id: string, staffId: string | null) => void;
  sendMessage: (id: string, body: string, opts?: { templateName?: string; pricingCategory?: ChatMessage['pricingCategory'] }) => void;
  sendInternalNote: (id: string, content: string) => void;
  sendProductRecommendation: (payload: SendProductPayload) => void;
  approveCopilotDraft: (id: string, editedText?: string) => void;
  rejectCopilotDraft: (id: string) => void;
  simulateMobileEcho: (id: string) => void;
  simulateIncomingCustomerMessage: (id: string, text: string, lang: SupportedLanguage) => void;
  toggleConversationLock: (id: string) => void;
  setCustomerLanguage: (id: string, lang: SupportedLanguage, autoDetect: boolean) => void;
  addTag: (id: string, tag: string) => void;
  removeTag: (id: string, tag: string) => void;
  overrideLead: (id: string, score: number, stage: LeadStage, priority: LeadPriority, reason: string) => void;
  createBooking: (payload: CreateBookingPayload) => { ok: boolean; error?: string };
  updateBookingStatus: (id: string, status: BookingRecord['status']) => void;
  rescheduleBooking: (id: string, newStartsAt: string) => { ok: boolean; error?: string };
  setTenantBookingMode: (mode: BookingMode) => void;
  updateTenantIntegration: (patch: Partial<TenantIntegration>) => void;
  updateTenantSettings: (patch: Partial<TenantRecord>) => void;
  retryBackgroundJob: (jobId: string) => void;
  createRetentionRequest: (type: DataRetentionRequest['requestType']) => void;
  addStaffMember: (member: Omit<StaffMember, 'id'>) => void;
  updateStaffRole: (staffId: string, role: UserRole) => void;
  resetDemoState: () => void;
}

const STORAGE_KEY = 'novera_suite_state_v2';

const defaultState = (): NoveraState => ({
  tenants: SEED_TENANTS,
  activeTenantId: SEED_TENANTS[0].id,
  activeRole: 'superadmin',
  activeTab: 'inbox',
  staff: SEED_STAFF,
  catalog: SEED_CATALOG,
  templates: SEED_TEMPLATES,
  services: SEED_SERVICES,
  calendars: SEED_CALENDARS,
  bookings: SEED_BOOKINGS,
  conversations: SEED_CONVERSATIONS,
  selectedConversationId: SEED_CONVERSATIONS[0].id,
  usageDays: SEED_USAGE_DAYS,
  aiUsageRows: SEED_AI_USAGE_ROWS,
  auditLogs: SEED_AUDIT_LOGS,
  jobs: SEED_JOBS,
  retentionRequests: SEED_RETENTION_REQUESTS,
});

function loadState(): NoveraState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultState();
    const parsed = JSON.parse(raw) as NoveraState;
    if (!parsed.tenants?.length || !parsed.conversations?.length) return defaultState();
    return parsed;
  } catch {
    return defaultState();
  }
}

const NoveraContext = createContext<NoveraContextValue | null>(null);

export const NoveraProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<NoveraState>(loadState);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore storage quota errors
    }
  }, [state]);

  const pushToast = (text: string, tone: ToastMessage['tone'] = 'info') => {
    const id = `t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, text, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 4200);
  };

  const dismissToast = (id: string) => setToasts((prev) => prev.filter((t) => t.id !== id));

  const appendAudit = (
    prev: NoveraState,
    entry: Omit<AuditLogEntry, 'id' | 'timestamp' | 'tenantId'> & { tenantId?: string }
  ): AuditLogEntry[] => [
    {
      id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      tenantId: entry.tenantId ?? prev.activeTenantId,
      timestamp: new Date().toISOString(),
      actor: entry.actor,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId,
      summary: entry.summary,
      severity: entry.severity,
    },
    ...prev.auditLogs,
  ];

  const activeTenant = useMemo(
    () => state.tenants.find((t) => t.id === state.activeTenantId) ?? state.tenants[0],
    [state.tenants, state.activeTenantId]
  );

  const tenantConversations = useMemo(
    () => state.conversations.filter((c) => c.tenantId === state.activeTenantId),
    [state.conversations, state.activeTenantId]
  );

  const tenantBookings = useMemo(
    () => state.bookings.filter((b) => b.tenantId === state.activeTenantId),
    [state.bookings, state.activeTenantId]
  );

  const tenantAuditLogs = useMemo(
    () => state.auditLogs.filter((a) => a.tenantId === state.activeTenantId || state.activeRole === 'superadmin'),
    [state.auditLogs, state.activeTenantId, state.activeRole]
  );

  const tenantJobs = useMemo(
    () => state.jobs.filter((j) => j.tenantId === state.activeTenantId || state.activeRole === 'superadmin'),
    [state.jobs, state.activeTenantId, state.activeRole]
  );

  const tenantRetention = useMemo(
    () => state.retentionRequests.filter((r) => r.tenantId === state.activeTenantId || state.activeRole === 'superadmin'),
    [state.retentionRequests, state.activeTenantId, state.activeRole]
  );

  const setActiveTab = (activeTab: NavTab) => setState((prev) => ({ ...prev, activeTab }));

  const setActiveTenantId = (tenantId: string) => {
    setState((prev) => {
      const firstConv = prev.conversations.find((c) => c.tenantId === tenantId);
      return {
        ...prev,
        activeTenantId: tenantId,
        selectedConversationId: firstConv?.id ?? null,
      };
    });
    const target = state.tenants.find((t) => t.id === tenantId);
    if (target) pushToast(`Switched isolated workspace to ${target.name}`, 'info');
  };

  const setActiveRole = (activeRole: UserRole) => {
    setState((prev) => ({ ...prev, activeRole }));
    pushToast(`Viewing workspace as ${activeRole.toUpperCase()}`, 'info');
  };

  const setSelectedConversationId = (id: string | null) => {
    setState((prev) => ({
      ...prev,
      selectedConversationId: id,
      conversations: prev.conversations.map((c) => (c.id === id ? { ...c, unreadCount: 0 } : c)),
    }));
  };

  const setConversationMode = (id: string, mode: ConversationMode, reason?: string) => {
    setState((prev) => {
      const target = prev.conversations.find((c) => c.id === id);
      if (!target || target.mode === mode) return prev;
      return {
        ...prev,
        conversations: prev.conversations.map((c) =>
          c.id === id
            ? {
                ...c,
                mode,
                lock:
                  mode === 'human_only'
                    ? {
                        lockedBy: 'Ananya Rao',
                        reason: reason ?? 'Manual human takeover',
                        expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
                      }
                    : null,
              }
            : c
        ),
        auditLogs: appendAudit(prev, {
          actor: 'Ananya Rao',
          action: 'conversation.mode_switched',
          entityType: 'conversation',
          entityId: id,
          summary: `${target.customerName}: ${target.mode} → ${mode}${reason ? ` (${reason})` : ''}`,
          severity: mode === 'human_only' ? 'warning' : 'info',
        }),
      };
    });
    pushToast(`Conversation switched to ${mode.replace('_', ' ').toUpperCase()}`, mode === 'autopilot' ? 'success' : 'info');
  };

  const assignConversationStaff = (id: string, staffId: string | null) => {
    setState((prev) => {
      const member = prev.staff.find((s) => s.id === staffId);
      const target = prev.conversations.find((c) => c.id === id);
      return {
        ...prev,
        conversations: prev.conversations.map((c) => (c.id === id ? { ...c, assignedStaffId: staffId } : c)),
        auditLogs: appendAudit(prev, {
          actor: 'Ananya Rao',
          action: 'conversation.reassigned',
          entityType: 'conversation',
          entityId: id,
          summary: `Assigned ${target?.customerName ?? id} to ${member?.name ?? 'Unassigned'}.`,
          severity: 'info',
        }),
      };
    });
    pushToast('Staff assignment updated', 'success');
  };

  const sendMessage = (
    id: string,
    body: string,
    opts?: { templateName?: string; pricingCategory?: ChatMessage['pricingCategory'] }
  ) => {
    const trimmed = body.trim();
    if (!trimmed) return;
    setState((prev) => {
      const isTemplate = Boolean(opts?.templateName);
      const category = opts?.pricingCategory ?? (isTemplate ? 'utility' : 'service');
      const tenant = prev.tenants.find((t) => t.id === prev.activeTenantId);
      const overQuota = tenant ? tenant.freeServiceQuotaUsed >= tenant.freeServiceQuotaLimit : false;
      const isBillable = isTemplate || (category === 'service' && overQuota);

      const newMsg: ChatMessage = {
        id: `m-${Date.now()}`,
        wamid: `wamid.OUT_${Date.now()}`,
        senderType: 'human',
        senderName: 'Ananya Rao',
        source: 'web_dashboard',
        type: isTemplate ? 'template' : 'text',
        templateName: opts?.templateName,
        body: trimmed,
        timestamp: new Date().toISOString(),
        deliveryStatus: 'delivered',
        pricingCategory: category,
        isBillable,
      };

      const updatedDays = prev.usageDays.map((d, i) =>
        i === prev.usageDays.length - 1
          ? {
              ...d,
              metaCostUsd: +(d.metaCostUsd + (isBillable ? 0.015 : 0)).toFixed(3),
              serviceFree: !isBillable && category === 'service' ? d.serviceFree + 1 : d.serviceFree,
              serviceBillable: isBillable && category === 'service' ? d.serviceBillable + 1 : d.serviceBillable,
              utility: category === 'utility' ? d.utility + 1 : d.utility,
              marketing: category === 'marketing' ? d.marketing + 1 : d.marketing,
            }
          : d
      );

      return {
        ...prev,
        conversations: prev.conversations.map((c) =>
          c.id === id
            ? {
                ...c,
                messages: [...c.messages, newMsg],
                lastMessagePreview: trimmed,
                lastMessageAt: newMsg.timestamp,
                needsResponse: false,
                unreadCount: 0,
              }
            : c
        ),
        tenants: prev.tenants.map((t) =>
          t.id === prev.activeTenantId && category === 'service' && !isBillable
            ? { ...t, freeServiceQuotaUsed: t.freeServiceQuotaUsed + 1 }
            : t
        ),
        usageDays: updatedDays,
      };
    });
    pushToast(opts?.templateName ? `Template "${opts.templateName}" sent & metered` : 'Message sent via Cloud API', 'success');
  };

  const sendInternalNote = (id: string, content: string) => {
    const trimmed = content.trim();
    if (!trimmed) return;
    setState((prev) => ({
      ...prev,
      conversations: prev.conversations.map((c) =>
        c.id === id
          ? {
              ...c,
              internalNotes: [
                ...c.internalNotes,
                { id: `note-${Date.now()}`, authorName: 'Ananya Rao', content: trimmed, timestamp: new Date().toISOString() },
              ],
            }
          : c
      ),
    }));
    pushToast('Internal team note added (not sent to customer)', 'info');
  };

  const sendProductRecommendation = ({
    conversationId,
    productIds,
    bodyExplanation,
    followUpQuestion,
    deliveryMode,
  }: SendProductPayload) => {
    if (productIds.length === 0) return;
    setState((prev) => {
      const products = prev.catalog.filter((p) => productIds.includes(p.retailerId));
      const newMessages: ChatMessage[] = [];
      const ts = new Date().toISOString();

      if (deliveryMode === 'two_message_detailed') {
        newMessages.push({
          id: `m-pre-${Date.now()}`,
          wamid: `wamid.PROD_PRE_${Date.now()}`,
          senderType: 'human',
          senderName: 'Ananya Rao',
          source: 'web_dashboard',
          type: 'text',
          body: `${bodyExplanation}\n\n${products
            .map((p) => `• ${p.name} (₹${p.priceAmount.toLocaleString('en-IN')}): ${p.description}`)
            .join('\n')}`,
          timestamp: ts,
          deliveryStatus: 'delivered',
          pricingCategory: 'service',
          isBillable: false,
        });
      }

      newMessages.push({
        id: `m-prod-${Date.now() + 1}`,
        wamid: `wamid.PROD_${Date.now() + 1}`,
        senderType: 'human',
        senderName: 'Ananya Rao',
        source: 'web_dashboard',
        type: products.length === 1 ? 'product' : 'product_list',
        body: deliveryMode === 'single_interactive' ? bodyExplanation : `Explore these ${products.length} catalog items below.`,
        followUpQuestion,
        productIds,
        productDeliveryMode: deliveryMode,
        timestamp: ts,
        deliveryStatus: 'delivered',
        pricingCategory: 'service',
        isBillable: false,
      });

      return {
        ...prev,
        conversations: prev.conversations.map((c) =>
          c.id === conversationId
            ? {
                ...c,
                messages: [...c.messages, ...newMessages],
                interestedProductIds: Array.from(new Set([...c.interestedProductIds, ...productIds])),
                lastMessagePreview: `Catalog card (${products.length} item${products.length > 1 ? 's' : ''}): ${bodyExplanation.slice(0, 48)}`,
                lastMessageAt: ts,
                needsResponse: false,
              }
            : c
        ),
        auditLogs: appendAudit(prev, {
          actor: 'Ananya Rao',
          action: 'catalog.recommendation_sent',
          entityType: 'conversation',
          entityId: conversationId,
          summary: `Sent ${products.length} Meta Catalog item(s) via ${deliveryMode} mode (${newMessages.length} outbound message${newMessages.length > 1 ? 's' : ''} metered).`,
          severity: 'info',
        }),
      };
    });
    pushToast(
      `Sent ${productIds.length} Meta Catalog product(s) · ${deliveryMode === 'single_interactive' ? '1 interactive msg' : '2 msgs metered'}`,
      'success'
    );
  };

  const approveCopilotDraft = (id: string, editedText?: string) => {
    const conv = state.conversations.find((c) => c.id === id);
    if (!conv?.copilotDraft) return;
    const text = (editedText ?? conv.copilotDraft.text).trim();
    if (!text) return;
    sendMessage(id, text);
    setState((prev) => ({
      ...prev,
      conversations: prev.conversations.map((c) => (c.id === id ? { ...c, copilotDraft: null } : c)),
    }));
  };

  const rejectCopilotDraft = (id: string) => {
    setState((prev) => ({
      ...prev,
      conversations: prev.conversations.map((c) => (c.id === id ? { ...c, copilotDraft: null } : c)),
    }));
    pushToast('Copilot draft dismissed', 'info');
  };

  const simulateMobileEcho = (id: string) => {
    setState((prev) => {
      const target = prev.conversations.find((c) => c.id === id);
      if (!target) return prev;
      const echoMsg: ChatMessage = {
        id: `m-echo-${Date.now()}`,
        wamid: `wamid.ECHO_${Date.now()}`,
        senderType: 'human',
        senderName: 'Staff (WhatsApp Mobile App)',
        source: 'mobile_app_echo',
        type: 'text',
        body: 'Just stepping in from my phone — I will share the exact confirmation details shortly!',
        timestamp: new Date().toISOString(),
        deliveryStatus: 'read',
        pricingCategory: 'non_billable',
        isBillable: false,
      };
      return {
        ...prev,
        conversations: prev.conversations.map((c) =>
          c.id === id
            ? {
                ...c,
                mode: 'human_only',
                messages: [...c.messages, echoMsg],
                lastMessagePreview: echoMsg.body,
                lastMessageAt: echoMsg.timestamp,
                needsResponse: false,
                lock: {
                  lockedBy: 'WhatsApp Mobile App Echo',
                  reason: 'smb_message_echoes auto-handoff',
                  expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
                },
                internalNotes: [
                  ...c.internalNotes,
                  {
                    id: `note-echo-${Date.now()}`,
                    authorName: 'System Audit',
                    content: 'Mobile WhatsApp Business app echo recorded. Conversation automatically moved to human_only mode to prevent AI reply conflicts.',
                    timestamp: echoMsg.timestamp,
                  },
                ],
              }
            : c
        ),
        auditLogs: appendAudit(prev, {
          actor: 'Meta Webhook (smb_message_echoes)',
          action: 'conversation.mobile_echo_handoff',
          entityType: 'conversation',
          entityId: id,
          summary: `Recorded mobile app reply for ${target.customerName} and switched mode to human_only.`,
          severity: 'warning',
        }),
      };
    });
    pushToast('Mobile app echo recorded → switched to Human Only', 'warning');
  };

  const simulateIncomingCustomerMessage = (id: string, text: string, lang: SupportedLanguage) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    setState((prev) => {
      const target = prev.conversations.find((c) => c.id === id);
      if (!target) return prev;
      const incoming: ChatMessage = {
        id: `m-in-${Date.now()}`,
        wamid: `wamid.IN_${Date.now()}`,
        senderType: 'customer',
        senderName: target.customerName,
        source: 'whatsapp_cloud',
        type: 'text',
        body: trimmed,
        timestamp: new Date().toISOString(),
        deliveryStatus: 'read',
        pricingCategory: 'non_billable',
        isBillable: false,
        detectedLanguage: lang,
      };
      const draftByLang: Record<SupportedLanguage, string> = {
        en: `Thanks for reaching out, ${target.customerName}! I checked our live Meta Catalog and calendar availability for your request. Would you like me to send matching in-stock options?`,
        hi: `धन्यवाद ${target.customerName}! मैंने आपका मैसेज पढ़कर लाइव Meta Catalog चेक कर लिया है। क्या मैं आपको स्टॉक में मौजूद सही विकल्प भेजूं?`,
        te: `ధన్యవాదాలు ${target.customerName}! మీ మెసేజ్ చూసి మా లైవ్ Meta Catalog చెక్ చేశాను. స్టాక్‌లో ఉన్న సరిపోయే ఎంపికలను పంపమంటారా?`,
      };
      const shouldAutoReply = target.mode === 'autopilot';
      const autoReply: ChatMessage | null = shouldAutoReply
        ? {
            id: `m-ai-${Date.now() + 1}`,
            wamid: `wamid.AI_${Date.now() + 1}`,
            senderType: 'ai',
            senderName: 'novera AI',
            source: 'system_automation',
            type: 'text',
            body: draftByLang[lang],
            timestamp: new Date(Date.now() + 1000).toISOString(),
            deliveryStatus: 'delivered',
            pricingCategory: 'service',
            isBillable: false,
            detectedLanguage: lang,
            aiModel: 'gemini-2.5-flash',
            tokenCount: 312,
            estimatedCostUsd: 0.0004,
          }
        : null;

      return {
        ...prev,
        conversations: prev.conversations.map((c) =>
          c.id === id
            ? {
                ...c,
                detectedLanguage: c.languageAutoDetect ? lang : c.detectedLanguage,
                preferredLanguage: c.languageAutoDetect ? lang : c.preferredLanguage,
                serviceWindowExpiresAt: new Date(Date.now() + 24 * 3_600_000).toISOString(),
                messages: autoReply ? [...c.messages, incoming, autoReply] : [...c.messages, incoming],
                lastMessagePreview: autoReply ? autoReply.body : incoming.body,
                lastMessageAt: autoReply ? autoReply.timestamp : incoming.timestamp,
                needsResponse: !autoReply,
                copilotDraft: autoReply
                  ? null
                  : {
                      id: `dr-${Date.now()}`,
                      language: lang,
                      text: draftByLang[lang],
                      model: 'gemini-2.5-flash',
                      confidence: 0.91,
                      reasoning: `Detected ${lang.toUpperCase()} message. Mode is ${c.mode}; outbound auto-send blocked.`,
                      estimatedCostUsd: 0.0004,
                      generatedAt: new Date().toISOString(),
                    },
              }
            : c
        ),
      };
    });
    pushToast(`Simulated inbound ${lang.toUpperCase()} message processed`, 'success');
  };

  const toggleConversationLock = (id: string) => {
    setState((prev) => ({
      ...prev,
      conversations: prev.conversations.map((c) =>
        c.id === id
          ? {
              ...c,
              lock: c.lock
                ? null
                : {
                    lockedBy: 'Ananya Rao',
                    reason: 'Manual reply lock active',
                    expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
                  },
            }
          : c
      ),
    }));
  };

  const setCustomerLanguage = (id: string, lang: SupportedLanguage, autoDetect: boolean) => {
    setState((prev) => ({
      ...prev,
      conversations: prev.conversations.map((c) =>
        c.id === id ? { ...c, preferredLanguage: lang, languageAutoDetect: autoDetect } : c
      ),
    }));
    pushToast(`Customer language preference set to ${lang.toUpperCase()}`, 'info');
  };

  const addTag = (id: string, tag: string) => {
    const clean = tag.trim();
    if (!clean) return;
    setState((prev) => ({
      ...prev,
      conversations: prev.conversations.map((c) =>
        c.id === id ? { ...c, tags: Array.from(new Set([...c.tags, clean])) } : c
      ),
    }));
  };

  const removeTag = (id: string, tag: string) => {
    setState((prev) => ({
      ...prev,
      conversations: prev.conversations.map((c) =>
        c.id === id ? { ...c, tags: c.tags.filter((t) => t !== tag) } : c
      ),
    }));
  };

  const overrideLead = (id: string, score: number, stage: LeadStage, priority: LeadPriority, reason: string) => {
    const safeScore = Math.max(0, Math.min(100, Math.round(score)));
    setState((prev) => {
      const target = prev.conversations.find((c) => c.id === id);
      if (!target) return prev;
      const entry = {
        id: `lh-${Date.now()}`,
        timestamp: new Date().toISOString(),
        changedBy: 'Ananya Rao',
        previousScore: target.leadScore,
        newScore: safeScore,
        previousStage: target.leadStage,
        newStage: stage,
        previousPriority: target.leadPriority,
        newPriority: priority,
        reason: reason.trim() || 'Manual staff override',
        isManualOverride: true,
      };
      return {
        ...prev,
        conversations: prev.conversations.map((c) =>
          c.id === id
            ? {
                ...c,
                leadScore: safeScore,
                leadStage: stage,
                leadPriority: priority,
                qualificationReason: entry.reason,
                scoreHistory: [entry, ...c.scoreHistory],
              }
            : c
        ),
        auditLogs: appendAudit(prev, {
          actor: 'Ananya Rao',
          action: 'lead.manual_override',
          entityType: 'conversation',
          entityId: id,
          summary: `${target.customerName}: score ${target.leadScore}→${safeScore}, stage ${target.leadStage}→${stage}, priority ${target.leadPriority}→${priority}.`,
          severity: 'info',
        }),
      };
    });
    pushToast('Lead score, stage & priority updated with audit history', 'success');
  };

  const createBooking = (payload: CreateBookingPayload): { ok: boolean; error?: string } => {
    const service = state.services.find((s) => s.id === payload.serviceId);
    const calendar = state.calendars.find((c) => c.id === payload.calendarId);
    if (!service || !calendar) return { ok: false, error: 'Invalid service or calendar selection.' };

    const startMs = new Date(payload.startsAt).getTime();
    if (Number.isNaN(startMs)) return { ok: false, error: 'Invalid start date/time.' };
    const endMs = startMs + service.durationMinutes * 60_000;
    const candStartWithBuf = startMs - service.bufferBeforeMinutes * 60_000;
    const candEndWithBuf = endMs + service.bufferAfterMinutes * 60_000;

    // Availability revalidation preventing double booking (Requirement F)
    const conflict = state.bookings.find((b) => {
      if (b.tenantId !== state.activeTenantId || b.calendarId !== payload.calendarId || b.status === 'cancelled') return false;
      const bSvc = state.services.find((s) => s.id === b.serviceId);
      const bStart = new Date(b.startsAt).getTime() - (bSvc?.bufferBeforeMinutes ?? 0) * 60_000;
      const bEnd = new Date(b.endsAt).getTime() + (bSvc?.bufferAfterMinutes ?? 0) * 60_000;
      return candStartWithBuf < bEnd && candEndWithBuf > bStart;
    });

    if (conflict) {
      pushToast(`Double-booking prevented: overlaps with ${conflict.customerName}`, 'error');
      return {
        ok: false,
        error: `Slot conflict on ${calendar.label}: overlaps with ${conflict.customerName} (including appointment buffers).`,
      };
    }

    const newBooking: BookingRecord = {
      id: `bk-${Date.now().toString().slice(-4)}`,
      tenantId: state.activeTenantId,
      conversationId: payload.conversationId,
      customerName: payload.customerName,
      phone: payload.phone,
      serviceId: service.id,
      calendarId: calendar.id,
      assignedStaffId: calendar.assignedStaffId,
      startsAt: new Date(startMs).toISOString(),
      endsAt: new Date(endMs).toISOString(),
      status: 'confirmed',
      googleEventId: `gcal_evt_${Date.now().toString(36)}`,
      syncState: 'synced',
      notes: payload.notes,
    };

    setState((prev) => ({
      ...prev,
      bookings: [newBooking, ...prev.bookings],
      auditLogs: appendAudit(prev, {
        actor: 'Booking Engine',
        action: 'booking.confirmed_synced',
        entityType: 'booking',
        entityId: newBooking.id,
        summary: `Revalidated availability & confirmed ${service.name} for ${payload.customerName} on ${calendar.label}.`,
        severity: 'info',
      }),
    }));
    pushToast('Availability revalidated & booking synced to Google Calendar', 'success');
    return { ok: true };
  };

  const updateBookingStatus = (id: string, status: BookingRecord['status']) => {
    setState((prev) => ({
      ...prev,
      bookings: prev.bookings.map((b) => (b.id === id ? { ...b, status, syncState: 'synced' } : b)),
      auditLogs: appendAudit(prev, {
        actor: 'Ananya Rao',
        action: `booking.${status}`,
        entityType: 'booking',
        entityId: id,
        summary: `Booking ${id} marked ${status} and synced to Google Calendar / Supabase.`,
        severity: status === 'cancelled' ? 'warning' : 'info',
      }),
    }));
    pushToast(`Booking marked ${status}`, 'info');
  };

  const rescheduleBooking = (id: string, newStartsAt: string): { ok: boolean; error?: string } => {
    const existing = state.bookings.find((b) => b.id === id);
    if (!existing) return { ok: false, error: 'Booking not found.' };
    const service = state.services.find((s) => s.id === existing.serviceId);
    if (!service) return { ok: false, error: 'Service not found.' };

    const startMs = new Date(newStartsAt).getTime();
    const endMs = startMs + service.durationMinutes * 60_000;
    const conflict = state.bookings.find((b) => {
      if (b.id === id || b.calendarId !== existing.calendarId || b.status === 'cancelled') return false;
      const bStart = new Date(b.startsAt).getTime();
      const bEnd = new Date(b.endsAt).getTime();
      return startMs < bEnd && endMs > bStart;
    });
    if (conflict) {
      pushToast(`Cannot reschedule: conflicts with ${conflict.customerName}`, 'error');
      return { ok: false, error: `Conflicts with ${conflict.customerName}. Choose another slot.` };
    }

    setState((prev) => ({
      ...prev,
      bookings: prev.bookings.map((b) =>
        b.id === id
          ? {
              ...b,
              startsAt: new Date(startMs).toISOString(),
              endsAt: new Date(endMs).toISOString(),
              status: 'rescheduled',
              syncState: 'synced',
            }
          : b
      ),
    }));
    pushToast('Booking rescheduled after availability check', 'success');
    return { ok: true };
  };

  const setTenantBookingMode = (bookingMode: BookingMode) => {
    setState((prev) => ({
      ...prev,
      tenants: prev.tenants.map((t) => (t.id === prev.activeTenantId ? { ...t, bookingMode } : t)),
    }));
    pushToast(`Booking engine switched to ${bookingMode.toUpperCase()} mode`, 'info');
  };

  const updateTenantIntegration = (patch: Partial<TenantIntegration>) => {
    setState((prev) => ({
      ...prev,
      tenants: prev.tenants.map((t) =>
        t.id === prev.activeTenantId ? { ...t, integration: { ...t.integration, ...patch } } : t
      ),
      auditLogs: appendAudit(prev, {
        actor: 'Ananya Rao',
        action: 'integration.updated',
        entityType: 'whatsapp_integration',
        entityId: prev.activeTenantId,
        summary: 'Updated tenant WhatsApp Cloud API configuration (tokens encrypted at rest).',
        severity: 'info',
      }),
    }));
  };

  const updateTenantSettings = (patch: Partial<TenantRecord>) => {
    setState((prev) => ({
      ...prev,
      tenants: prev.tenants.map((t) => (t.id === prev.activeTenantId ? { ...t, ...patch } : t)),
    }));
    pushToast('Workspace configuration saved', 'success');
  };

  const retryBackgroundJob = (jobId: string) => {
    setState((prev) => ({
      ...prev,
      jobs: prev.jobs.map((j) =>
        j.id === jobId
          ? { ...j, status: 'succeeded', attempts: j.attempts + 1, lastError: null, updatedAt: new Date().toISOString() }
          : j
      ),
      auditLogs: appendAudit(prev, {
        actor: 'Ananya Rao',
        action: 'job.retried',
        entityType: 'background_job',
        entityId: jobId,
        summary: `Manually retried background job ${jobId} — succeeded.`,
        severity: 'info',
      }),
    }));
    pushToast('Background job retried & completed', 'success');
  };

  const createRetentionRequest = (requestType: DataRetentionRequest['requestType']) => {
    const req: DataRetentionRequest = {
      id: `ret-${Date.now().toString().slice(-4)}`,
      tenantId: state.activeTenantId,
      requestType,
      status: 'scheduled',
      requestedBy: 'Ananya Rao',
      scheduledFor: new Date(Date.now() + 7 * 86_400_000).toISOString(),
    };
    setState((prev) => ({
      ...prev,
      retentionRequests: [req, ...prev.retentionRequests],
      auditLogs: appendAudit(prev, {
        actor: 'Ananya Rao',
        action: `compliance.${requestType}_requested`,
        entityType: 'tenant',
        entityId: prev.activeTenantId,
        summary: `Scheduled ${requestType.replace('_', ' ')} request (${req.id}).`,
        severity: requestType === 'account_deletion' ? 'critical' : 'warning',
      }),
    }));
    pushToast(`Created ${requestType.replace('_', ' ')} request`, 'warning');
  };

  const addStaffMember = (member: Omit<StaffMember, 'id'>) => {
    setState((prev) => ({
      ...prev,
      staff: [...prev.staff, { ...member, id: `st-${Date.now().toString(36)}` }],
    }));
    pushToast(`Added ${member.name} to team`, 'success');
  };

  const updateStaffRole = (staffId: string, role: UserRole) => {
    setState((prev) => ({
      ...prev,
      staff: prev.staff.map((s) => (s.id === staffId ? { ...s, role } : s)),
    }));
    pushToast(`Updated staff role to ${role}`, 'info');
  };

  const resetDemoState = () => {
    localStorage.removeItem(STORAGE_KEY);
    setState(defaultState());
    pushToast('Demo workspace data reset to initial state', 'info');
  };

  return (
    <NoveraContext.Provider
      value={{
        ...state,
        activeTenant,
        tenantConversations,
        tenantBookings,
        tenantAuditLogs,
        tenantJobs,
        tenantRetention,
        toasts,
        dismissToast,
        pushToast,
        setActiveTab,
        setActiveTenantId,
        setActiveRole,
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
        createBooking,
        updateBookingStatus,
        rescheduleBooking,
        setTenantBookingMode,
        updateTenantIntegration,
        updateTenantSettings,
        retryBackgroundJob,
        createRetentionRequest,
        addStaffMember,
        updateStaffRole,
        resetDemoState,
      }}
    >
      {children}
    </NoveraContext.Provider>
  );
};

export function useNovera(): NoveraContextValue {
  const ctx = useContext(NoveraContext);
  if (!ctx) throw new Error('useNovera must be used inside NoveraProvider');
  return ctx;
}
