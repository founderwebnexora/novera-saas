import { createHash } from 'node:crypto';
import { clean, endpoint, read, requireThat, quota } from '../../../lib/backend.ts';
import { previewProfile } from '../../../lib/sales-preview.ts';
import { answer } from '../../../lib/assistant.ts';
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
  if (b.action === 'open') return { name: brief.name, location: brief.location, expires: row.expires_at };
  const question = clean(b.question, 500);
  requireThat(question, 'Enter a question.', 400);
  await quota(db, 'preview-chat:' + key, 15, 900);
  const previous: string[] = Array.isArray(b.previous)
    ? b.previous.slice(-6).map((m: any) => (m?.from === 'ai' ? 'ai: ' : 'customer: ') + clean(m?.text, 420))
    : [];
  const result = await answer(
    db,
    'preview:' + row.rep,
    previewProfile(brief, question),
    [...previous, 'customer: ' + question],
    true,
    '',
    false,
    false,
    '',
    row.rep,
  );
  return {
    reply:
      result.handoff || result.request
        ? 'In a live chat our team would review this request. No one was contacted.'
        : result.reply,
  };
}, true);
