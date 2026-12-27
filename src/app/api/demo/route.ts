import { clean, endpoint, read, uuid, staff, requireThat, quota } from '../../../lib/backend';
import { answer } from '../../../lib/assistant';
import { scenario, demoProfile } from '../../../lib/business';
function options() {
  const ai = Boolean(process.env.ENABLE_BROWSER_DEMO === 'true' && process.env.NOVERA_DEMO_TENANT && process.env.OPENAI_API_KEY);
  return { ai, whatsapp: Boolean(process.env.ENABLE_WHATSAPP_DEMO === 'true' &&
    process.env.NOVERA_DEMO_NUMBER && process.env.NOVERA_DEMO_TENANT && process.env.CRON_SECRET && process.env.OPENAI_API_KEY) };
}
export function GET() {
  return Response.json(options(), { headers: { 'Cache-Control': 'no-store' } });
}
export const POST = endpoint(async ({ request, db, b, user }) => {
  const number = process.env.NOVERA_DEMO_NUMBER;
  const config = options();
  const tenant = uuid(process.env.NOVERA_DEMO_TENANT);
  const [industry, name] = scenario(b.industry);
  requireThat(industry === b.industry, 'Choose a supported business.', 400);
  const language = ['Hindi', 'Telugu'].includes(b.language) ? b.language : 'English';
  if (b.lead) {
    const { can } = await staff(db, user, request);
    requireThat(can('sales'));
    const row = await read(
      db.from('sales_leads').select('owner_id,stage').eq('id', uuid(b.lead)).maybeSingle(),
    );
    requireThat(row && row.stage !== 'Do not contact' && (row.owner_id === user.id || can('founder')));
  }
  if (b.action === 'chat') {
    requireThat(config.ai, 'Live demo is offline.', 503);
    const question = clean(b.question, 500);
    requireThat(question, 'Enter a question.', 400);
    await quota(db, 'browser-demo:' + tenant, 30);
    const profile = demoProfile(industry, language, b.lead ? clean(b.name, 80) : name);
    const previous = Array.isArray(b.previous) ? b.previous.slice(-3).map((x: unknown) => 'customer: ' + clean(x, 300)) : [];
    const response = await answer(db, tenant, profile, [...previous, 'customer: ' + question], true);
    return { reply: response.handoff ? 'A team member would take over here. No one was contacted.' : response.reply };
  }
  requireThat(config.whatsapp && number && /^\d{7,15}$/.test(number), 'WhatsApp demo is offline.', 503);
  const wa = await read(db.from('whatsapp_integrations').select('display_phone_number').eq('tenant_id', tenant)
    .eq('health_status', 'healthy').eq('webhook_subscribed', true).maybeSingle());
  requireThat(wa?.display_phone_number?.replace(/\D/g, '') === number, 'Check the demo number.', 503);
  const result = await read(
    db
      .from('demo_sessions')
      .insert({
        industry,
        business: b.lead ? clean(b.name, 80) || name : name,
        language,
        lead_id: b.lead || null,
        rep: user?.id,
      })
      .select('id')
      .single(),
  );
  if (b.lead)
    await read(
      db.from('sales_events').insert({ lead_id: b.lead, actor: user.id, detail: 'Demo link created' }),
    );
  return { url: 'https://wa.me/' + number + '?text=' + encodeURIComponent('Start Novera demo ' + result.id) };
}, true);
