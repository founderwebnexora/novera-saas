// Run the HQ route through supabase-js with fictional Auth and Data API responses only.
import { parseAssets } from '../src/lib/lead-meta.ts';
assert.deepEqual(
  parseAssets({
    page: 'facebook.com/demo',
    whatsapp: '+1 (202) 555-0101',
    token: 'not stored',
    account: 'Unknown',
    catalogue: '12345678',
  }),
  { page: 'https://www.facebook.com/demo', whatsapp: '+12025550101', catalogue: '12345678' },
);
for (const bad of [
  { page: 'https://facebook.com.bad/page' },
  { page: 'https://facebook.com/a?token=bad' },
  { catalogue: 'not-an-id' },
  { whatsapp: 'wrong' },
  { account: 'password' },
])
  assert.throws(() => parseAssets(bad));
import assert from 'node:assert/strict';
import { POST } from '../src/app/api/hq/route.ts';
const id = crypto.randomUUID(),
  other = crypto.randomUUID();
process.env.SUPABASE_URL = 'https://fixture.invalid';
process.env.SUPABASE_SECRET_KEY = 'test-server-key';
let reader = false;
let roles = [],
  expired = false;
const queries = [];
globalThis.fetch = async (url, init) => {
  const u = new URL(url);
  assert.equal(u.hostname, 'fixture.invalid');
  if (u.pathname === '/auth/v1/user')
    return Response.json({ id, email: 'user@example.test', email_confirmed_at: '2026-01-01' });
  if (init.method === 'PATCH' && u.pathname.endsWith('/sales_leads')) {
    assert.equal(u.searchParams.get('owner_id'), 'eq.' + id);
    assert.equal(u.searchParams.get('meta_revision'), 'eq.0');
    assert.equal(JSON.parse(init.body).meta_assets.page, '1234567');
    return Response.json([]);
  }
  assert.equal(init.method, 'GET');
  const table = u.pathname.split('/').at(-1);
  queries.push([table, u.searchParams]);
  if (table === 'platform_staff' && u.searchParams.has('user_id'))
    return Response.json([
      {
        user_id: id,
        email: 'user@example.test',
        audit_reader: reader,
        roles,
        active: true,
        expires_at: expired ? '2001-01-01' : null,
      },
    ]);
  if (table === 'sales_leads' && u.searchParams.get('select') === '*') return Response.json([{ id: other }]);
  return Response.json([]);
};
const call = async (action = 'load', aal = 'aal2') => {
  const token = 'test.' + Buffer.from(JSON.stringify({ aal })).toString('base64url') + '.fixture';
  queries.length = 0;
  return POST(
    new Request('https://fixture.invalid/api/hq', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
      body: JSON.stringify({
        action,
        revision: 0,
        page: '1234567',
        id: other,
        roles: ['sales', 'management'],
        employee: other,
      }),
    }),
  );
};
const load = async () => {
  const r = await call();
  assert.equal(r.status, 200);
  return r.json();
};
roles = ['sales'];
delete process.env.HQ_REQUIRE_MFA;
assert.equal((await call('load', 'aal1')).status, 200);
assert.equal((await call('roles', 'aal1')).status, 403);
assert.equal((await call('load', 'invalid')).status, 428);
expired = true;
assert.equal((await call('load', 'aal1')).status, 403);
expired = false;
process.env.HQ_REQUIRE_MFA = 'true';
assert.equal((await call('load', 'aal1')).status, 428);
expired = true;
assert.equal((await call()).status, 403);
expired = false;
let data = await load();
assert.ok(data.leads && !data.staff && !data.projects && !data.usage && !data.businesses);
assert.equal(queries.find(([t]) => t === 'sales_leads')[1].get('owner_id'), 'eq.' + id);
for (const [t, p] of queries)
  if (['implementations', 'sales_events'].includes(t))
    assert.equal(p.get('sales_leads.owner_id'), 'eq.' + id);
assert.equal((await call('assign')).status, 403);
assert.equal((await call('leadAssets')).status, 409);
roles = ['projects'];
assert.equal((await call('leadAssets')).status, 403);
data = await load();
assert.ok(data.projects && !data.leads && !data.staff && !data.usage);
const projects = queries.find(([t]) => t === 'implementations')[1];
assert.equal(projects.get('manager_id'), 'eq.' + id);
assert.ok(projects.has('scope_until') && projects.get('step') === 'lt.6');
roles = ['management'];
data = await load();
assert.ok(data.usage && data.businesses && !data.leads && !data.staff && !data.projects);
assert.doesNotMatch(queries.find(([t]) => t === 'whatsapp_integrations')[1].get('select'), /token|secret|\*/);
assert.equal((await call('roles')).status, 403);
roles = ['management', 'sales'];
data = await load();
assert.ok(data.leads && data.usage && !data.staff && !data.projects);
roles = ['founder'];
process.env.HQ_REQUIRE_MFA = 'false';
assert.equal((await call('load', 'aal1')).status, 200);
process.env.HQ_REQUIRE_MFA = 'true';
assert.equal((await call('load', 'aal1')).status, 428);
assert.equal((await call('roles', 'aal1')).status, 428);
data = await load();
assert.ok(data.leads && data.usage && data.staff && data.projects);
assert.ok(
  !data.audit && !data.activity && !queries.some(([name]) => ['staff_events', 'audit_logs'].includes(name)),
);
reader = true;
data = await load();
assert.ok(data.audit && data.activity);
roles = ['management'];
data = await load();
assert.ok(!data.audit && !data.activity);
assert.equal((await call('load', 'aal1')).status, 428);
console.log(
  'Passed HQ MFA, expiry, sales ownership, project scope, management, multiple roles and founder checks',
);
