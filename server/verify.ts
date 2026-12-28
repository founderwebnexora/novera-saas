/**
 * Server-side security, per-tenant webhook, catalog, lock & booking verification.
 * Run with: npm run server:check
 */
import crypto from 'node:crypto';
import { encryptTenantToken, decryptTenantToken } from './crypto.ts';
import {
  REQUIRED_WEBHOOK_FIELDS,
  normalizeMetaWebhookEntry,
  verifyWebhookChallenge,
  verifyWebhookSignature,
} from './metaWebhook.ts';
import { buildMetaProductMessages } from './metaCatalog.ts';
import { ConversationLockManager } from './conversationLock.ts';
import { hasBookingConflict } from './bookingEngine.ts';

process.env.TOKEN_ENCRYPTION_KEY = crypto.randomBytes(32).toString('hex');

const tenantAppSecret = 'tenant_a_app_secret_sample_999';
const tenantVerifyToken = 'nvr_tenant_a_verify_token_123';

// 1. Encryption at rest roundtrip (AES-256-GCM) for access token AND app secret
const sampleToken = 'EAAGm0PX4ZCpsBA_sample_token_9xQ2';
const encToken = encryptTenantToken(sampleToken);
const encSecret = encryptTenantToken(tenantAppSecret);
if (decryptTenantToken(encToken) !== sampleToken) throw new Error('Token decrypt mismatch');
if (decryptTenantToken(encSecret) !== tenantAppSecret) throw new Error('App secret decrypt mismatch');
if (encToken.ciphertext.includes(sampleToken)) throw new Error('Plaintext leaked in ciphertext');

// 2. Per-tenant webhook GET verification challenge
if (verifyWebhookChallenge('subscribe', tenantVerifyToken, 'CHAL_123', tenantVerifyToken) !== 'CHAL_123') {
  throw new Error('Per-tenant webhook challenge verification failed');
}
if (verifyWebhookChallenge('subscribe', 'other_tenant_token', 'CHAL_123', tenantVerifyToken) !== null) {
  throw new Error('Cross-tenant verify token was accepted');
}

// 3. Per-tenant webhook POST HMAC-SHA256 verification
const raw = JSON.stringify({ object: 'whatsapp_business_account', entry: [] });
const sig = `sha256=${crypto.createHmac('sha256', tenantAppSecret).update(raw).digest('hex')}`;
if (!verifyWebhookSignature(raw, sig, tenantAppSecret)) throw new Error('Valid tenant signature rejected');
if (verifyWebhookSignature(raw, sig, 'wrong_tenant_secret')) throw new Error('Wrong tenant secret accepted');

// 4. Coexistence webhook fields (send, edit, revoke, history, app_state_sync)
if (!REQUIRED_WEBHOOK_FIELDS.includes('smb_message_echoes')) {
  throw new Error('Missing smb_message_echoes field');
}
const echoes = normalizeMetaWebhookEntry('smb_message_echoes', {
  metadata: { phone_number_id: '12345' },
  message_echoes: [
    { id: 'wamid.echo1', to: '919876543210', type: 'text', text: { body: 'On my way' } },
    { id: 'wamid.edit1', to: '919876543210', edit: { original_message_id: 'wamid.echo1' }, text: { body: 'Updated ETA' } },
    { id: 'wamid.rev1', to: '919876543210', revoke: { original_message_id: 'wamid.echo1' } },
  ],
});
if (echoes[0]?.kind !== 'mobile_echo' || echoes[0]?.forceMode !== 'human_only') {
  throw new Error('Mobile echo did not force human_only');
}
if (echoes[1]?.kind !== 'mobile_echo_edit') throw new Error('Mobile echo edit failed');
if (echoes[2]?.kind !== 'mobile_echo_revoke') throw new Error('Mobile echo revoke failed');
if (normalizeMetaWebhookEntry('history', {})[0]?.kind !== 'history_sync') throw new Error('history sync failed');
if (normalizeMetaWebhookEntry('smb_app_state_sync', {})[0]?.kind !== 'app_state_sync') {
  throw new Error('smb_app_state_sync failed');
}

// 5. Status pricing category (per-message billing model)
const statusEvents = normalizeMetaWebhookEntry('messages', {
  statuses: [{ id: 'wamid.1', status: 'delivered', pricing: { category: 'utility', billable: true } }],
});
if (statusEvents[0]?.pricingCategory !== 'utility' || !statusEvents[0]?.isBillable) {
  throw new Error('Status pricing normalization failed');
}

// 6. Meta Catalog interactive message builder (1-message default)
const msgs = buildMetaProductMessages({
  catalogId: 'cat_123',
  recipientWaId: '919876543210',
  products: [
    {
      retailerId: 'SKU-1',
      name: 'Oud Royal 100ml',
      description: 'Woody amber extrait.',
      category: 'Extrait',
      priceAmount: 4200,
      currency: 'INR',
      availability: 'in stock',
      imageUrl: 'https://example.com/oud.jpg',
    },
  ],
  bodyExplanation: 'Matches your preference for long-lasting woody fragrances.',
  followUpQuestion: 'Would you like to book a scent tasting session?',
  deliveryMode: 'single_interactive',
});
if (msgs.length !== 1) throw new Error('Expected 1 interactive message in default mode');

// 7. Concurrency lock
const locks = new ConversationLockManager();
if (!locks.acquire('c1', 'ai:worker', 'draft')) throw new Error('First lock failed');
if (locks.acquire('c1', 'agent:1', 'reply')) throw new Error('Second lock should have been blocked');
locks.release('c1', 'ai:worker');
if (!locks.acquire('c1', 'agent:1', 'reply')) throw new Error('Lock after release failed');

// 8. Booking conflict guard
const conflict = hasBookingConflict(
  { calendarId: 'cal1', startsAtIso: '2026-12-23T10:20:00Z', endsAtIso: '2026-12-23T10:50:00Z', status: 'pending' },
  [{ calendarId: 'cal1', startsAtIso: '2026-12-23T10:00:00Z', endsAtIso: '2026-12-23T10:30:00Z', status: 'confirmed' }]
);
if (!conflict) throw new Error('Expected overlap conflict to be detected');

console.log('✓ All Novera per-tenant security, webhook & domain checks passed.');

const [mobilePhoto]=normalizeMetaWebhookEntry('smb_message_echoes',{metadata:{phone_number_id:'12345'},message_echoes:[{id:'wamid.photo',from:'111111111',to:'222222222',type:'image',image:{id:'2345',caption:'Mobile caption'}}]});
if(mobilePhoto.kind!=='mobile_echo'||mobilePhoto.conversationKey!=='222222222'||mobilePhoto.attachment?.media_id!=='2345'||mobilePhoto.body!=='Mobile caption'||mobilePhoto.forceMode!=='human_only')throw Error('Mobile attachment routing failed');
