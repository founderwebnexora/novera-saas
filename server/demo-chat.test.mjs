import assert from 'node:assert/strict';
import { demoChat, demoHistory, demoReply } from '../src/lib/demo-chat.ts';
import { demoProfile } from '../src/lib/business.ts';

const live = process.argv.includes('--live');
const old = 'In a live chat our team would review this request. No one was contacted.';
for (const text of [old, 'Happy Diwali!', 'Namaste!', 'Our team will review it.', 'Merry Christmas!']) {
  assert.match(demoReply(text, 'English', 'not sure'), /tell me/i);
}
assert.match(demoReply(old, 'English', 'talk to a person'), /day and time/);
assert.deepEqual(demoHistory([{ from: 'ai', text: 'Which day?' }], 'Friday'), [
  'ai: Which day?',
  'customer: Friday',
]);
let count = 0;
const db = {
  rpc: async (name) => {
    assert.equal(name, 'check_quota');
    return { data: true };
  },
  from: (table) => ({
    insert: async () => {
      assert.equal(table, 'preview_usage');
      count++;
      return { data: null };
    },
  }),
};
if (!live) {
  process.env.OPENAI_API_KEY = 'test';
  globalThis.fetch = async (url, init) => {
    const body = JSON.parse(init.body);
    assert.equal(body.model, 'gpt-6-luna');
    assert.equal(body.store, false);
    assert.deepEqual(body.text.format.schema.required, ['reply']);
    assert.ok(!body.input.includes('escalate every message'));
    const conversation = JSON.parse(body.input).messages;
    if (conversation.at(-1).includes('Friday')) assert.equal(conversation.length, 3);
    return Response.json({
      status: 'completed',
      output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify({ reply: old }) }] }],
    });
  };
}
const run = async (industry, questions) => {
  const profile = demoProfile(industry, 'English');
  profile.hours = 'Every day 9 am to 6 pm';
  profile.handoff = 'escalate every message';
  const turns = [];
  for (const question of questions) {
    const { reply } = await demoChat(db, 'preview:test', profile, demoHistory(turns, question), 'test');
    if (live) console.log(industry, question, '=>', reply);
    assert.doesNotMatch(
      reply,
      /review|no one was contacted|passing this|take over|happy diwali|namaste|mubarak/i,
    );
    turns.push({ from: 'customer', text: question }, { from: 'ai', text: reply });
  }
  return turns.at(-1).text;
};
const results = await Promise.all([
  run('Services', ['Can I speak to your team?', 'Friday at 4 pm']),
  run('Clinic', ['Book a consultation', 'Friday at 11 am']),
  run('Retail', ['that one please']),
  run('Retail', ['Happy Diwali! I need 100 bouquets for a ₹1 lakh event']),
  run('Education', ['What time do you close?']),
]);
assert.equal(count, 7);
if (live) {
  assert.match(results[0], /4[:. ]|16:00/);
  assert.match(results[1], /11/);
  assert.match(results[2], /\?/);
  assert.match(results[4], /6|18:00/);
}
console.log('Passed demo reply isolation, continuity, neutrality and fallback checks');
