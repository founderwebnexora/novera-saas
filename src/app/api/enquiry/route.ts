import { clean, endpoint, read, phone, requireThat } from '../../../lib/backend';
import { scenario } from '../../../lib/business';
export const POST = endpoint(async ({ db, b }) => {
  const email = clean(b.email, 120).toLowerCase(),
    person = clean(b.person),
    company = clean(b.company),
    source = clean(b.source);
  requireThat(
    b.consent === 'on' &&
      person &&
      company &&
      /^\S+@\S+\.\S+$/.test(email) &&
      ['book-demo', 'contact', 'assisted-setup'].includes(source),
    'Complete the contact details and consent.',
    400,
  );
  const ref = clean(b.ref, 60);
  const rep =
    ref && /^[a-f\d-]{36}$/i.test(ref)
      ? await read(
          db
            .from('platform_staff')
            .select('user_id')
            .eq('user_id', ref)
            .eq('active', true)
            .overlaps('roles', ['sales', 'founder'])
            .maybeSingle(),
        )
      : null;
  const { error } = await db
    .from('sales_leads')
    .insert({
      source,
      email,
      person,
      company,
      industry: scenario(b.industry)[0],
      phone: phone(b.phone),
      note: clean(b.note, 600),
      consent_at: new Date(),
      owner_id: rep?.user_id,
      plan: source === 'assisted-setup' ? 'assisted' : 'self',
    });
  requireThat(!error || error.code === '23505', 'We couldn’t save your request.', 503);
}, true);
