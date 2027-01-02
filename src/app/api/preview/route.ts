import { createHash } from 'node:crypto';
import { clean, endpoint, read, requireThat, quota } from '../../../lib/backend.ts';
import { previewProfile, lines, distinctOffers } from '../../../lib/sales-preview.ts';
import { demoChat, demoHistory } from '../../../lib/demo-chat.ts';
export const POST = endpoint(async ({ db, b }) => {
  const token = clean(b.token, 80);
  requireThat(/^[a-f0-9]{64}$/.test(token), 'Invalid demo link.', 400);
  const key = createHash('sha256').update(token).digest('hex');
  const now = new Date().toISOString();
  const row = await read(
    db
      .from('sales_previews')
      .select(
        'settings,expires_at,rep,platform_staff!inner(active,roles,expires_at),sales_leads(stage,owner_id)',
      )
      .eq('token_hash', key)
      .gt('expires_at', now)
      .maybeSingle(),
  );
  const staff = row?.platform_staff as any,
    lead = row?.sales_leads as any;
  const founder = staff?.roles.includes('founder');
  requireThat(
    staff?.active &&
      (!staff.expires_at || Date.parse(staff.expires_at) > Date.now()) &&
      (founder || staff.roles.includes('sales')) &&
      (!lead || (lead.stage !== 'Do not contact' && (founder || lead.owner_id === row.rep))),
    'This demo has ended. Ask your representative for a new link.',
    410,
  );
  const brief = row.settings;
  if (b.action === 'open')
    return {
      name: brief.name,
      location: brief.location,
      expires: row.expires_at,
      offers: [...lines(brief.items), ...distinctOffers(brief.items, brief.profile?.offers)],
    };
  const question = clean(b.question, 500);
  requireThat(question, 'Enter a question.', 400);
  await quota(db, 'preview-chat:' + key, 90, 60);
  return demoChat(
    db,
    'preview:' + row.rep,
    previewProfile(brief, question),
    demoHistory(b.previous, question),
    row.rep,
  );
}, true);
