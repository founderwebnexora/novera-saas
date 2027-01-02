-- Customer ownership, human intervention and sales trials. Apply after 20261230184500.
begin;
alter table public.tenant_memberships
 add column supervisor boolean not null default false,
 add column duty text not null default 'available' check(duty in ('available','busy','away','leave','offline')),
 add column routed_at timestamptz;
alter table public.team_invitations add column supervisor boolean not null default false;
alter table public.sales_previews alter column expires_at set default now()+interval '7 days',
 add column preview_id uuid not null default gen_random_uuid() unique;
grant update (expires_at,settings,token_hash) on public.sales_previews to service_role;
-- Workspace customer data now goes through the scoped APIs, never a tenant-wide browser query.
revoke all on public.contacts, public.conversations, public.messages, public.internal_notes,
 public.lead_score_history, public.bookings from authenticated,anon;
create policy own_membership_only on public.tenant_memberships as restrictive for select to authenticated using(user_id=auth.uid());

create table public.routing_policies(
 tenant_id uuid primary key references public.tenants on delete cascade,
 strategy text not null default 'owner' check(strategy in ('owner','dedicated','round_robin','least_busy')),
 dedicated uuid, reminder int not null default 5, supervisor_after int not null default 10, owner_after int not null default 15,
 check(reminder>0 and supervisor_after>reminder and owner_after>supervisor_after and owner_after<=1440),
 check(strategy<>'dedicated' or dedicated is not null),
 foreign key(tenant_id,dedicated) references public.tenant_memberships(tenant_id,id)
);
create table public.customer_requests(
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null, conversation_id uuid not null,
 source_id uuid, proposal_id uuid unique references public.action_requests(id) on delete set null,
 kind text not null check(kind in ('verification','human','discount','return','exchange','complaint','payment','refund','quotation','billing','booking','delivery','order','follow_up','send_failure')),
 reason text not null check(length(reason) between 1 and 500),
 state text not null default 'new' check(state in ('new','claimed','in_progress','waiting_customer','waiting_approval','waiting_provider','waiting_follow_up','resolved')),
 priority text not null default 'normal' check(priority in ('normal','urgent')),
 assigned_to uuid, claimed_by uuid, claimed_at timestamptz, first_reply_at timestamptz,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 alert_started_at timestamptz not null default now(), due_at timestamptz not null, next_alert timestamptz, escalation int not null default 0,
 outcome text, revision int not null default 1,
 decision text check(decision in ('approved','declined')), decision_note text,
 decided_by uuid, decided_at timestamptz,
 foreign key(tenant_id,decided_by) references public.tenant_memberships(tenant_id,id),
 check(decision is null or (kind='discount' and proposal_id is null and decided_at is not null and decided_by is not null and length(trim(decision_note))>0)),
 foreign key(tenant_id,conversation_id) references public.conversations(tenant_id,id) on delete cascade,
 foreign key(tenant_id,source_id) references public.messages(tenant_id,id) on delete set null (source_id),
 foreign key(tenant_id,assigned_to) references public.tenant_memberships(tenant_id,id) on delete set null (assigned_to),
 foreign key(tenant_id,claimed_by) references public.tenant_memberships(tenant_id,id) on delete set null (claimed_by)
);
create index request_queue on public.customer_requests(tenant_id,assigned_to,state,due_at);
create index request_thread on public.customer_requests(tenant_id,conversation_id,created_at desc);
create index unconfirmed_review_sends on public.messages(created_at) where delivery_status='queued' and sender_type='human' and sender_member_id is not null;
create index request_clock on public.customer_requests(next_alert) where next_alert is not null;
create index representative on public.conversations(tenant_id,assigned_member_id,last_message_at desc);
create index customer_thread on public.conversations(tenant_id,contact_id,last_message_at desc);
create table public.customer_events(
 id bigint generated always as identity primary key, tenant_id uuid not null references public.tenants on delete cascade,
 conversation_id uuid, request_id uuid, actor_id uuid, event text not null, details jsonb not null default '{}',
 created_at timestamptz not null default clock_timestamp()
);
create index customer_history on public.customer_events(tenant_id,conversation_id,id desc);
do $$ declare tbl text; begin
 foreach tbl in array array['routing_policies','customer_requests','customer_events'] loop
 execute format('alter table public.%I enable row level security',tbl);
 execute format('revoke all on public.%I from public,anon,authenticated,service_role',tbl);
 execute format('grant select,insert on public.%I to service_role',tbl);
 end loop;
end $$;
grant update on public.routing_policies,public.customer_requests to service_role;

create function private.owner_member(w uuid) returns uuid language sql stable set search_path='' as $$
 select id from public.tenant_memberships where tenant_id=w and active and role='owner' order by created_at,id limit 1
$$;
create function private.choose_member(w uuid, preferred uuid default null) returns uuid language plpgsql set search_path='' as $$
declare p public.routing_policies; picked uuid;
begin
 if exists(select from public.tenant_memberships where tenant_id=w and id=preferred and active and duty='available') then return preferred;end if;
 select * into p from public.routing_policies where tenant_id=w for update;
 if found and p.strategy<>'owner' then
   select m.id into picked from public.tenant_memberships m where m.tenant_id=w and m.active and m.role in ('agent','admin')
     and m.duty='available' and (p.strategy<>'dedicated' or m.id=p.dedicated)
   order by case when p.strategy='least_busy' then
     (select count(*) from public.customer_requests r where r.tenant_id=w and r.assigned_to=m.id and r.state<>'resolved'
       and (r.state not like 'waiting_%' or r.due_at<=now())) end,
     m.routed_at nulls first,m.id limit 1 for update;
   if picked is not null then update public.tenant_memberships set routed_at=clock_timestamp() where id=picked;end if;
 end if;
 return coalesce(picked,private.owner_member(w));
end $$;

create function private.assign_customer() returns trigger language plpgsql set search_path='' as $$
begin
 if new.assigned_member_id is null then
  select assigned_member_id into new.assigned_member_id from public.conversations where tenant_id=new.tenant_id
   and contact_id=new.contact_id order by last_message_at desc limit 1;
  new.assigned_member_id:=coalesce(new.assigned_member_id,private.choose_member(new.tenant_id));
 end if;
 return new;
end $$;
create trigger route_customer before insert on public.conversations for each row execute function private.assign_customer();
update public.conversations c set assigned_member_id=private.owner_member(c.tenant_id)
 where not exists(select from public.tenant_memberships m where m.tenant_id=c.tenant_id and m.id=c.assigned_member_id and m.active);

-- Calculate deadlines in local working time. An unspecified day is open, as in chat_mode.
create function private.review_due(w uuid, start_at timestamptz, mins int, urgent boolean) returns timestamptz language plpgsql stable set search_path='' as $$
declare hours jsonb; zone text; local_day date; slot text; op timestamptz; cl timestamptz; cur timestamptz:=start_at;
 remaining interval:=make_interval(mins=>mins);
begin
 if urgent then return start_at+remaining;end if;
 select a.weekly,coalesce(a.draft->>'timezone','UTC') into hours,zone from public.assistants a where tenant_id=w;
 if hours is null or hours='{}' then return start_at+remaining;end if;
 for i in 0..30 loop
  local_day:=(start_at at time zone zone)::date+i;
  slot:=hours->>extract(isodow from local_day)::int::text;
  if slot='off' then continue;end if;
  op:=(local_day+coalesce(split_part(slot,'-',1)::time,'00:00')) at time zone zone;
  cl:=(local_day+coalesce(split_part(slot,'-',2)::time,'24:00')) at time zone zone;
  cur:=greatest(cur,op);
  if cl>cur then
   if cur+remaining<=cl then return cur+remaining;end if;
   remaining:=remaining-(cl-cur);
  end if;
 end loop;
 -- Never silently strand work if the calendar has no openings.
 return start_at+remaining;
exception when invalid_parameter_value or invalid_datetime_format then return start_at+remaining;
end $$;

create function private.track_review() returns trigger language plpgsql set search_path='' as $$
declare actor uuid:=nullif(current_setting('novera.member',true),'')::uuid;
begin
 if tg_op='UPDATE' then new.revision:=old.revision+1;new.updated_at:=clock_timestamp();end if;
 insert into public.customer_events(tenant_id,conversation_id,request_id,actor_id,event,details)
 values(new.tenant_id,new.conversation_id,new.id,actor,coalesce(nullif(current_setting('novera.event',true),''),case when tg_op='INSERT' then 'opened' else new.state end),
 jsonb_strip_nulls(jsonb_build_object('kind',new.kind,'from',old.assigned_to,'to',new.assigned_to,'previous',old.state,'state',new.state,
 'claim',new.claimed_by,'revision',new.revision,'level',new.escalation,'due',new.due_at,'outcome',new.outcome,'source',new.source_id,
 'decision',new.decision,'decidedBy',new.decided_by,
 'note',nullif(current_setting('novera.note',true),''))));
 return new;
end $$;
create trigger review_log before insert or update on public.customer_requests for each row execute function private.track_review();

create function private.open_review(w uuid, thread uuid, category text, why text, src uuid default null,
 proposal uuid default null, urgent boolean default false, hold boolean default true, automatic boolean default true,
 follow_at timestamptz default null) returns uuid language plpgsql set search_path='' as $$
declare c public.conversations; rid uuid; p public.routing_policies; delegate uuid;
begin
 select * into strict c from public.conversations where tenant_id=w and id=thread for update;
 if src is not null and not exists(select from public.messages where id=src and tenant_id=w and conversation_id=thread and not is_test) then return null;end if;
 if automatic and proposal is null then
  select id into rid from public.customer_requests where tenant_id=w and conversation_id=thread and kind=category
    and proposal_id is null and decision is null and state<>'resolved' order by created_at desc limit 1;
  if rid is not null then
   -- Keep a single pending negotiation, but invalidate any open decision form
   -- and show the latest offer. Previous messages remain in the timeline.
   if category='discount' and src is not null then
    update public.customer_requests set source_id=src,reason=left(why,500),
     state=case when claimed_by is null then 'new' else 'in_progress' end,
     next_alert=least(next_alert,due_at)
     where id=rid and source_id is distinct from src;
   end if;
   return rid;
  end if;
 end if;
 select * into p from public.routing_policies where tenant_id=w;
 delegate:=case when proposal is not null then private.owner_member(w) else private.choose_member(w,c.assigned_member_id) end;
 insert into public.customer_requests(tenant_id,conversation_id,source_id,proposal_id,kind,reason,assigned_to,priority,state,due_at,next_alert)
 values(w,thread,src,proposal,category,left(coalesce(nullif(trim(why),''),'Review the customer message'),500),delegate,
 case when urgent then 'urgent' else 'normal' end,case when follow_at is not null then 'waiting_follow_up' else 'new' end,
 coalesce(follow_at,private.review_due(w,now(),coalesce(p.owner_after,15),urgent)),
 coalesce(follow_at,private.review_due(w,now(),coalesce(p.reminder,5),urgent))) returning id into rid;
 if hold and category<>'follow_up' then
  update public.conversations set mode='human_only',human_until=null,needs_response=true where tenant_id=w and id=thread;
 end if;
 return rid;
end $$;

create function private.hold_reviews() returns trigger language plpgsql set search_path='' as $$
begin
 if new.mode<>'human_only' and exists(select from public.customer_requests where tenant_id=new.tenant_id and conversation_id=new.id and kind<>'follow_up' and state<>'resolved') then
  return null;
 end if;
 return new;
end $$;
create trigger block_open_review before update of mode on public.conversations for each row execute function private.hold_reviews();

create function public.can_handle(workspace uuid, member_id uuid, thread uuid) returns boolean language sql stable set search_path='' as $$
 select exists(select from public.conversations c join public.tenant_memberships m on m.tenant_id=c.tenant_id
 where c.tenant_id=workspace and c.id=thread and m.id=member_id and m.active and
 (m.role in ('owner','admin') or m.supervisor or m.id=c.assigned_member_id or exists(
 select from public.customer_requests r where r.tenant_id=workspace and r.conversation_id=c.id and r.state<>'resolved' and r.assigned_to=m.id)))
$$;

create function private.review_message() returns trigger language plpgsql set search_path='' as $$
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
 -- High-confidence requests also work when automatic replies are disabled.
 for category in select k from (values
 ('human','(speak|talk|connect|chat|transfer).{0,24}(person|human|agent|manager|someone)|^(human|agent|representative)( please)?[.!? ]*$'),
 ('return','(need|want|please|like to|can i|could i|initiate|request).{0,18}return (this|the|my|one|it|an?|order)|^return (this|my|order)'),
 ('exchange','(need|want|please|like to|can i|could i|initiate|request).{0,18}exchange (this|the|my|one|it|an?|order)|^exchange (this|my|order)'),
 ('refund','(need|want|please|issue|where is|waiting for|request).{0,12}refund|refund me'),
 ('discount','(give|offer|want|request|apply|possible|please|any).{0,16}discount|discount please|reduce (the |this )?price|(can|could|would) you (do|take|accept) (rs[.]? *|inr *|₹ *)?[0-9][0-9,.]*(k| *rupees| *instead| *if | *for |[?])'),
 ('complaint','(arrived|received|delivered).{0,20}(damaged|broken|wrong)|raise a complaint'),
 ('delivery','(change|update|wrong|cancel).{0,16}(delivery|shipping|address)|marked delivered.{0,24}(missing|not received)'),
 ('booking','(reschedule|move|cancel).{0,18}(appointment|booking|visit|installation)')
 ) as patterns(k,expr) where content ~ expr loop
  perform private.open_review(w,t,category,left(content,500),new.id,null,category='delivery');
 end loop;
 if (human or new.message_type<>'text' or not exists(select from public.assistants a join public.conversations c on c.tenant_id=a.tenant_id
    where a.tenant_id=w and c.id=t and a.deployment='autopilot' and a.revision=a.approved and c.mode='autopilot' and private.chat_mode(a,now())<>'paused')) and not exists(select from public.customer_requests where tenant_id=w and conversation_id=t and state<>'resolved' and kind<>'follow_up') then
  perform private.open_review(w,t,'verification',case when new.message_type<>'text' then 'Check the incoming attachment' else 'Manual reply needed' end,new.id);
 end if;
 return new;
end $$;
create trigger review_message after insert or update of metadata,delivery_status on public.messages for each row execute function private.review_message();

create function private.validate_staff_write() returns trigger language plpgsql set search_path='' as $$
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
 elsif exists(select from public.customer_requests where tenant_id=new.tenant_id and conversation_id=new.conversation_id and kind<>'follow_up' and state<>'resolved') then
  raise exception 'Select the assigned review before replying';
 end if;
 return new;
end $$;
create trigger validate_reply before insert on public.messages for each row execute function private.validate_staff_write();
create trigger validate_note before insert on public.internal_notes for each row execute function private.validate_staff_write();

create function private.review_proposal() returns trigger language plpgsql set search_path='' as $$
declare k text:=new.proposal->>'kind';
begin
 if new.state='pending' then
  perform private.open_review(new.tenant_id,new.conversation_id,
    case when k='quote' then 'quotation' when k='bill' then 'billing' when k in ('payment','discount','booking','order') then k else 'verification' end,
    'Owner decision required for '||coalesce(k,'request'),new.message_id,new.id);
 elsif tg_op='UPDATE' and old.state='pending' then
  perform set_config('novera.member',coalesce((select id::text from public.tenant_memberships where tenant_id=new.tenant_id and user_id=new.decided_by),''),true);
  update public.customer_requests set state='in_progress',reason='Proposal '||new.state||'. Check the outcome and follow up.',next_alert=now(),escalation=0
   where proposal_id=new.id and state<>'resolved';
 end if;
 return new;
end $$;
create trigger review_proposal after insert or update of state on public.action_requests for each row execute function private.review_proposal();
create function private.failed_job_review() returns trigger language plpgsql set search_path='' as $$
begin
 if new.job_type='reply' and new.status='failed' and old.status<>'failed' and not(new.payload ? 'demo')
  and exists(select from public.messages where id=new.message_id and not is_test) then
  perform private.open_review(new.tenant_id,new.conversation_id,'send_failure','Assistant could not complete a reply. Check delivery before retrying.',new.message_id,null,true);
 end if;
 return new;
end $$;
create trigger review_worker_failure after update of status on public.background_jobs for each row execute function private.failed_job_review();

create function public.review_tick() returns int language plpgsql set search_path='' as $$
declare r public.customer_requests; p public.routing_policies; n int:=0; due timestamptz;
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
 delete from public.sales_previews where expires_at<=now();
 return n;
end $$;

-- The API role has no direct access to auth.users. Keep the verified-email check inside this restricted function.
create or replace function public.join_team(account uuid,invite uuid) returns uuid language plpgsql security definer set search_path='' as $$
declare accepted public.team_invitations; mid uuid;
begin
 delete from public.team_invitations where id=invite and expires_at>now() and email=(select lower(email) from auth.users where id=account and email_confirmed_at is not null) returning * into accepted;
 if not found then return null;end if;
 insert into public.tenant_memberships(tenant_id,user_id,role,display_name,email,supervisor) values(accepted.tenant_id,account,accepted.role::public.user_role,split_part(accepted.email,'@',1),accepted.email,accepted.supervisor)
 on conflict(tenant_id,user_id) do update set active=true,role=excluded.role,supervisor=excluded.supervisor,duty='available' where not tenant_memberships.active and tenant_memberships.role<>'owner' returning id into mid;
 if mid is null then return null;end if;
 insert into public.customer_events(tenant_id,actor_id,event,details) values(accepted.tenant_id,mid,'joined team',jsonb_build_object('role',accepted.role,'supervisor',accepted.supervisor));
 return accepted.tenant_id;
end $$;
revoke all on function public.join_team from public,anon,authenticated;
grant execute on function public.join_team to service_role;

-- Operations execute under one transaction. Identity is supplied only by the authenticated server.
create function public.review_action(workspace uuid, account uuid, cmd jsonb) returns jsonb language plpgsql set search_path='' as $$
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
    if not exists(select from public.customer_requests where conversation_id=tid and state<>'resolved' and kind<>'follow_up') then
     update public.conversations set needs_response=false where tenant_id=workspace and id=tid and mode='human_only' and r.kind<>'follow_up';
    end if;
   else raise exception 'Invalid review action'; end if;
   return jsonb_build_object('request',rid,'thread',tid);
  end if;
 end if;
 insert into public.customer_events(tenant_id,conversation_id,actor_id,event,details) values(workspace,tid,m.id,op,extra||jsonb_strip_nulls(jsonb_build_object('note',note,'from',c.assigned_member_id,'to',target)));
 return jsonb_build_object('thread',tid);
end $$;

create function private.customer_owner_log() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='INSERT' or old.assigned_member_id is distinct from new.assigned_member_id then
  insert into public.customer_events(tenant_id,conversation_id,actor_id,event,details)
   values(new.tenant_id,new.id,nullif(current_setting('novera.member',true),'')::uuid,'customer owner',jsonb_build_object('from',old.assigned_member_id,'to',new.assigned_member_id));
 end if;
 return new;
end $$;
create trigger log_representative after insert or update of assigned_member_id on public.conversations for each row execute function private.customer_owner_log();

create function public.review_list(workspace uuid, account uuid, section text, searchtext text, offsetrows int, focus uuid default null)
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
   return jsonb_build_object('staff',staff,'reviews',(select jsonb_agg(z) from (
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
  select r.*,p.full_name,p.wa_id,coalesce(u.display_name,'Owner') handler
  from public.customer_requests r join public.conversations c on c.tenant_id=r.tenant_id and c.id=r.conversation_id
  join public.contacts p on p.id=c.contact_id and p.tenant_id=c.tenant_id
  left join public.tenant_memberships u on u.tenant_id=r.tenant_id and u.id=r.assigned_to
  where r.tenant_id=workspace and r.state<>'resolved' and (manager or r.assigned_to=m.id)
 ), actionable as (select * from visible where state<>'resolved' and (state not like 'waiting_%' or due_at<=now())),
 ranked as (select * from actionable order by (priority='urgent') desc,(due_at<=now()) desc,due_at,created_at,id limit 20 offset offsetrows)
 select jsonb_build_object('count',(select count(*) from actionable),'waiting',(select count(*) from visible where state like 'waiting_%' and due_at>now()),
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
     where r.tenant_id=workspace and (manager or r.assigned_to=m.id) and public.can_handle(workspace,m.id,r.conversation_id)
      and case section when 'waiting' then r.state like 'waiting_%' and r.due_at>now() when 'resolved' then r.state='resolved'
       when 'assigned' then r.assigned_to=m.id and r.state<>'resolved' else r.kind='follow_up' and r.state<>'resolved' end)
    select result||jsonb_build_object('total',(select count(*) from tasks),'rows',(select jsonb_agg(t) from
      (select * from tasks order by case when section='resolved' then updated_at end desc,due_at,id limit 20 offset offsetrows) t)) into result;
   else result:=result||jsonb_build_object('rows',result->'queue','total',result->'count');end if;
 else
  with customers as (select distinct on (c.contact_id) c.id,c.assigned_member_id,c.last_message_at,c.last_message_preview,c.lead_stage,c.mode,
      p.full_name,p.wa_id,p.tags,p.ai_summary,u.display_name representative
    from public.conversations c join public.contacts p on p.id=c.contact_id and p.tenant_id=c.tenant_id
    left join public.tenant_memberships u on u.tenant_id=c.tenant_id and u.id=c.assigned_member_id
    where c.tenant_id=workspace and (manager or public.can_handle(workspace,m.id,c.id))
    and (searchtext='' or strpos(lower(p.full_name||' '||p.wa_id||' '||c.lead_stage::text),lower(searchtext))>0)
    order by c.contact_id,c.last_message_at desc,c.id),
   filtered as (select * from customers where case section when 'mine' then assigned_member_id=m.id when 'new' then lead_stage='new' when 'inactive' then last_message_at<now()-interval '30 days' else true end)
  select result||jsonb_build_object('total',(select count(*) from filtered),'rows',(select jsonb_agg(t) from (select * from filtered order by last_message_at desc,id limit 20 offset offsetrows)t)) into result;
 end if;
 return result;
end $$;

-- Backfill explicit work only. A manual pause by itself is not a customer request.
do $$ declare x record;begin
 for x in select * from public.action_requests where state='pending' loop
  perform private.open_review(x.tenant_id,x.conversation_id,'verification','Existing proposal requires an owner decision',x.message_id,x.id);
 end loop;
 for x in select c.*,ms.id src from public.conversations c join lateral
 (select id from public.messages where tenant_id=c.tenant_id and conversation_id=c.id and sender_type='customer' and not is_test order by created_at desc limit 1)ms on true
 where c.mode='human_only' and c.needs_response and not exists(select from public.customer_requests where conversation_id=c.id) loop
  perform private.open_review(x.tenant_id,x.id,'verification','Review the outstanding customer message',x.src);
 end loop;
end $$;
revoke all on function public.can_handle,public.review_action,public.review_list,public.review_tick from public,anon,authenticated;
grant execute on function public.can_handle,public.review_action,public.review_list,public.review_tick to service_role;
revoke all on function private.choose_member,private.open_review,private.owner_member,private.review_due from public,anon,authenticated;
grant execute on function private.choose_member,private.open_review,private.owner_member,private.review_due to service_role;
commit;
