-- Explicit ownership outlives notifications. Only temporary reviews have a handback clock.
alter table public.conversations
 add column takeover_by uuid,
 add column resume_at timestamptz,
 add column control_version int not null default 0,
 add foreign key(tenant_id,takeover_by) references public.tenant_memberships(tenant_id,id);
alter table public.routing_policies add column review_minutes int not null default 15 check(review_minutes between 2 and 1440),
 add column agent_takeover boolean not null default false;
create index review_timer on public.conversations(resume_at) where resume_at is not null;

create function private.control_guard() returns trigger language plpgsql set search_path='' as $$
begin
 if old.takeover_by is not null and new.mode<>'human_only' and new.takeover_by is not null then return null; end if;
 if old.mode='human_only' and new.mode='autopilot' and (old.needs_response or exists(select from public.messages where conversation_id=old.id and sender_type='human' and delivery_status='queued')) then return null;end if;

 if new.mode<>'human_only' then new.resume_at:=null; end if;
 if new.takeover_by is not null or new.needs_response then new.resume_at:=null; end if;
 if (old.mode,old.takeover_by,old.resume_at,old.needs_response) is distinct from (new.mode,new.takeover_by,new.resume_at,new.needs_response) then
   new.control_version:=old.control_version+1;
 end if;
 return new;
end $$;
create trigger control_guard before update on public.conversations for each row execute function private.control_guard();

create function public.chat_control(workspace uuid, account uuid, cmd jsonb) returns void language plpgsql set search_path='' as $$
declare m public.tenant_memberships; c public.conversations; value text:=cmd->>'value'; manager boolean; minutes int;
begin
 select * into strict m from public.tenant_memberships where tenant_id=workspace and user_id=account and active for share;
 manager:=m.role in ('owner','admin') or m.supervisor;
 if value='policy' then
  if m.role<>'owner' then raise exception 'Access denied';end if;
  minutes:=(cmd->>'minutes')::int;
  insert into public.routing_policies(tenant_id,review_minutes,agent_takeover) values(workspace,minutes,(cmd->>'agents')::boolean)
    on conflict(tenant_id) do update set review_minutes=excluded.review_minutes,agent_takeover=excluded.agent_takeover;
  insert into public.customer_events(tenant_id,actor_id,event,details) values(workspace,m.id,'review settings',jsonb_build_object('minutes',minutes,'agents',cmd->'agents'));
  return;
 end if;
 select * into c from public.conversations where tenant_id=workspace and id=(cmd->>'thread')::uuid for update;
 if not found or not public.can_handle(workspace,m.id,c.id) then raise exception 'Access denied';end if;
 if c.control_version is distinct from (cmd->>'version')::int then raise exception 'Review changed';end if;
 if c.takeover_by is not null and c.takeover_by<>m.id and not manager then raise exception 'Access denied';end if;
 if value='takeover' and not manager and not exists(select from public.routing_policies where tenant_id=workspace and agent_takeover) then raise exception 'Access denied';end if;
 if value='takeover' and exists(select from public.customer_requests where conversation_id=c.id and state<>'resolved' and kind<>'follow_up' and assigned_to<>m.id) then raise exception 'Review reassignment required';end if;
 if value='autopilot' then
  if not manager and c.takeover_by is distinct from m.id then raise exception 'Access denied';end if;
  if c.needs_response or exists(select from public.customer_requests where conversation_id=c.id and state<>'resolved' and kind<>'follow_up')
   or exists(select from public.messages where conversation_id=c.id and ((sender_type='customer' and lower(trim(body)) in ('stop','unsubscribe','opt out')) or (sender_type='human' and delivery_status='queued')))
   or not exists(select from public.assistants a where tenant_id=workspace and deployment='autopilot' and approved=revision and published->>'industry'<>'Clinic' and availability<>'paused')
   then raise exception 'Review blocked';end if;
  update public.conversations set takeover_by=null,mode='autopilot' where id=c.id;
 elsif value in ('takeover','review') then
  update public.conversations set mode='human_only',human_until=null,
    takeover_by=case when value='takeover' then m.id end,
    resume_at=case when value='review' and not needs_response then now()+make_interval(mins=>coalesce((select review_minutes from public.routing_policies where tenant_id=workspace),15)) end
    where id=c.id;
 else raise exception 'Invalid review control';end if;
 insert into public.customer_events(tenant_id,conversation_id,actor_id,event,details)
 values(workspace,c.id,m.id,'control '||value,jsonb_build_object('previous',c.mode,'previousOwner',c.takeover_by));
end $$;
revoke all on function public.chat_control from public,anon,authenticated;
grant execute on function public.chat_control to service_role;

create function private.staff_activity() returns trigger language plpgsql set search_path='' as $$
declare c public.conversations; rid uuid; minutes int;
begin
 if new.is_test then return new;end if;
 if new.sender_type<>'human' then return new;end if;
 select * into c from public.conversations where id=new.conversation_id for update;
 if tg_op='INSERT' then
  if new.sender_member_id is not null and c.takeover_by is not null and c.takeover_by<>new.sender_member_id then raise exception 'Review takeover changed';end if;
  if new.sender_member_id is not null or new.source='mobile_app_echo' then
    update public.conversations set mode='human_only',human_until=null,resume_at=null where id=c.id;
  end if;
  if new.source<>'mobile_app_echo' then return new;end if;
 elsif new.delivery_status<>'sent' or old.delivery_status<>'queued' then return new;
 end if;
 if exists(select from public.messages where conversation_id=c.id and sender_type='customer' and created_at>new.created_at) then return new;end if;
 rid:=(new.metadata->>'review_id')::uuid;
 perform set_config('novera.member',coalesce(new.sender_member_id::text,''),true);
 perform set_config('novera.event','reply completed',true);
 update public.customer_requests r set state='resolved',outcome='Reply sent',next_alert=null,escalation=0
 where r.id=rid and r.conversation_id=c.id and r.state='in_progress' and
 ((r.kind='quotation' and exists(select from public.action_requests a where a.id=r.proposal_id and a.state='approved' and strpos(new.body,'Reference '||left(a.id::text,8))>0))
 or (r.kind='discount' and r.decision is not null and new.metadata->>'complete_decision'='true' and new.message_type='text'));
 select review_minutes into minutes from public.routing_policies where tenant_id=c.tenant_id;
 update public.conversations set needs_response=false,resume_at=now()+make_interval(mins=>coalesce(minutes,15)) where id=c.id;
 return new;
end $$;
create trigger staff_activity after insert or update of delivery_status on public.messages for each row execute function private.staff_activity();

-- Start a full interval when a previously blocked request is resolved.
create function private.review_finished() returns trigger language plpgsql set search_path='' as $$
begin
 if new.state='resolved' and old.state<>'resolved' and new.kind<>'follow_up' then
  update public.conversations set needs_response=false,resume_at=now()+make_interval(mins=>coalesce((select review_minutes from public.routing_policies where tenant_id=new.tenant_id),15))
  where id=new.conversation_id and mode='human_only' and not exists(select from public.customer_requests where conversation_id=new.conversation_id and state<>'resolved' and kind<>'follow_up');
 end if;
 return new;
end $$;
create trigger review_finished after update of state on public.customer_requests for each row execute function private.review_finished();

create or replace function private.review_message() returns trigger language plpgsql set search_path='' as $$
declare w uuid:=new.tenant_id; t uuid:=new.conversation_id; content text:=lower(coalesce(new.body,'')); category text; human boolean;
begin
 if new.is_test then return new;end if;
 if tg_op='UPDATE' then
  if new.sender_type='human' and new.sender_member_id is not null and new.delivery_status is distinct from old.delivery_status then
   -- Link this status to its sender without attributing subsequent worker actions to that member.
   insert into public.customer_events(tenant_id,conversation_id,actor_id,event,details) values(w,t,new.sender_member_id,'reply '||new.delivery_status,jsonb_build_object('message',new.id));
  end if;
  if new.delivery_status='failed' and old.delivery_status<>'failed' and new.sender_type in ('ai','human') then
   perform private.open_review(w,t,'send_failure','Delivery failed or unconfirmed. Check before retrying.',new.id,null,true);
  elsif new.sender_type='ai' and new.metadata->>'turn'='handoff' and old.metadata->>'turn' is distinct from 'handoff' then
   -- reserve_assistant_turn itself applies the hold in this same transaction.
   perform private.open_review(w,t,'verification','Assistant needs a person to verify the answer.',(new.metadata->>'reply_to')::uuid,null,false,false);
  elsif new.sender_type='human' and new.delivery_status='sent' and old.delivery_status='queued' then
   update public.customer_requests set first_reply_at=now(),state=case when state in ('new','claimed') then 'in_progress' else state end,
    claimed_by=coalesce(claimed_by,new.sender_member_id),claimed_at=coalesce(claimed_at,now()),next_alert=due_at
   where tenant_id=w and conversation_id=t and id=nullif(new.metadata->>'review_id','')::uuid and state<>'resolved' and first_reply_at is null;
  end if;
  return new;
 end if;
 if new.sender_type='human' then
  insert into public.customer_events(tenant_id,conversation_id,actor_id,event,details) values(w,t,new.sender_member_id,
    case when new.sender_member_id is null then 'phone reply' else 'reply queued' end,jsonb_build_object('message',new.id));
  return new;
 end if;
 if new.sender_type<>'customer' or trim(content) in ('stop','unsubscribe','opt out') then return new;end if;
 select mode='human_only' into human from public.conversations where tenant_id=w and id=t;
 update public.customer_requests set state='in_progress',next_alert=now(),due_at=now(),escalation=0
  where tenant_id=w and conversation_id=t and state='waiting_customer';
 update public.customer_requests set state='in_progress', next_alert=least(due_at,now()+interval '5 minutes')
 where tenant_id=w and conversation_id=t and state='claimed';
 -- High-confidence requests also work when automatic replies are disabled.
 for category in select k from (values
 ('human','(speak|talk|connect|chat|transfer).{0,24}(person|human|agent|manager|someone)|^(human|agent|representative)( please)?[.!? ]*$'),
 ('return','(need|want|please|like to|can i|could i|initiate|request).{0,18}return (this|the|my|one|it|an?|order)|^return (this|my|order)'),
 ('exchange','(need|want|please|like to|can i|could i|initiate|request).{0,18}exchange (this|the|my|one|it|an?|order)|^exchange (this|my|order)'),
 ('refund','(need|want|please|issue|where is|waiting for|request).{0,12}refund|refund me'),
 ('discount','final discount|best (price|offer|deal)|last price|final price|any(thing)? less|lower (the )?price|^discount[ ?.]*$|negotia(ble|te)|can you reduce|better price|(give|offer|want|request|apply|possible|please|any).{0,16}discount|discount please|reduce (the |this )?price|(can|could|would) you (do|take|accept) (rs[.]? *|inr *|₹ *)?[0-9][0-9,.]*(k| *rupees| *instead| *if | *for |[?])'),
 ('complaint','(arrived|received|delivered).{0,20}(damaged|broken|wrong)|raise a complaint'),
 ('delivery','(change|update|wrong|cancel).{0,16}(delivery|shipping|address)|marked delivered.{0,24}(missing|not received)'),
 ('booking','(reschedule|move|cancel).{0,18}(appointment|booking|visit|installation)')
 ) as patterns(k,expr) where content ~ expr loop
  perform private.open_review(w,t,category,left(content,500),new.id,null,category='delivery');
 end loop;
 if human and not exists(select from public.customer_requests where source_id=new.id) and exists(select from public.customer_requests where conversation_id=t and state in ('waiting_provider','waiting_approval')) then
   perform private.open_review(w,t,'verification','Manual reply needed',new.id);
 end if;
 if (human or new.message_type<>'text' or not exists(select from public.assistants a join public.conversations c on c.tenant_id=a.tenant_id
    where a.tenant_id=w and c.id=t and a.deployment='autopilot' and a.revision=a.approved and c.mode='autopilot' and private.chat_mode(a,now())<>'paused')) and not exists(select from public.customer_requests where tenant_id=w and conversation_id=t and state<>'resolved' and kind<>'follow_up') then
  perform private.open_review(w,t,'verification',case when new.message_type<>'text' then 'Check the incoming attachment' else 'Manual reply needed' end,new.id);
 end if;
 return new;
end $$;
create or replace function public.review_tick() returns int language plpgsql set search_path='' as $$
declare r public.customer_requests; p public.routing_policies; n int:=0; due timestamptz; chat public.conversations;
begin
 -- A network timeout or a terminated sender must be reconciled manually, never replayed.
 update public.messages set delivery_status='failed',metadata=metadata||'{"uncertain":true}'::jsonb
 where id in (select id from public.messages where delivery_status='queued' and sender_type='human' and sender_member_id is not null
   and created_at<now()-interval '3 minutes' order by created_at limit 50 for update skip locked);
 for r in select * from public.customer_requests where next_alert<=now() order by next_alert limit 100 for update skip locked loop
  select * into p from public.routing_policies where tenant_id=r.tenant_id;
  if r.state like 'waiting_%' then
   update public.customer_requests set state=case when claimed_by is null then 'new' else 'in_progress' end,
    escalation=0,next_alert=now(),due_at=now() where id=r.id;
  else
   due:=case when r.escalation=0 then private.review_due(r.tenant_id,r.alert_started_at,coalesce(p.supervisor_after,10),r.priority='urgent') else r.due_at end;
   update public.customer_requests set escalation=case when r.due_at<=now() then 3 else least(3,r.escalation+1) end,
    next_alert=case when r.due_at<=now() or r.escalation>=2 then null else due end where id=r.id;
  end if;
  n:=n+1;
 end loop;
 for chat in select c.* from public.conversations c join public.assistants a on a.tenant_id=c.tenant_id
  where c.resume_at<=now() and not c.needs_response and c.mode='human_only' and c.takeover_by is null
  and a.deployment='autopilot' and a.approved=a.revision and a.published->>'industry'<>'Clinic' and a.availability<>'paused'
  and not exists(select from public.messages where conversation_id=c.id and ((sender_type='customer' and lower(trim(body)) in ('stop','unsubscribe','opt out')) or (sender_type='human' and delivery_status='queued')))
  and not exists(select from public.customer_requests where conversation_id=c.id and state<>'resolved' and kind<>'follow_up' and not
    (state='in_progress' and first_reply_at is not null and (kind='human' or (kind='verification' and reason='Manual reply needed'))))
  order by c.resume_at limit 100 for update of c skip locked loop
   update public.customer_requests set state='resolved',outcome='Handed back after staff reply',next_alert=null,escalation=0 where conversation_id=chat.id
     and state='in_progress' and first_reply_at is not null and (kind='human' or (kind='verification' and reason='Manual reply needed'));
   update public.conversations set mode='autopilot',resume_at=null where id=chat.id and not needs_response and takeover_by is null;
   if found then insert into public.customer_events(tenant_id,conversation_id,event,details)
     values(chat.tenant_id,chat.id,'automatic handback','{}');end if;
 end loop;
 delete from public.sales_previews where expires_at<=now();
 return n;
end $$;

create or replace function public.review_list(workspace uuid, account uuid, section text, searchtext text, offsetrows int, focus uuid default null)
returns jsonb language plpgsql stable set search_path='' as $$
declare m public.tenant_memberships; manager boolean; result jsonb; staff jsonb;
begin
 select * into strict m from public.tenant_memberships where tenant_id=workspace and user_id=account and active;
 manager:=m.role in ('owner','admin') or m.supervisor;
 if section='threads' then
  select jsonb_agg(id) into result from (
    (select id from public.conversations c where tenant_id=workspace and public.can_handle(workspace,m.id,c.id) order by last_message_at desc limit 50)
    union (select conversation_id from public.action_requests a where tenant_id=workspace and state='pending' and public.can_handle(workspace,m.id,conversation_id) order by created_at desc limit 50)
    union select focus where focus is not null and public.can_handle(workspace,m.id,focus)
  ) ids;
  return coalesce(result,'[]');
 end if;
 select jsonb_agg(jsonb_build_object('id',p.id,'name',p.display_name,'role',case when p.supervisor then 'supervisor' else p.role::text end,'duty',p.duty,
   'load',(select count(*) from public.customer_requests r where r.tenant_id=workspace and r.assigned_to=p.id and state<>'resolved' and (state not like 'waiting_%' or due_at<=now()))) order by p.created_at)
 into staff from public.tenant_memberships p where p.tenant_id=workspace and p.active and (manager or p.id=m.id);
 if section='team' then
  return jsonb_build_object('staff',staff,'policy',(select to_jsonb(p) from public.routing_policies p where tenant_id=workspace),
   'events',case when manager then (select jsonb_agg(e) from (select * from public.customer_events where tenant_id=workspace order by id desc limit 50) e) else '[]'::jsonb end);
 end if;
 if section='thread' then
   if not public.can_handle(workspace,m.id,focus) then raise exception 'Access denied';end if;
   return jsonb_build_object('activity',(select jsonb_agg(e) from (select event,created_at,actor_id from public.customer_events where tenant_id=workspace and conversation_id=focus order by id desc limit 30)e),'settings',(select jsonb_build_object('minutes',review_minutes,'agents',agent_takeover) from public.routing_policies where tenant_id=workspace),'staff',staff,'reviews',(select jsonb_agg(z) from (
    select r.*,left(ms.body,1500) original,ms.created_at sent_at, handler.display_name handler,
      coalesce(a.state,r.decision) decision_state, approver.display_name decision_maker,
      coalesce(a.decided_at,r.decided_at) decision_time
    from public.customer_requests r left join public.messages ms on ms.tenant_id=r.tenant_id and ms.id=r.source_id
    left join public.tenant_memberships handler on handler.tenant_id=r.tenant_id and handler.id=r.assigned_to
    left join public.action_requests a on a.tenant_id=r.tenant_id and a.id=r.proposal_id
    left join public.tenant_memberships approver on approver.tenant_id=r.tenant_id and
      ((a.id is null and approver.id=r.decided_by) or (a.id is not null and approver.user_id=a.decided_by))
    where r.tenant_id=workspace and r.conversation_id=focus order by (r.state='resolved'),r.created_at desc limit 100) z));
 end if;
 if section='profile' then
  if not public.can_handle(workspace,m.id,focus) then raise exception 'Access denied';end if;
  return jsonb_build_object('staff',staff,
   'notes',(select jsonb_agg(n) from (select id,author_member_id,content,created_at from public.internal_notes where tenant_id=workspace and conversation_id=focus order by created_at desc limit 20)n),
   'bookings',(select jsonb_agg(b) from (select b.id,b.starts_at,b.status from public.bookings b join public.conversations c on c.tenant_id=b.tenant_id and c.contact_id=b.contact_id where c.tenant_id=workspace and c.id=focus order by b.starts_at desc limit 10)b),
   'events',(select jsonb_agg(e) from (select * from public.customer_events where tenant_id=workspace and conversation_id=focus order by id desc limit 50 offset offsetrows) e),
   'reviews',(select jsonb_agg(z) from (select r.*,ms.body original,ms.created_at sent_at from public.customer_requests r left join public.messages ms on ms.tenant_id=r.tenant_id and ms.id=r.source_id
     where r.tenant_id=workspace and r.conversation_id=focus order by (r.state='resolved'),r.created_at desc limit 100) z),
   'customer',(select to_jsonb(x) from (select c.id,c.assigned_member_id,c.last_message_at,c.last_message_preview,c.lead_stage,c.mode,
     p.full_name,p.email,p.wa_id,p.tags,p.ai_summary,p.created_at from public.conversations c join public.contacts p on p.id=c.contact_id and p.tenant_id=c.tenant_id where c.tenant_id=workspace and c.id=focus) x));
 end if;
 with visible as (
  select r.*,c.needs_response,p.full_name,p.wa_id,coalesce(u.display_name,'Owner') handler
  from public.customer_requests r join public.conversations c on c.tenant_id=r.tenant_id and c.id=r.conversation_id
  join public.contacts p on p.id=c.contact_id and p.tenant_id=c.tenant_id
  left join public.tenant_memberships u on u.tenant_id=r.tenant_id and u.id=r.assigned_to
  where r.tenant_id=workspace and r.state<>'resolved' and (manager or r.assigned_to=m.id) and (focus is null or (manager and r.assigned_to=focus))
 ), actionable as (select * from visible where state<>'resolved' and (state not like 'waiting_%' or due_at<=now()) and (needs_response or state='new' or due_at<=now() or escalation>0 or (kind='discount' and decision is null))),
 ranked as (select * from actionable order by (priority='urgent') desc,(due_at<=now()) desc,due_at,created_at,id limit 20 offset offsetrows)
 select jsonb_build_object('staff',case when manager and section='queue' then staff else null end,'count',(select count(*) from actionable),'waiting',(select count(distinct conversation_id) from visible where kind<>'follow_up' and state like 'waiting_%' and due_at>now()),
  'attention',(select count(distinct conversation_id) from actionable),
  'reviewing',(select count(distinct contact_id) from public.conversations c where c.tenant_id=workspace and mode='human_only' and (manager or public.can_handle(workspace,m.id,c.id)) and (focus is null or (manager and (c.assigned_member_id=focus or exists(select from public.customer_requests rq where rq.conversation_id=c.id and rq.state<>'resolved' and rq.assigned_to=focus))))),
  'scheduled',(select count(distinct conversation_id) from visible where kind='follow_up' and due_at>now()),
  'queue',case when section='queue' then (select jsonb_agg(ranked) from ranked) end,'alerts',(select count(*) from actionable where assigned_to=m.id or (manager and escalation>=2)),
  'mine',(select count(*) from actionable where assigned_to=m.id),
  'alert',(select jsonb_build_object('request',id,'thread',conversation_id,'level',escalation,'kind',kind,'revision',revision,'state',state)
    from actionable where assigned_to=m.id or (m.supervisor and escalation>=2) or (m.role in ('owner','admin') and escalation>=case when exists(select from public.tenant_memberships where tenant_id=workspace and supervisor and active and duty='available') then 3 else 2 end)
    order by escalation desc,(priority='urgent') desc,due_at,id limit 1)) into result;
 if section='badge' then return result-'queue';end if;
 if section in ('queue','waiting','resolved','follow_up','assigned') then
   if section<>'queue' then
    with tasks as (select r.*,p.full_name,p.wa_id,u.display_name handler
     from public.customer_requests r join public.conversations c on c.id=r.conversation_id and c.tenant_id=r.tenant_id
     join public.contacts p on p.id=c.contact_id and p.tenant_id=c.tenant_id left join public.tenant_memberships u on u.id=r.assigned_to and u.tenant_id=r.tenant_id
     where r.tenant_id=workspace and (manager or r.assigned_to=m.id) and (focus is null or (manager and r.assigned_to=focus)) and public.can_handle(workspace,m.id,r.conversation_id)
      and case section when 'waiting' then r.kind<>'follow_up' and r.state like 'waiting_%' and r.due_at>now() when 'resolved' then r.state='resolved'
       when 'assigned' then r.assigned_to=m.id and r.state<>'resolved' else r.kind='follow_up' and r.state<>'resolved' and r.due_at>now() end)
    select result||jsonb_build_object('total',(select count(*) from tasks),'rows',(select jsonb_agg(t) from
      (select * from tasks order by case when section='resolved' then updated_at end desc,due_at,id limit 20 offset offsetrows) t)) into result;
   else result:=result||jsonb_build_object('rows',result->'queue','total',result->'count');end if;
 else
  with customers as (select distinct on (c.contact_id) c.id,c.assigned_member_id,c.last_message_at,c.last_message_preview,c.lead_stage,c.mode,c.needs_response,c.takeover_by,
      p.full_name,p.wa_id,p.tags,p.ai_summary,u.display_name representative
    from public.conversations c join public.contacts p on p.id=c.contact_id and p.tenant_id=c.tenant_id
    left join public.tenant_memberships u on u.tenant_id=c.tenant_id and u.id=c.assigned_member_id
    where c.tenant_id=workspace and (manager or public.can_handle(workspace,m.id,c.id)) and (focus is null or (manager and (c.assigned_member_id=focus or exists(select from public.customer_requests rq where rq.conversation_id=c.id and rq.state<>'resolved' and rq.assigned_to=focus))))
    and (searchtext='' or strpos(lower(p.full_name||' '||p.wa_id||' '||c.lead_stage::text),lower(searchtext))>0)
    order by c.contact_id,c.last_message_at desc,c.id),
   filtered as (select * from customers where case section when 'reviewing' then mode='human_only' when 'mine' then assigned_member_id=m.id when 'new' then lead_stage='new' when 'inactive' then last_message_at<now()-interval '30 days' else true end)
  select result||jsonb_build_object('total',(select count(*) from filtered),'rows',(select jsonb_agg(t) from (select * from filtered order by (mode='human_only' and needs_response) desc,(mode='human_only') desc,last_message_at desc,id limit 20 offset offsetrows)t)) into result;
 end if;
 return result;
end $$;


-- Preserve an explicit takeover during staff removal while moving control to the owner.
create function private.takeover_cover() returns trigger language plpgsql set search_path='' as $$
begin
 if not new.active or new.duty in ('offline','away','leave') then
   with moved as (update public.conversations set takeover_by=private.owner_member(new.tenant_id) where tenant_id=new.tenant_id and takeover_by=new.id and new.role<>'owner' returning id)
   insert into public.customer_events(tenant_id,conversation_id,event,details) select new.tenant_id,id,'takeover cover',jsonb_build_object('from',new.id,'to',private.owner_member(new.tenant_id)) from moved;
 end if;
 return new;
end $$;
create trigger takeover_cover after update of active,duty on public.tenant_memberships for each row execute function private.takeover_cover();

-- An explicit reassignment also transfers an active takeover to prevent two handlers replying.
create function private.move_takeover() returns trigger language plpgsql set search_path='' as $$
begin
 if new.assigned_to is distinct from old.assigned_to and new.assigned_to is not null and new.state<>'resolved' then
  update public.conversations set takeover_by=new.assigned_to where id=new.conversation_id and takeover_by=old.assigned_to;
 end if;
 return new;
end $$;
create function private.route_takeover() returns trigger language plpgsql set search_path='' as $$
declare holder uuid;
begin
 select takeover_by into holder from public.conversations where id=new.conversation_id and tenant_id=new.tenant_id;
 if holder is not null and new.proposal_id is null then new.assigned_to:=holder;end if;
 return new;
end $$;
create trigger assign_takeover before insert on public.customer_requests for each row execute function private.route_takeover();
create trigger move_takeover after update of assigned_to on public.customer_requests for each row execute function private.move_takeover();
-- Recover an outstanding negotiation only when the latest incoming message follows a confirmed quotation.
do $$ declare x record;
begin
 for x in select c.tenant_id,c.id,r.id rid,inbound.id src,inbound.body
 from public.conversations c join public.customer_requests r on r.conversation_id=c.id and r.tenant_id=c.tenant_id
 join public.action_requests a on a.id=r.proposal_id and a.tenant_id=c.tenant_id
 join lateral(select id,body,sender_type,created_at from public.messages where conversation_id=c.id and not is_test order by created_at desc,id desc limit 1) inbound on true
 where c.mode='human_only' and c.needs_response and r.kind='quotation' and r.state='in_progress' and a.state='approved'
 and inbound.sender_type='customer' and lower(trim(inbound.body)) in ('final discount','best price','last price','any discount','final discount?')
 and exists(select from public.messages where conversation_id=c.id and sender_type='human' and delivery_status in ('read','delivered') and not is_test and created_at between a.decided_at and inbound.created_at and strpos(body,'Reference '||left(a.id::text,8))>0)
 loop
  perform private.open_review(x.tenant_id,x.id,'discount',x.body,x.src);
  update public.customer_requests set state='resolved',outcome='Delivery verified from quotation reference',next_alert=null,escalation=0 where id=x.rid;
 end loop;
end $$;
notify pgrst,'reload schema';
