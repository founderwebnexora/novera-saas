-- A conversation reply can stand alone. Explicitly linked decisions still require
-- the assigned member, exact request revision and latest message under the thread lock.
create or replace function private.validate_staff_write() returns trigger language plpgsql set search_path='' as $$
declare mid uuid; r public.customer_requests;
begin
 if tg_table_name='messages' then
  if new.sender_type<>'human' or new.sender_member_id is null then return new;end if;
  mid:=new.sender_member_id;
 else mid:=new.author_member_id; end if;
 perform 1 from public.conversations where tenant_id=new.tenant_id and id=new.conversation_id for update;
 if not public.can_handle(new.tenant_id,mid,new.conversation_id) then raise exception 'Assignment changed';end if;
 if tg_table_name='messages' then
  if new.metadata ? 'seen_id' and (new.metadata->>'seen_id')::uuid is distinct from
   (select id from public.messages where tenant_id=new.tenant_id and conversation_id=new.conversation_id order by created_at desc,id desc limit 1)
  then raise exception 'Review changed';end if;
 end if;
 if tg_table_name='internal_notes' then
  insert into public.customer_events(tenant_id,conversation_id,actor_id,event,details) values(new.tenant_id,new.conversation_id,mid,'internal note',jsonb_build_object('noteId',new.id));
 elsif new.metadata ? 'review_id' then
  select * into r from public.customer_requests where id=(new.metadata->>'review_id')::uuid and tenant_id=new.tenant_id and conversation_id=new.conversation_id for update;
  if not found or r.state='resolved' or r.revision is distinct from (new.metadata->>'review_version')::int
     or (r.claimed_by is not null and r.claimed_by<>mid) or r.assigned_to is distinct from mid
     then raise exception 'Review changed'; end if;
  perform set_config('novera.member',mid::text,true);
  update public.customer_requests set state='in_progress',claimed_by=mid,claimed_at=coalesce(claimed_at,now()),next_alert=due_at where id=r.id;

 end if;
 return new;
end $$;

-- A takeover is a separate assignment. Moving or closing one of several requests
-- must not transfer it, or leave its holder unable to release it.
drop trigger move_takeover on public.customer_requests;
create or replace function public.can_handle(workspace uuid, member_id uuid, thread uuid) returns boolean language sql stable set search_path='' as $$
 select exists(select from public.conversations c join public.tenant_memberships m on m.tenant_id=c.tenant_id
 where c.tenant_id=workspace and c.id=thread and m.id=member_id and m.active and
 (m.role in ('owner','admin') or m.supervisor or m.id=c.takeover_by or m.id=c.assigned_member_id or exists(
 select from public.customer_requests r where r.tenant_id=workspace and r.conversation_id=c.id and r.state<>'resolved' and r.assigned_to=m.id)))
$$;

-- Closing a business task must not clear an unanswered message or restart a clock.
drop trigger review_finished on public.customer_requests;
create or replace function public.review_action(workspace uuid, account uuid, cmd jsonb) returns jsonb language plpgsql set search_path='' as $$
declare m public.tenant_memberships; c public.conversations; r public.customer_requests; dest public.tenant_memberships;
 op text:=cmd->>'action'; note text:=left(trim(coalesce(cmd->>'note','')),500); manager boolean; target uuid:=(cmd->>'target')::uuid;
 tid uuid:=(cmd->>'thread')::uuid; rid uuid:=(cmd->>'request')::uuid; follow timestamptz:=(cmd->>'until')::timestamptz;
 previous uuid; who uuid; old_value text; extra jsonb:='{}'; duty_value text:=cmd->>'duty'; own uuid:=private.owner_member(workspace);
begin
 select * into strict m from public.tenant_memberships where tenant_id=workspace and user_id=account and active for share;
 manager:=m.role in ('owner','admin') or m.supervisor;
 perform set_config('novera.member',m.id::text,true);
 perform set_config('novera.event',op,true);
 perform set_config('novera.note',note,true);
 if op in ('policy','duty','remove','add') then tid:=null;end if;
 if op not in ('policy','duty','remove','assign','reassign') then target:=null;end if;
 if target is not null then
  select * into dest from public.tenant_memberships where tenant_id=workspace and active and id=target for share;
  if not found then raise exception 'Invalid assignee';end if;
  if op in ('assign','reassign') and dest.role<>'owner' and dest.duty<>'available' then raise exception 'Unavailable assignee';end if;
 end if;
 if op='policy' and m.role='owner' then
  if cmd->>'strategy'='dedicated' and (dest.id is null or dest.role='owner') then raise exception 'Choose an employee';end if;
  select to_jsonb(p) into extra from public.routing_policies p where tenant_id=workspace;
  insert into public.routing_policies(tenant_id,strategy,dedicated,reminder,supervisor_after,owner_after)
   values(workspace,cmd->>'strategy',target,(cmd->>'reminder')::int,(cmd->>'supervisor_after')::int,(cmd->>'owner_after')::int)
   on conflict(tenant_id) do update set strategy=excluded.strategy,dedicated=excluded.dedicated,reminder=excluded.reminder,supervisor_after=excluded.supervisor_after,owner_after=excluded.owner_after;
  extra:=jsonb_build_object('before',extra,'after',(select to_jsonb(p) from public.routing_policies p where tenant_id=workspace));
 elsif op in ('duty','remove') and target is not null and (m.role='owner' or (op='duty' and target=m.id)) then
  if op='remove' and dest.role='owner' then raise exception 'Owner required';end if;
  extra:=jsonb_build_object('member',target,'previous',dest.duty,'duty',duty_value);
  if op='remove' then
   update public.routing_policies set strategy='owner',dedicated=null where tenant_id=workspace and dedicated=target;
   update public.tenant_memberships set active=false where tenant_id=workspace and id=target and role<>'owner';
   delete from public.team_invitations where tenant_id=workspace and email=lower(dest.email);
   update public.conversations set assigned_member_id=own where tenant_id=workspace and assigned_member_id=target;
  else
   update public.tenant_memberships set duty=duty_value where tenant_id=workspace and id=target;
  end if;
  if (op='remove' or duty_value in ('leave','away','offline')) and target<>own then
   update public.customer_requests set assigned_to=own,claimed_by=null,claimed_at=null,
     state=case when state like 'waiting_%' then state else 'new' end
    where tenant_id=workspace and state<>'resolved' and assigned_to=target;
  end if;
 elsif op='add' and manager and length(note)>0 and (cmd->>'phone') ~ '^[0-9]{7,15}$' then
  insert into public.contacts(tenant_id,full_name,wa_id) values(workspace,left(note,100),cmd->>'phone') returning id into who;
  insert into public.conversations(tenant_id,contact_id,mode) values(workspace,who,case when exists(select from public.assistants where tenant_id=workspace and deployment='autopilot' and approved=revision) then 'autopilot'::public.conversation_mode else 'copilot'::public.conversation_mode end) returning id into tid;
 else
  select * into c from public.conversations where tenant_id=workspace and id=tid for update;
  if not found or not public.can_handle(workspace,m.id,tid) then raise exception 'Access denied';end if;
  if op='assign' and manager and target is not null and length(note)>0 then
   if c.assigned_member_id is distinct from (cmd->>'previous')::uuid then raise exception 'Assignment changed';end if;
   update public.conversations set assigned_member_id=target where tenant_id=workspace and contact_id=c.contact_id;
  elsif op='stage' then
   update public.conversations set lead_stage=(cmd->>'value')::public.lead_stage where tenant_id=workspace and id=tid;
   extra:=jsonb_build_object('before',c.lead_stage,'after',cmd->>'value');
  elsif op='mode' and cmd->>'value'='human_only' then
   update public.conversations set mode='human_only',human_until=null,prior_mode=c.mode where tenant_id=workspace and id=tid;
  elsif op='create' and length(note)>0 then
   if cmd->>'kind'='follow_up' and (follow is null or follow<=now() or follow>now()+interval '1 year') then raise exception 'Choose a future reminder';end if;
   select id into who from public.messages where tenant_id=workspace and conversation_id=tid and sender_type='customer' and not is_test order by created_at desc,id desc limit 1;
   rid:=private.open_review(workspace,tid,cmd->>'kind',note,who,null,coalesce(cmd->>'priority'='urgent',false),true,false,case when cmd->>'kind'='follow_up' then follow end);
   return jsonb_build_object('request',rid,'thread',tid);
  else
   select * into r from public.customer_requests where id=rid and tenant_id=workspace and conversation_id=tid for update;
   if not found or r.revision is distinct from (cmd->>'revision')::int then raise exception 'Review changed';end if;
   if op='reopen' and r.state='resolved' and (manager or r.assigned_to=m.id) and length(note)>0 then
    update public.customer_requests set state='new',alert_started_at=now(),outcome=null,claimed_at=null,claimed_by=null,first_reply_at=null,
      decision=null,decision_note=null,decided_at=null,decided_by=null,
      assigned_to=private.choose_member(workspace,r.assigned_to),escalation=0,due_at=private.review_due(workspace,now(),coalesce((select owner_after from public.routing_policies where tenant_id=workspace),15),r.priority='urgent'),next_alert=private.review_due(workspace,now(),coalesce((select reminder from public.routing_policies where tenant_id=workspace),5),r.priority='urgent') where id=rid;
    if r.kind<>'follow_up' then update public.conversations set mode='human_only',needs_response=true where id=tid;end if;
   elsif r.state='resolved' then raise exception 'Review changed';
   elsif op='discount_decision' then
    if m.role<>'owner' or r.kind<>'discount' or r.proposal_id is not null then raise exception 'Access denied';end if;
    if r.decision is not null or length(note)=0 or coalesce(cmd->>'decision','') not in ('approved','declined') then raise exception 'Review changed';end if;
    update public.customer_requests set decision=cmd->>'decision',decision_note=note,decided_by=m.id,decided_at=now(),
      state=case when claimed_by is null and assigned_to<>m.id then 'new' else 'in_progress' end,escalation=0,
      claimed_by=case when assigned_to=m.id then m.id else claimed_by end,
      claimed_at=case when assigned_to=m.id then coalesce(claimed_at,now()) else claimed_at end,
      alert_started_at=now(),due_at=private.review_due(workspace,now(),coalesce((select owner_after from public.routing_policies where tenant_id=workspace),15),r.priority='urgent'),
      next_alert=private.review_due(workspace,now(),coalesce((select reminder from public.routing_policies where tenant_id=workspace),5),r.priority='urgent') where id=rid;
   elsif op='reassign' and manager and dest.id is not null and length(note)>0 then
    if r.proposal_id is not null and dest.role<>'owner' and exists(select from public.action_requests where id=r.proposal_id and state='pending') then raise exception 'Owner approval pending';end if;
    update public.customer_requests set assigned_to=target,claimed_by=null,claimed_at=null,state=case when state like 'waiting_%' then state else 'new' end where id=rid;
   elsif op='escalate' and (manager or r.assigned_to=m.id) and length(note)>0 then
    update public.customer_requests set assigned_to=own,state='new',priority='urgent',claimed_by=null,claimed_at=null,escalation=3,next_alert=null,due_at=now() where id=rid;
   elsif r.assigned_to is distinct from m.id or (r.claimed_by is not null and r.claimed_by<>m.id) then raise exception 'Assignment changed';
   elsif op='claim' and r.state='new' then
    update public.customer_requests set claimed_by=m.id,claimed_at=now(),state='claimed',next_alert=due_at where id=rid;
   elsif op='start' then
    update public.customer_requests set claimed_by=m.id,claimed_at=coalesce(claimed_at,now()),state='in_progress',next_alert=due_at where id=rid;
   elsif op='wait' and cmd->>'state' in ('waiting_approval','waiting_customer','waiting_provider') and length(note)>0 and follow>now() and follow<=now()+interval '1 year' then
    update public.customer_requests set state=cmd->>'state',claimed_by=m.id,claimed_at=coalesce(claimed_at,now()),due_at=follow,next_alert=follow,escalation=0 where id=rid;
   elsif op='resolve' and length(note)>0 then
    if exists(select from public.action_requests where id=r.proposal_id and state='pending') then raise exception 'Owner approval pending';end if;
    if exists(select from public.messages where tenant_id=workspace and conversation_id=tid and metadata->>'review_id'=rid::text and delivery_status='queued') then raise exception 'Review send pending';end if;
    update public.customer_requests set state='resolved',outcome=note,next_alert=null,escalation=0 where id=rid;
   else raise exception 'Invalid review action'; end if;
   return jsonb_build_object('request',rid,'thread',tid);
  end if;
 end if;
 insert into public.customer_events(tenant_id,conversation_id,actor_id,event,details) values(workspace,tid,m.id,op,extra||jsonb_strip_nulls(jsonb_build_object('note',note,'from',c.assigned_member_id,'to',target)));
 return jsonb_build_object('thread',tid);
end $$;

-- Typed requests are staff work, independent of who handles the next turn.
-- Keep explicit requests for a person, uncertain deliveries and unverified
-- handoffs on hold. Never release an opted-out chat or race an in-flight send.
create function private.chat_hold(t uuid) returns text language sql stable set search_path='' as $$
 select case
  when exists(select from public.messages where conversation_id=t and sender_type='customer'
     and lower(trim(body)) in ('stop','unsubscribe','opt out')) then 'opt_out'
  when exists(select from public.messages where conversation_id=t and sender_type in ('human','ai') and delivery_status='queued') then 'sending'
  when exists(select from public.customer_requests where conversation_id=t and state<>'resolved' and
   (kind='send_failure' or (kind='human' and first_reply_at is null) or
    (kind='verification' and (reason<>'Manual reply needed' or state like 'waiting_%'))))
   then 'human_required' end
$$;
revoke all on function private.chat_hold(uuid) from public,anon,authenticated;
grant execute on function private.chat_hold(uuid) to service_role;

create or replace function private.hold_reviews() returns trigger language plpgsql set search_path='' as $$
begin
 if new.mode<>'human_only' and current_setting('novera.release',true) is distinct from old.id::text and exists(select from public.customer_requests where tenant_id=new.tenant_id and conversation_id=new.id and kind<>'follow_up' and state<>'resolved') then
  return null;
 end if;
 return new;
end $$;

-- Only unambiguous acknowledgements after a reply can restart the idle clock.
create function private.chat_ack(body text) returns boolean language sql immutable set search_path='' as $$
 select lower(trim(coalesce(body,''))) ~ '^(ok(ay)?|thanks( a lot)?|thank you( very much)?|got it|i will (get back to you|let you know)|let me (ask|check with) my (brother|sister|family|partner),? (and )?(i )?will (inform you|let you know|get back to you))[.! ]*$'
$$;
revoke all on function private.chat_ack(text) from public,anon,authenticated;
grant execute on function private.chat_ack(text) to service_role;

create or replace function private.control_guard() returns trigger language plpgsql set search_path='' as $$
begin
 if old.takeover_by is not null and new.mode<>'human_only' and new.takeover_by is not null then return null; end if;
 if old.mode='human_only' and new.mode='autopilot' and
    ((old.needs_response and current_setting('novera.release',true) is distinct from old.id::text) or private.chat_hold(old.id) is not null) then return null;end if;

 if old.mode='human_only' and new.mode='human_only' and new.needs_response and not old.needs_response
    and new.last_message_at is distinct from old.last_message_at
    and private.chat_ack(new.last_message_preview) and exists(select from public.messages m where m.conversation_id=new.id
     and m.created_at=new.last_message_at and m.sender_type='customer' and m.message_type='text' and not m.is_test and private.chat_ack(m.body)) then
   new.needs_response:=false;
   new.resume_at:=now()+make_interval(mins=>coalesce((select review_minutes from public.routing_policies where tenant_id=new.tenant_id),15));
 end if;
 if new.mode<>'human_only' then new.resume_at:=null; end if;
 if new.takeover_by is not null or new.needs_response then new.resume_at:=null; end if;
 if (old.mode,old.takeover_by,old.resume_at,old.needs_response) is distinct from (new.mode,new.takeover_by,new.resume_at,new.needs_response) then
   new.control_version:=old.control_version+1;
 end if;
 return new;
end $$;


create or replace function public.chat_control(workspace uuid, account uuid, cmd jsonb) returns void language plpgsql set search_path='' as $$
declare m public.tenant_memberships; c public.conversations; value text:=cmd->>'value'; manager boolean; minutes int; hold_reason text;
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
 if value='takeover' and not manager and exists(select from public.customer_requests where conversation_id=c.id and state<>'resolved' and kind<>'follow_up' and assigned_to<>m.id) then raise exception 'Review reassignment required';end if;
 if value='autopilot' then
  if not manager and m.id is distinct from c.takeover_by and m.id is distinct from c.assigned_member_id then raise exception 'Access denied';end if;
  if cmd ? 'seenId' and (cmd->>'seenId')::uuid is distinct from
   (select id from public.messages where conversation_id=c.id order by created_at desc,id desc limit 1) then raise exception 'Review changed';end if;
  if c.needs_response and (not (cmd ? 'seenId') or (cmd->>'handled') is distinct from 'true') then raise exception 'Review changed';end if;
  hold_reason:=private.chat_hold(c.id);
  if hold_reason is not null then raise exception 'Chat held: %',hold_reason;end if;
  if not exists(select from public.assistants a where tenant_id=workspace and deployment='autopilot' and approved=revision and published->>'industry'<>'Clinic' and availability<>'paused')
   then raise exception 'Review blocked';end if;
  perform set_config('novera.release',c.id::text,true);
  update public.conversations set takeover_by=null,mode='autopilot',needs_response=false where id=c.id;
  if not found then raise exception 'Review blocked';end if;
  perform set_config('novera.release','',true);
  perform set_config('novera.member',m.id::text,true);
  update public.customer_requests set state='resolved',outcome='Staff returned chat to Autopilot',next_alert=null,escalation=0
   where conversation_id=c.id and state in ('new','claimed','in_progress') and
    ((kind='verification' and reason='Manual reply needed') or (kind='human' and first_reply_at is not null));
 elsif value in ('takeover','review') then
  update public.conversations set mode='human_only',human_until=null,
    takeover_by=case when value='takeover' then m.id end,
    resume_at=case when value='review' and not needs_response then now()+make_interval(mins=>coalesce((select review_minutes from public.routing_policies where tenant_id=workspace),15)) end
    where id=c.id;
 else raise exception 'Invalid review control';end if;
 insert into public.customer_events(tenant_id,conversation_id,actor_id,event,details)
 values(workspace,c.id,m.id,'control '||value,jsonb_build_object('previous',c.mode,'previousOwner',c.takeover_by,'handled',c.needs_response and value='autopilot'));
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
  and private.chat_hold(c.id) is null
  order by c.resume_at limit 100 for update of c skip locked loop
   perform set_config('novera.release',chat.id::text,true);
   update public.conversations set mode='autopilot',resume_at=null where id=chat.id and not needs_response and takeover_by is null;
   if found then
     update public.customer_requests set state='resolved',outcome='Handed back after staff reply',next_alert=null,escalation=0 where conversation_id=chat.id
       and state='in_progress' and first_reply_at is not null and (kind='human' or (kind='verification' and reason='Manual reply needed'));
     insert into public.customer_events(tenant_id,conversation_id,event,details)
     values(chat.tenant_id,chat.id,'automatic handback','{}');end if;
   perform set_config('novera.release','',true);
 end loop;
 delete from public.sales_previews where expires_at<=now();
 return n;
end $$;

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
 ('refund','(get|need|want|please|issue|where is|waiting for|request).{0,12}refund|refund me'),
 ('discount','final discount|best (price|offer|deal)|last price|final price|any(thing)? less|lower (the )?price|^discount[ ?.]*$|negotia(ble|te)|can you reduce|better price|(give|offer|want|request|apply|possible|please|any).{0,16}discount|discount please|reduce (the |this )?price|(can|could|would) you (do|take|accept) (rs[.]? *|inr *|₹ *)?[0-9][0-9,.]*(k| *rupees| *instead| *if | *for |[?])'),
 ('complaint','(arrived|received|delivered).{0,20}(damaged|broken|wrong)|raise a complaint'),
 ('delivery','arrange (a |the )?(return )?pick[ -]?up|(change|update|wrong|cancel).{0,16}(delivery|shipping|address)|marked delivered.{0,24}(missing|not received)'),
 ('booking','(reschedule|move|cancel).{0,18}(appointment|booking|visit|installation)')
 ) as patterns(k,expr) where content ~ expr loop
  perform private.open_review(w,t,category,left(content,500),new.id,null,category='delivery');
  -- A repeated negotiation can match an existing request after an earlier handback.
  update public.conversations set mode='human_only',human_until=null,needs_response=true where id=t and mode<>'human_only';
 end loop;
 if human and new.message_type='text' and private.chat_ack(content) and
    exists(select from public.conversations where id=t and not needs_response) then return new;end if;
 if human and not exists(select from public.customer_requests where source_id=new.id) and exists(select from public.customer_requests where conversation_id=t and state in ('waiting_provider','waiting_approval')) then
   perform private.open_review(w,t,'verification','Manual reply needed',new.id);
 end if;
 if (human or new.message_type<>'text' or not exists(select from public.assistants a join public.conversations c on c.tenant_id=a.tenant_id
    where a.tenant_id=w and c.id=t and a.deployment='autopilot' and a.revision=a.approved and c.mode='autopilot' and private.chat_mode(a,now())<>'paused')) and not exists(select from public.customer_requests where tenant_id=w and conversation_id=t and state<>'resolved' and kind<>'follow_up') then
  perform private.open_review(w,t,'verification',case when new.message_type<>'text' then 'Check the incoming attachment' else 'Manual reply needed' end,new.id);
 end if;
 return new;
end $$;

create or replace function private.staff_activity() returns trigger language plpgsql set search_path='' as $$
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
 -- Only mark the ordinary handoff as answered. Business requests retain
 -- their current assignment, revision, decision and deadline.
 update public.customer_requests set first_reply_at=now(),state='in_progress',
    claimed_by=coalesce(claimed_by,new.sender_member_id),claimed_at=coalesce(claimed_at,now()),next_alert=due_at
 where conversation_id=c.id and state in ('new','claimed','in_progress') and first_reply_at is null
  and assigned_to=new.sender_member_id and (kind='human' or (kind='verification' and reason='Manual reply needed'));
 select review_minutes into minutes from public.routing_policies where tenant_id=c.tenant_id;
 update public.conversations set needs_response=false,resume_at=now()+make_interval(mins=>coalesce(minutes,15)) where id=c.id;
 return new;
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
   return jsonb_build_object('hold',private.chat_hold(focus),'activity',(select jsonb_agg(e) from (select event,created_at,actor_id from public.customer_events where tenant_id=workspace and conversation_id=focus order by id desc limit 30)e),'settings',(select jsonb_build_object('minutes',review_minutes,'agents',agent_takeover) from public.routing_policies where tenant_id=workspace),'staff',staff,'reviews',(select jsonb_agg(z) from (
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
  'reviewing',(select count(distinct contact_id) from public.conversations c where c.tenant_id=workspace and (mode='human_only' or exists(select from visible where conversation_id=c.id and kind<>'follow_up' and state not like 'waiting_%')) and (manager or public.can_handle(workspace,m.id,c.id)) and (focus is null or (manager and (c.assigned_member_id=focus or exists(select from public.customer_requests rq where rq.conversation_id=c.id and rq.state<>'resolved' and rq.assigned_to=focus))))),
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
  with visible as (
    select conversation_id,kind,state from public.customer_requests where tenant_id=workspace
    and state<>'resolved' and (manager or assigned_to=m.id) and (focus is null or assigned_to=focus)
  ), customers as (select distinct on (c.contact_id) c.id,c.assigned_member_id,c.last_message_at,c.last_message_preview,c.lead_stage,c.mode,c.needs_response,c.takeover_by,
      p.full_name,p.wa_id,p.tags,p.ai_summary,u.display_name representative
    from public.conversations c join public.contacts p on p.id=c.contact_id and p.tenant_id=c.tenant_id
    left join public.tenant_memberships u on u.tenant_id=c.tenant_id and u.id=c.assigned_member_id
    where c.tenant_id=workspace and (manager or public.can_handle(workspace,m.id,c.id)) and (focus is null or (manager and (c.assigned_member_id=focus or exists(select from public.customer_requests rq where rq.conversation_id=c.id and rq.state<>'resolved' and rq.assigned_to=focus))))
    and (searchtext='' or strpos(lower(p.full_name||' '||p.wa_id||' '||c.lead_stage::text),lower(searchtext))>0)
    order by c.contact_id,c.last_message_at desc,c.id),
   filtered as (select * from customers where case section when 'reviewing' then (mode='human_only' or id in (select conversation_id from visible where kind<>'follow_up' and state not like 'waiting_%')) when 'mine' then assigned_member_id=m.id when 'new' then lead_stage='new' when 'inactive' then last_message_at<now()-interval '30 days' else true end)
  select result||jsonb_build_object('total',(select count(*) from filtered),'rows',(select jsonb_agg(t) from (select * from filtered order by (mode='human_only' and needs_response) desc,(mode='human_only') desc,last_message_at desc,id limit 20 offset offsetrows)t)) into result;
 end if;
 return result;
end $$;

notify pgrst,'reload schema';
