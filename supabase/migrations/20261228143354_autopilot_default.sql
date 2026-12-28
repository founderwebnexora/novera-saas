create or replace function public.capture_message(workspace uuid, sender text, external_id text, content text, kind text, received timestamptz, mobile boolean, demo boolean) returns boolean language plpgsql set search_path='' as $$
declare contact uuid; thread uuid; msg uuid; session_id uuid;
begin
perform pg_advisory_xact_lock(hashtextextended(workspace::text||sender,0));
if exists(select from public.messages where wamid=external_id) then return false;end if;
insert into public.contacts(tenant_id,wa_id,full_name) values(workspace,sender,sender) on conflict(tenant_id,wa_id) do update set updated_at=now() returning id into contact;
select id into thread from public.conversations where tenant_id=workspace and contact_id=contact order by last_message_at desc limit 1 for update;
if thread is null then insert into public.conversations(tenant_id,contact_id,mode) values(workspace,contact,case when exists(select from public.assistants where tenant_id=workspace and deployment='autopilot' and approved=revision) then 'autopilot'::public.conversation_mode else 'copilot'::public.conversation_mode end) returning id into thread; end if;
update public.conversations set mode=coalesce(prior_mode,'copilot'),human_until=null,prior_mode=null where id=thread and human_until<=now() and mode='human_only';
if not mobile and lower(trim(content)) in ('stop','unsubscribe','opt out') then
 update public.contacts set template_permission_at=null,template_permission_note=null where id=contact;
 update public.conversations set mode='human_only',human_until=null,prior_mode=null where id=thread;
end if;
insert into public.messages(tenant_id,conversation_id,is_test,wamid,sender_type,source,message_type,body,created_at) values(workspace,thread,demo or exists(select from public.assistants a where a.tenant_id=workspace and a.deployment='test' and a.tester=sender and a.test_until>now()),external_id,
(case when mobile then 'human' else 'customer' end)::public.message_sender_type,
(case when mobile then 'mobile_app_echo' else 'whatsapp_cloud' end)::public.message_source,kind,content,received) returning id into msg;
update public.conversations set last_message_at=greatest(received,last_message_at),last_message_preview=case when last_message_at is null or received>=last_message_at then left(content,240) else last_message_preview end,

unread_count=case when mobile then 0 else unread_count+1 end,needs_response=not mobile,
service_window_expires_at=case when mobile then service_window_expires_at else greatest(service_window_expires_at,received+interval '24 hours') end,updated_at=now() where id=thread and tenant_id=workspace;
if mobile then
  -- A phone reply supersedes outstanding work. Keep explicit human review
  -- and only preserve automation for an already approved, active agent.
  update public.conversations c set controls_changed=now(),
    mode=case when c.mode='autopilot' and not exists(
      select 1 from public.assistants a where a.tenant_id=workspace and a.deployment='autopilot'
      and a.approved=a.revision and a.published->>'industry'<>'Clinic'
    ) then 'human_only'::public.conversation_mode else c.mode end
    where c.tenant_id=workspace and c.id=thread;
end if;
if demo and not mobile and kind='text' then
if content ~ '^Start Novera demo [a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$' then
update public.demo_sessions set sender=capture_message.sender where id=right(content,36)::uuid and expires_at>now() and demo_sessions.sender is null returning id into session_id;
if session_id is not null then update public.demo_sessions d set expires_at=now() where d.sender=capture_message.sender and d.id<>session_id;end if;
else select id into session_id from public.demo_sessions d where d.sender=capture_message.sender and expires_at>now() and turns<15 order by expires_at desc limit 1;end if;
if session_id is not null then
update public.demo_sessions set turns=turns+1 where id=session_id;
insert into public.background_jobs(tenant_id,job_type,payload,message_id,conversation_id,next_retry_at) values(workspace,'reply',jsonb_build_object('demo',session_id),msg,thread,now()) on conflict(message_id,job_type) do update set payload=excluded.payload;
end if;
end if;
return true;end $$;

-- Promote waiting chats on owner activation, never chats under human review.
create or replace function private.activate_waiting_chats() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if new.deployment='autopilot' and new.approved=new.revision
    and new.published->>'industry'<>'Clinic'
    and exists(select 1 from public.tenant_memberships where tenant_id=new.tenant_id
      and user_id=new.approved_by and role='owner' and active)
    and exists(select 1 from public.whatsapp_integrations where tenant_id=new.tenant_id
      and webhook_subscribed and health_status='healthy') then
    update public.conversations c set mode='autopilot',updated_at=now()
    where c.tenant_id=new.tenant_id and c.mode='copilot'
      and not exists(select 1 from public.messages m where m.tenant_id=c.tenant_id
        and m.conversation_id=c.id and m.sender_type='customer'
        and lower(trim(m.body)) in ('stop','unsubscribe','opt out'));
  end if;
  return new;
end $$;
revoke all on function private.activate_waiting_chats() from public,anon,authenticated;
create trigger activate_waiting_chats after update of deployment on public.assistants
for each row execute function private.activate_waiting_chats();
