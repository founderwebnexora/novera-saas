import { parseAssets } from '../../../lib/lead-meta.ts';
import { closer } from '../../../lib/sales-scope.ts';
import { buildDemo, checkedExpansion } from '../../../lib/demo-builder.ts';
export const maxDuration = 60;
import { createHash, randomBytes } from 'node:crypto';
import { examples } from '../../../lib/sales-preview.ts';
import { staff, endpoint, read, phone, uuid, quota, clean, requireThat, fail } from '../../../lib/backend.ts';
import { employeeRoles, stages, scenario } from '../../../lib/business.ts';
export const POST = endpoint(async ({ db, user, b, request }) => {
  const { employee, can } = await staff(db, user, request);
  const id = user.id,
    founder = can('founder'),
    management = can('management'),
    sales = can('sales'),
    projects = can('projects');
  const now = new Date().toISOString(),
    action = clean(b.action);
  const audit = async (target: string) => read(db.from('staff_events').insert({ actor: id, target, action }));
  const assets = () => {
    try {
      return parseAssets(b);
    } catch (err) {
      return fail((err as Error).message, 400);
    }
  };
  const leads = () => {
    let q = db.from('sales_leads').select('*');
    if (!founder) q = q.eq('owner_id', id);
    return q;
  };
  const jobs = () => {
    let q = db.from('implementations').select('*');
    if (!founder) q = q.eq('manager_id', id).gt('scope_until', now).lt('step', 6);
    return q;
  };
  if (['listPreviews', 'extendPreview', 'revokePreview', 'replacePreviewLink'].includes(action)) {
    requireThat(sales);
    if (action === 'listPreviews') {
      const list = db
        .from('sales_previews')
        .select('preview_id,settings,expires_at,lead_id,rep')
        .gt('expires_at', now)
        .order('expires_at')
        .limit(150);
      return { rows: await read(founder ? list : list.eq('rep', id)) };
    }
    const ref = uuid(b.id);
    if (action === 'replacePreviewLink') {
      const token = randomBytes(32).toString('hex');
      const change = db
        .from('sales_previews')
        .update({ token_hash: createHash('sha256').update(token).digest('hex') })
        .eq('preview_id', ref)
        .eq('rep', id)
        .gt('expires_at', now);
      const session = await read(change.select('expires_at,settings').maybeSingle());
      requireThat(session, 'Only the original rep can replace this link.', 403);
      await audit(ref);
      return { token, expires: session.expires_at, settings: session.settings };
    }
    const change =
      action === 'extendPreview'
        ? db.from('sales_previews').update({ expires_at: new Date(Date.now() + 604800000).toISOString() })
        : db.from('sales_previews').delete();
    const scoped = change.eq('preview_id', ref).gt('expires_at', now);
    requireThat(
      await read((founder ? scoped : scoped.eq('rep', id)).select('preview_id').maybeSingle()),
      'Demo unavailable.',
      404,
    );
    await audit(ref);
    return;
  }
  if (['startPreview', 'endPreview', 'generatePreview', 'researchPreview', 'editPreview'].includes(action)) {
    requireThat(sales);
    if (action === 'endPreview') {
      const key = createHash('sha256').update(clean(b.token, 80)).digest('hex');
      await read(db.from('sales_previews').delete().eq('rep', id).eq('token_hash', key));
      return;
    }
    requireThat(process.env.OPENAI_API_KEY, 'AI preview is unavailable. Check provider settings.', 503);
    const settings = {
      industry: clean(b.industry, 40),
      publicNotes: clean(b.publicNotes, 1500),
      name: clean(b.name, 80),
      location: clean(b.location, 120),
      items: clean(b.items, 1200),
      language: clean(b.language, 20),
    };
    requireThat(
      Object.hasOwn(examples, settings.industry) &&
        settings.name &&
        settings.location &&
        settings.items &&
        ['English', 'Hindi', 'Telugu'].includes(settings.language),
      'Complete the business details.',
      400,
    );
    const lead = b.lead ? uuid(b.lead) : null;
    if (lead) {
      const row = await read(db.from('sales_leads').select('owner_id,stage').eq('id', lead).maybeSingle());
      requireThat(row && row.stage !== 'Do not contact' && (founder || row.owner_id === id));
    }
    if (action === 'generatePreview' || action === 'researchPreview')
      return buildDemo(db, id, settings, action === 'researchPreview');
    const profile = b.profile ? checkedExpansion(b.profile) : undefined;
    if (action === 'editPreview') {
      const ref = uuid(b.id);
      const change = db
        .from('sales_previews')
        .update({ settings: { ...settings, profile } })
        .eq('preview_id', ref)
        .gt('expires_at', now);
      requireThat(
        await read((founder ? change : change.eq('rep', id)).select('preview_id').maybeSingle()),
        'Demo unavailable.',
        404,
      );
      await audit(ref);
      return;
    }
    await quota(db, 'preview-start:' + id, 24);
    await read(db.from('sales_previews').delete().lt('expires_at', now));
    const token = randomBytes(32).toString('hex');
    const token_hash = createHash('sha256').update(token).digest('hex');
    const session = await read(
      db
        .from('sales_previews')
        .insert({
          token_hash,
          expires_at: new Date(Date.now() + 604800000).toISOString(),
          settings: { ...settings, profile },
          rep: id,
          lead_id: lead,
        })
        .select('expires_at')
        .single(),
    );
    if (lead)
      await read(db.from('sales_events').insert({ lead_id: lead, actor: id, detail: 'Demo link created' }));
    return { token, expires: session.expires_at };
  }
  if (action === 'load') {
    const result: Record<string, unknown> = { employee };
    if (sales) {
      const rows = await read(leads().order('created_at', { ascending: false }).limit(1000));
      result.leads = rows;
      if (rows.length) {
        let events = db.from('sales_events').select('*,sales_leads!inner(owner_id)');
        let progress = db.from('implementations').select('lead_id,step,sales_leads!inner(owner_id)');
        if (!founder) {
          events = events.eq('sales_leads.owner_id', id);
          progress = progress.eq('sales_leads.owner_id', id);
        }
        result.activities = await read(events.order('created_at', { ascending: false }).limit(1000));
        result.progress = await read(progress.limit(1000));
      }
    }
    if (sales && !founder) {
      const refs = [
        ...new Set(
          (result.leads as any[]).flatMap((l) => [l.originator, l.owner_id, l.closed_by]).filter(Boolean),
        ),
      ];
      result.people = refs.length
        ? await read(db.from('platform_staff').select('user_id,full_name').in('user_id', refs))
        : [];
    }
    if (projects) {
      let assigned = db.from('implementations').select('*,sales_leads(meta_assets)');
      if (!founder) assigned = assigned.eq('manager_id', id).gt('scope_until', now).lt('step', 6);
      result.projects = await read(assigned.order('created_at', { ascending: false }));
    }
    if (management) {
      result.ratesConfigured =
        Number(process.env.OPENAI_INPUT_USD_PER_MILLION) > 0 &&
        Number(process.env.OPENAI_OUTPUT_USD_PER_MILLION) > 0;
      const auditAllowed =
        founder && user.email_confirmed_at && employee.audit_reader === true && employee.email === user.email;
      const entries: Record<string, string[]> = {
        businesses: ['tenants', 'id,name,industry,status,created_at'],
        subscriptions: ['subscriptions', '*'],
        usage: [
          'usage_events',
          'tenant_id,event_type,estimated_cost_usd,input_tokens,output_tokens,occurred_at',
        ],
        integrations: [
          'whatsapp_integrations',
          'tenant_id,health_status,webhook_subscribed,last_health_check_at',
        ],
        support: ['support_tickets', '*'],

        queue: ['background_jobs', 'tenant_id,status,job_type,updated_at'],
        previewUsage: ['preview_usage', 'input_tokens,output_tokens,estimated_cost_usd,occurred_at'],
      };
      if (auditAllowed) {
        entries.audit = ['staff_events', 'actor,action,target,created_at'];
        entries.activity = ['audit_logs', 'actor,tenant_id,action,created_at'];
      }
      await Promise.all(
        Object.entries(entries).map(async ([key, [table, fields]]) => {
          const q = db.from(table).select(fields);
          if (key === 'queue') q.order('updated_at', { ascending: false });
          if (['audit', 'activity'].includes(key)) q.order('created_at', { ascending: false });
          if (['usage', 'previewUsage'].includes(key)) q.order('occurred_at', { ascending: false });
          result[key] = await read(q.limit(1000));
        }),
      );
      const totals = await read(db.from('sales_leads').select('stage,source,industry'));
      result.stages = totals;
      result.milestones = await read(db.from('implementations').select('step'));
    }
    if (founder) {
      result.staff = await read(db.from('platform_staff').select('*'));
      result.requests = await read(db.from('access_requests').select('*').eq('status', 'pending'));
    }
    return result;
  }
  if (action === 'request') {
    requireThat(employeeRoles.includes(b.role));
    await read(
      db.from('access_requests').insert({ employee: id, role: b.role, reason: clean(b.reason, 350) }),
    );
    return;
  }
  if (action === 'roles' || action === 'invite') {
    requireThat(founder && Array.isArray(b.roles) && b.roles.every((r: string) => employeeRoles.includes(r)));
    let uid = b.id;
    if (action === 'invite') {
      const email = clean(b.email, 150).toLowerCase();
      requireThat(/^\S+@\S+\.\S+$/.test(email), 'Enter an employee email.', 400);
      const invitation = await db.auth.admin.inviteUserByEmail(email, {
        redirectTo: process.env.APP_PUBLIC_URL + '/reset-password',
      });
      requireThat(invitation.data.user, 'Could not invite this address. Check existing accounts.', 409);
      uid = invitation.data.user.id;
      await read(db.from('platform_staff').insert({ user_id: uid, email, roles: b.roles }));
    } else {
      requireThat(uuid(uid) !== id);
      await read(
        db
          .from('platform_staff')
          .update({ roles: b.roles, active: b.active === true, expires_at: b.expires || null })
          .eq('user_id', uid)
          .is('founder_slot', null)
          .select('user_id')
          .single(),
      );
      await read(
        db.from('access_requests').update({ status: 'reviewed' }).eq('employee', uid).eq('status', 'pending'),
      );
    }
    await audit(uid);
    return;
  }
  if (action === 'support') {
    requireThat(management && ['Open', 'In progress', 'Resolved'].includes(b.status));
    await read(db.from('support_tickets').update({ status: b.status }).eq('id', uuid(b.id)));
    await audit(b.id);
    return;
  }
  if (action === 'subscription') {
    requireThat(
      management &&
        ['trial', 'active', 'paused', 'cancelled'].includes(b.state) &&
        ['self', 'assisted'].includes(b.plan),
    );
    await read(
      db.from('subscriptions').upsert({
        tenant_id: uuid(b.id),
        plan: b.plan,
        state: b.state,
        amount_inr: b.plan === 'self' ? 699 : 999,
        updated_at: now,
      }),
    );
    await audit(b.id);
    return;
  }
  if (action === 'create') {
    requireThat(sales && clean(b.company), 'Enter a business name.', 400);
    const row = await read(
      db
        .from('sales_leads')
        .insert({
          company: clean(b.company),
          person: clean(b.person),
          phone: phone(b.phone),
          email: clean(b.email, 150).toLowerCase(),
          industry: scenario(b.industry)[0],
          location: clean(b.location),
          source: ['Referral', 'Prospecting', 'Meeting', 'Inbound'].includes(b.source) ? b.source : 'Meeting',
          owner_id: id,
          originator: id,
          meta_assets: assets(),
          note: clean(b.note, 800),
          plan: b.plan === 'assisted' ? 'assisted' : 'self',
        })
        .select('id')
        .single(),
    );
    await audit(row.id);
    return row;
  }
  if (action === 'leadAssets') {
    requireThat(sales);
    const email = clean(b.email, 150).toLowerCase();
    requireThat(!email || /^\S+@\S+\.\S+$/.test(email), 'Check the owner email.', 400);
    requireThat(Number.isSafeInteger(b.revision) && b.revision >= 0, 'Refresh this lead.', 400);
    let q = db
      .from('sales_leads')
      .update({ meta_assets: assets(), meta_revision: b.revision + 1, email })
      .eq('id', uuid(b.id))
      .eq('meta_revision', b.revision)
      .not('stage', 'in', '("Do not contact","Won")');
    if (!founder) q = q.eq('owner_id', id);
    const saved = await read(q.select('id').maybeSingle());
    requireThat(saved, 'Lead changed or unavailable. Refresh before editing.', 409);
    await audit(b.id);
    return { ok: true };
  }
  if (action === 'assign') {
    requireThat(founder);
    const emp = await read(
      db.from('platform_staff').select('roles').eq('user_id', uuid(b.employee)).eq('active', true).single(),
    );
    requireThat(emp.roles.includes('founder') || emp.roles.includes(b.project ? 'projects' : 'sales'));
    if (b.project)
      await read(
        db
          .from('implementations')
          .update({ manager_id: b.employee, scope_until: new Date(Date.now() + 14 * 86400000) })
          .eq('id', uuid(b.id))
          .lt('step', 6),
      );
    else {
      await read(db.from('sales_leads').update({ owner_id: b.employee }).eq('id', uuid(b.id)));
      await read(
        db.from('sales_events').insert({ actor: id, lead_id: b.id, detail: 'Assigned to ' + b.employee }),
      );
    }
    await audit(b.id + ' → ' + b.employee);
    return;
  }
  if (action === 'activity') {
    requireThat(sales && stages.includes(b.stage));
    const row = await read(leads().eq('id', uuid(b.id)).maybeSingle());
    requireThat(row && row.stage !== 'Do not contact');
    requireThat(
      row.stage !== 'Won' || founder || (b.stage === 'Won' && b.plan === row.plan),
      'Only the founder can reopen or change the plan on a closed sale.',
      403,
    );
    const newStage = b.stage,
      plan = b.plan === 'assisted' ? 'assisted' : 'self';
    if (newStage === 'Won' && plan === 'assisted') {
      requireThat(
        row.email && /^\S+@\S+\.\S+$/.test(row.email),
        'Provide the owner email before handoff.',
        400,
      );
      await read(
        db
          .from('implementations')
          .upsert(
            { lead_id: b.id, company: row.company, owner_email: row.email },
            { onConflict: 'lead_id', ignoreDuplicates: true },
          ),
      );
    }
    await read(
      db
        .from('sales_leads')
        .update({
          plan,
          stage: newStage,
          follow_up: ['Won', 'Lost', 'Do not contact'].includes(newStage) ? null : b.followUp || null,
          closed_by: closer(row, newStage, id),
        })
        .eq('id', b.id)
        .eq('stage', row.stage)
        .match(founder ? {} : { owner_id: id })
        .select('id')
        .single(),
    );
    await read(
      db
        .from('sales_events')
        .insert({ actor: id, lead_id: b.id, detail: b.stage + ' · ' + clean(b.detail, 500) }),
    );
    await audit(b.id);
    return;
  }
  if (action === 'project' || action === 'draft') {
    requireThat(projects);
    const row = await read(jobs().eq('id', uuid(b.id)).maybeSingle());
    requireThat(
      row && row.step < 6 && (founder || Date.parse(row.scope_until) > Date.now()),
      'Your project access has expired.',
      403,
    );
    if (action === 'draft') {
      requireThat(row.tenant_id);
      const a = await read(
        db.from('assistants').select('draft,revision,deployment').eq('tenant_id', row.tenant_id).single(),
      );
      requireThat(a.draft?.plan === 'assisted', 'This workspace is no longer on Assisted Setup.', 403);
      requireThat(a.deployment === 'off', 'The owner must pause AI before assisted changes.', 409);
      if (!b.changes) {
        await audit(b.id);
        const { knowledge, staff, handoff, hours, questions } = a.draft;
        return { draft: { knowledge, staff, handoff, hours, questions }, revision: a.revision };
      }
      const draft = { ...a.draft };
      for (const k of ['knowledge', 'staff', 'handoff', 'hours', 'questions'])
        draft[k] = clean(b.changes[k], k === 'knowledge' ? 9000 : 800);
      await read(
        db
          .from('assistants')
          .update({ draft, tested: null, revision: a.revision + 1 })
          .eq('tenant_id', row.tenant_id)
          .eq('deployment', 'off')
          .eq('revision', Number(b.revision))
          .select('tenant_id')
          .single(),
      );
    } else {
      const step = Number(b.step);
      requireThat(Number.isInteger(step) && step >= 0 && step <= 6);
      if (step === 6) {
        requireThat(row.tenant_id, 'Owner setup is incomplete.', 400);
        const a = await read(
          db
            .from('assistants')
            .select('revision,approved,deployment')
            .eq('tenant_id', row.tenant_id)
            .maybeSingle(),
        );
        requireThat(
          a && a.approved === a.revision && ['copilot', 'autopilot'].includes(a.deployment),
          'The owner must approve and activate the assistant first.',
          409,
        );
      }
      await read(
        db
          .from('implementations')
          .update({ step, notes: clean(b.notes, 1800), ...(step === 6 ? { scope_until: now } : {}) })
          .eq('id', b.id)
          .eq('step', row.step)
          .select('id')
          .single(),
      );
    }
    await audit(b.id);
    return;
  }
  fail('Unknown operation.', 400);
});
