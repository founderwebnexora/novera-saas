import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { normalizeMetaWebhookEntry } from './metaWebhook.ts';
import { encryptTenantToken } from './crypto.ts';
import { GET } from '../src/app/api/inbox/media/route.ts';

const t = randomUUID(),
  user = randomUUID(),
  id = randomUUID();
const media = '123456';
const [photo, location] = normalizeMetaWebhookEntry('messages', {
  metadata: { phone_number_id: '23456' },
  contacts: [{ wa_id: '1', profile: { name: 'Example' } }],
  messages: [
    { from: '1', type: 'image', image: { id: media, caption: 'Hello' } },
    { from: '2', type: 'location', location: { latitude: 0, longitude: 13 } },
  ],
});
assert.equal(photo.body, 'Hello');
assert.equal(photo.attachment.media_id, media);
assert.equal(photo.customerName, 'Example');
assert.equal(location.attachment.latitude, 0);
assert.equal(location.customerName, undefined);
Object.assign(process.env, {
  TOKEN_ENCRYPTION_KEY: randomBytes(32).toString('hex'),
  SUPABASE_URL: 'https://fixture.invalid',
  SUPABASE_SECRET_KEY: 'fixture',
});
const token = 'fictional-whatsapp-token';
const key = encryptTenantToken(token);
let host = 'lookaside.fbsbx.com',
  downloads = 0,
  metadata = 0,
  assigned = false;
globalThis.fetch = async (request, init) => {
  const url = new URL(request);
  const path = url.pathname.split('/').at(-1);
  const eq = (field, v) => url.searchParams.get(field) === 'eq.' + v;
  if (url.host === 'fixture.invalid') {
    if (path === 'user') return Response.json({ id: user });
    if (path === 'can_handle') {
      const body = JSON.parse(init.body);
      return Response.json(assigned && body.workspace === t && body.member_id === user && body.thread === id);
    }
    if (path === 'tenant_memberships')
      return Response.json(
        eq('tenant_id', t) && eq('user_id', user) && eq('active', 'true') ? [{ id: user }] : [],
      );
    if (path === 'messages')
      return Response.json(
        eq('id', id) && eq('tenant_id', t) ? [{ conversation_id: id, metadata: { media_id: media } }] : [],
      );
    if (path === 'whatsapp_integrations' && eq('tenant_id', t))
      return Response.json({
        phone_number_id: '23456',
        encrypted_access_token: key.ciphertext,
        token_iv: key.iv,
        token_auth_tag: key.authTag,
        token_key_version: 1,
      });
  }
  assert.equal(init.redirect, 'error');
  assert.equal(new Headers(init.headers).get('authorization'), 'Bearer ' + token);
  if (url.host === 'graph.facebook.com') {
    metadata++;
    assert.equal(url.searchParams.get('phone_number_id'), '23456');
    assert.equal(path, media);
    return Response.json({
      url: 'https://' + host + '/media',
      file_size: 4,
      mime_type: 'image/jpeg',
      id: media,
    });
  }
  downloads++;
  assert.equal(url.host, 'lookaside.fbsbx.com');
  return new Response('test');
};
const get = (tenant = t, message = id) =>
  GET(
    new Request('https://fixture.invalid/api/inbox/media?tenantId=' + tenant + '&id=' + message, {
      headers: { authorization: 'Bearer example' },
    }),
  );
assert.equal((await get(randomUUID())).status, 404);
assert.equal((await get(t, randomUUID())).status, 404);
assert.equal((await get()).status, 404);
assigned = true;
assert.equal(metadata, 0);
const ok = await get();
assert.equal(ok.status, 200);
assert.match(ok.headers.get('cache-control'), /no-store/);
host = 'other.invalid';
assert.equal((await get()).status, 404);
assert.equal(downloads, 1);
console.log('Passed inbound media, contact matching, scoped downloads, missing references and host checks');
