/**
 * Novera Multi-Tenant WhatsApp Webhook & Walkthrough Provisioning Server
 * Zero global Meta secrets required in .env!
 * Every tenant supplies their own Meta App ID, App Secret, Verify Token,
 * WABA ID, Phone Number ID, Catalog ID, and Access Token — encrypted at rest
 * with AES-256-GCM (TOKEN_ENCRYPTION_KEY) and verified per tenant slug.
 *
 * Run with: npm run server
 *
 * Endpoints:
 *   GET  /api/health                                  Safe env readiness (no secret values)
 *   POST /api/integrations/whatsapp/provision         Generate verify token + encrypt client secrets
 *   POST /api/integrations/whatsapp/verify            Verify tenant credentials against Meta Graph API
 *   GET  /api/webhooks/whatsapp/:tenantSlug           Meta GET verification challenge (per tenant)
 *   POST /api/webhooks/whatsapp/:tenantSlug           HMAC-SHA256 verified webhook using tenant App Secret
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { URL } from 'node:url';
import { decryptTenantToken, encryptTenantToken, type EncryptedSecret } from './crypto.ts';
import {
  REQUIRED_WEBHOOK_FIELDS,
  normalizeMetaWebhookEntry,
  verifyWebhookChallenge,
  verifyWebhookSignature,
} from './metaWebhook.ts';

function loadDotEnv(filePath: string): void {
  if (!fs.existsSync(filePath)) return;
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const rawVal = trimmed.slice(eq + 1).trim();
    const value = rawVal.replace(/^['"]|['"]$/g, '');
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

loadDotEnv(path.resolve(process.cwd(), '.env'));

const PORT = Number(process.env.PORT ?? 3001);
const GRAPH_VERSION = process.env.META_GRAPH_API_VERSION || 'v25.0';
const ALLOWED_ORIGIN = process.env.CORS_ALLOWED_ORIGIN || 'http://localhost:5173';
const PUBLIC_BASE_URL = (process.env.WEBHOOK_PUBLIC_BASE_URL || `http://localhost:${PORT}`).replace(/\/$/, '');

interface StoredTenantWebhookRecord {
  tenantId: string;
  tenantSlug: string;
  metaAppId: string;
  phoneNumberId: string;
  wabaId: string;
  metaCatalogId: string;
  encryptedAccessToken: EncryptedSecret;
  encryptedAppSecret: EncryptedSecret;
  encryptedVerifyToken: EncryptedSecret;
  updatedAt: string;
}

// In-memory store for local testing (replace with Supabase `whatsapp_integrations` lookup in production)
const tenantRegistry = new Map<string, StoredTenantWebhookRecord>();
const seenWamids = new Set<string>();

function sendJson(res: http.ServerResponse, status: number, payload: unknown): void {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': ALLOWED_ORIGIN,
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,X-Hub-Signature-256',
  });
  res.end(JSON.stringify(payload, null, 2));
}

function readRawBody(req: http.IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function envStatus() {
  const keys = [
    'TOKEN_ENCRYPTION_KEY',
    'SUPABASE_URL',
    'SUPABASE_SECRET_KEY',
    'GOOGLE_CLIENT_ID',
    'GOOGLE_CLIENT_SECRET',
    'OPENAI_API_KEY',
    'GEMINI_API_KEY',
    'ANTHROPIC_API_KEY',
    'CLOUDINARY_CLOUD_NAME',
    'CLOUDINARY_API_KEY',
    'CLOUDINARY_API_SECRET',
  ] as const;
  return Object.fromEntries(keys.map((k) => [k, Boolean(process.env[k]?.trim())]));
}

function resolveWebhookSlug(pathname: string): string | null {
  const match = pathname.match(/^\/api\/webhooks\/whatsapp\/([a-z0-9-]+)$/i);
  return match ? match[1].toLowerCase() : null;
}

async function loadTenantWebhookRecord(slug: string): Promise<StoredTenantWebhookRecord | null> {
  const supabaseUrl = process.env.SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!supabaseUrl || !secretKey) return null;
  const query = new URL('/rest/v1/whatsapp_integrations', supabaseUrl);
  query.searchParams.set('webhook_slug', `eq.${slug}`);
  query.searchParams.set('select', 'tenant_id,webhook_slug,meta_app_id,phone_number_id,waba_id,meta_catalog_id,encrypted_access_token,token_iv,token_auth_tag,encrypted_app_secret,app_secret_iv,app_secret_auth_tag,encrypted_verify_token,verify_token_iv,verify_token_auth_tag,token_key_version');
  const response = await fetch(query, { headers: { apikey: secretKey }, cache: 'no-store' });
  if (!response.ok) return null;
  const rows = await response.json() as Array<Record<string, string | number>>;
  const row = rows[0];
  if (!row) return null;
  return {
    tenantId: String(row.tenant_id),
    tenantSlug: String(row.webhook_slug),
    metaAppId: String(row.meta_app_id),
    phoneNumberId: String(row.phone_number_id),
    wabaId: String(row.waba_id),
    metaCatalogId: String(row.meta_catalog_id),
    encryptedAccessToken: { ciphertext: String(row.encrypted_access_token), iv: String(row.token_iv), authTag: String(row.token_auth_tag), keyVersion: Number(row.token_key_version), hint: '' },
    encryptedAppSecret: { ciphertext: String(row.encrypted_app_secret), iv: String(row.app_secret_iv), authTag: String(row.app_secret_auth_tag), keyVersion: Number(row.token_key_version), hint: '' },
    encryptedVerifyToken: { ciphertext: String(row.encrypted_verify_token), iv: String(row.verify_token_iv), authTag: String(row.verify_token_auth_tag), keyVersion: Number(row.token_key_version), hint: '' },
    updatedAt: new Date().toISOString(),
  };
}

async function persistInboundMessage(tenantId: string, action: NormalizedWebhookAction): Promise<boolean> {
  const supabaseUrl = process.env.SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!supabaseUrl || !secretKey || !action.conversationKey || !action.wamid) throw new Error('Webhook storage is not configured or Meta message identifiers are missing.');
  const api = new URL('/rest/v1/', supabaseUrl);
  const headers = { apikey: secretKey, 'Content-Type': 'application/json' };
  const waId = action.conversationKey;
  const contactResponse = await fetch(new URL('contacts?on_conflict=tenant_id%2Cwa_id', api), {
    method: 'POST', headers: { ...headers, Prefer: 'resolution=merge-duplicates,return=representation' },
    body: JSON.stringify({ tenant_id: tenantId, wa_id: waId, full_name: waId }),
  });
  if (!contactResponse.ok) throw new Error(`Contact upsert failed (HTTP ${contactResponse.status}).`);
  const contacts = await contactResponse.json() as Array<{ id: string }>;
  const contactId = contacts[0]?.id;
  if (!contactId) throw new Error('Supabase did not return the contact ID.');

  const conversationsUrl = new URL('conversations', api);
  conversationsUrl.searchParams.set('tenant_id', `eq.${tenantId}`);
  conversationsUrl.searchParams.set('contact_id', `eq.${contactId}`);
  conversationsUrl.searchParams.set('select', 'id,unread_count');
  conversationsUrl.searchParams.set('order', 'last_message_at.desc');
  conversationsUrl.searchParams.set('limit', '1');
  const conversationResponse = await fetch(conversationsUrl, { headers, cache: 'no-store' });
  if (!conversationResponse.ok) throw new Error(`Conversation lookup failed (HTTP ${conversationResponse.status}).`);
  let conversations = await conversationResponse.json() as Array<{ id: string; unread_count: number }>;
  if (!conversations[0]) {
    const createResponse = await fetch(new URL('conversations', api), {
      method: 'POST', headers: { ...headers, Prefer: 'return=representation' },
      body: JSON.stringify({ tenant_id: tenantId, contact_id: contactId, mode: 'copilot', needs_response: true }),
    });
    if (!createResponse.ok) throw new Error(`Conversation creation failed (HTTP ${createResponse.status}).`);
    conversations = await createResponse.json() as Array<{ id: string; unread_count: number }>;
  }
  const conversation = conversations[0];
  if (!conversation?.id) throw new Error('Supabase did not return the conversation ID.');

  const allowedTypes = new Set(['text', 'image', 'document', 'audio', 'interactive', 'order']);
  const messageType = action.messageType && allowedTypes.has(action.messageType) ? action.messageType : 'text';
  const parsedTimestamp = action.timestamp ? Number(action.timestamp) : NaN;
  const createdAt = Number.isFinite(parsedTimestamp) ? new Date(parsedTimestamp * 1000).toISOString() : new Date().toISOString();
  const messageResponse = await fetch(new URL('messages?on_conflict=wamid', api), {
    method: 'POST', headers: { ...headers, Prefer: 'resolution=ignore-duplicates,return=representation' },
    body: JSON.stringify({ tenant_id: tenantId, conversation_id: conversation.id, wamid: action.wamid, sender_type: 'customer', source: 'whatsapp_cloud', message_type: messageType, body: action.body ?? `[${messageType}]`, created_at: createdAt }),
  });
  if (!messageResponse.ok) throw new Error(`Message insert failed (HTTP ${messageResponse.status}).`);
  const inserted = await messageResponse.json() as Array<{ id: string }>;
  if (!inserted.length) return false;

  const updateUrl = new URL('conversations', api);
  updateUrl.searchParams.set('id', `eq.${conversation.id}`);
  updateUrl.searchParams.set('tenant_id', `eq.${tenantId}`);
  const updateResponse = await fetch(updateUrl, {
    method: 'PATCH', headers: { ...headers, Prefer: 'return=minimal' },
    body: JSON.stringify({ last_message_preview: (action.body ?? '').slice(0, 240), last_message_at: createdAt, service_window_expires_at: new Date(new Date(createdAt).getTime() + 24 * 60 * 60 * 1000).toISOString(), needs_response: true, unread_count: (conversation.unread_count ?? 0) + 1, updated_at: new Date().toISOString() }),
  });
  if (!updateResponse.ok) throw new Error(`Conversation update failed (HTTP ${updateResponse.status}).`);
  return true;
}

async function persistMessageStatus(tenantId: string, action: NormalizedWebhookAction): Promise<void> {
  const supabaseUrl = process.env.SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!supabaseUrl || !secretKey || !action.wamid || !action.status) return;
  const url = new URL('/rest/v1/messages', supabaseUrl);
  url.searchParams.set('tenant_id', `eq.${tenantId}`);
  url.searchParams.set('wamid', `eq.${action.wamid}`);
  const response = await fetch(url, {
    method: 'PATCH', headers: { apikey: secretKey, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify({ delivery_status: action.status }),
  });
  if (!response.ok) throw new Error(`Message status update failed (HTTP ${response.status}).`);
}

const server = http.createServer(async (req, res) => {
  const method = req.method ?? 'GET';
  const reqUrl = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
  const pathname = reqUrl.pathname;

  if (method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': ALLOWED_ORIGIN,
      'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type,X-Hub-Signature-256',
    });
    res.end();
    return;
  }

  // Health & safe config checklist (zero global Meta secrets required)
  if (method === 'GET' && (pathname === '/health' || pathname === '/api/health')) {
    sendJson(res, 200, {
      ok: true,
      service: 'novera-webhook-server',
      architecture: 'per-tenant-byo-meta-app',
      graphApiVersion: GRAPH_VERSION,
      requiredWebhookFields: REQUIRED_WEBHOOK_FIELDS,
      webhookCallbackTemplate: `${PUBLIC_BASE_URL}/api/webhooks/whatsapp/:tenantSlug`,
      configured: envStatus(),
      registeredTenants: tenantRegistry.size,
    });
    return;
  }

  if (method === 'POST' && ['/api/integrations/whatsapp/provision', '/api/integrations/whatsapp/verify'].includes(pathname)) {
    sendJson(res, 410, { error: 'Legacy unauthenticated credential endpoints are disabled. Use the authenticated Next.js onboarding flow.' });
    return;
  }

  // Provision per-tenant encrypted credentials + unique webhook URL & verify token
  if (method === 'POST' && pathname === '/api/integrations/whatsapp/provision') {
    try {
      const raw = await readRawBody(req);
      const body = JSON.parse(raw.toString('utf8')) as {
        tenantSlug?: string;
        metaAppId?: string;
        appSecret?: string;
        wabaId?: string;
        phoneNumberId?: string;
        metaCatalogId?: string;
        accessToken?: string;
        verifyToken?: string;
      };

      const slug = body.tenantSlug?.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-');
      if (!slug || !body.metaAppId || !body.appSecret || !body.accessToken || !body.phoneNumberId) {
        sendJson(res, 400, {
          ok: false,
          error: 'tenantSlug, metaAppId, appSecret, phoneNumberId, and accessToken are required.',
        });
        return;
      }

      const verifyToken = body.verifyToken?.trim() || `nvr_${crypto.randomBytes(18).toString('hex')}`;
      const encryptedAccessToken = encryptTenantToken(body.accessToken);
      const encryptedAppSecret = encryptTenantToken(body.appSecret);
      const encryptedVerifyToken = encryptTenantToken(verifyToken);

      tenantRegistry.set(slug, {
        tenantSlug: slug,
        metaAppId: body.metaAppId.trim(),
        phoneNumberId: body.phoneNumberId.trim(),
        wabaId: (body.wabaId ?? '').trim(),
        metaCatalogId: (body.metaCatalogId ?? '').trim(),
        encryptedAccessToken,
        encryptedAppSecret,
        encryptedVerifyToken,
        updatedAt: new Date().toISOString(),
      });

      sendJson(res, 200, {
        ok: true,
        tenantSlug: slug,
        webhookCallbackUrl: `${PUBLIC_BASE_URL}/api/webhooks/whatsapp/${slug}`,
        verifyTokenOnce: verifyToken, // Display once during walkthrough; DB stores encrypted copy only
        hints: {
          accessToken: encryptedAccessToken.hint,
          appSecret: encryptedAppSecret.hint,
          verifyToken: encryptedVerifyToken.hint,
        },
        encryptedEnvelopeReadyForSupabase: true,
      });
    } catch (err) {
      sendJson(res, 400, { ok: false, error: err instanceof Error ? err.message : 'Provisioning failed' });
    }
    return;
  }

  // Per-tenant Meta Webhook GET verification challenge
  const webhookSlug = resolveWebhookSlug(pathname);
  if (method === 'GET' && webhookSlug) {
    const tenantRecord = await loadTenantWebhookRecord(webhookSlug);
    if (!tenantRecord) {
      sendJson(res, 404, { error: `No WhatsApp integration registered for tenant "${webhookSlug}".` });
      return;
    }
    const mode = reqUrl.searchParams.get('hub.mode') ?? undefined;
    const token = reqUrl.searchParams.get('hub.verify_token') ?? undefined;
    const challenge = reqUrl.searchParams.get('hub.challenge') ?? undefined;
    const decryptedVerifyToken = decryptTenantToken(tenantRecord.encryptedVerifyToken);
    const verified = verifyWebhookChallenge(mode, token, challenge, decryptedVerifyToken);
    if (verified) {
      const supabaseUrl = process.env.SUPABASE_URL;
      const secretKey = process.env.SUPABASE_SECRET_KEY;
      let accountSubscribed = false;
      try {
        const decryptedAccessToken = decryptTenantToken(tenantRecord.encryptedAccessToken);
        const subscriptionResponse = await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${encodeURIComponent(tenantRecord.wabaId)}/subscribed_apps`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${decryptedAccessToken}` },
          cache: 'no-store',
        });
        const subscription = await subscriptionResponse.json() as { success?: boolean; error?: { message?: string } };
        accountSubscribed = subscriptionResponse.ok && subscription.success === true;
        if (!accountSubscribed) console.error('Meta WABA subscription failed', subscription.error?.message ?? `HTTP ${subscriptionResponse.status}`);
      } catch (error) {
        console.error('Meta WABA subscription failed', error instanceof Error ? error.message : 'unknown error');
      }
      if (supabaseUrl && secretKey) {
        await fetch(`${supabaseUrl}/rest/v1/whatsapp_integrations?webhook_slug=eq.${encodeURIComponent(webhookSlug)}`, {
          method: 'PATCH',
          headers: { apikey: secretKey, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
          body: JSON.stringify({
            webhook_subscribed: accountSubscribed,
            health_status: accountSubscribed ? 'healthy' : 'degraded',
            last_health_check_at: new Date().toISOString(),
            ...(accountSubscribed ? { walkthrough_completed: true } : {}),
          }),
        });
      }
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end(verified);
      return;
    }
    sendJson(res, 403, { error: 'Webhook verification failed for this tenant.' });
    return;
  }

  // Per-tenant Meta Webhook POST ingestion (verified against THAT tenant's encrypted App Secret)
  if (method === 'POST' && webhookSlug) {
    const tenantRecord = await loadTenantWebhookRecord(webhookSlug);
    if (!tenantRecord) {
      sendJson(res, 404, { error: `No WhatsApp integration registered for tenant "${webhookSlug}".` });
      return;
    }
    const rawBody = await readRawBody(req);
    const sig = req.headers['x-hub-signature-256'];
    const signatureHeader = Array.isArray(sig) ? sig[0] : sig;
    const decryptedAppSecret = decryptTenantToken(tenantRecord.encryptedAppSecret);

    if (!verifyWebhookSignature(rawBody, signatureHeader, decryptedAppSecret)) {
      sendJson(res, 401, { error: 'Invalid X-Hub-Signature-256 signature for tenant.' });
      return;
    }

    let body: { object?: string; entry?: Array<{ id?: string; changes?: Array<{ field?: string; value?: Record<string, unknown> }> }> };
    try {
      body = JSON.parse(rawBody.toString('utf8'));
    } catch {
      sendJson(res, 400, { error: 'Invalid JSON payload.' });
      return;
    }

    if (body.object !== 'whatsapp_business_account') {
      sendJson(res, 200, { ignored: true });
      return;
    }

    let processed = 0;
    let deduplicated = 0;
    for (const entry of body.entry ?? []) {
      if (entry.id && entry.id !== tenantRecord.wabaId) continue;
      for (const change of entry.changes ?? []) {
        const field = change.field ?? 'unknown';
        const actions = normalizeMetaWebhookEntry(field, change.value ?? {}).filter(action => action.phoneNumberId === tenantRecord.phoneNumberId);
        for (const action of actions) {
          if (action.wamid) {
            const key = `${webhookSlug}:${action.kind}:${action.wamid}:${action.status ?? ''}`;
            if (seenWamids.has(key)) {
              deduplicated++;
              continue;
            }
            seenWamids.add(key);
          }
          if (action.kind === 'inbound_message') {
            try {
              if (await persistInboundMessage(tenantRecord.tenantId, action)) processed++;
              else deduplicated++;
            } catch (error) {
              console.error('Inbound WhatsApp message persistence failed', error instanceof Error ? error.message : 'unknown error');
              sendJson(res, 500, { error: 'Could not persist WhatsApp message.' });
              return;
            }
          } else if (action.kind === 'status_update') {
            try {
              await persistMessageStatus(tenantRecord.tenantId, action);
              processed++;
            } catch (error) {
              console.error('WhatsApp message status persistence failed', error instanceof Error ? error.message : 'unknown error');
            }
          } else {
            processed++;
          }
        }
      }
    }

    sendJson(res, 200, { ok: true, tenantSlug: webhookSlug, processed, deduplicated });
    return;
  }

  // Verify tenant Cloud API phone number against Meta Graph API
  if (method === 'POST' && pathname === '/api/integrations/whatsapp/verify') {
    try {
      const raw = await readRawBody(req);
      const { phoneNumberId, accessToken } = JSON.parse(raw.toString('utf8')) as {
        phoneNumberId?: string;
        accessToken?: string;
      };
      if (!phoneNumberId || !accessToken) {
        sendJson(res, 400, { ok: false, error: 'phoneNumberId and accessToken are required.' });
        return;
      }
      const metaUrl = `https://graph.facebook.com/${GRAPH_VERSION}/${encodeURIComponent(
        phoneNumberId
      )}?fields=id,display_phone_number,verified_name,quality_rating`;
      const response = await fetch(metaUrl, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const data = await response.json();
      sendJson(res, response.ok ? 200 : 502, { ok: response.ok, graphApiVersion: GRAPH_VERSION, meta: data });
    } catch (err) {
      sendJson(res, 502, { ok: false, error: err instanceof Error ? err.message : 'Graph API verification failed' });
    }
    return;
  }

  sendJson(res, 404, { error: 'Not found' });
});

server.listen(PORT, () => {
  console.log(`novera multi-tenant webhook server listening on http://localhost:${PORT} (Graph API ${GRAPH_VERSION})`);
});
