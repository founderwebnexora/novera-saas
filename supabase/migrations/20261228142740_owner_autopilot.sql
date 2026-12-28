create or replace function public.enable_chat_autopilot(workspace uuid, owner_user uuid, expected_revision int, only_chat uuid default null)
returns integer language plpgsql security invoker set search_path='' as $$
declare changed int;
begin
  if not exists (select 1 from public.tenant_memberships where tenant_id=workspace and user_id=owner_user and active and role='owner')
    or not exists (select 1 from public.whatsapp_integrations where tenant_id=workspace and webhook_subscribed and health_status='healthy')
    then raise exception 'Owner and healthy connection required'; end if;
  perform 1 from public.assistants where tenant_id=workspace and deployment='autopilot'
    and approved=revision and revision=expected_revision and published->>'industry'<>'Clinic' for update;
  if not found then raise exception 'Approved Autopilot required'; end if;
  update public.conversations c set mode='autopilot', prior_mode=null,human_until=null,updated_at=now()
    where c.tenant_id=workspace and (only_chat is null or c.id=only_chat)
    and c.mode in ('human_only','copilot') and c.controls_changed<=now()
    and not exists (select 1 from public.messages m where m.tenant_id=workspace and m.conversation_id=c.id
      and m.sender_type='customer' and lower(trim(m.body)) in ('stop','unsubscribe','opt out'));
  get diagnostics changed = row_count;
  insert into public.audit_logs(tenant_id,actor,action,entity_type,details)
    values(workspace,owner_user,'enable_chat_autopilot','workspace',jsonb_build_object('chat',only_chat,'changed',changed));
  return changed;
end $$;
revoke all on function public.enable_chat_autopilot(uuid,uuid,int,uuid) from public,anon,authenticated;
grant execute on function public.enable_chat_autopilot(uuid,uuid,int,uuid) to service_role;
