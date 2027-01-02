import assert from 'node:assert/strict';
import { encryptTenantToken } from './crypto.ts';
import { deliverInbound } from '../src/app/api/worker/reply.ts';
import { database } from '../src/lib/backend.ts';
import { POST } from '../src/app/api/worker/route.ts';
import { profile, capabilities } from '../src/lib/business.ts';
import { randomBytes } from 'node:crypto';
const t = crypto.randomUUID(),
  c = crypto.randomUUID(),
  mid = crypto.randomUUID(),
  job = crypto.randomUUID(),
  lease = crypto.randomUUID();
const secret = randomBytes(24).toString('hex');
Object.assign(process.env, {
  TOKEN_ENCRYPTION_KEY: randomBytes(32).toString('hex'),
  SUPABASE_URL: 'https://fixture.invalid',
  SUPABASE_SECRET_KEY: 'test',
  OPENAI_API_KEY: 'test',
  ENABLE_AUTOPILOT: 'true',
  CRON_SECRET: secret,
  WHATSAPP_VERIFIED_CATALOGS: t + ':1234:1235',
});
const key = encryptTenantToken('only-this-tenant-credential');
const published = {
  ...profile('Example', 'Retail'),
  goals: capabilities,
  privateField: 'private-test-value',
};
const session = crypto.randomUUID();
let inboundLease = null,
  sends = 0;
let typing = [];
let demo = false,
  expired = false;
let clarification = false,
  previousTurn = false,
  reservedTurn,
  teamPending;
let mode = 'normal',
  human = false,
  reply = 'One black shirt for ₹500.',
  products = [1],
  ask = 'Black shirts?',
  events = [],
  block = false;
const ok = (data) => Response.json(data);
globalThis.fetch = async (source, init) => {
  const u = new URL(source);
  const path = u.pathname.split('/').at(-1);
  events.push(path);
  const b = init.body ? JSON.parse(init.body) : {};
  if (u.hostname === 'api.openai.com') {
    assert.match(b.instructions, /Speak for the business/);
    assert.match(b.instructions, /Platform safeguards take priority/);
    if (ask === 'Which AI agent do you offer?') {
      assert.equal(JSON.parse(b.input).catalogue[0].name, 'Black shirt');
      assert.ok(!init.body.includes('this-tenant-shirt'));
    }
    assert.equal(b.model, 'gpt-6-luna');
    assert.equal(b.store, false);
    assert.equal(b.reasoning.effort, 'none');
    assert.ok(!init.body.includes('only-this-tenant-credential'));
    assert.ok(!init.body.includes('private-test-value'));
    if (demo) {
      assert.deepEqual(JSON.parse(b.input).messages, ['customer: Earlier question', 'customer: ' + ask]);
      assert.ok(!init.body.includes('another-session'));
      assert.equal(JSON.parse(b.input).business.industry, 'Clinic');
    }
    if (mode === 'limited') assert.ok(!JSON.parse(b.input).business.goals.includes('Collect order requests'));
    return ok({
      status: 'completed',
      output: [
        {
          type: 'message',
          content: [
            { type: 'output_text', text: JSON.stringify({ reply, products, clarification, handoff: false }) },
          ],
        },
      ],
    });
  }
  if (u.hostname === 'graph.facebook.com') {
    if (b.typing_indicator) {
      events.pop();
      typing.push([u.pathname.endsWith('/1234/messages'), new Headers(init.headers).get('authorization'), b]);
      throw Error('Simulated typing outage');
    }
    sends++;
    assert.equal(b.to, '919999999999');
    assert.equal(new Headers(init.headers).get('authorization'), 'Bearer only-this-tenant-credential');
    assert.ok(u.pathname.endsWith('/1234/messages'));
    assert.ok(events.includes('reserve_reply') || events.includes('reserve_assistant_turn'));
    if (reservedTurn) {
      assert.equal(b.type, 'text');
      assert.equal(
        b.text.body,
        reservedTurn === 'handoff' ? 'I’m passing this to our team so they can help you here.' : reply,
      );
    } else if (demo) assert.deepEqual(b.text, { body: reply });
    else if (ask === 'catalogue') assert.equal(b.interactive.type, 'catalog_message');
    else assert.equal(b.interactive.action.product_retailer_id, 'this-tenant-shirt');
    return ok({ messages: [{ id: 'receipt' }] });
  }
  assert.equal(u.hostname, 'fixture.invalid');
  if (path === 'messages' && u.searchParams.has('wamid')) {
    assert.equal(u.searchParams.get('tenant_id'), 'eq.' + t);
    assert.equal(u.searchParams.get('sender_type'), 'eq.customer');
    return ok([{ id: mid }]);
  }
  if (path === 'background_jobs' && u.searchParams.has('job_type')) {
    assert.equal(u.searchParams.get('tenant_id'), 'eq.' + t);
    assert.equal(u.searchParams.get('message_id'), 'eq.' + mid);
    assert.equal(u.searchParams.get('job_type'), 'eq.reply');
    if (init.method === 'GET')
      return ok([
        { id: job, attempts: 0, max_attempts: 5, status: 'queued', next_retry_at: new Date().toISOString() },
      ]);
    assert.equal(u.searchParams.get('status'), 'eq.queued');
    assert.equal(u.searchParams.get('attempts'), 'eq.0');
    if (inboundLease) return ok([]);
    inboundLease = b.lease;
    return ok({
      tenant_id: t,
      conversation_id: c,
      id: job,
      message_id: mid,
      payload: {},
      created_at: new Date().toISOString(),
      max_attempts: 5,
      ...b,
    });
  }
  if (path === 'review_tick') return ok(0);
  if (path === 'claim_reply')
    return ok([
      {
        tenant_id: t,
        conversation_id: c,
        id: job,
        payload: demo ? { demo: session } : {},
        message_id: mid,
        lease,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        attempts: 1,
        max_attempts: 5,
      },
    ]);
  if (path === 'check_quota') return ok(true);
  if (path === 'reply_mode') {
    assert.equal(b.workspace, t);
    assert.equal(b.thread, c);
    return ok(mode);
  }
  if (path === 'search_products') {
    if (ask === 'Which AI agent do you offer?') return ok([]);
    assert.equal(b.workspace, t);
    assert.equal(b.catalog, '1235');
    return ok([
      { retailer_id: 'this-tenant-shirt', name: 'Black shirt', price_amount: 500, currency: 'INR' },
    ]);
  }
  if (path === 'reserve_reply' || path === 'reserve_assistant_turn') {
    reservedTurn = b.turn;
    assert.equal(b.token, inboundLease || lease);
    return ok(block ? null : 'outbound');
  }
  if (path === 'demo_sessions') {
    assert.equal(u.searchParams.get('id'), 'eq.' + session);
    assert.equal(u.searchParams.get('sender'), 'eq.919999999999');
    assert.ok(u.searchParams.has('expires_at'));
    return ok(expired ? [] : [{ id: session, industry: 'Clinic', language: 'English', business: 'Demo' }]);
  }
  if (path === 'background_jobs' && u.searchParams.has('message_id')) {
    assert.equal(u.searchParams.get('tenant_id'), 'eq.' + t);
    assert.equal(u.searchParams.get('conversation_id'), 'eq.' + c);
    assert.equal(u.searchParams.get('payload->>demo'), 'eq.' + session);
    return ok([{ message_id: mid }, { message_id: 'earlier' }]);
  }
  if (path === 'background_jobs') {
    if (!process.env.OPENAI_API_KEY) {
      assert.equal(b.status, 'retrying');
      assert.equal(b.last_error, 'Missing AI provider configuration');
      return ok(null);
    }
    assert.equal(b.last_error, null);
    assert.equal(b.status, 'succeeded');
    assert.equal(u.searchParams.get('lease'), 'eq.' + (inboundLease || lease));
    return ok(null);
  }
  if (init.method === 'POST') {
    assert.equal(b.tenant_id, t);
    return ok(null);
  }
  assert.equal(u.searchParams.get('tenant_id'), 'eq.' + t);
  if (init.method === 'PATCH') {
    if (path === 'conversations') teamPending = b.needs_response;
    return ok(null);
  }
  if (path === 'conversations')
    return ok({
      contacts: { wa_id: '919999999999' },
      tenants: { status: 'active' },
      needs_response: true,
      mode: human ? 'human_only' : 'autopilot',
      service_window_expires_at: new Date(Date.now() + 60000).toISOString(),
    });
  if (path === 'assistants')
    return ok([{ approved: 1, revision: 1, published, draft: published, deployment: 'autopilot' }]);
  if (path === 'messages') {
    assert.equal(u.searchParams.get('conversation_id'), 'eq.' + c);
    if (demo)
      return ok([
        { id: mid, body: ask, sender_type: 'customer', is_test: true },
        { id: 'earlier', body: 'Earlier question', sender_type: 'customer', is_test: true },
        { id: 'private', body: 'another-session', sender_type: 'customer', is_test: true },
      ]);
    return ok([
      { id: mid, wamid: 'wamid.fixture', body: ask, sender_type: 'customer', is_test: false },
      ...(previousTurn
        ? [
            {
              sender_type: 'ai',
              body: 'Which item?',
              metadata: { turn: 'clarification' },
              delivery_status: 'read',
            },
          ]
        : []),
    ]);
  }
  if (path === 'meta_catalog_cache') {
    assert.equal(u.searchParams.get('meta_catalog_id'), 'eq.1235');
    if (u.searchParams.get('limit') === '24') {
      assert.equal(u.searchParams.get('tenant_id'), 'eq.' + t);
      assert.equal(u.searchParams.get('availability'), 'eq.in stock');
      assert.equal(u.searchParams.get('last_sync_status'), 'eq.synced');
      assert.match(u.searchParams.get('meta_synced_at'), /^gt\./);
      assert.ok(u.searchParams.get('or').includes('inventory.gt.0'));
      return ok([
        { retailer_id: 'this-tenant-shirt', name: 'Black shirt', price_amount: 500, currency: 'INR' },
      ]);
    }
    return ok([{ retailer_id: 'this-tenant-shirt' }]);
  }
  if (path === 'whatsapp_integrations') {
    const data = {
      phone_number_id: '1234',
      meta_catalog_id: '1235',
      encrypted_access_token: key.ciphertext,
      token_iv: key.iv,
      token_auth_tag: key.authTag,
      token_key_version: 1,
    };
    return ok(u.searchParams.has('webhook_subscribed') ? [data] : data);
  }
  throw Error('Unexpected query ' + path);
};
async function run() {
  events = [];
  typing = [];
  reservedTurn = teamPending = undefined;
  const res = await POST(
    new Request('https://fixture.invalid/api/worker', { headers: { authorization: 'Bearer ' + secret } }),
  );
  assert.equal((await res.json()).status, 'succeeded', events.join(','));
  return events.includes('messages') && events.filter((x) => x === 'messages').length === 3;
}
delete process.env.OPENAI_API_KEY;
const missingKey = await POST(
  new Request('https://fixture.invalid/api/worker', {
    headers: { authorization: 'Bearer ' + secret },
  }),
);
assert.equal((await missingKey.json()).status, 'retrying');
assert.ok(!events.includes('reserve_reply'));
process.env.OPENAI_API_KEY = 'test';
assert.ok(await run());
assert.deepEqual(typing, [
  [
    true,
    'Bearer only-this-tenant-credential',
    {
      messaging_product: 'whatsapp',
      status: 'read',
      message_id: 'wamid.fixture',
      typing_indicator: { type: 'text' },
    },
  ],
]);
ask = 'Which AI agent do you offer?';
assert.ok(await run());
assert.ok(events.includes('responses'));
ask = 'Can I talk to an agent?';
assert.ok(await run());
assert.equal(reservedTurn, 'handoff');
assert.equal(teamPending, true);
assert.ok(!events.includes('responses') && !events.includes('reserve_reply'));
ask = 'That one';
reply = 'Which item do you mean?';
clarification = true;
assert.ok(await run());
assert.equal(reservedTurn, 'clarification');
assert.equal(teamPending, false);
previousTurn = true;
assert.ok(await run());
assert.equal(reservedTurn, 'handoff');
assert.equal(teamPending, true);
clarification = false;
reply = 'One black shirt for ₹500.';
ask = 'Black shirts?';
assert.ok(await run());
assert.equal(reservedTurn, undefined);
assert.equal(teamPending, false);
previousTurn = false;
mode = 'paused';
await run();
assert.equal(typing.length, 0);
assert.ok(!events.includes('responses') && !events.includes('reserve_reply'));
mode = 'drafts';
await run();
assert.ok(
  !events.includes('responses') && !events.includes('ai_suggestions') && !events.includes('reserve_reply'),
);
mode = 'limited';
assert.ok(await run());
mode = 'normal';
human = true;
await run();
assert.equal(typing.length, 0);
assert.ok(!events.includes('responses'));
human = false;
block = true;
assert.equal(await run(), false);
block = false;
ask = 'catalogue';
assert.ok(await run());
assert.ok(!events.includes('responses'));
ask = 'Black shirts?';
products = [999];
await run();
assert.ok(!events.includes('reserve_reply'));
process.env.NOVERA_DEMO_TENANT = t;
process.env.ENABLE_WHATSAPP_DEMO = 'false';
products = [1];
assert.ok(await run());
demo = true;
process.env.ENABLE_WHATSAPP_DEMO = 'false';
await run();
assert.ok(!events.includes('responses') && !events.includes('reserve_reply'));
process.env.ENABLE_WHATSAPP_DEMO = 'true';
ask = 'What is the fee?';
reply = 'The consultation costs ₹500.';
products = [];
assert.ok(await run());
assert.ok(events.includes('responses') && !events.includes('search_products'));
expired = true;
await run();
assert.ok(!events.includes('responses') && !events.includes('reserve_reply'));
console.log('Passed isolated WhatsApp demo context, expiry and disabled delivery');
console.log(
  'Passed simulated tenant worker, catalogue, disabled legacy drafts, limited, pause, takeover, invalid product and stale send tests',
);

demo = false;
process.env.ENABLE_WHATSAPP_DEMO = 'false';
ask = 'Black shirts?';
reply = 'One black shirt for ₹500.';
products = [1];
events = [];
sends = 0;
await Promise.all([deliverInbound(database(), t, 'inbound'), deliverInbound(database(), t, 'inbound')]);
assert.equal(sends, 1, events.join(','));
assert.equal(events.filter((x) => x === 'reserve_reply').length, 1);
assert(!events.includes('claim_reply'));
console.log('Passed duplicate webhook delivery and tenant-specific job claim');
