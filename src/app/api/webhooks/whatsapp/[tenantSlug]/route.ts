import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import { decryptTenantToken } from '../../../../../../server/crypto.ts';
import {
  normalizeMetaWebhookEntry,
  verifyWebhookChallenge,
  verifyWebhookSignature,
  type NormalizedWebhookAction,
} from '../../../../../../server/metaWebhook.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_WEBHOOK_BYTES = 1024 * 1024;
const GRAPH_ORIGIN = 'https://graph.facebook.com';
const MESSAGE_TYPES = new Set(['text', 'image', 'document', 'audio', 'interactive', 'order', 'product', 'product_list', 'template']);
const MESSAGE_STATUSES = new Set(['sent', 'delivered', 'read', 'failed']);

type WebhookTenant = {
  tenant_id: string;
  webhook_slug: string;
  waba_id: string;
  phone_number_id: string;
  encrypted_access_token: string;
  token_iv: string;
  token_auth_tag: string;
  token_key_version: number;
  encrypted_app_secret: string;
  app_secret_iv: string;
  app_secret_auth_tag: string;
  encrypted_verify_token: string;
  verify_token_iv: string;
  verify_token_auth_tag: string;
};

function adminClient() {
  const url = process.env.SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secretKey) throw new Error('Webhook database credentials are not configured.');
  return createClient(url, secretKey, { auth: { persistSession: false, autoRefreshToken: false } });
}

async function loadTenant(slug: string): Promise<WebhookTenant | null> {
  if (!/^[a-z0-9-]{1,80}$/i.test(slug)) return null;
  const { data, error } = await adminClient().from('whatsapp_integrations')
    .select('tenant_id,webhook_slug,waba_id,phone_number_id,encrypted_access_token,token_iv,token_auth_tag,token_key_version,encrypted_app_secret,app_secret_iv,app_secret_auth_tag,encrypted_verify_token,verify_token_iv,verify_token_auth_tag')
    .eq('webhook_slug', slug.toLowerCase()).maybeSingle();
  if (error) throw new Error('Webhook tenant lookup failed.');
  return data as WebhookTenant | null;
}

function decrypt(value: string, iv: string, authTag: string, keyVersion: number) {
  return decryptTenantToken({ ciphertext: value, iv, authTag, keyVersion });
}

function textResponse(body: string, status = 200) {
  return new Response(body, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
}

async function persistInboundMessage(admin: ReturnType<typeof adminClient>, tenantId: string, action: NormalizedWebhookAction) {
  if (!action.wamid || !action.conversationKey) throw new Error('Inbound message identifiers are missing.');
  const { data: knownMessage, error: knownError } = await admin.from('messages').select('id').eq('wamid', action.wamid).maybeSingle();
  if (knownError) throw new Error('Could not check webhook event idempotency.');
  if (knownMessage) return false;

  const { data: contact, error: contactError } = await admin.from('contacts').upsert({
    tenant_id: tenantId,
    wa_id: action.conversationKey,
    full_name: action.conversationKey,
  }, { onConflict: 'tenant_id,wa_id' }).select('id').single();
  if (contactError || !contact) throw new Error('Could not save the WhatsApp contact.');

  const { data: existingConversation, error: conversationLookupError } = await admin.from('conversations')
    .select('id,unread_count').eq('tenant_id', tenantId).eq('contact_id', contact.id)
    .order('last_message_at', { ascending: false }).limit(1).maybeSingle();
  if (conversationLookupError) throw new Error('Could not load the WhatsApp conversation.');

  let conversation = existingConversation;
  if (!conversation) {
    const { data: createdConversation, error: createConversationError } = await admin.from('conversations')
      .insert({ tenant_id: tenantId, contact_id: contact.id, mode: 'copilot', needs_response: true })
      .select('id,unread_count').single();
    if (createConversationError || !createdConversation) throw new Error('Could not create the WhatsApp conversation.');
    conversation = createdConversation;
  }

  const messageType = action.messageType && MESSAGE_TYPES.has(action.messageType) ? action.messageType : 'text';
  const timestamp = action.timestamp ? Number(action.timestamp) : NaN;
  const createdAt = Number.isFinite(timestamp) ? new Date(timestamp * 1000).toISOString() : new Date().toISOString();
  const { data: insertedMessage, error: messageError } = await admin.from('messages').upsert({
    tenant_id: tenantId,
    conversation_id: conversation.id,
    wamid: action.wamid,
    sender_type: 'customer',
    source: 'whatsapp_cloud',
    message_type: messageType,
    body: action.body ?? `[${messageType}]`,
    created_at: createdAt,
  }, { onConflict: 'wamid', ignoreDuplicates: true }).select('id').maybeSingle();
  if (messageError) throw new Error('Could not persist the WhatsApp message.');
  if (!insertedMessage) return false;

  const { error: updateError } = await admin.from('conversations').update({
    last_message_preview: (action.body ?? '').slice(0, 240),
    last_message_at: createdAt,
    service_window_expires_at: new Date(new Date(createdAt).getTime() + 24 * 60 * 60 * 1000).toISOString(),
    needs_response: true,
    unread_count: (conversation.unread_count ?? 0) + 1,
    updated_at: new Date().toISOString(),
  }).eq('id', conversation.id).eq('tenant_id', tenantId);
  if (updateError) throw new Error('Message was saved but conversation status could not be updated.');
  return true;
}

async function persistStatus(admin: ReturnType<typeof adminClient>, tenantId: string, action: NormalizedWebhookAction) {
  if (!action.wamid || !action.status || !MESSAGE_STATUSES.has(action.status)) return;
  const previousStates: Record<string, string[]> = {
    sent: ['queued'],
    delivered: ['queued', 'sent'],
    read: ['queued', 'sent', 'delivered'],
    failed: ['queued', 'sent'],
  };
  const { error } = await admin.from('messages').update({ delivery_status: action.status })
    .eq('tenant_id', tenantId).eq('wamid', action.wamid).in('delivery_status', previousStates[action.status]);
  if (error) throw new Error('Could not update WhatsApp message delivery status.');
}

export async function GET(request: Request, { params }: { params: Promise<{ tenantSlug: string }> }) {
  const { tenantSlug } = await params;
  try {
    const tenant = await loadTenant(tenantSlug);
    if (!tenant) return textResponse('Webhook tenant not found.', 404);
    const url = new URL(request.url);
    const token = decrypt(tenant.encrypted_verify_token, tenant.verify_token_iv, tenant.verify_token_auth_tag, tenant.token_key_version);
    const challenge = verifyWebhookChallenge(
      url.searchParams.get('hub.mode') ?? undefined,
      url.searchParams.get('hub.verify_token') ?? undefined,
      url.searchParams.get('hub.challenge') ?? undefined,
      token,
    );
    if (!challenge) return textResponse('Webhook verification failed.', 403);

    let subscribed = false;
    try {
      const accessToken = decrypt(tenant.encrypted_access_token, tenant.token_iv, tenant.token_auth_tag, tenant.token_key_version);
      const version = process.env.META_GRAPH_API_VERSION || 'v25.0';
      const response = await fetch(`${GRAPH_ORIGIN}/${version}/${encodeURIComponent(tenant.waba_id)}/subscribed_apps`, {
        method: 'POST', headers: { Authorization: `Bearer ${accessToken}` }, cache: 'no-store',
      });
      const result = await response.json().catch(() => ({})) as { success?: boolean };
      subscribed = response.ok && result.success === true;
    } catch {
      subscribed = false;
    }

    const admin = adminClient();
    await admin.from('whatsapp_integrations').update({
      webhook_subscribed: subscribed,
      health_status: subscribed ? 'healthy' : 'degraded',
      last_health_check_at: new Date().toISOString(),
      ...(subscribed ? { walkthrough_completed: true } : {}),
    }).eq('tenant_id', tenant.tenant_id);
    return textResponse(challenge);
  } catch {
    return textResponse('Webhook verification is temporarily unavailable.', 503);
  }
}

export async function POST(request: Request, { params }: { params: Promise<{ tenantSlug: string }> }) {
  const { tenantSlug } = await params;
  const declaredLength = Number(request.headers.get('content-length') ?? 0);
  if (declaredLength > MAX_WEBHOOK_BYTES) return NextResponse.json({ error: 'Webhook payload is too large.' }, { status: 413 });

  try {
    const tenant = await loadTenant(tenantSlug);
    if (!tenant) return NextResponse.json({ error: 'Webhook tenant not found.' }, { status: 404 });
    const rawBody = Buffer.from(await request.arrayBuffer());
    if (rawBody.byteLength > MAX_WEBHOOK_BYTES) return NextResponse.json({ error: 'Webhook payload is too large.' }, { status: 413 });
    const appSecret = decrypt(tenant.encrypted_app_secret, tenant.app_secret_iv, tenant.app_secret_auth_tag, tenant.token_key_version);
    if (!verifyWebhookSignature(rawBody, request.headers.get('x-hub-signature-256') ?? undefined, appSecret)) {
      return NextResponse.json({ error: 'Invalid webhook signature.' }, { status: 401 });
    }

    let body: { object?: string; entry?: Array<{ id?: string; changes?: Array<{ field?: string; value?: Record<string, unknown> }> }> };
    try { body = JSON.parse(rawBody.toString('utf8')) as typeof body; }
    catch { return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 }); }
    if (body.object !== 'whatsapp_business_account') return NextResponse.json({ ok: true, ignored: true });

    const admin = adminClient();
    let processed = 0;
    let deduplicated = 0;
    for (const entry of body.entry ?? []) {
      if (entry.id && entry.id !== tenant.waba_id) continue;
      for (const change of entry.changes ?? []) {
        const actions = normalizeMetaWebhookEntry(change.field ?? 'unknown', change.value ?? {})
          .filter(action => action.phoneNumberId === tenant.phone_number_id);
        for (const action of actions) {
          if (action.kind === 'inbound_message') {
            if (await persistInboundMessage(admin, tenant.tenant_id, action)) processed += 1;
            else deduplicated += 1;
          } else if (action.kind === 'status_update') {
            await persistStatus(admin, tenant.tenant_id, action);
            processed += 1;
          } else {
            processed += 1;
          }
        }
      }
    }
    return NextResponse.json({ ok: true, processed, deduplicated }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('WhatsApp webhook processing failed', error instanceof Error ? error.message : 'unknown error');
    return NextResponse.json({ error: 'Could not process the WhatsApp webhook.' }, { status: 500 });
  }
}
