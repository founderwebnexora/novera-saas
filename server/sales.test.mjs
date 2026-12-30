import assert from 'node:assert/strict';
import { salesScope, closer } from '../src/lib/sales-scope.ts';
import { previewProfile, lines } from '../src/lib/sales-preview.ts';
import { buildDemo, checkedExpansion } from '../src/lib/demo-builder.ts';
import { retrieve } from '../src/lib/rules.ts';
const leads = [
  { id: 'a', originator: 'sam', owner_id: 'jo', stage: 'Interested' },
  { id: 'b', originator: 'jo', owner_id: 'sam', stage: 'Won', closed_by: 'kel' },
  { id: 'c', originator: null, owner_id: null, stage: 'New' },
];
const projects = [
  { lead_id: 'a', manager_id: 'jo' },
  { lead_id: 'b', manager_id: 'jo' },
  { lead_id: 'c', manager_id: 'sam' },
];
const scope = (s) => salesScope(leads, projects, 'sam', s);
assert.deepEqual(scope('created'), { leads: [leads[0]], projects: [projects[0]] });
assert.deepEqual(scope('assigned'), { leads: [leads[1]], projects: projects.slice(1) });
assert.deepEqual(scope('team'), { leads, projects });
assert.equal(closer(leads[0], 'Won', 'sam'), 'sam');
assert.equal(closer(leads[1], 'Won', 'sam'), 'kel');
assert.equal(closer(leads[1], 'Lost', 'sam'), null);
const brief = {
  name: 'Rose House',
  location: 'Hyderabad',
  industry: 'Retail',
  items: 'Tulips ₹745',
  language: 'English',
};
const raw = {
  hours: '10 am to 8 pm',
  identity: 'A small plant shop',
  policies: ['Free pickup'],
  handoff: 'Damaged item',
  recommendations: 'Ask about occasion',
  process: 'Choose then collect',
  offers: [
    'TULIPS — ₹870 per bunch',
    'Tulips - INR 745',
    ...Array.from({ length: 22 }, (_, i) => 'Plant ' + i + ' ₹' + (i + 100)),
  ],
  faq: Array.from({ length: 22 }, (_, i) => 'Do you have orchid' + i + '? We have a pot for ₹' + (i + 100)),
};
let allowed = true,
  calls = 0,
  spend = 0;
const db = {
  rpc: async () => ({ data: allowed }),
  from: (t) => ({
    insert: async (rec) => {
      assert.equal(t, 'preview_usage');
      assert.equal(rec.rep, 'me');
      spend++;
      return { data: null };
    },
  }),
};
globalThis.fetch = async (url, init) => {
  calls++;
  const b = JSON.parse(init.body);
  assert.equal(b.model, 'gpt-6-luna');
  assert.equal(b.store, false);
  if (b.tools) assert.deepEqual(Object.keys(JSON.parse(b.input)).sort(), ['industry', 'location', 'name']);
  const output = b.tools
    ? {
        text: 'Open daily',
        annotations: [
          { type: 'url_citation', url: 'https://example.org' },
          { type: 'url_citation', url: 'javascript:bad' },
        ],
      }
    : { text: JSON.stringify(raw) };
  return Response.json({
    status: 'completed',
    output: [{ type: 'message', content: [{ type: 'output_text', ...output }] }],
  });
};
const lookup = await buildDemo(db, 'me', brief, true);
assert.equal(lookup.sources.length, 1);
const { profile } = await buildDemo(db, 'me', brief, false);
assert.equal(lines(profile.offers).length, 22);
assert.doesNotMatch(profile.offers, /tulips/i);
assert.equal(lines(profile.faq).length, 22);
const p = previewProfile({ ...brief, profile }, 'orchid19');
assert.equal(p.hours, raw.hours);
assert.ok(p.knowledge.includes('Tulips ₹745') && p.knowledge.includes('Plant 19 ₹119'));
assert.equal(retrieve(p.rules, 'orchid19').faq[0].answer, 'We have a pot for ₹119');
assert.throws(() => checkedExpansion({ ...profile, faq: 'Missing answer' }));
assert.throws(() => checkedExpansion({ ...profile, hours: 'x'.repeat(351) }));
allowed = false;
await assert.rejects(buildDemo(db, 'me', brief, false), /Limit/);
assert.equal(calls, 2);
assert.equal(spend, 2);
console.log(
  'Passed team and personal scopes, reassignment, closure, research privacy, generated offers, FAQ retrieval and limits',
);
