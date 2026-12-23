import crypto from 'node:crypto';

/**
 * Server-side Meta WhatsApp Webhook Verification & Normalization.
 * Supports latest Graph API v25.0+ per-message billing categories and
 * Coexistence webhook fields: messages, smb_message_echoes (incl. edit/revoke),
 * history, and smb_app_state_sync.
 */
export const REQUIRED_WEBHOOK_FIELDS = [
  'messages',
  'smb_message_echoes',
  'history',
  'smb_app_state_sync',
] as const;

export type WebhookPricingCategory =
  | 'service'
  | 'utility'
  | 'marketing'
  | 'authentication'
  | 'meta_business_agent';

export function verifyWebhookSignature(
  rawBody: string | Buffer,
  signatureHeader: string | undefined,
  tenantAppSecret: string | undefined
): boolean {
  if (!tenantAppSecret || !signatureHeader || !signatureHeader.startsWith('sha256=')) {
    return false;
  }
  const expected = `sha256=${crypto.createHmac('sha256', tenantAppSecret).update(rawBody).digest('hex')}`;
  const a = Buffer.from(expected);
  const b = Buffer.from(signatureHeader);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function verifyWebhookChallenge(
  mode: string | undefined,
  token: string | undefined,
  challenge: string | undefined,
  tenantVerifyToken: string | undefined
): string | null {
  if (mode === 'subscribe' && tenantVerifyToken && token === tenantVerifyToken && challenge) {
    return challenge;
  }
  return null;
}

export interface NormalizedWebhookAction {
  kind:
    | 'inbound_message'
    | 'mobile_echo'
    | 'mobile_echo_edit'
    | 'mobile_echo_revoke'
    | 'status_update'
    | 'history_sync'
    | 'app_state_sync'
    | 'unknown';
  wamid?: string;
  originalWamid?: string;
  conversationKey?: string;
  phoneNumberId?: string;
  forceMode?: 'human_only';
  status?: 'sent' | 'delivered' | 'read' | 'failed';
  pricingCategory?: WebhookPricingCategory;
  isBillable?: boolean;
  messageType?: string;
  body?: string;
  timestamp?: string;
}

/**
 * Parses a Meta webhook `change` entry into strongly typed Novera domain events.
 */
export function normalizeMetaWebhookEntry(
  changeField: string,
  value: Record<string, unknown>
): NormalizedWebhookAction[] {
  const actions: NormalizedWebhookAction[] = [];
  const metadata = value.metadata as { phone_number_id?: string } | undefined;
  const phoneNumberId = metadata?.phone_number_id;

  // 1. Coexistence mobile Business App echoes (send, edit, revoke)
  if (changeField === 'smb_message_echoes' && Array.isArray(value.message_echoes)) {
    for (const echo of value.message_echoes as Array<Record<string, unknown>>) {
      const edit = echo.edit as { original_message_id?: string } | undefined;
      const revoke = echo.revoke as { original_message_id?: string } | undefined;
      const textObj = echo.text as { body?: string } | undefined;

      if (revoke) {
        actions.push({
          kind: 'mobile_echo_revoke',
          wamid: String(echo.id ?? ''),
          originalWamid: String(revoke.original_message_id ?? ''),
          conversationKey: String(echo.to ?? ''),
          phoneNumberId,
          forceMode: 'human_only',
          timestamp: String(echo.timestamp ?? ''),
        });
      } else if (edit) {
        actions.push({
          kind: 'mobile_echo_edit',
          wamid: String(echo.id ?? ''),
          originalWamid: String(edit.original_message_id ?? ''),
          conversationKey: String(echo.to ?? ''),
          phoneNumberId,
          forceMode: 'human_only',
          body: textObj?.body ?? '[Edited mobile message]',
          timestamp: String(echo.timestamp ?? ''),
        });
      } else {
        actions.push({
          kind: 'mobile_echo',
          wamid: String(echo.id ?? ''),
          conversationKey: String(echo.to ?? ''),
          phoneNumberId,
          forceMode: 'human_only',
          messageType: String(echo.type ?? 'text'),
          body: textObj?.body ?? `[Mobile app ${String(echo.type ?? 'message')}]`,
          timestamp: String(echo.timestamp ?? ''),
        });
      }
    }
    return actions;
  }

  // 2. Coexistence initial chat history sync
  if (changeField === 'history') {
    actions.push({
      kind: 'history_sync',
      phoneNumberId,
      body: 'Coexistence history batch received for tenant backfill.',
    });
    return actions;
  }

  // 3. Coexistence contact/app state sync
  if (changeField === 'smb_app_state_sync') {
    actions.push({
      kind: 'app_state_sync',
      phoneNumberId,
      body: 'WhatsApp Business mobile app state sync received.',
    });
    return actions;
  }

  // 4. Outbound message delivery statuses & per-message billing category
  if (changeField === 'messages' && Array.isArray(value.statuses)) {
    for (const status of value.statuses as Array<Record<string, unknown>>) {
      const pricing = status.pricing as { category?: string; billable?: boolean } | undefined;
      actions.push({
        kind: 'status_update',
        wamid: String(status.id ?? ''),
        phoneNumberId,
        status: status.status as NormalizedWebhookAction['status'],
        pricingCategory: (pricing?.category as WebhookPricingCategory) ?? 'service',
        isBillable: Boolean(pricing?.billable),
        timestamp: String(status.timestamp ?? ''),
      });
    }
  }

  // 5. Inbound customer messages
  if (changeField === 'messages' && Array.isArray(value.messages)) {
    for (const msg of value.messages as Array<Record<string, unknown>>) {
      const textObj = msg.text as { body?: string } | undefined;
      const interactive = msg.interactive as { button_reply?: { title?: string }; list_reply?: { title?: string } } | undefined;
      const order = msg.order as { product_items?: unknown[] } | undefined;
      const msgType = String(msg.type ?? 'text');

      let body = textObj?.body;
      if (!body && interactive?.button_reply?.title) body = interactive.button_reply.title;
      if (!body && interactive?.list_reply?.title) body = interactive.list_reply.title;
      if (!body && order?.product_items) body = `[Catalog cart: ${order.product_items.length} item(s)]`;
      if (!body) body = `[${msgType}]`;

      actions.push({
        kind: 'inbound_message',
        wamid: String(msg.id ?? ''),
        conversationKey: String(msg.from ?? ''),
        phoneNumberId,
        messageType: msgType,
        body,
        timestamp: String(msg.timestamp ?? ''),
      });
    }
  }

  return actions;
}
