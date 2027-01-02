import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { POST as staff } from '../src/app/api/hq/route.ts';
import { POST as guest } from '../src/app/api/preview/route.ts';
import { industries } from '../src/lib/business.ts';
import { examples } from '../src/lib/sales-preview.ts';
import jsQR from 'jsqr';
import { QRCodeSVG } from 'qrcode.react';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import sharp from 'sharp';
const real = globalThis.fetch,
  live = process.argv.includes('--live'),
  id = crypto.randomUUID();
process.env.SUPABASE_URL = 'https://fixture.invalid';
process.env.SUPABASE_SECRET_KEY = 'test';
if (!live) process.env.OPENAI_API_KEY = 'test';
let row,
  enabled = true,
  roles = ['sales'],
  usage = 0;
globalThis.fetch = async (url, init) => {
  const u = new URL(url),
    b = init.body ? JSON.parse(init.body) : {},
    table = u.pathname.split('/').at(-1);
  if (u.hostname === 'api.openai.com') {
    assert.equal(b.model, 'gpt-6-luna');
    if (!live && b.text?.format?.name === 'sales_profile') {
      const raw = {
        identity: 'A store',
        hours: '9 to 5',
        offers: Array.from({ length: 22 }, (_, i) => 'Gift ' + i + ' ₹150'),
        faq: Array.from({ length: 22 }, (_, i) => 'Is gift ' + i + ' available? Yes.'),
        policies: ['Pickup only'],
        process: 'Select a gift',
        recommendations: 'Ask budget',
        handoff: 'Returns',
      };
      return Response.json({
        status: 'completed',
        output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(raw) }] }],
      });
    }
    const payload = JSON.parse(b.input);
    if (row.settings.profile) assert.ok(payload.business.knowledge.includes('Staff edit ₹315'));
    assert.equal(payload.business.name, 'Maple Place');
    assert.equal(payload.business.address, 'Jubilee Hills');
    assert.ok(payload.business.knowledge.includes('425'));
    assert.equal(payload.catalogue.length, 0);
    if (live) return real(url, init);
    return Response.json({
      status: 'completed',
      output: [
        {
          type: 'message',
          content: [
            {
              type: 'output_text',
              text: JSON.stringify({ reply: 'Our offer costs ₹425.', products: [], handoff: false }),
            },
          ],
        },
      ],
    });
  }
  assert.equal(u.hostname, 'fixture.invalid');
  if (table === 'user') return Response.json({ id, email: 'staff@example.test' });
  if (table === 'platform_staff') return Response.json([{ active: true, roles, user_id: id }]);
  if (table === 'check_quota') return Response.json(true);
  if (table === 'preview_usage') {
    usage++;
    assert.equal(b.rep, id);
    return Response.json(null);
  }
  if (table === 'staff_events') return Response.json(null);
  if (table === 'sales_previews') {
    if (init.method === 'PATCH') {
      if (
        !row ||
        u.searchParams.get('rep') !== 'eq.' + id ||
        u.searchParams.get('preview_id') !== 'eq.' + row.preview_id
      )
        return Response.json([]);
      Object.assign(row, b);
      return Response.json([row]);
    }
    if (init.method === 'DELETE') {
      if (u.searchParams.has('token_hash') && u.searchParams.get('rep') === 'eq.' + id) row = null;
      return Response.json(null);
    }
    if (init.method === 'POST') {
      row = { ...b, preview_id: crypto.randomUUID(), expires_at: b.expires_at };
      return Response.json({ expires_at: row.expires_at });
    }
    assert.ok(u.searchParams.has('expires_at'));
    return Response.json(
      row && u.searchParams.get('token_hash') === 'eq.' + row.token_hash
        ? [{ ...row, platform_staff: { active: enabled, roles } }]
        : [],
    );
  }
  throw Error('Unexpected table ' + table);
};
const call = async (handler, body, aal = 'aal2') =>
  handler(
    new Request('https://fixture.invalid/api/' + (handler === staff ? 'hq' : 'preview'), {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(handler === staff
          ? {
              authorization:
                'Bearer test.' + Buffer.from(JSON.stringify({ aal })).toString('base64url') + '.test',
            }
          : {}),
      },
      body: JSON.stringify(body),
    }),
  );
assert.deepEqual(Object.keys(examples).sort(), industries.map(([name]) => name).sort());
const brief = {
  action: 'startPreview',
  name: 'Maple Place',
  location: 'Jubilee Hills',
  language: 'English',
  industry: 'Retail',
  items: 'Standard package ₹425',
};
process.env.HQ_REQUIRE_MFA = 'true';
assert.equal((await call(staff, brief, 'aal1')).status, 428);
for (const action of ['generatePreview', 'researchPreview'])
  assert.equal((await call(staff, { ...brief, action }, 'aal1')).status, 428);
delete process.env.HQ_REQUIRE_MFA;
roles = ['projects'];
assert.equal((await call(staff, brief, 'aal1')).status, 403);
for (const action of ['generatePreview', 'researchPreview'])
  assert.equal((await call(staff, { ...brief, action })).status, 403);
assert.equal((await call(staff, brief)).status, 403);
roles = ['sales'];
assert.equal((await call(staff, { ...brief, profile: {} })).status, 400);
for (const [industry] of industries) {
  assert.ok(examples[industry]);
  let profile;
  if (!live && industry === 'Retail') {
    const generated = await call(staff, { ...brief, action: 'generatePreview' });
    assert.equal(generated.status, 200);
    profile = (await generated.json()).profile;
    profile.offers += '\nStaff edit ₹315';
  }
  const launched = await call(staff, { ...brief, industry, profile });
  if (profile) assert.deepEqual(row.settings.profile, profile);
  assert.equal(launched.status, 200);
  let { token, expires } = await launched.json();
  assert.ok(Math.abs(Date.parse(expires) - Date.now() - 7 * 86400000) < 30000);
  assert.equal(createHash('sha256').update(token).digest('hex'), row.token_hash);
  const link = 'https://novera.webnexora.com/try#' + token;
  const svg = renderToStaticMarkup(createElement(QRCodeSVG, { value: link, size: 192, marginSize: 5 }));
  const pixels = await sharp(Buffer.from(svg)).ensureAlpha().raw().toBuffer();
  assert.equal(jsQR(new Uint8ClampedArray(pixels), 192, 192)?.data, link);
  const open = await call(guest, { token, action: 'open' });
  assert.deepEqual(Object.keys(await open.json()).sort(), ['expires', 'location', 'name', 'offers']);
  const res = await call(guest, {
    token,
    question: 'What is your business name, location and standard package price?',
  });
  const data = await res.json();
  if (live) console.log(industry, data.reply || data.error);
  assert.equal(res.status, 200);
  assert.match(data.reply, /425/);
  if (live) {
    assert.match(data.reply, /Maple Place/i);
    assert.match(data.reply, /Jubilee Hills/i);
  }
  if (!live) {
    const ref = row.preview_id;
    assert.equal((await call(staff, { action: 'extendPreview', id: crypto.randomUUID() })).status, 404);
    assert.equal((await call(staff, { action: 'extendPreview', id: ref })).status, 200);
    const rotate = await call(staff, { action: 'replacePreviewLink', id: ref });
    assert.equal(rotate.status, 200);
    assert.equal((await call(guest, { token, action: 'open' })).status, 410);
    token = (await rotate.json()).token;
    assert.equal((await call(guest, { token, action: 'open' })).status, 200);
  }
  enabled = false;
  assert.equal((await call(guest, { token, action: 'open' })).status, 410);
  enabled = true;
  assert.equal((await call(staff, { action: 'endPreview', token })).status, 200);
  assert.equal((await call(guest, { token, action: 'open' })).status, 410);
}
assert.equal(usage, industries.length + (live ? 0 : 1));
console.log('Passed seven QR round trips, staff rules, separate usage, revocation and guest responses');
