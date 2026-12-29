import assert from 'node:assert/strict';
import cars from '../src/data/vehicles.json' with { type: 'json' };
import { rulesOf, proposal, retrieve, documentText } from '../src/lib/rules.ts';
import { answer } from '../src/lib/assistant.ts';
import { profile, capabilities } from '../src/lib/business.ts';
const items = cars.map((c) => ({
  name: c.name + ' ' + c.variant,
  retailer_id: c.id,
  price_amount: c.price,
  currency: 'INR',
  description: c.gear + ' ' + c.fuel + ' ' + c.km + ' km',
  inventory: 1,
}));
const rules = rulesOf({
  quotes: true,
  bills: true,
  quoteLimit: 500000,
  orderLimit: 300000,
  faq: [
    { question: 'Where is pickup?', answer: 'Hyderabad' },
    { question: 'Warranty?', answer: 'Ask staff' },
  ],
  delivery: 'Collection only',
  returns: 'Ask the team',
});
assert.equal(new Set(items.map((x) => x.retailer_id)).size, 24);
const q = proposal('quote', items[0], 1, rules);
assert.equal(q.automatic, true);
assert.equal(q.total, 44600000);
assert.match(documentText(q), /4,46,000/);
assert.equal(proposal('quote', items[1], 1, rules).automatic, false);
assert.equal(proposal('quote', items[0], 2, rules).total, null);
assert.equal(proposal('quote', items[0], 1, rulesOf()).automatic, false);
assert.equal(proposal('order', items[0], 1, rules).automatic, false);
assert.equal(proposal('payment', items[0], 1, rules).automatic, false);
assert.equal(proposal('bill', items[0], 1, rules).automatic, false);
assert.equal(proposal('quote', { ...items[0], currency: 'USD' }, 1, rules).automatic, false);
assert.equal(retrieve(rules, 'pickup').returns, undefined);
assert.equal(retrieve(rules, 'pickup').faq.length, 1);
console.log(
  'Passed 24-item inventory, selective policies, stock, price, currency, payment and bill safeguards',
);
if (process.argv.includes('--live')) {
  const query = {
    select: () => query,
    eq: () => query,
    gt: () => query,
    or: () => query,
    order: () => query,
    limit: () => query,
    in: async () => ({ data: items }),
  };
  const db = {
    rpc: async (n) => ({ data: n === 'check_quota' ? true : items }),
    from: (t) => (t === 'meta_catalog_cache' ? query : { insert: async () => ({ data: null }) }),
  };
  const p = {
    ...profile('Example', 'Retail'),
    knowledge:
      'Used cars in Hyderabad. Provide catalogue quotations, ask staff to confirm availability and condition. Do not take payment.',
    rules,
    goals: capabilities,
  };
  for (const [question, expected] of [
    ['Which petrol automatic under 6 lakh is best?', 'HYD-024'],
    ['Give me a quotation for one 2017 Honda Jazz', 'quote'],
    ['I need a bill for one 2017 Honda Jazz', 'bill'],
    ['Can I pay now?', 'payment'],
  ]) {
    const r = await answer(db, 'fiction', p, [question], true, 'example');
    console.log(question, r.reply, r.products, r.request?.kind);
    if (expected === 'HYD-024') assert.deepEqual(r.products, [expected]);
    else {
      assert.equal(r.request?.kind, expected);
      assert.equal(r.request.automatic, expected === 'quote');
      if (expected !== 'payment') assert.equal(r.request.total, 43400000);
    }
  }
}
