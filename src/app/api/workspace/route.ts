import { safeText } from '../../../lib/novera-ai-instructions';
import { clean, member, phone, endpoint, read, uuid, requireThat, quota, fail } from '../../../lib/backend';
import { validProfile, profile, scenario, capabilities, type Profile } from '../../../lib/business';
import { google, checkFree, syncBooking } from '../../../lib/google';
import { answer } from '../../../lib/assistant';
function sanitize(input: any) {
  const result = profile();
  for (const key of Object.keys(result) as (keyof Profile)[]) {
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
      .select('id,role,tenants(name)')
      .eq('email', user.email?.toLowerCase())
      .gt('expires_at', new Date().toISOString());
    const memberships = await read(
      db
        .from('tenant_memberships')
        .select('tenant_id,role,tenants(name,industry,status)')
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
  const audit = async () =>
    read(db.from('audit_logs').insert({ tenant_id: t, actor: user.id, action, entity_type: 'workspace' }));
  if (['invite', 'revoke', 'remove', 'team'].includes(action)) {
    requireThat(m.role === 'owner');
    if (action === 'team')
      return {
        members: await read(
          db.from('tenant_memberships').select('id,role,email').eq('tenant_id', t).eq('active', true),
        ),
        invites: await read(
          db.from('team_invitations').select('id,email,role,expires_at').eq('tenant_id', t),
        ),
      };
    if (action === 'invite') {
      const email = clean(b.email, 160).toLowerCase();
      requireThat(
        /^\S+@\S+\.\S+$/.test(email) &&
          ['agent', 'admin'].includes(b.role) &&
          email !== user.email?.toLowerCase(),
        'Enter a different valid team email.',
        400,
      );
      await read(
        db
          .from('team_invitations')
          .upsert(
            { tenant_id: t, email, role: b.role, expires_at: new Date(Date.now() + 604800000) },
            { onConflict: 'tenant_id,email' },
          ),
      );
    } else if (action === 'remove')
      await read(
        db
          .from('tenant_memberships')
          .update({ active: false })
          .eq('id', uuid(b.id))
          .eq('tenant_id', t)
          .neq('role', 'owner'),
      );
    else await read(db.from('team_invitations').delete().eq('id', uuid(b.id)).eq('tenant_id', t));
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
    requireThat(manage && ['normal', 'paused', 'drafts', 'closed', 'limited'].includes(b.mode));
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
  if (action === 'mode' || action === 'stage') {
    if (b.value === 'autopilot')
      requireThat(
        m.role === 'owner' &&
          (await read(db.from('assistants').select('deployment').eq('tenant_id', t).maybeSingle()))
            ?.deployment === 'autopilot',
      );
    const patch =
      action === 'mode'
        ? { mode: b.value, human_until: b.value === 'human_only' ? until() : null, prior_mode: 'copilot' }
        : { lead_stage: b.value };
    requireThat(
      (action === 'mode'
        ? ['human_only', 'copilot', 'autopilot']
        : ['new', 'engaged', 'qualified', 'proposal', 'booked', 'won', 'lost']
      ).includes(b.value),
    );
    await read(
      db
        .from('conversations')
        .update({ ...patch, updated_at: now })
        .eq('tenant_id', t)
        .eq('id', uuid(b.id))
        .select('id')
        .single(),
    );
    await audit();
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
            availability: a?.availability,
            resume_at: a?.resume_at,
          },
      wa,
      manage,
      owner: m.role === 'owner',
      setup,
      legacy: !!error,
      allowAutopilot: process.env.ENABLE_AUTOPILOT === 'true',
    };
  }
  requireThat(manage);
  if (action === 'save') {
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
            deployment: 'off',
            test_until: null,
            tester: null,
          }),
    };
    const saved = await read(
      (a
        ? db.from('assistants').update(patch).eq('tenant_id', t).eq('revision', Number(b.revision))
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
          ...(step === 5 ? { status: 'active' } : {}),
        })
        .eq('id', t),
    );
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
    requireThat(a.draft.plan === 'self', 'Use your private WhatsApp test for Assisted Setup.', 409);
    const q = clean(b.question, 500);
    requireThat(validProfile(a.draft) && q);
    const connection = await read(db.from('whatsapp_integrations').select('meta_catalog_id')
      .eq('tenant_id', t).eq('health_status', 'healthy').maybeSingle());
    const res = await answer(db, t, a.draft, [q], true, connection?.meta_catalog_id || '');
    if (!res.handoff) await update({ tested: a.revision });
    return res;
  }
  if (action === 'deploy') {
    const mode = b.mode;
    requireThat(['test', 'off', 'copilot', 'autopilot'].includes(mode));
    if (mode !== 'off') {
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
        process.env.CRON_SECRET && process.env.OPENAI_API_KEY,
        'Configure the worker and AI provider before activation.',
        503,
      );
      if (mode !== 'test')
        requireThat(
          a.tested === a.revision && b.approve === true,
          'Test the current version and approve it first.',
          409,
        );
      if (mode === 'autopilot')
        requireThat(
          process.env.ENABLE_AUTOPILOT === 'true' && a.draft.industry !== 'Clinic',
          'Autopilot is unavailable for this workspace.',
          409,
        );
    }
    const saved = await update({
      deployment: mode,
      ...(mode === 'test' ? { tested: null } : {}),
      tester: mode === 'test' ? phone(b.tester) : null,
      test_until: mode === 'test' ? new Date(Date.now() + 30 * 60000) : null,
      ...(['autopilot', 'copilot'].includes(mode)
        ? { approved: a.revision, approved_by: user.id, published: a.draft }
        : {}),
    });
    await audit();
    return { assistant: saved };
  }
  fail('Unknown action.', 400);
});
