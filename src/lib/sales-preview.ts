import { rulesOf } from './rules.ts';
import { demoProfile, industries } from './business.ts';

export const examples: Record<string, string> = {
  Retail: 'Seasonal bouquet ₹850\nRose bouquet ₹1,200\nLily arrangement ₹1,650',
  Clinic: 'General consultation ₹500 · 30 min\nFollow-up visit ₹300 · 15 min',
  Restaurant: 'Lunch thali ₹280\nPaneer wrap ₹180\nLime soda ₹80',
  'Online store': 'Cotton shirt ₹950\nLinen trousers ₹1,800\nCanvas tote ₹450',
  Salon: 'Haircut ₹700 · 45 min\nColour consultation · Free',
  Services: 'Design consultation · Free for 20 min\nSite visit ₹1,500',
  Education: 'Weekend drawing course ₹3,000 · 6 weeks\nTrial class ₹250',
  'Real estate': 'Two-bedroom apartment · Rent ₹25,000/month\nStudio · Rent ₹14,000/month',
  Other: 'Custom stationery ₹500 per 50 pieces\nGreeting cards ₹40 each',
};
const rules: Record<string, string> = {
  Retail: 'Ask about occasion or budget. Offer pickup. Check delivery area before promising delivery.',
  Clinic:
    'Only handle visit logistics and fees. Ask for a preferred day. Never request symptoms or records or give medical advice.',
  Restaurant:
    'For tables ask date, time and party size. Up to six guests per request. Refer allergens to the kitchen.',
  'Online store':
    'Ask about size and colour when relevant. Returns within 7 days with tags. Never invent order tracking.',
  Salon: 'Suggest a suitable service and duration when listed. Ask for a preferred slot.',
  Services: 'Understand scope and area before suggesting a service. Do not promise a final project price.',
  Education: 'Ask about experience and preferred schedule. Explain only listed fees and durations.',
  'Real estate': 'Qualify by budget and area. Offer a viewing request without promising availability.',
  Other: 'Clarify the request, quantity and timing. Use only listed terms.',
};
export const limits = {
  identity: 700,
  hours: 350,
  offers: 5500,
  policies: 2400,
  process: 1200,
  recommendations: 900,
  handoff: 700,
  faq: 7200,
};
export type Expansion = Record<keyof typeof limits, string>;
export type Brief = {
  industry: string;
  name: string;
  location: string;
  items: string;
  language: string;
  publicNotes?: string;
  profile?: Expansion;
};
export const lines = (v: string) =>
  v
    .split('\n')
    .map((x) => x.trim())
    .filter(Boolean);
// Compare names before prices so a generated description or different price can't override a seed.
export function distinctOffers(items: string, extra = '') {
  const seen = new Set<string>();
  const key = (line: string) => {
    const name = line.split(/(?:\p{Sc}|\b(?:INR|USD|AED|Rs\.?)\s*\d)/iu)[0];
    const normalize = (v: string) =>
      v
        .normalize('NFKC')
        .toLowerCase()
        .replace(/^[\s•*-]+/, '')
        .replace(/[\s:–—-]+$/, '')
        .replace(/\s+/g, ' ');
    return normalize(name) || normalize(line);
  };
  for (const line of lines(items)) seen.add(key(line));
  return lines(extra).filter((line) => {
    const id = key(line);
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}
export function previewProfile(b: Brief, question = '') {
  if (!industries.some(([industry]) => industry === b.industry)) throw Error('Unsupported industry');
  const p = demoProfile(b.industry, b.language, b.name);
  p.address = b.location;
  const data = b.profile;
  const terms = new Set(question.toLowerCase().match(/[\p{L}\p{M}\d]{3,}/gu) || []);
  const rank = (line: string) => [...terms].reduce((n, t) => n + Number(line.toLowerCase().includes(t)), 0);
  if (data) {
    p.hours = data.hours;
    p.handoff = data.handoff;
    p.rules = rulesOf({
      faq: lines(data.faq).map((x) => ({
        question: x.slice(0, x.indexOf('?') + 1),
        answer: x.slice(x.indexOf('?') + 1).trim(),
      })),
      journey: data.process,
      requirements: data.recommendations,
    });
  }
  p.knowledge = [
    'Our location is ' +
      b.location +
      '. Use these supplied items and prices first. Never assume missing details.',
    b.items,
    b.publicNotes ? 'Reviewed public notes: ' + b.publicNotes : '',
    data
      ? [
          data.identity,
          'Illustrative additional offers:',
          ...distinctOffers(b.items, data.offers).sort((a, b) => rank(b) - rank(a)),
          data.policies,
          data.process,
        ].join('\n')
      : rules[b.industry],
    'This is a simulation. No real bookings, orders, payments or team notifications. Never collect personal information.',
  ]
    .filter(Boolean)
    .join('\n');
  return p;
}
