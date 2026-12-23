export type NavTab =
  | 'inbox'
  | 'catalog'
  | 'leads'
  | 'bookings'
  | 'onboarding'
  | 'usage'
  | 'settings'
  | 'admin';

export type UserRole = 'superadmin' | 'owner' | 'admin' | 'agent';

export type ConversationMode = 'autopilot' | 'copilot' | 'human_only';

export type LeadPriority = 'urgent' | 'high' | 'medium' | 'low';

export type LeadStage = 'new' | 'qualified' | 'engaged' | 'proposal' | 'booked' | 'won' | 'lost';

export type SupportedLanguage = 'en' | 'hi' | 'te';

export type MetaPricingCategory = 'service' | 'utility' | 'marketing' | 'authentication' | 'non_billable';

export type MessageSenderType = 'customer' | 'ai' | 'human' | 'system';

export type MessageSource = 'whatsapp_cloud' | 'web_dashboard' | 'mobile_app_echo' | 'system_automation';

export type MessageType =
  | 'text'
  | 'image'
  | 'document'
  | 'audio'
  | 'interactive'
  | 'product'
  | 'product_list'
  | 'order'
  | 'template';

export type BookingMode = 'simple' | 'advanced';

export type BookingStatus = 'pending' | 'confirmed' | 'rescheduled' | 'cancelled' | 'completed';

export type OnboardingMethod = 'manual_cloud_api' | 'meta_coexistence';

export interface StaffMember {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  initials: string;
  color: string;
  online: boolean;
  calendarId?: string;
  workingHours: string;
  specialties: string[];
}

export interface CatalogProduct {
  retailerId: string;
  catalogId: string;
  name: string;
  description: string;
  category: string;
  priceAmount: number;
  currency: string;
  availability: 'in stock' | 'out of stock' | 'available for order';
  imageUrl: string;
  lastSyncedAt: string;
}

export interface QualificationFact {
  key: string;
  label: string;
  value: string | null; // null => explicitly Not Provided (never invented!)
  met: boolean | null;
  weight: number;
}

export interface LeadScoreHistoryEntry {
  id: string;
  timestamp: string;
  changedBy: string;
  previousScore: number;
  newScore: number;
  previousStage: LeadStage;
  newStage: LeadStage;
  previousPriority: LeadPriority;
  newPriority: LeadPriority;
  reason: string;
  isManualOverride: boolean;
}

export interface OrderCartItem {
  retailerId: string;
  name: string;
  quantity: number;
  unitPrice: number;
  currency: string;
}

export interface ChatMessage {
  id: string;
  wamid: string;
  senderType: MessageSenderType;
  senderName: string;
  source: MessageSource;
  type: MessageType;
  body: string;
  timestamp: string; // ISO
  deliveryStatus: 'queued' | 'sent' | 'delivered' | 'read' | 'failed';
  pricingCategory: MetaPricingCategory;
  isBillable: boolean;
  detectedLanguage?: SupportedLanguage;
  aiModel?: string;
  tokenCount?: number;
  estimatedCostUsd?: number;
  mediaUrl?: string;
  mediaLabel?: string;
  audioDuration?: string;
  interactiveButtons?: string[];
  productIds?: string[];
  productDeliveryMode?: 'single_interactive' | 'two_message_detailed';
  followUpQuestion?: string;
  orderItems?: OrderCartItem[];
  templateName?: string;
}

export interface InternalNote {
  id: string;
  authorName: string;
  content: string;
  timestamp: string;
}

export interface CopilotDraft {
  id: string;
  language: SupportedLanguage;
  text: string;
  model: string;
  confidence: number;
  reasoning: string;
  estimatedCostUsd: number;
  generatedAt: string;
}

export interface ConversationLock {
  lockedBy: string;
  reason: string;
  expiresAt: string;
}

export interface Conversation {
  id: string;
  tenantId: string;
  customerName: string;
  phone: string;
  email: string;
  initials: string;
  avatarColor: string;
  detectedLanguage: SupportedLanguage;
  preferredLanguage: SupportedLanguage;
  languageAutoDetect: boolean;
  codeSwitchingDetected: boolean;
  mode: ConversationMode;
  assignedStaffId: string | null;
  unreadCount: number;
  needsResponse: boolean;
  isGeneralEnquiry: boolean;
  serviceWindowExpiresAt: string; // ISO
  lastMessagePreview: string;
  lastMessageAt: string;
  // Distinct Stage vs Priority
  leadScore: number;
  leadPriority: LeadPriority;
  leadStage: LeadStage;
  qualificationFacts: QualificationFact[];
  qualificationReason: string;
  scoreHistory: LeadScoreHistoryEntry[];
  aiSummary: string;
  tags: string[];
  interestedProductIds: string[];
  messages: ChatMessage[];
  internalNotes: InternalNote[];
  copilotDraft: CopilotDraft | null;
  lock: ConversationLock | null;
}

export interface BookingService {
  id: string;
  name: string;
  durationMinutes: number;
  bufferBeforeMinutes: number;
  bufferAfterMinutes: number;
  priceLabel: string;
}

export interface BookingCalendar {
  id: string;
  googleCalendarId: string;
  label: string;
  assignedStaffId: string | null;
  isSharedDefault: boolean;
  syncStatus: 'synced' | 'pending' | 'error';
  lastSyncedAt: string;
  workingHours: string;
}

export interface BookingRecord {
  id: string;
  tenantId: string;
  conversationId?: string;
  customerName: string;
  phone: string;
  serviceId: string;
  calendarId: string;
  assignedStaffId: string | null;
  startsAt: string; // ISO
  endsAt: string; // ISO
  status: BookingStatus;
  googleEventId: string;
  syncState: 'synced' | 'pending' | 'failed';
  notes: string;
}

export interface MetaTemplate {
  id: string;
  name: string;
  category: 'utility' | 'marketing' | 'authentication';
  approvalStatus: 'approved' | 'pending';
  translations: Record<SupportedLanguage, string>;
}

export interface UsageDayPoint {
  day: string;
  aiCostUsd: number;
  metaCostUsd: number;
  inputTokens: number;
  outputTokens: number;
  reasoningTokens: number;
  serviceFree: number;
  serviceBillable: number;
  utility: number;
  marketing: number;
}

export interface AiUsageRow {
  id: string;
  provider: string;
  model: string;
  calls: number;
  inputTokens: number;
  outputTokens: number;
  reasoningTokens: number;
  estimatedCostUsd: number;
}

export interface TenantIntegration {
  onboardingMethod: OnboardingMethod;
  webhookSlug: string;
  metaAppId: string;
  wabaId: string;
  phoneNumberId: string;
  displayPhone: string;
  metaCatalogId: string;
  tokenHint: string;
  appSecretHint: string;
  webhookVerifyTokenHint: string;
  tokenEncryptedAtRest: boolean;
  appSecretEncryptedAtRest: boolean;
  walkthroughCompleted: boolean;
  keyVersion: number;
  coexistenceEnabled: boolean;
  coexistenceStatus: 'not_started' | 'awaiting_meta_flow' | 'active';
  permissionsVerified: { name: string; granted: boolean }[];
  healthStatus: 'healthy' | 'degraded' | 'disconnected' | 'unverified';
  lastHealthCheckAt: string;
  webhookSubscribed: boolean;
}

export interface QualificationRule {
  id: string;
  label: string;
  category: 'budget' | 'intent' | 'timeline' | 'suitability' | 'custom';
  criteria: string;
  weight: number;
  required: boolean;
}

export interface TenantRecord {
  id: string;
  name: string;
  slug: string;
  industry: string;
  status: 'active' | 'onboarding' | 'paused';
  defaultLanguage: SupportedLanguage;
  supportedLanguages: SupportedLanguage[];
  timezone: string;
  defaultAiMode: ConversationMode;
  bookingMode: BookingMode;
  businessHours: { day: string; open: string; close: string; enabled: boolean }[];
  holidays: { date: string; name: string }[];
  handoffRules: {
    onNegativeSentiment: boolean;
    onMobileAppEcho: boolean;
    onLowConfidenceBelow: number;
    onHighPriorityAbove: number;
    outsideBusinessHoursMode: ConversationMode;
  };
  qualificationRules: QualificationRule[];
  integration: TenantIntegration;
  freeServiceQuotaLimit: number;
  freeServiceQuotaUsed: number;
  cloudinaryBytesUsed: number;
  cloudinaryQuotaBytes: number;
  cloudinaryTransformations: number;
}

export interface AuditLogEntry {
  id: string;
  tenantId: string;
  timestamp: string;
  actor: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  severity: 'info' | 'warning' | 'critical';
}

export interface BackgroundJob {
  id: string;
  tenantId: string;
  jobType: string;
  status: 'queued' | 'running' | 'succeeded' | 'retrying' | 'failed';
  attempts: number;
  maxAttempts: number;
  lastError: string | null;
  updatedAt: string;
}

export interface DataRetentionRequest {
  id: string;
  tenantId: string;
  requestType: 'export' | 'retention_purge' | 'account_deletion';
  status: 'pending' | 'scheduled' | 'completed';
  requestedBy: string;
  scheduledFor: string;
}
