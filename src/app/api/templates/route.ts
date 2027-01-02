import { checkThread, clean, endpoint, member, read, requireThat, uuid, quota } from '../../../lib/backend';
import { decryptTenantToken } from '../../../../server/crypto.ts';
// Only approved text-only utility templates with positional body fields.
export const POST = endpoint(async ({ db, user, b }) => {
  const t = b.tenantId,
    c = uuid(b.id);
  const m = await member(db, user, t);
  await checkThread(db, t, m.id, c);
  const conversation = await read(
    db
      .from('conversations')
      .select('contact_id,contacts(wa_id,template_permission_at)')
      .eq('tenant_id', t)
      .eq('id', c)
      .single(),
  );
  const contact = conversation.contacts as any;
  if (b.action === 'consent') {
    const note = clean(b.note, 250);
    requireThat(note.length >= 8 || b.revoke, 'Record how and when permission was obtained.', 400);
    await read(
      db
        .from('contacts')
        .update({
          template_permission_at: b.revoke ? null : new Date(),
          template_permission_note: b.revoke ? null : note,
        })
        .eq('tenant_id', t)
        .eq('id', conversation.contact_id),
    );
    await read(
      db.from('audit_logs').insert({
        tenant_id: t,
        entity_type: 'contact',
        entity_id: conversation.contact_id,
        actor: user.id,
        action: b.revoke ? 'revoke_consent' : 'utility_consent',
      }),
    );
    return;
  }
  const link = await read(
    db.from('whatsapp_integrations').select('*').eq('tenant_id', t).eq('webhook_subscribed', true).single(),
  );
  const token = decryptTenantToken({
    ciphertext: link.encrypted_access_token,
    iv: link.token_iv,
    authTag: link.token_auth_tag,
    keyVersion: link.token_key_version,
  });
  const graph = 'https://graph.facebook.com/' + (process.env.META_GRAPH_API_VERSION || 'v25.0') + '/';
  const headers = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' };
  const list = await fetch(
    graph + link.waba_id + '/message_templates?fields=name,status,category,language,components&limit=100',
    { headers, cache: 'no-store' },
  );
  requireThat(list.ok, 'Could not load templates from Meta.', 409);
  const templates = (await list.json()).data
    .filter(
      (x: any) =>
        x.status === 'APPROVED' &&
        x.category === 'UTILITY' &&
        x.components.length === 1 &&
        x.components[0].type === 'BODY' &&
        !/{{[a-z]/i.test(x.components[0].text),
    )
    .map((x: any) => ({ name: x.name, language: x.language, text: x.components[0].text }));
  if (b.action === 'list') return { templates, consent: !!contact.template_permission_at };
  requireThat(
    b.action === 'send' && contact.template_permission_at && b.confirm,
    'Record permission for service updates first.',
    409,
  );
  const item = templates.find((x: any) => x.name === b.name && x.language === b.language);
  requireThat(
    item &&
      Array.isArray(b.values) &&
      b.values.length === (item.text.match(/{{\d+}}/g) || []).length &&
      b.values.every((s: any) => clean(s) && s.length <= 100 && !/[\r\n]/.test(s)),
    'Check all template values.',
    400,
  );
  await quota(db, 'templates:' + t + ':' + c, 3);
  const body = item.text.replace(/{{(\d+)}}/g, (_: string, i: string) => b.values[Number(i) - 1]);
  await read(
    db
      .from('conversations')
      .update({ controls_changed: new Date().toISOString() })
      .eq('tenant_id', t)
      .eq('id', c),
  );
  const msg = await read(
    db
      .from('messages')
      .insert({
        tenant_id: t,
        conversation_id: c,
        sender_type: 'human',
        sender_member_id: m.id,
        source: 'web_dashboard',
        message_type: 'template',
        metadata: {
          seen_id: b.seenId ? uuid(b.seenId) : null,
          ...(b.reviewId ? { review_id: uuid(b.reviewId), review_version: b.revision } : {}),
        },
        body,
        delivery_status: 'queued',
      })
      .select('id,created_at')
      .single(),
  );
  const r = await fetch(graph + link.phone_number_id + '/messages', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to: contact.wa_id,
      type: 'template',
      template: {
        name: item.name,
        language: { code: item.language },
        components: b.values.length
          ? [{ type: 'body', parameters: b.values.map((text: string) => ({ type: 'text', text })) }]
          : [],
      },
    }),
  });
  const wamid = (r.ok && (await r.json()).messages?.[0]?.id) || undefined;
  await read(
    db
      .from('messages')
      .update({ wamid, delivery_status: wamid ? 'sent' : 'failed' })
      .eq('tenant_id', t)
      .eq('id', msg.id),
  );
  requireThat(wamid, 'Meta did not accept this template.', 409);
  await read(
    db
      .from('conversations')
      .update({
        needs_response: false,
        last_message_preview: body.slice(0, 240),
        last_message_at: msg.created_at,
      })
      .eq('tenant_id', t)
      .lte('last_message_at', msg.created_at)
      .eq('id', c),
  );
});
