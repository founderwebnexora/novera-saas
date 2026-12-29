export const defaults = {
  journey: '',
  pricing: '',
  requirements: '',
  delivery: '',
  cancellations: '',
  returns: '',
  restrictions: '',
  faq: [] as { question: string; answer: string }[],
  fields: [] as string[],
  style: 'Balanced',
  approach: 'Consultative',
  steps: true,
  followUp: '',
  recommendationExample: '',
  serviceExample: '',
  clarificationExample: '',
  agentName: '',
  quotes: false,
  bills: false,
  quoteLimit: 0,
  orderLimit: 0,
  reviewWords: '',
  memory: true,
  currency: 'INR',
};
export type Rules = typeof defaults;
export function rulesOf(input?: Partial<Rules>): Rules {
  const r = { ...defaults };
  for (const k of Object.keys(defaults) as (keyof Rules)[]) {
    const v = input?.[k];
    if (typeof defaults[k] === 'boolean' && typeof v === 'boolean') Object.assign(r, { [k]: v });
    if (typeof defaults[k] === 'string' && typeof v === 'string')
      Object.assign(r, { [k]: v.trim().slice(0, 1200) });
    if (
      typeof defaults[k] === 'number' &&
      typeof v === 'number' &&
      Number.isSafeInteger(v) &&
      v >= 0 &&
      v <= 1e9
    )
      Object.assign(r, { [k]: v });
  }
  if (!/^[A-Z]{3}$/.test(r.currency)) r.currency = 'INR';
  if (Array.isArray(input?.fields))
    r.fields = [
      ...new Set(
        input.fields
          .filter((x) => typeof x === 'string')
          .map((x) => x.trim().slice(0, 60))
          .filter(Boolean),
      ),
    ].slice(0, 12);
  if (Array.isArray(input?.faq))
    r.faq = input.faq
      .slice(0, 24)
      .flatMap((x) =>
        typeof x?.question === 'string' &&
        typeof x?.answer === 'string' &&
        x.question.trim() &&
        x.answer.trim()
          ? [{ question: x.question.trim().slice(0, 160), answer: x.answer.trim().slice(0, 500) }]
          : [],
      );
  return r;
}
export const topics = {
  journey: /process|onboard|start|how|setup|service|steps|apply|connect/i,
  pricing: /price|fees?|charge|cost|budget|pay|bill|quote|total|discount|much|kitn/i,
  delivery: /deliver|pickup|collect|shipping|location|where|area|arrive/i,
  cancellations: /cancel|reschedul|change|delay|postpone/i,
  returns: /exchange|refund|return|warranty|replace/i,
};
export function retrieve(r: Rules, text: string) {
  const terms = new Set(text.toLowerCase().match(/[\p{L}\p{M}\d]{3,}/gu) || []);
  const rank = (s: string) => [...terms].filter((w) => s.toLowerCase().includes(w)).length;
  const faq = r.faq
    .map((f) => ({ ...f, score: rank(f.question) * 3 + rank(f.answer) }))
    .filter((f) => f.score)
    .sort((a, b) => b.score - a.score)
    .slice(0, 4)
    .map(({ question, answer }) => ({ question, answer }));
  const policies = Object.entries(topics)
    .filter(([k, re]) => re.test(text) || rank(String(r[k as keyof Rules])) > 1 || /[^\x00-\x7F]/.test(text))
    .map(([k]) => [k, r[k as keyof Rules]])
    .filter((x) => x[1]);
  return {
    faq,
    ...Object.fromEntries(policies),
    restrictions: r.restrictions,
    requirements: r.requirements,
    fields: r.fields,
    style: r.style,
    approach: r.approach,
    steps: r.steps,
    agentName: r.agentName,
    phrasingOnly: {
      clarification: r.clarificationExample,
      recommendation: r.recommendationExample,
      service: r.serviceExample,
    },
  };
}
export type Item = {
  retailer_id: string;
  name: string;
  price_amount: number;
  currency: string;
  description?: string;
  inventory?: number | null;
};
export type Intent = 'quote' | 'bill' | 'payment' | 'order' | 'discount' | 'booking' | 'review';
export function proposal(kind: Intent, item: Item | undefined, qty: number, r: Rules) {
  const price = item ? Math.round(Number(item.price_amount) * 100) : 0;
  const valid =
    !!item &&
    Number.isSafeInteger(qty) &&
    qty >= 1 &&
    qty <= 1000 &&
    Number.isSafeInteger(price * qty) &&
    price > 0 &&
    (item.inventory == null || qty <= item.inventory) &&
    /^[A-Z]{3}$/.test(item.currency);
  const total = valid ? price * qty : null;
  const limit = kind === 'quote' ? r.quoteLimit : kind === 'order' ? r.orderLimit : 0;
  const automatic =
    !!total &&
    ((kind === 'quote' && r.quotes) || kind === 'order') &&
    item?.currency === r.currency &&
    total <= limit * 100;
  return {
    kind,
    sku: valid ? item.retailer_id : null,
    name: valid ? item.name.slice(0, 110) : '',
    quantity: valid ? qty : null,
    total,
    currency: valid ? item.currency : null,
    automatic,
  };
}
export type Proposal = ReturnType<typeof proposal>;
export function documentText(p: Proposal) {
  if (!p.total || !p.currency || !p.quantity) return '';
  const money = (v: number) =>
    p.currency +
    ' ' +
    (v / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return [
    p.kind === 'bill' ? 'Pro forma bill · Unpaid' : 'Quotation',
    p.name,
    p.quantity + ' × ' + money(p.total / p.quantity),
    'Subtotal • ' + money(p.total),
    'Excludes any additional taxes and fees. Subject to availability.',
  ].join('\n');
}
