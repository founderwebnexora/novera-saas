import assert from 'node:assert/strict';
const origin = new URL(process.argv[2] || 'http://127.0.0.1:3000');
if (!['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname)) throw Error('Use a local test server.');
async function check(path, expected, post = false) {
  const response = await fetch(new URL(path, origin), {
    redirect: 'manual',
    ...(post ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' } : {}),
  });
  assert.equal(response.status, expected, path);
  if (expected === 200) {
    const html = await response.text();
    assert.doesNotMatch(html, /<img\b/i, path);
    assert.match(html, /novera/i, path);
  }
}
const pages = [
  '',
  'features',
  'industries',
  'pricing',
  'demo',
  'contact',
  'book-demo',
  'assisted-setup',
  'help',
  'privacy',
  'security',
  'terms',
  'data-deletion',
  'login',
  'signup',
  'forgot-password',
  'reset-password',
  'verify',
  'workspaces',
  'onboarding',
  'app/inbox',
  'app/settings',
  'app/bookings',
  'app/customers',
  'app/team',
  'app/analytics',
  'app/catalogue',
  'hq',
  'hq/sales/demo',
  'hq/onboarding',
  'hq/security',
];
for (const p of pages) await check('/' + p, 200);
await check('/no-such-page', 404);
await check('/api/inbox', 401);
await check('/api/inbox/media', 401);
await check('/api/catalogue/refresh', 401, true);
for (const p of ['workspace', 'reviews','hq', 'worker', 'integrations/google', 'templates'])
  await check('/api/' + p, 401, true);
console.log('Passed ' + pages.length + ' page checks, unknown route and nine unauthenticated API checks.');
