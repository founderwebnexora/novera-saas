import { read, type DB } from '../../../lib/backend.ts';
import { autopilotEnabled } from '../../../lib/autopilot.ts';
import { productPayload, safeText } from '../../../lib/novera-ai-instructions.ts';
import { scenario, demoProfile, capabilities, type Profile } from '../../../lib/business.ts';
import { answer } from '../../../lib/assistant.ts';
import { decryptTenantToken } from '../../../../server/crypto.ts';

async function processReply(db: DB, j: any) {
  const t = j.tenant_id,
    c = j.conversation_id;
  const mode = () => read(db.rpc('reply_mode', { workspace: t, thread: c, queued: j.created_at }));
  const [thread, a, history, integration, available] = await Promise.all([
    read(
      db
        .from('conversations')
        .select('mode,needs_response,service_window_expires_at,contacts(wa_id,ai_summary),tenants(status)')
        .eq('tenant_id', t)
        .eq('id', c)
        .single(),
    ),
    read(db.from('assistants').select('*').eq('tenant_id', t).maybeSingle()),
    read(
      db
        .from('messages')
        .select('id,wamid,body,sender_type,is_test,metadata,delivery_status')
        .eq('tenant_id', t)
        .eq('conversation_id', c)
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .limit(8),
    ),
    read(
      db
        .from('whatsapp_integrations')
        .select(
          'phone_number_id,meta_catalog_id,encrypted_access_token,token_iv,token_auth_tag,token_key_version',
        )
        .eq('tenant_id', t)
        .eq('webhook_subscribed', true)
        .eq('health_status', 'healthy')
        .maybeSingle(),
    ),
    mode(),
  ]);
  if (
    !integration ||
    thread.mode === 'human_only' ||
    !thread.needs_response ||
    !(Date.parse(thread.service_window_expires_at) > Date.now()) ||
    history[0]?.id !== j.message_id ||
    !['active', 'onboarding'].includes((thread.tenants as any).status)
  )
    return;
  const sender = (thread.contacts as any)?.wa_id;
  if (!sender) return;
  const demo = process.env.ENABLE_WHATSAPP_DEMO === 'true' && t === process.env.NOVERA_DEMO_TENANT;
  if (!demo && j.payload?.demo) return;
  const test = a?.deployment === 'test';
  if (!available || available === 'paused') return;
  const token = decryptTenantToken({
    ciphertext: integration.encrypted_access_token,
    iv: integration.token_iv,
    authTag: integration.token_auth_tag,
    keyVersion: integration.token_key_version,
  });
  const endpoint =
    'https://graph.facebook.com/' +
    (process.env.META_GRAPH_API_VERSION || 'v25.0') +
    '/' +
    integration.phone_number_id +
    '/messages';
  const headers = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' };
  let businessTurn: { request_data: unknown; memory: string; lead: boolean } | undefined;
  let reply = '';
  let turn: 'handoff' | 'clarification' | undefined;
  let items: string[] = [];
  let full = false;
  const catalog = integration.meta_catalog_id || '';
  const cardsEnabled =
    !!catalog &&
    process.env.WHATSAPP_VERIFIED_CATALOGS?.split(',').includes(
      [t, integration.phone_number_id, catalog].join(':'),
    );
  if (demo) {
    if (process.env.ENABLE_WHATSAPP_DEMO !== 'true' || !j.payload.demo || !history[0].is_test) return;
    const session = await read(
      db
        .from('demo_sessions')
        .select('*')
        .eq('id', j.payload.demo)
        .eq('sender', sender)
        .gt('expires_at', new Date().toISOString())
        .maybeSingle(),
    );
    if (!session) return;
    const [, name] = scenario(session.industry);
    if (history[0].body?.startsWith('Start Novera demo '))
      reply =
        'Demo · ' +
        (session.business || name) +
        ' simulation. Ask about our hours or prices. No real bookings or orders will be made.';
    else {
      const sample = demoProfile(session.industry, session.language, session.business);
      const turns = await read(
        db
          .from('background_jobs')
          .select('message_id')
          .eq('tenant_id', t)
          .eq('conversation_id', c)
          .eq('payload->>demo', session.id)
          .in(
            'message_id',
            history.map((m) => m.id),
          ),
      );
      const ids = new Set(turns.map((row) => row.message_id));
      const messages = history
        .filter(
          (m) =>
            m.is_test &&
            m.body &&
            ((m.sender_type === 'customer' && ids.has(m.id) && !m.body.startsWith('Start Novera demo ')) ||
              (m.sender_type === 'ai' &&
                ids.has(m.metadata?.reply_to) &&
                m.delivery_status !== 'failed' &&
                m.delivery_status !== 'queued' &&
                !m.body.startsWith('Demo · '))),
        )
        .reverse()
        .map((m) => m.sender_type + ': ' + m.body);
      if (!ids.has(j.message_id) || !messages.length) return;
      const demoResponse = await answer(db, t, sample, messages, true);
      reply = demoResponse.handoff
        ? 'A staff member would take over here. This session is a simulation.'
        : demoResponse.reply;
    }
  } else {
    if (
      test !== history[0].is_test ||
      !a ||
      a.deployment === 'off' ||
      (test ? a.tester !== sender || !(Date.parse(a.test_until) > Date.now()) : a.approved !== a.revision)
    )
      return;
    // Legacy draft-only chats remain manual until explicitly enabled by an owner.
    if (
      !test &&
      (available === 'drafts' ||
        a.deployment !== 'autopilot' ||
        thread.mode !== 'autopilot' ||
        !autopilotEnabled() ||
        a.published?.industry === 'Clinic' ||
        a.draft.industry === 'Clinic')
    )
      return;
    const settings: Profile = test ? a.draft : a.published;
    const goals = settings.goals.filter(
      (g) =>
        !a.disabled_goals?.includes(g) &&
        !(available === 'limited' && [capabilities[3], capabilities[4]].includes(g)),
    );
    const question = history[0].body || '';
    if (available === 'closed' && (!a.closure_note || !safeText(a.closure_note) || test)) return;
    if (!goals.length && available !== 'closed') return;
    full = Boolean(
      !test &&
      available !== 'closed' &&
      catalog &&
      cardsEnabled &&
      goals.includes(capabilities[2]) &&
      /^(?:please )?(?:(?:show|send|share)(?: me)? )?(?:(?:the|your|full|product) )*catalog(?:ue)?[.!? ]*$/i.test(
        question,
      ),
    );
    const context = history.filter(
      (m) =>
        !m.is_test &&
        m.body &&
        ['customer', 'human', 'ai'].includes(m.sender_type) &&
        !['failed', 'queued'].includes(m.delivery_status),
    );
    const previous = context.find((m) => m.sender_type !== 'customer');
    const asked = !test && previous?.sender_type === 'ai' && previous.metadata?.turn === 'clarification';
    // Meta also marks the inbound message read. Never signal for manual, test or inactive chats.
    const inbound = history[0];
    if (
      !test &&
      !full &&
      available !== 'closed' &&
      j.attempts === 1 &&
      inbound.sender_type === 'customer' &&
      inbound.wamid &&
      process.env.OPENAI_API_KEY
    ) {
      // Best effort, concurrent with generation. A failed receipt must never retry a customer reply.
      void fetch(endpoint, {
        method: 'POST',
        headers,
        redirect: 'error',
        signal: AbortSignal.timeout(1800),
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          status: 'read',
          message_id: inbound.wamid,
          typing_indicator: { type: 'text' },
        }),
      })
        .then((res) => res.body?.cancel())
        .catch(() => {});
    }
    const result: Awaited<ReturnType<typeof answer>> =
      available === 'closed' || full
        ? {
            reply: full ? 'Browse our catalogue.' : a.closure_note,
            products: [],
            handoff: false,
            clarification: false,
          }
        : await answer(
            db,
            t,
            { ...settings, goals },
            test ? [question] : context.reverse().map((m) => m.sender_type + ': ' + m.body),
            test,
            catalog,
            false,
            asked,
            test ? '' : (thread.contacts as any)?.ai_summary || '',
          );
    items = result.products;
    if (!test && result.handoff) turn = 'handoff';
    else if (!test && result.clarification) turn = 'clarification';
    else if (!test && (result.request || result.memory || result.lead))
      businessTurn = {
        request_data: result.request ?? null,
        memory: result.memory || '',
        lead: !!result.lead,
      };
    reply = result.handoff && test ? 'Test handoff. A real request would go to staff.' : result.reply;
  }
  if (available === 'drafts' || (await mode()) !== available) return;
  if (items.length || full) {
    const current = await read(
      db
        .from('whatsapp_integrations')
        .select('meta_catalog_id,phone_number_id')
        .eq('tenant_id', t)
        .eq('health_status', 'healthy')
        .single(),
    );
    if (current.meta_catalog_id !== catalog || current.phone_number_id !== integration.phone_number_id)
      return;
    if (items.length) {
      const verified = await read(
        db
          .from('meta_catalog_cache')
          .select('retailer_id,product_url')
          .eq('tenant_id', t)
          .eq('meta_catalog_id', catalog)
          .eq('last_sync_status', 'synced')
          .gt('meta_synced_at', new Date(Date.now() - 86400000).toISOString())
          .eq('availability', 'in stock')
          .or('inventory.is.null,inventory.gt.0')
          .in('retailer_id', items),
      );
      if (items.some((x) => !verified.some((v) => v.retailer_id === x))) return;
      if (!cardsEnabled && !test) {
        // Where WhatsApp product cards are unavailable, only link verified Novera inventory.
        const links = [...new Set(items)]
          .flatMap((id) => {
            const url = verified.find((v) => v.retailer_id === id)?.product_url;
            return /^HYD-\d{3}$/.test(id) && url === 'https://novera.webnexora.com/vehicles/' + id
              ? [url]
              : [];
          })
          .slice(0, 3);
        if (links.length) reply += '\n\n' + links.join('\n');
      }
    }
  }
  // Reserve once before a network call. An ambiguous send is reconciled manually, never replayed.
  const reservation = { job: j.id, token: j.lease, version: a?.revision || 0, answer: reply };
  const mid = await read(
    turn
      ? db.rpc('reserve_assistant_turn', { ...reservation, turn })
      : businessTurn
        ? db.rpc('reserve_business_reply', { ...reservation, ...businessTurn })
        : db.rpc('reserve_reply', reservation),
  );
  if (!mid) return;
  const response = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to: sender,
      ...(full
        ? {
            type: 'interactive',
            interactive: {
              type: 'catalog_message',
              body: { text: reply },
              action: { name: 'catalog_message' },
            },
          }
        : productPayload(cardsEnabled ? catalog : '', items, reply)),
    }),
    redirect: 'error',
    signal: AbortSignal.timeout(12000),
  }).catch(() => null);
  const result = await response?.json().catch(() => null);
  const wamid = result?.messages?.[0]?.id;
  if (!response?.ok || !wamid) {
    await read(db.from('messages').update({ delivery_status: 'failed' }).eq('tenant_id', t).eq('id', mid));
    throw Error('delivery');
  }
  await read(db.from('messages').update({ delivery_status: 'sent', wamid }).eq('tenant_id', t).eq('id', mid));
  await read(
    db
      .from('conversations')
      .update({
        last_message_preview: reply.slice(0, 240),
        last_message_at: new Date(),
        needs_response: turn === 'handoff',
      })
      .eq('tenant_id', t)
      .eq('id', c)
      .eq('mode', turn === 'handoff' ? 'human_only' : thread.mode)
      .lt('last_message_at', j.updated_at),
  );
  if (test && !demo)
    await read(
      db
        .from('assistants')
        .update({ tested: a.revision })
        .eq('tenant_id', t)
        .eq('revision', a.revision)
        .eq('deployment', 'test'),
    );
}

export async function runClaimedReply(db: DB, job: any) {
  let status = 'succeeded';
  let failure: string | null = null;
  try {
    await processReply(db, job);
  } catch (e) {
    // Persist only known categories. Provider errors may contain private data.
    const reason = e instanceof Error ? e.message : '';
    failure =
      new Map([
        ['delivery', 'WhatsApp delivery failed or unconfirmed'],
        ['The assistant provider is not configured.', 'Missing AI provider configuration'],
        ['Assistant unavailable. Check model access and usage settings.', 'AI provider rejected request'],
        ['Limit reached. Please try again later.', 'Workspace rate limit reached'],
        ['No complete suggestion was returned.', 'AI output incomplete'],
        ['Invalid response.', 'AI output invalid'],
        ['Could not complete the operation. Please retry.', 'Database operation failed'],
      ]).get(reason) ??
      (e instanceof Error && e.name === 'TimeoutError' ? 'Provider timeout' : 'Reply processing failed');
    status =
      job.attempts >= job.max_attempts || (e instanceof Error && e.message === 'delivery')
        ? 'failed'
        : 'retrying';
  }
  await read(
    db
      .from('background_jobs')
      .update({
        status,
        updated_at: new Date(),
        next_retry_at: new Date(Date.now() + Math.min(600, 5 * 2 ** job.attempts) * 1000),
        last_error: failure,
      })
      .eq('id', job.id)
      .eq('lease', job.lease),
  );

  return status;
}

// The scheduled worker and webhook compete for the same lease. A webhook
// must never claim an unrelated message, even when the queue has a backlog.
export async function deliverInbound(db: DB, tenant: string, wamid: string) {
  const message = await read(
    db
      .from('messages')
      .select('id')
      .eq('tenant_id', tenant)
      .eq('wamid', wamid)
      .eq('sender_type', 'customer')
      .maybeSingle(),
  );
  if (!message) return;
  for (let pass = 0; pass < 2; pass++) {
    const queued = await read(
      db
        .from('background_jobs')
        .select('id,attempts,max_attempts,status,next_retry_at')
        .eq('tenant_id', tenant)
        .eq('message_id', message.id)
        .eq('job_type', 'reply')
        .in('status', ['queued', 'retrying'])
        .maybeSingle(),
    );
    if (!queued || queued.attempts >= queued.max_attempts) return;
    const delay = Date.parse(queued.next_retry_at) - Date.now();
    if (delay > 12000) return;
    if (delay >= 0) await new Promise((resolve) => setTimeout(resolve, delay + 50));
    const now = Date.now();
    const job = await read(
      db
        .from('background_jobs')
        .update({
          status: 'running',
          lease: crypto.randomUUID(),
          attempts: queued.attempts + 1,
          reserved_until: new Date(now + 120000),
          updated_at: new Date(now),
        })
        .eq('id', queued.id)
        .eq('tenant_id', tenant)
        .eq('message_id', message.id)
        .eq('job_type', 'reply')
        .eq('status', queued.status)
        .eq('attempts', queued.attempts)
        .lte('next_retry_at', new Date(now).toISOString())
        .select('*')
        .maybeSingle(),
    );
    if (!job || (await runClaimedReply(db, job)) !== 'retrying') return;
  }
}
