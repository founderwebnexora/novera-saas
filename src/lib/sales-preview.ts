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
export type Brief = { industry: string; name: string; location: string; items: string; language: string };
export function previewProfile(b: Brief) {
  if (!industries.some(([industry]) => industry === b.industry)) throw Error('Unsupported industry');
  const p = demoProfile(b.industry, b.language, b.name);
  p.address = b.location;
  p.knowledge =
    'Our location is ' +
    b.location +
    '. Our only offers and prices are below. Never assume missing details.\n' +
    b.items +
    '\n' +
    rules[b.industry] +
    ' This is a simulation. No real bookings, orders, payments or team notifications. Never collect personal information.';
  return p;
}
