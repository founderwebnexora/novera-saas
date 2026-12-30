export const demoCatalogue = [
  { name: 'Seasonal bouquet', price: 850, detail: 'A mix of seasonal stems' },
  { name: 'Rose bouquet', price: 1200, detail: 'A dozen red roses' },
  { name: 'Lily arrangement', price: 1650, detail: 'White lilies in a glass vase' },
];
export const demoHours = 'Monday to Saturday, 10 am to 6 pm';
const flowerList = demoCatalogue.map(p => p.name + ' ₹' + p.price + ' (' + p.detail + ')').join(', ');
export const industries = [
  [
    'Retail',
    'Petal House',
    'Single store|Multiple branches|Wholesale|Showroom',
    'Which products, prices, delivery zones and returns can you confirm?',
    flowerList + '. Pickup is free. Delivery within 5 km costs ₹100.',
    'Can I get flowers delivered today?',
    'We deliver within 5 km for ₹100. Which area should we check for you?',
  ],
  [
    'Clinic',
    'Sunrise Clinic',
    'Single doctor|Multiple doctors|Specialty centre|Multiple locations',
    'List consultation fees, services, visit lengths and cancellation rules. No patient records.',
    'Consultations cost ₹500 and usually take 30 minutes. Dr Rao sees patients on weekdays.',
    'What does a consultation cost?',
    'A visit with Dr Rao is ₹500. Would you like to request a time?',
  ],
  [
    'Restaurant',
    'Deccan Kitchen',
    'Dine-in|Café|Cloud kitchen|Takeaway|Catering',
    'Add menu prices, reservation limits, delivery areas and ordering hours.',
    'Our lunch thali is ₹280. We take reservations for groups of up to six.',
    'Can I reserve a table for four?',
    'We take requests for up to six people. What date and time would suit you?',
  ],
  [
    'Online store',
    'Urban Threads',
    'Own website|Marketplace|Social store|Mixed retail',
    'Add shipping, tracking, payments, return periods and catalogue details.',
    'Cotton shirts start at ₹950. Returns are accepted within 7 days with tags.',
    'Can I exchange a shirt?',
    'You can return a tagged shirt within 7 days. I can ask the team about an exchange.',
  ],
  [
    'Salon',
    'Bloom Studio',
    'Solo stylist|Team|Multiple studios',
    'List treatments, prices, durations, specialists and cancellation policies.',
    'A haircut is ₹700 and takes 45 minutes. Colour consultations are free.',
    'How long does a haircut take?',
    'Around 45 minutes, and the cut is ₹700. Which day works for you?',
  ],
  [
    'Services',
    'Axis Interiors',
    'Solo consultant|Agency|Field service|Remote team',
    'Include services, service area, quote criteria and consultations.',
    'We offer a free 20-minute design call. Quotes depend on location and area.',
    'Do you offer consultations?',
    'Yes, the first 20-minute call is free. What are you planning?',
  ],
  [
    'Education',
    'Studio School',
    'School|Coaching|Online courses',
    'Add course dates, fees, eligibility and admissions procedures.',
    'Our weekend drawing course runs for 6 weeks and costs ₹3,000.',
    'How long is the drawing course?',
    'Six weekends. Would you like the team to contact you about enrolment?',
  ],
  [
    'Real estate',
    'Courtyard Homes',
    'Agent|Agency|Developer',
    'Add locations, property types, indicative prices and viewing procedures.',
    'We arrange apartment visits in Gachibowli by request.',
    'Can I visit a property?',
    'Yes. What time would suit you for a visit in Gachibowli?',
  ],
  [
    'Other',
    'Paper & Co',
    'One location|Multiple locations|Online|Hybrid',
    'Add what you offer, prices, restrictions and frequently asked questions.',
    'Custom stationery is available in batches of 50.',
    'Do you take custom requests?',
    'Yes, starting at 50 pieces. What would you like printed?',
  ],
];
export const stages = [
  'New',
  'Call attempted',
  'Connected',
  'Interested',
  'Demo scheduled',
  'Demo complete',
  'Payment pending',
  'Won',
  'Lost',
  'Do not contact',
];
export const milestones = [
  'Business review',
  'Meta account',
  'Connect WhatsApp',
  'Configure assistant',
  'Private testing',
  'Owner approval',
  'Completed',
];
export const employeeRoles = ['management', 'sales', 'projects'];
export const capabilities = [
  'Answer questions',
  'Qualify leads',
  'Recommend products',
  'Collect booking requests',
  'Collect order requests',
  'Route to my team',
];
export const routes = [
  'features',
  'industries',
  'pricing',
  'demo',
  'book-demo',
  'contact',
  'assisted-setup',
  'security',
  'privacy',
  'terms',
  'data-deletion',
  'help',
];
export const authPages = [
  'login',
  'signup',
  'forgot-password',
  'reset-password',
  'verify',
  'onboarding',
  'workspaces',
];
export type Profile = {
  rules?: import('./rules').Rules;
  name: string;
  industry: string;
  structure: string;
  plan: string;
  goals: string[];
  languages: string[];
  tone: string;
  hours: string;
  timezone: string;
  address: string;
  knowledge: string;
  handoff: string;
  staff: string;
  questions: string;
  phone: string;
  whatsapp: string;
  greeting: string;
  holidays: string;
  website: string;
};
export function profile(name = '', industry = industries[0][0]): Profile {
  return {
    name,
    industry,
    structure: '',
    plan: 'self',
    goals: [capabilities[0], capabilities[5]],
    languages: ['English'],
    tone: 'Warm and concise',
    timezone: 'Asia/Kolkata',
    hours: '',
    address: '',
    knowledge: '',
    handoff: '',
    staff: '',
    questions: '',
    phone: '',
    whatsapp: 'Unsure',
    greeting: '',
    holidays: '',
    website: '',
  };
}
export function scenario(name: string) {
  return industries.find((row) => row[0] === name) || industries[0];
}
// Only fictional facts are shared with public demos. Never merge workspace data.
export function demoProfile(industry: string, language: string, label?: string) {
  const [kind, name, structures, , facts] = scenario(industry);
  const v = profile(label || name, kind);
  v.structure = structures.split('|')[0];
  v.hours = demoHours;
  v.languages = [language];
  v.knowledge = facts + ' This is a simulation. No real orders, appointments or payments.';
  if (['Retail', 'Online store'].includes(kind)) v.goals.push(capabilities[2]);
  if (['Clinic', 'Salon', 'Restaurant', 'Real estate', 'Services'].includes(kind)) v.goals.push(capabilities[3]);
  return v;
}
export function sample(name: string, q: string, previous = '') {
  const [, business, , , info, question, reply] = scenario(name);
  if (/day and time/i.test(previous) && /\b(today|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i.test(q) && /\d/.test(q))
    return /call/i.test(previous) ? 'Your demo callback is scheduled for the time you chose.' : 'Your demo appointment is scheduled for the time you chose.';
  if (/\b(human|person|staff|speak|team|call|callback)\b/i.test(q))
    return 'What day and time would work for a call with our team?';
  if (name === 'Retail') {
    const chosen = demoCatalogue.find(p => q.toLowerCase().includes(p.name.split(' ')[0].toLowerCase()));
    if (chosen) return chosen.detail + ' for ₹' + chosen.price + '. Would you prefer pickup or delivery?';
    if (/delivery|deliver|pickup/i.test(q)) return reply;
    if (/catalog|flowers|bouquet|options/i.test(q)) return info;
  }
  if (/time|hour|open|close|today/i.test(q) && q !== question)
    return 'We’re open ' + demoHours + '. Which day would you prefer?';
  if (q === question) return reply;
  if (/price|cost|fee|offer|stock|menu|how much/i.test(q)) return info;
  if (/book|schedule|appointment|reserve|visit/i.test(q))
    return 'What day and time would work for your appointment?';
  return 'What would you like to explore at ' + business + ' — prices, hours or a visit?';
}
export function validProfile(v: Profile) {
  return !!(
    v.name?.trim() &&
    v.knowledge?.trim() &&
    v.handoff?.trim() &&
    v.hours?.trim() &&
    v.languages?.length &&
    v.goals?.length &&
    v.structure &&
    industries.some((i) => i[0] === v.industry) &&
    ['self', 'assisted'].includes(v.plan)
  );
}
