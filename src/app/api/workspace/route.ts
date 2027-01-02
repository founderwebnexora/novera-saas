import { decryptTenantToken } from '../../../../server/crypto';
import { autopilotEnabled } from '../../../lib/autopilot';
import { graphUrl, tenantToken } from '../../../../server/catalogue';
import { safeText } from '../../../lib/novera-ai-instructions';
import {
  clean,
  checkThread,
  member,
  endpoint,
  read,
  uuid,
  requireThat,
  quota,
  fail,
} from '../../../lib/backend';
import { validProfile, profile, scenario, capabilities, type Profile } from '../../../lib/business';
import { google, checkFree, syncBooking } from '../../../lib/google';
import { answer } from '../../../lib/assistant';
import { rulesOf } from '../../../lib/rules';
function sanitize(input: any) {
  const result = profile();
  for (const key of Object.keys(result) as (keyof Profile)[]) {
    if (key === 'rules') continue;
    if (key === 'goals' || key === 'languages') {
      const allowed = key === 'goals' ? capabilities : ['English', 'Hindi', 'Telugu'];
      result[key] = allowed.filter((x) => input?.[key]?.includes?.(x));
    } else result[key] = clean(input?.[key], key === 'knowledge' ? 9000 : 800);
  }
  requireThat(
    result.name.length > 1 &&
      ['self', 'assisted'].includes(result.plan) &&
      scenario(result.industry)[0] === result.industry,
    'Choose an industry, plan and business name.',
    400,
  );
  try {
    Intl.DateTimeFormat('en', { timeZone: result.timezone });
  } catch {
    fail('Check your time zone, for example Asia/Kolkata.', 400);
  }
  result.rules = rulesOf(input?.rules);
  requireThat(
    !result.rules.followUp || safeText(result.rules.followUp),
    'Use a short, neutral handover message without greetings.',
    400,
  );
  return result;
}
export const POST = endpoint(async ({ user, b, db }) => {
  const action = b.action,
    t = b.tenantId,
    now = new Date().toISOString();
  if (action === 'create') {
    await quota(db, 'create:' + user.id, 6, 86400);
    return {
      id: await read(db.rpc('start_workspace', { owner_id: user.id, business: sanitize(b.profile) })),
    };
  }
  if (action === 'accept') {
    const tenant = await read(db.rpc('join_team', { account: user.id, invite: uuid(b.id) }));
    requireThat(tenant, 'This invitation expired or your email is unverified.', 403);
    return { tenant };
  }
  if (action === 'list') {
    const invitations = await db
      .from('team_invitations')
      .select('id,role,supervisor,tenants(name)')
      .eq('email', user.email?.toLowerCase())
      .gt('expires_at', new Date().toISOString());
    const memberships = await read(
      db
        .from('tenant_memberships')
        .select('tenant_id,role,supervisor,tenants(name,industry,status)')
        .eq('user_id', user.id)
        .eq('active', true),
    );
    const pending = await db
      .from('implementations')
      .select('id,company')
      .eq('owner_email', user.email?.toLowerCase())
      .is('tenant_id', null);
    return {
      memberships,
      invitations: user.email_confirmed_at ? invitations.data || [] : [],
      pending: user.email_confirmed_at ? pending.data || [] : [],
    };
  }
  const m = await member(db, user, t);
  const manage = ['owner', 'admin'].includes(m.role);
  if (
    [
      'requests',
      'readThread',
      'threadInfo',
      'summary',
      'assist',
      'control',
      'mode',
      'stage',
      'suggestion',
    ].includes(action)
  )
    await checkThread(db, t, m.id, b.id);
  if (['report', 'calendar'].includes(action)) requireThat(manage || m.supervisor);
  if (['book', 'cancel', 'retry-sync'].includes(action)) requireThat(manage);
  if (action === 'requests') {
    const rows = await read(
      db
        .from('action_requests')
        .select('id,conversation_id,proposal,state,created_at,revision')
        .eq('tenant_id', t)
        .eq('conversation_id', uuid(b.id))
        .order('created_at', { ascending: false })
        .limit(40),
    );
    return { rows };
  }
  if (action === 'decide') {
    requireThat(m.role === 'owner' && ['approved', 'declined'].includes(b.decision));
    requireThat(
      await read(
        db.rpc('decide_request', {
          workspace: t,
          actor_id: user.id,
          request_id: uuid(b.request),
          decision: b.decision,
        }),
      ),
      'Already reviewed, rules changed or the price or stock has changed. Refresh and request a new quote.',
      409,
    );
    return { ok: true };
  }
  if (action === 'history') {
    requireThat(m.role === 'owner');
    return {
      rows: await read(
        db
          .from('rule_history')
          .select('profile,revision,saved_at')
          .eq('tenant_id', t)
          .order('revision', { ascending: false })
          .limit(5),
      ),
    };
  }
  if (action === 'mobileSync') {
    requireThat(manage);
    await quota(db, 'mobileSync:' + t, 30, 60);
    const r = await read(
      db
        .from('whatsapp_integrations')
        .select(
          'meta_app_id,phone_number_id,encrypted_app_secret,app_secret_iv,app_secret_auth_tag,encrypted_access_token,token_iv,token_auth_tag,token_key_version',
        )
        .eq('tenant_id', t)
        .single(),
    );
    requireThat(/^\d+$/.test(r.meta_app_id) && /^\d+$/.test(r.phone_number_id));
    const secret = decryptTenantToken({
      ciphertext: r.encrypted_app_secret,
      iv: r.app_secret_iv,
      authTag: r.app_secret_auth_tag,
      keyVersion: r.token_key_version,
    });
    const get = async (path: string, token: string) => {
      const response = await fetch(graphUrl(path), {
        headers: { Authorization: 'Bearer ' + token },
        cache: 'no-store',
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
      });
      return response.ok ? response.json() : null;
    };
    const [apps, phone] = await Promise.all([
      get(r.meta_app_id + '/subscriptions', r.meta_app_id + '|' + secret),
      get(r.phone_number_id + '?fields=is_on_biz_app', tenantToken(r)),
    ]);
    const wa = apps?.data?.find((item: any) => item.object === 'whatsapp_business_account');
    return {
      linked: phone?.is_on_biz_app ?? null,
      subscribed: apps?.data
        ? !!(wa?.active && wa.fields?.some((f: any) => (f.name || f) === 'smb_message_echoes'))
        : null,
    };
  }
  if (action === 'readThread') {
    await read(
      db
        .from('conversations')
        .update({ unread_count: 0 })
        .eq('tenant_id', t)
        .eq('id', uuid(b.id))
        .eq('last_message_at', clean(b.at))
        .eq('unread_count', Number(b.count)),
    );
    return;
  }
  if (action === 'threadInfo' || action === 'summary' || action === 'assist') {
    const id = uuid(b.id);
    const c = await read(
      db
        .from('conversations')
        .select('contact_id,assigned_member_id')
        .eq('id', id)
        .eq('tenant_id', t)
        .single(),
    );
    if (action === 'threadInfo') {
      const [agent, bookings, notes] = await Promise.all([
        c.assigned_member_id
          ? read(
              db
                .from('tenant_memberships')
                .select('display_name')
                .eq('tenant_id', t)
                .eq('id', c.assigned_member_id)
                .maybeSingle(),
            )
          : null,
        read(
          db
            .from('bookings')
            .select('id,status,starts_at')
            .eq('tenant_id', t)
            .eq('contact_id', c.contact_id)
            .order('starts_at', { ascending: false })
            .limit(8),
        ),
        read(
          db
            .from('internal_notes')
            .select('id,content,created_at,author_member_id')
            .eq('tenant_id', t)
            .eq('conversation_id', id)
            .order('created_at', { ascending: false })
            .limit(50),
        ),
      ]);
      return { agent: agent?.display_name, bookings, notes };
    }
    const a = await read(
      db.from('assistants').select('published,draft,finished,deployment').eq('tenant_id', t).single(),
    );
    const settings = a.deployment !== 'off' && a.published ? a.published : manage ? a.draft : null;
    requireThat(
      settings && a.finished && settings.industry !== 'Clinic',
      'AI assistance is unavailable for this profile.',
      409,
    );
    const history = await read(
      db
        .from('messages')
        .select('id,body,sender_type,delivery_status')
        .eq('tenant_id', t)
        .eq('conversation_id', id)
        .eq('is_test', false)
        .eq('message_type', 'text')
        .order('created_at', { ascending: false })
        .limit(12),
    );
    requireThat(
      history.length &&
        (action === 'summary' || (history[0].id === b.latest && history[0].sender_type === 'customer')),
      'Select a recent customer text message.',
      409,
    );
    const lines = history
      .reverse()
      .filter((x) => x.body && !['failed', 'queued'].includes(x.delivery_status))
      .map((x) => x.sender_type + ': ' + x.body);
    requireThat(lines.length, 'No recent text to review.', 409);
    const wa = await read(
      db.from('whatsapp_integrations').select('meta_catalog_id').eq('tenant_id', t).maybeSingle(),
    );
    const result = await answer(
      db,
      t,
      settings,
      lines,
      false,
      action === 'assist' ? wa?.meta_catalog_id || '' : '',
      action === 'summary',
    );
    requireThat(!result.handoff, 'This request needs a team member.', 409);
    return { text: result.reply };
  }
  if (action === 'pickProducts') {
    const wa = await read(
      db.from('whatsapp_integrations').select('meta_catalog_id').eq('tenant_id', t).maybeSingle(),
    );
    if (!wa?.meta_catalog_id) return [];
    return read(
      db
        .from('meta_catalog_cache')
        .select('id,name,price_amount,currency,product_url')
        .eq('tenant_id', t)
        .eq('meta_catalog_id', wa.meta_catalog_id)
        .eq('availability', 'in stock')
        .eq('last_sync_status', 'synced')
        .gt('meta_synced_at', new Date(Date.now() - 86400000).toISOString())
        .or('inventory.is.null,inventory.gt.0')
        .order('name')
        .limit(300),
    );
  }
  const audit = async () =>
    read(db.from('audit_logs').insert({ tenant_id: t, actor: user.id, action, entity_type: 'workspace' }));
  if (['invite', 'revoke', 'remove', 'team'].includes(action)) {
    requireThat(m.role === 'owner');
    if (action === 'team')
      return {
        members: await read(
          db
            .from('tenant_memberships')
            .select('id,role,email,supervisor')
            .eq('tenant_id', t)
            .eq('active', true),
        ),
        invites: await read(
          db.from('team_invitations').select('id,email,role,expires_at,supervisor').eq('tenant_id', t),
        ),
      };
    if (action === 'invite') {
      const email = clean(b.email, 160).toLowerCase();
      requireThat(
        /^\S+@\S+\.\S+$/.test(email) &&
          ['agent', 'supervisor'].includes(b.role) &&
          email !== user.email?.toLowerCase(),
        'Enter a different valid team email.',
        400,
      );
      await read(
        db.from('team_invitations').upsert(
          {
            tenant_id: t,
            email,
            role: 'agent',
            supervisor: b.role === 'supervisor',
            expires_at: new Date(Date.now() + 604800000),
          },
          { onConflict: 'tenant_id,email' },
        ),
      );
    } else if (action === 'remove') {
      await read(
        db.rpc('review_action', {
          workspace: t,
          account: user.id,
          cmd: { action: 'remove', target: uuid(b.id) },
        }),
      );
      return;
    } else await read(db.from('team_invitations').delete().eq('id', uuid(b.id)).eq('tenant_id', t));
    await read(
      db.from('customer_events').insert({
        tenant_id: t,
        actor_id: m.id,
        event: action,
        details: action === 'invite' ? { role: b.role, email: clean(b.email, 160) } : { invite: b.id },
      }),
    );
    await audit();
    return;
  }
  const until = () => {
    if (!b.until) return null;
    const value = Date.parse(b.until);
    requireThat(
      value > Date.now() && value < Date.now() + 366 * 86400000,
      'Choose a future time within one year.',
      400,
    );
    return new Date(value).toISOString();
  };
  if (action === 'availability') {
    requireThat(manage && ['normal', 'paused', 'closed', 'limited'].includes(b.mode));
    const weekly: Record<string, string> = {};
    for (let day = 1; day <= 7; day++) {
      const v = b.weekly?.[day];
      if (!v) continue;
      requireThat(
        v === 'off' ||
          (typeof v === 'string' &&
            /^([01]\d|2[0-3]):[0-5]\d-([01]\d|2[0-3]):[0-5]\d$/.test(v) &&
            v.slice(0, 5) < v.slice(6)),
        'Check your opening and closing hours.',
        400,
      );
      weekly[day] = v;
    }
    if (b.note)
      requireThat(safeText(clean(b.note, 300)), 'Use a neutral closure message without greetings.', 400);
    const patch = {
      availability: b.mode,
      resume_at: b.mode === 'normal' ? null : until(),
      weekly,
      disabled_goals: capabilities.filter((x) => b.disabled?.includes(x)),
      closure_note: clean(b.note, 300),
    };
    await read(db.from('assistants').update(patch).eq('tenant_id', t).select('tenant_id').single());
    await read(
      db
        .from('audit_logs')
        .insert({ tenant_id: t, actor: user.id, action, entity_type: 'assistant', details: patch }),
    );
    return;
  }
  if (action === 'control') {
    requireThat(['review', 'takeover', 'autopilot', 'policy'].includes(b.value));
    if (b.value === 'autopilot') requireThat(autopilotEnabled());
    const cmd = {
      thread: uuid(b.id),
      value: b.value,
      version: b.version,
      seenId: b.seenId ? uuid(b.seenId) : null,
      handled: b.handled === true,
      minutes: b.minutes,
      agents: b.agents === true,
    };
    const { error } = await db.rpc('chat_control', { workspace: t, account: user.id, cmd });
    if (error?.message === 'Chat held: opt_out') fail('Customer opted out. Automation remains off.', 409);
    if (error?.message === 'Chat held: sending') fail('Wait for the current message to finish sending.', 409);
    if (error?.message === 'Chat held: human_required') fail('Check the human handoff, verification or delivery issue first.', 409);
    if (error)
      fail(
        error.message === 'Review reassignment required'
          ? 'Assign the open requests to yourself before taking over.'
          : error.message === 'Review blocked'
            ? 'Autopilot needs an approved, active assistant for this workspace.'
            : error.message === 'Access denied'
              ? 'You do not have permission to change this chat.'
              : 'Control changed. Refresh and try again.',
        409,
      );
    return { ok: true };
  }
  if (action === 'enableAllChats' || (action === 'mode' && b.value === 'autopilot')) {
    requireThat(m.role === 'owner' && autopilotEnabled());
    const all = action === 'enableAllChats';
    if (all) requireThat(b.confirm === true);
    const changed = await read(
      db.rpc('enable_chat_autopilot', {
        workspace: t,
        owner_user: user.id,
        expected_revision: Number(b.revision),
        only_chat: all ? null : uuid(b.id),
      }),
    );
    if (!all)
      requireThat(
        changed === 1,
        'This chat can’t be resumed. Check for an opt-out or refresh the inbox.',
        409,
      );
    return { changed };
  }
  if (action === 'mode' || action === 'stage') {
    requireThat(
      (action === 'mode'
        ? ['human_only']
        : ['new', 'engaged', 'qualified', 'proposal', 'booked', 'won', 'lost']
      ).includes(b.value),
    );
    await read(
      db.rpc('review_action', {
        workspace: t,
        account: user.id,
        cmd: { action, thread: uuid(b.id), value: b.value },
      }),
    );
    return;
  }
  if (action === 'report')
    return await read(
      db.rpc('workspace_report', { workspace: t, days: [7, 14, 30].includes(b.days) ? b.days : 7 }),
    );
  if (action === 'support') {
    await quota(db, 'support:' + t, 6);
    requireThat(clean(b.topic));
    await read(db.from('support_tickets').insert({ tenant_id: t, topic: clean(b.topic, 1000) }));
    return;
  }
  if (action === 'suggestion' || action === 'dismiss') {
    const q = db.from('ai_suggestions');
    if (action === 'dismiss') {
      const suggestion = await read(
        db.from('ai_suggestions').select('conversation_id').eq('tenant_id', t).eq('id', uuid(b.id)).single(),
      );
      await checkThread(db, t, m.id, suggestion.conversation_id);
      await read(q.update({ status: 'dismissed' }).eq('tenant_id', t).eq('id', uuid(b.id)));
      return;
    }
    return {
      item: await read(
        q
          .select('id,body,message_id')
          .eq('tenant_id', t)
          .eq('conversation_id', uuid(b.id))
          .eq('status', 'draft')
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
      ),
    };
  }
  if (action === 'services')
    return {
      services: await read(
        db
          .from('booking_services')
          .select('id,name,duration_minutes')
          .eq('tenant_id', t)
          .eq('active', true)
          .order('name'),
      ),
    };
  if (action === 'calendar') {
    const [contacts, services, calendars, bookings] = await Promise.all(
      ['contacts', 'booking_services', 'booking_calendars', 'bookings'].map((x) =>
        read(db.from(x).select('*').eq('tenant_id', t).limit(1000)),
      ),
    );
    return { contacts, services, calendars, bookings };
  }
  if (action === 'add-service' || action === 'add-calendar') {
    requireThat(manage && clean(b.name));
    const service = action === 'add-service';
    await read(
      db.from(service ? 'booking_services' : 'booking_calendars').insert({
        tenant_id: t,
        ...(service
          ? {
              name: clean(b.name),
              duration_minutes: Math.max(5, Math.min(600, Number(b.minutes) || 30)),
              buffer_after_minutes: 0,
            }
          : { label: clean(b.name) }),
      }),
    );
    return;
  }
  if (['book', 'cancel', 'retry-sync'].includes(action)) {
    const client = await google(db, t);
    const existing = b.id
      ? await read(
          db
            .from('bookings')
            .select('id,remote_calendar,google_event_id,booking_calendars(google_calendar_id)')
            .eq('tenant_id', t)
            .eq('id', uuid(b.id))
            .single(),
        )
      : null;
    if (existing)
      requireThat(
        !(existing.booking_calendars as any)?.google_calendar_id,
        'Use the original calendar to edit this event.',
        409,
      );
    if (existing?.remote_calendar)
      requireThat(
        client?.calendar === existing.remote_calendar,
        'Reconnect the original calendar first.',
        409,
      );
    let id = b.id;
    if (action === 'cancel')
      await read(
        db
          .from('bookings')
          .update({ status: 'cancelled' })
          .eq('tenant_id', t)
          .eq('id', uuid(id))
          .select('id')
          .single(),
      );
    else if (action === 'book') {
      const service = await read(
        db.from('booking_services').select('*').eq('tenant_id', t).eq('id', uuid(b.service)).single(),
      );
      const calendar = await read(
        db
          .from('booking_calendars')
          .select('id')
          .eq('tenant_id', t)
          .eq('id', uuid(b.calendar))
          .is('google_calendar_id', null)
          .single(),
      );
      requireThat(Date.parse(b.start) > Date.now(), 'Choose a future slot.', 400);
      const end = new Date(Date.parse(b.start) + 60000 * service.duration_minutes).toISOString();
      if (client?.calendar) await checkFree(client, b.start, end, existing?.google_event_id);
      id = await read(
        db.rpc('reserve_booking', {
          workspace: t,
          customer: uuid(b.contact),
          calendar: calendar.id,
          service: service.id,
          start_time: b.start,
          end_time: end,
          existing: existing?.id || null,
        }),
      );
      requireThat(id, 'Booking changed. Refresh and try again.', 409);
    } else requireThat(client?.calendar && existing?.remote_calendar);
    await audit();
    if (client?.calendar && (action !== 'cancel' || existing?.remote_calendar))
      return { sync: await syncBooking(db, t, id, client) };
    return;
  }
  const { data: a, error } = await db.from('assistants').select('*').eq('tenant_id', t).maybeSingle();
  const wa = await read(
    db
      .from('whatsapp_integrations')
      .select('health_status,webhook_subscribed,display_phone_number')
      .eq('tenant_id', t)
      .maybeSingle(),
  );
  if (action === 'load') {
    if (error && !['PGRST205', '42P01'].includes(error.code))
      fail('Workspace configuration could not load.', 503);
    const setup = error
      ? null
      : await read(db.from('implementations').select('step,company').eq('tenant_id', t).maybeSingle());
    return {
      assistant: manage
        ? a
        : {
            finished: true,
            deployment: a?.deployment,
            test_until: a?.test_until,
            weekly: a?.weekly,
            availability: a?.availability,
            resume_at: a?.resume_at,
          },
      wa,
      manage,
      owner: m.role === 'owner',
      memberId: m.id,
      supervisor: manage || m.supervisor,
      hasTeam:
        m.role !== 'owner' ||
        !!(
          await read(
            db
              .from('tenant_memberships')
              .select('id')
              .eq('tenant_id', t)
              .eq('active', true)
              .neq('role', 'owner')
              .limit(1),
          )
        ).length,
      setup,
      legacy: !!error,
      hasReview:
        m.role === 'owner' &&
        a?.deployment === 'autopilot' &&
        !!(
          await read(
            db.from('conversations').select('id').eq('tenant_id', t).eq('mode', 'human_only').limit(1),
          )
        ).length,
      allowAutopilot: autopilotEnabled(),
      demoOnly: process.env.ENABLE_WHATSAPP_DEMO === 'true' && t === process.env.NOVERA_DEMO_TENANT,
    };
  }
  requireThat(manage);
  if (action === 'save') {
    const editing = b.settings === true;
    if (editing)
      requireThat(
        a?.finished && b.step === 5 && b.profile?.plan === a.draft.plan,
        'The saved plan must stay unchanged.',
        409,
      );
    const v = sanitize(b.profile);
    const step = Math.max(0, Math.min(5, Number(b.step) || 0));
    if (step === 5 && v.plan === 'assisted')
      requireThat(
        m.role === 'owner' && user.email_confirmed_at,
        'The verified workspace owner must complete assisted setup.',
      );
    if (step === 5)
      requireThat(
        validProfile(v),
        'Add your hours, services or products, language and handoff instructions.',
        400,
      );
    if (a?.finished) {
      requireThat(
        editing && b.confirmed === true && m.role === 'owner' && Number(b.revision) === a.revision,
        'The owner must confirm edits to the current profile. Reload settings if it changed.',
        409,
      );
      requireThat(
        a.deployment !== 'autopilot' || v.industry !== 'Clinic',
        'Pause Autopilot before switching to a clinic.',
        409,
      );
    }
    const unchanged = a && JSON.stringify(sanitize(a.draft)) === JSON.stringify(v);
    const patch = {
      tenant_id: t,
      step,
      draft: v,
      finished: !!a?.finished || step === 5,
      updated_at: now,
      ...(unchanged
        ? {}
        : {
            revision: (a?.revision || 0) + 1,
            tested: null,
            ...(editing && a?.deployment === 'autopilot'
              ? { published: v, approved: a.revision + 1, approved_by: user.id }
              : { deployment: 'off' }),
            test_until: null,
            tester: null,
          }),
    };
    const saved = await read(
      (a
        ? db
            .from('assistants')
            .update(patch)
            .eq('tenant_id', t)
            .eq('revision', Number(b.revision))
            .eq('deployment', a.deployment)
        : db.from('assistants').insert(patch)
      )
        .select('*')
        .maybeSingle(),
    );
    requireThat(saved, 'This profile changed elsewhere. Reload before editing.', 409);
    await read(
      db
        .from('tenants')
        .update({
          name: v.name,
          industry: v.industry,
          timezone: v.timezone,
          ...(!editing && step === 5 ? { status: 'active' } : {}),
        })
        .eq('id', t),
    );
    if (editing) {
      await audit();
      return { assistant: saved };
    }
    await read(db.from('subscriptions').upsert({ tenant_id: t, plan: v.plan }, { ignoreDuplicates: true }));
    await read(db.from('subscriptions').update({ plan: v.plan }).eq('tenant_id', t).eq('state', 'pending'));
    if (step === 5 && v.plan === 'assisted') {
      const pending = await read(
        db
          .from('implementations')
          .select('id,company')
          .eq('owner_email', user.email?.toLowerCase())
          .is('tenant_id', null),
      );
      const project = pending.find((p) => p.company.toLowerCase() === v.name.toLowerCase());
      if (project)
        await read(
          db.from('implementations').update({ tenant_id: t }).eq('id', project.id).is('tenant_id', null),
        );
      else
        await read(
          db
            .from('implementations')
            .upsert(
              { tenant_id: t, owner_email: user.email?.toLowerCase(), company: v.name },
              { onConflict: 'tenant_id', ignoreDuplicates: true },
            ),
        );
    }
    await audit();
    return { assistant: saved };
  }
  requireThat(a && a.revision === Number(b.revision), 'Reload the latest profile first.', 409);
  const update = async (p: object) =>
    read(
      db
        .from('assistants')
        .update({ ...p, updated_at: now })
        .eq('tenant_id', t)
        .eq('revision', a.revision)
        .select('*')
        .single(),
    );
  if (action === 'preview') {
    requireThat(a.finished || a.draft.plan === 'self', 'Finish setup before testing.', 409);
    const q = clean(b.question, 500);
    requireThat(validProfile(a.draft) && q);
    const connection = await read(
      db
        .from('whatsapp_integrations')
        .select('meta_catalog_id')
        .eq('tenant_id', t)
        .eq('health_status', 'healthy')
        .maybeSingle(),
    );
    const prior = clean(b.clarification?.question, 500);
    const followUp = clean(b.clarification?.reply, 420);
    const asked = Boolean(
      prior && followUp && b.clarification?.tenantId === t && b.clarification?.revision === a.revision,
    );
    const history = asked ? ['customer: ' + prior, 'ai: ' + followUp, 'customer: ' + q] : [q];
    const res = await answer(db, t, a.draft, history, true, connection?.meta_catalog_id || '', false, asked);
    if (!res.handoff) await update({ tested: a.revision });
    return res;
  }
  if (action === 'deploy') {
    const mode = b.mode;
    requireThat(['off', 'autopilot'].includes(mode));
    if (mode !== 'off') {
      requireThat(
        process.env.ENABLE_WHATSAPP_DEMO !== 'true' || t !== process.env.NOVERA_DEMO_TENANT,
        'This number is reserved for sales demos.',
        409,
      );
      requireThat(
        m.role === 'owner' &&
          validProfile(a.draft) &&
          a.finished &&
          wa?.webhook_subscribed &&
          wa.health_status === 'healthy',
        'The owner must complete setup and verify WhatsApp first.',
        409,
      );
      requireThat(
        process.env.OPENAI_API_KEY?.trim(),
        'Your assistant is temporarily unavailable. Contact Novera support.',
        503,
      );

      requireThat(b.approve === true, 'Confirm activation to start automatic replies.', 409);
      if (mode === 'autopilot')
        requireThat(
          autopilotEnabled() && a.draft.industry !== 'Clinic',
          'Autopilot is unavailable for this workspace.',
          409,
        );
    }
    const saved = await update({
      deployment: mode,
      tester: null,
      test_until: null,
      ...(mode === 'autopilot' ? { approved: a.revision, approved_by: user.id, published: a.draft } : {}),
    });
    await audit();
    return { assistant: saved };
  }
  fail('Unknown action.', 400);
});
