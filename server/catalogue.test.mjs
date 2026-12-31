import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { encryptTenantToken } from './crypto.ts';
import { refreshCatalogues } from './catalogue-worker.mjs';
import { industries, sample, demoProfile, demoCatalogue } from '../src/lib/business.ts';

assert.deepEqual(industries.map(row => row[0]), ['Retail', 'Clinic', 'Restaurant', 'Online store', 'Services', 'Education', 'Other']);
for (const [industry, name, , , facts, question, reply] of industries) {
  const profile = demoProfile(industry, 'Hindi');
  assert.equal(profile.name, name);
  assert.ok(profile.knowledge.includes(facts));
  assert.equal(sample(industry, question), reply);
  if (industry !== 'Retail') assert.ok(!profile.knowledge.includes(demoCatalogue[0].name));
}
for (const item of demoCatalogue) assert.ok(sample('Retail', item.name).includes('₹' + item.price));

const tenant = randomUUID();
Object.assign(process.env, {
  META_GRAPH_API_VERSION: 'v25.0', TOKEN_ENCRYPTION_KEY: randomBytes(32).toString('hex'),
  NOVERA_DEMO_TENANT: tenant, CATALOGUE_SYNC_TENANTS: tenant
});
const key = encryptTenantToken('fixture-token-for-catalogue');
const row = { tenant_id: tenant, meta_catalog_id: '123', token_iv: key.iv,
  encrypted_access_token: key.ciphertext, token_auth_tag: key.authTag };
const cache = new Map();
let repeated = false, calls = 0;
globalThis.fetch = async (url, init) => {
  calls++;
  assert.equal(url.origin, 'https://graph.facebook.com');
  assert.equal(url.pathname, '/v25.0/123/products');
  assert.equal(init.redirect, 'error');
  if (url.searchParams.has('after') && !repeated) return Response.json({data: []});
  return Response.json({
    data: [{ id: '1', retailer_id: 'a', name: 'Test', price: '₹1,20,000.50',
      currency: 'INR', image_url: 'https://example.invalid/test', availability: 'in stock' }],
    paging: { next: 'https://graph.facebook.com/v27.0/123/products?after=opaque', cursors: { after: 'opaque' } }
  });
};
const db = {
  from(table) {
    if (table === 'meta_catalog_cache') return {
      upsert(rows, opts) {
        assert.equal(opts.onConflict, 'tenant_id,meta_catalog_id,retailer_id');
        for (const p of rows) {
          assert.equal(p.tenant_id, tenant);
          assert.equal(p.meta_catalog_id, '123');
          cache.set(p.retailer_id, p.price_amount);
        }
        return {error: null};
      }
    };
    assert.equal(table, 'whatsapp_integrations');
    return {select(){return this},eq(k,v){if(k==='tenant_id')assert.equal(v,tenant);return this},
      in(){return this},maybeSingle(){return {data:row}}};
  }
};
for (let i = 0; i < 2; i++) {
  assert.deepEqual(await refreshCatalogues(db), {checked:1,synced:1,partial:0,failed:0});
  assert.equal(cache.size, 1);
  assert.equal(cache.get('a'), 120000.5);
}
assert.equal(calls,4);
repeated = true;
assert.equal((await refreshCatalogues(db)).failed,1);
row.tenant_id = randomUUID();
assert.equal((await refreshCatalogues(db)).failed,1);
assert.equal(calls,6);
console.log('Passed seven demo scenarios, catalogue isolation, INR prices, paging and repeat sync checks');
