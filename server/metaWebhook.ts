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
  'service' | 'utility' | 'marketing' | 'authentication' | 'meta_business_agent';

export function verifyWebhookSignature(
  rawBody: string | Buffer,
  signatureHeader: string | undefined,
  tenantAppSecret: string | undefined,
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
  tenantVerifyToken: string | undefined,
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
  attachment?: { media_id?: string; filename?: string; latitude?: number; longitude?: number };
  customerName?: string;
  body?: string;
  timestamp?: string;
}

/**
 * Parses a Meta webhook `change` entry into strongly typed Novera domain events.
 */
export function normalizeMetaWebhookEntry(
  changeField: string,
  value: Record<string, unknown>,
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
        // Reuse the attachment and caption parser, with the recipient as the chat key.
        const [message] = normalizeMetaWebhookEntry('messages', {
          metadata,
          messages: [{ ...echo, from: echo.to }],
        });
        if (message?.wamid && message.conversationKey)
          actions.push({ ...message, kind: 'mobile_echo', forceMode: 'human_only' });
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
      const interactive = msg.interactive as
        { button_reply?: { title?: string }; list_reply?: { title?: string } } | undefined;
      const order = msg.order as { product_items?: unknown[] } | undefined;
      const msgType = String(msg.type ?? 'text');
      const valuePart = msg[msgType] as Record<string, unknown> | undefined;
      const media = ['image', 'video', 'audio', 'document', 'sticker'].includes(msgType);
      const location =
        msgType === 'location' &&
        typeof valuePart?.latitude === 'number' &&
        typeof valuePart.longitude === 'number' &&
        Math.abs(valuePart.latitude) <= 90 &&
        Math.abs(valuePart.longitude) <= 180;
      const contact = Array.isArray(value.contacts) && value.contacts.find((c) => c.wa_id === msg.from);

      let body = textObj?.body;
      if (media && typeof valuePart?.caption === 'string') body = valuePart.caption.slice(0, 1024);
      if (location) body = String(valuePart?.name || valuePart?.address || 'Location').slice(0, 250);
      if (msgType === 'contacts' && Array.isArray(msg.contacts))
        body = msg.contacts
          .slice(0, 5)
          .map((c) => [c.name?.formatted_name, c.phones?.[0]?.phone].filter(Boolean).join(' · '))
          .join('\n');
      if (!body && interactive?.button_reply?.title) body = interactive.button_reply.title;
      if (!body && interactive?.list_reply?.title) body = interactive.list_reply.title;
      if (!body && order?.product_items) body = `[Catalog cart: ${order.product_items.length} item(s)]`;
      if (!body) body = `[${msgType}]`;

      actions.push({
        kind: 'inbound_message',
        customerName:
          typeof contact?.profile?.name === 'string' ? contact.profile.name.trim().slice(0, 100) : undefined,
        attachment:
          media && /^\d{1,32}$/.test(String(valuePart?.id))
            ? {
                media_id: String(valuePart?.id),
                filename:
                  typeof valuePart?.filename === 'string' ? valuePart.filename.slice(0, 120) : undefined,
              }
            : location
              ? { latitude: Number(valuePart?.latitude), longitude: Number(valuePart?.longitude) }
              : undefined,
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
