-- Apply after the catalogue migration. Abort atomically on inconsistent existing links.
begin;
alter table public.messages add column is_test boolean not null default false;
alter table public.contacts add column template_permission_at timestamptz;
alter table public.contacts add column template_permission_note text;
alter table public.conversations alter column mode set default 'copilot';
alter table public.booking_calendars alter column google_calendar_id drop not null;
alter table public.booking_calendars add constraint scoped_calendar unique(tenant_id,id);
alter table public.booking_services add constraint scoped_service unique(tenant_id,id);
alter table public.tenant_memberships add constraint scoped_member unique(tenant_id,id);
alter table public.contacts add constraint scoped_contact unique(tenant_id,id);
alter table public.conversations add constraint scoped_thread unique(tenant_id,id);
alter table public.messages add constraint scoped_message unique(tenant_id,id);
-- Replace rather than duplicate PostgREST relationships.
do $$ declare r record; begin
for r in select c.conrelid::regclass as child,c.conname,c.confrelid::regclass as parent,a.attname as col
 from pg_constraint c join pg_attribute a on a.attrelid=c.conrelid and a.attnum=c.conkey[1]
 where c.contype='f' and array_length(c.conkey,1)=1 and c.connamespace='public'::regnamespace
 and c.conrelid in ('public.messages'::regclass,'public.conversations'::regclass,'public.conversation_locks'::regclass,'public.internal_notes'::regclass,'public.lead_score_history'::regclass,'public.bookings'::regclass,'public.booking_calendars'::regclass)
 and c.confrelid in ('public.contacts'::regclass,'public.conversations'::regclass,'public.booking_services'::regclass,'public.booking_calendars'::regclass,'public.tenant_memberships'::regclass)
loop
execute format('alter table %s drop constraint %I, add constraint %I foreign key (tenant_id,%I) references %s(tenant_id,id) %s',r.child,r.conname,r.conname,r.col,r.parent,case when r.col in ('contact_id','conversation_id') then 'on delete cascade' when r.col='assigned_member_id' then 'on delete set null (assigned_member_id)' else '' end);
end loop; end $$;
revoke insert,update,delete on public.tenants,public.contacts,public.conversations,public.messages,public.internal_notes,public.lead_score_history,public.bookings,public.booking_services,public.booking_calendars,public.data_retention_requests from authenticated;
revoke all on public.conversation_locks,public.background_jobs,public.audit_logs,public.usage_events from authenticated,anon;
create policy usage_owner on public.usage_events as restrictive for select to authenticated using(exists(select from public.tenant_memberships m where m.user_id=auth.uid() and m.active and m.tenant_id=usage_events.tenant_id and m.role in ('owner','admin')));
grant select(tenant_id,event_type,estimated_cost_usd,occurred_at) on public.usage_events to authenticated;
create table public.assistants(
 tenant_id uuid primary key references public.tenants on delete cascade,
 draft jsonb not null, revision int not null default 1, step int not null default 0, finished boolean default false,
 tested int, approved int, approved_by uuid, published jsonb, deployment text default 'off' check(deployment in('off','test','copilot','autopilot')),
 tester text,test_until timestamptz, updated_at timestamptz default now());
create table public.platform_staff(user_id uuid primary key references auth.users, email text unique not null,roles text[] not null default '{}',active boolean default true,expires_at timestamptz,
 check(roles <@ array['founder','management','sales','projects']::text[]));
create unique index founder_only on public.platform_staff((true)) where 'founder'=any(roles);
create table public.staff_events(id uuid primary key default gen_random_uuid(), actor uuid not null, action text not null, target text, created_at timestamptz default now());
create table public.access_requests(id uuid primary key default gen_random_uuid(),employee uuid references public.platform_staff, role text not null, reason text, status text default 'pending', created_at timestamptz default now());
create table public.sales_leads(id uuid primary key default gen_random_uuid(),company text not null,person text,email text,phone text not null unique,industry text,location text,source text not null,plan text default 'self',stage text default 'New',owner_id uuid references public.platform_staff,originator uuid references public.platform_staff,closed_by uuid references public.platform_staff,follow_up timestamptz,note text,consent_at timestamptz,created_at timestamptz default now());
create table public.sales_events(id uuid primary key default gen_random_uuid(),lead_id uuid references public.sales_leads,actor uuid,detail text not null,created_at timestamptz default now());
create table public.implementations(id uuid primary key default gen_random_uuid(),lead_id uuid unique references public.sales_leads,tenant_id uuid unique references public.tenants on delete cascade,company text not null,owner_email text not null,manager_id uuid references public.platform_staff,step int not null default 0,notes text,scope_until timestamptz,created_at timestamptz default now(), check(step between 0 and 6));
create table public.subscriptions(tenant_id uuid primary key references public.tenants on delete cascade, plan text check(plan in('self','assisted')),state text default 'pending' check(state in('pending','trial','active','paused','cancelled')),amount_inr integer default 0,updated_at timestamptz default now());
create table public.support_tickets(id uuid primary key default gen_random_uuid(), tenant_id uuid references public.tenants on delete cascade, topic text, status text default 'Open', created_at timestamptz default now());
create table public.demo_sessions(id uuid primary key default gen_random_uuid(),lead_id uuid references public.sales_leads,rep uuid references public.platform_staff,industry text,business text,language text,sender text,expires_at timestamptz default now()+interval '15 minutes',turns integer default 0);
create table public.ai_suggestions(id uuid primary key default gen_random_uuid(),tenant_id uuid not null,conversation_id uuid not null,message_id uuid not null unique,revision int,body text not null,status text default 'draft',created_at timestamptz default now(),
foreign key(tenant_id,conversation_id) references public.conversations(tenant_id,id) on delete cascade,foreign key(tenant_id,message_id) references public.messages(tenant_id,id) on delete cascade);
create table public.request_limits(bucket text primary key,count int not null,until_at timestamptz);
do $$ declare t text; begin foreach t in array array['platform_staff','staff_events','access_requests','sales_leads','sales_events','implementations','subscriptions','support_tickets','demo_sessions','assistants','ai_suggestions','request_limits'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from public,anon,authenticated',t);
 execute format('grant all on public.%I to service_role',t);
end loop;end $$;
revoke update,delete,truncate on public.staff_events,public.audit_logs from service_role;
create function public.check_quota(k text, ceiling int, seconds int) returns boolean language plpgsql set search_path='' as $$
declare n int;begin
delete from public.request_limits where until_at<now();
insert into public.request_limits values(k,1,now()+make_interval(secs=>seconds)) on conflict(bucket) do update set count=request_limits.count+1 returning count into n;return n<=ceiling;end $$;
alter table public.background_jobs add column conversation_id uuid,add column message_id uuid,add column lease uuid,add column reserved_until timestamptz,add foreign key(tenant_id,conversation_id) references public.conversations(tenant_id,id) on delete cascade,add foreign key(tenant_id,message_id) references public.messages(tenant_id,id) on delete cascade;
create unique index one_job on public.background_jobs(message_id,job_type);
create index job_pick on public.background_jobs(job_type,status,next_retry_at);
create index thread_messages on public.messages(tenant_id,conversation_id,created_at desc);
grant usage on schema private to service_role;
alter table public.assistants add column availability text not null default 'normal' check(availability in ('normal','paused','drafts','limited','closed')),
add column resume_at timestamptz, add column closure_note text check(length(closure_note)<=300),
add column weekly jsonb not null default '{}', add column disabled_goals text[] not null default '{}',
add column controls_changed timestamptz default now();
alter table public.conversations add column human_until timestamptz, add column prior_mode public.conversation_mode, add column controls_changed timestamptz default now();

create function private.chat_mode(a public.assistants, at_time timestamptz) returns text language plpgsql stable set search_path='' as $$
declare local_time timestamp; slot text; begin
if a.availability <> 'normal' and (a.resume_at is null or a.resume_at>at_time) then return a.availability; end if;
if a.weekly <> '{}' then
local_time:=at_time at time zone coalesce(a.draft->>'timezone','UTC');
slot:=a.weekly->>extract(isodow from local_time)::int::text;
if slot='off' or (slot is not null and (local_time::time<split_part(slot,'-',1)::time or local_time::time>=split_part(slot,'-',2)::time)) then return 'paused'; end if;
end if;
return 'normal';end $$;
revoke all on function private.chat_mode from public,anon,authenticated;
grant execute on function private.chat_mode to service_role;
create function private.controls_change() returns trigger language plpgsql set search_path='' as $$
begin
new.controls_changed:=now();
if TG_TABLE_NAME='conversations' then
if new.mode<>'human_only' then new.human_until:=null;new.prior_mode:=null;end if;
update public.ai_suggestions set status='expired' where tenant_id=new.tenant_id and conversation_id=new.id and status='draft';
else
update public.ai_suggestions set status='expired' where tenant_id=new.tenant_id and status='draft';
end if;
return new;end $$;
create trigger change_controls before update of availability,resume_at,weekly,disabled_goals,closure_note,deployment,revision on public.assistants for each row execute function private.controls_change();
create trigger change_takeover before update of mode,human_until on public.conversations for each row execute function private.controls_change();
create function public.reply_mode(workspace uuid,thread uuid,queued timestamptz) returns text language sql stable set search_path='' as $$
select case when c.mode='human_only' or c.controls_changed>queued or a.controls_changed>queued or private.chat_mode(a,queued)<>private.chat_mode(a,now()) then 'paused' else private.chat_mode(a,now()) end
from public.conversations c left join public.assistants a on a.tenant_id=c.tenant_id where c.tenant_id=workspace and c.id=thread;$$;
revoke all on function public.reply_mode from public,anon,authenticated;
grant execute on function public.reply_mode to service_role;
create function private.schedule_assistant() returns trigger language plpgsql set search_path='' as $$
begin
update public.ai_suggestions set status='expired' where tenant_id=new.tenant_id and conversation_id=new.conversation_id and status='draft';
if new.sender_type='customer' and new.message_type='text' and not exists(select from public.conversations where id=new.conversation_id and mode='human_only') and exists(select from public.assistants where tenant_id=new.tenant_id and deployment<>'off' and private.chat_mode(assistants,now())<>'paused') then
insert into public.background_jobs(tenant_id,job_type,payload,message_id,conversation_id,next_retry_at)
values(new.tenant_id,'reply','{}',new.id,new.conversation_id,now()+interval '3 seconds');
end if;return new;end $$;
create trigger schedule_reply after insert on public.messages for each row execute function private.schedule_assistant();
create function public.claim_reply() returns setof public.background_jobs language sql set search_path='' as $$
update public.background_jobs set status='running',lease=gen_random_uuid(),reserved_until=now()+interval '2 minutes',attempts=attempts+1,updated_at=now()
where id=(select id from public.background_jobs where job_type='reply' and attempts<max_attempts and
((status in ('queued','retrying') and next_retry_at<=now()) or (status='running' and reserved_until<now()))
order by created_at for update skip locked limit 1) returning *;$$;
create function public.reserve_booking(workspace uuid,customer uuid,calendar uuid,service uuid,start_time timestamptz,end_time timestamptz,existing uuid default null) returns uuid language plpgsql set search_path='' as $$
declare result uuid;begin
perform 1 from public.booking_calendars where tenant_id=workspace and id=calendar for update;
if not found then raise exception 'Unknown calendar';end if;
if exists(select from public.bookings where tenant_id=workspace and calendar_id=calendar and status not in ('cancelled','completed') and starts_at<end_time and ends_at>start_time and id is distinct from existing) then raise exception 'Overlapping booking';end if;
if existing is null then
insert into public.bookings(tenant_id,contact_id,calendar_id,service_id,starts_at,ends_at,status,sync_state) values(workspace,customer,calendar,service,start_time,end_time,'confirmed','synced') returning id into result;
else
update public.bookings set starts_at=start_time,ends_at=end_time,status='rescheduled' where tenant_id=workspace and calendar_id=calendar and id=existing and contact_id=customer and service_id=service and status in ('confirmed','pending','rescheduled') returning id into result;
end if;return result;end $$;
revoke all on function public.check_quota,public.claim_reply,public.reserve_booking from public,anon,authenticated;
grant execute on function public.check_quota,public.claim_reply,public.reserve_booking to service_role;
create function public.start_workspace(owner_id uuid,business jsonb) returns uuid language plpgsql set search_path='' as $$
declare w uuid;begin
insert into public.tenants(name,industry,slug,created_by,status) values(business->>'name',business->>'industry',gen_random_uuid()::text,owner_id,'onboarding') returning id into w;
insert into public.assistants(tenant_id,draft,step) values(w,business,1);
insert into public.subscriptions(tenant_id,plan) values(w,business->>'plan');
return w;end $$;
revoke all on function public.start_workspace from public,anon,authenticated;
grant execute on function public.start_workspace to service_role;
create function private.stop_old_automation() returns trigger language plpgsql set search_path='' as $$
begin
if old.phone_number_id is distinct from new.phone_number_id or (old.webhook_subscribed and not new.webhook_subscribed) then
update public.assistants set deployment='off',tested=null,approved=null,tester=null,test_until=null where tenant_id=new.tenant_id;
end if;return new;end $$;
create trigger pause_on_disconnect after update on public.whatsapp_integrations for each row execute function private.stop_old_automation();
-- Serialize delivery for the same contact. WAMID, thread and job are committed together.
create function public.capture_message(workspace uuid, sender text, external_id text, content text, kind text, received timestamptz, mobile boolean, demo boolean) returns boolean language plpgsql set search_path='' as $$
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
if mobile then update public.conversations set mode='human_only',human_until=null,prior_mode=null where id=thread;end if;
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
revoke all on function public.capture_message from public,anon,authenticated;
grant execute on function public.capture_message to service_role;
create unique index one_ai_send on public.messages(tenant_id,(metadata->>'reply_to')) where sender_type='ai' and metadata ? 'reply_to';
create function public.reserve_reply(job uuid,token uuid,version int,answer text) returns uuid language plpgsql set search_path='' as $$
declare j public.background_jobs; t public.conversations; a public.assistants; result uuid;
begin
select * into j from public.background_jobs where id=job and lease=token and status='running' and reserved_until>now() for update;
if not found then return null; end if;
select * into t from public.conversations where tenant_id=j.tenant_id and id=j.conversation_id for update;
if not found or t.mode='human_only' or not t.needs_response or t.service_window_expires_at is null or t.service_window_expires_at<=now() then return null; end if;
if not exists(select from public.tenants where id=j.tenant_id and status in ('active','onboarding')) then return null;end if;
if j.message_id is distinct from (select id from public.messages where tenant_id=t.tenant_id and conversation_id=t.id order by created_at desc,id desc limit 1) then return null;end if;
if public.reply_mode(j.tenant_id,t.id,j.created_at) in ('paused','drafts') then return null;end if;
if j.payload ? 'demo' then
if not exists(select from public.demo_sessions d join public.contacts c on d.sender=c.wa_id where d.id=(j.payload->>'demo')::uuid and d.expires_at>now() and c.id=t.contact_id and c.tenant_id=t.tenant_id) then return null;end if;
else
select * into a from public.assistants where tenant_id=t.tenant_id and revision=version for update;
if not found or a.controls_changed>j.created_at then return null;end if;
if private.chat_mode(a,now())='closed' and (a.closure_note is distinct from answer or exists(select from public.messages where tenant_id=j.tenant_id and conversation_id=t.id and sender_type='ai' and created_at>=a.controls_changed)) then return null;end if;
if a.deployment='test' then
if a.test_until is null or a.test_until<=now() or not exists(select from public.contacts where id=t.contact_id and tenant_id=t.tenant_id and wa_id=a.tester) then return null;end if;
elsif a.deployment<>'autopilot' or a.approved is distinct from version or t.mode<>'autopilot' then return null;end if;
end if;
insert into public.messages(tenant_id,conversation_id,sender_type,source,message_type,body,delivery_status,metadata,is_test)
values(t.tenant_id,t.id,'ai','system_automation','text',answer,'queued',jsonb_build_object('reply_to',j.message_id,'preview',j.payload ? 'demo' or a.deployment='test'),j.payload ? 'demo' or a.deployment='test') on conflict do nothing returning id into result;
return result;end $$;
revoke all on function public.reserve_reply from public,anon,authenticated;
grant execute on function public.reserve_reply to service_role;
create table public.team_invitations(id uuid primary key default gen_random_uuid(),tenant_id uuid not null references public.tenants on delete cascade, email text not null, role text not null check(role in('agent','admin')),expires_at timestamptz default now()+interval '7 days', unique(tenant_id,email));
create table public.google_links(tenant_id uuid primary key references public.tenants on delete cascade, secret jsonb,calendar_id text,updated_at timestamptz default now());
create table public.oauth_requests(id uuid primary key default gen_random_uuid(),tenant_id uuid references public.tenants on delete cascade,owner_id uuid,expires_at timestamptz default now()+interval '10 minutes');
alter table public.team_invitations enable row level security;
alter table public.oauth_requests enable row level security;
alter table public.google_links enable row level security;
revoke all on public.team_invitations,public.oauth_requests,public.google_links from public,anon,authenticated;
grant all on public.team_invitations,public.oauth_requests,public.google_links to service_role;
create function public.join_team(account uuid,invite uuid) returns uuid language plpgsql set search_path='' as $$
declare accepted public.team_invitations;begin
delete from public.team_invitations where id=invite and expires_at>now() and email=(select lower(email) from auth.users where id=account and email_confirmed_at is not null) returning * into accepted;
if not found then return null;end if;
insert into public.tenant_memberships(tenant_id,user_id,role,display_name,email) values(accepted.tenant_id,account,accepted.role::public.user_role,split_part(accepted.email,'@',1),accepted.email)
on conflict(tenant_id,user_id) do update set active=true,role=excluded.role where not tenant_memberships.active and tenant_memberships.role<>'owner';
return accepted.tenant_id;end $$;
revoke all on function public.join_team from public,anon,authenticated;
grant execute on function public.join_team to service_role;
-- User reads require a live workspace as well as a current membership.
create or replace function private.user_tenant_ids() returns setof uuid language sql stable security definer set search_path='' as $$
select m.tenant_id from public.tenant_memberships m join public.tenants t on m.tenant_id=t.id where m.user_id=auth.uid() and m.active and t.status in ('active','onboarding');$$;
alter table public.bookings add column remote_calendar text;
alter table public.whatsapp_integrations add column provider_connected boolean default false;
create function public.workspace_report(workspace uuid, days int) returns jsonb language sql stable set search_path='' as $$
with dates as (select generate_series(current_date-(days-1),current_date,'1 day')::date as day),
msgs as (select * from public.messages where tenant_id=workspace and not is_test and created_at>=current_date-(days-1)),
daily as (select day, count(m.id) as volume,count(m.id) filter(where sender_type='customer') as incoming from dates d left join msgs m on m.created_at::date=day group by day)
select jsonb_build_object(
'Customers',(select count(distinct conversation_id) from msgs where sender_type='customer'),
'Incoming',(select count(*) from msgs where sender_type='customer'),
'Team replies',(select count(*) from msgs where sender_type='human' and delivery_status<>'failed'),
'AI replies',(select count(*) from msgs where sender_type='ai' and delivery_status in('sent','delivered','read')),
'Bookings',(select count(*) from public.bookings where tenant_id=workspace and starts_at between current_date-(days-1) and now() and status<>'cancelled'),
'Handoffs',(select count(*) from public.audit_logs where tenant_id=workspace and action='handoff' and created_at>=current_date-(days-1)),
'series',(select jsonb_agg(daily order by day) from daily))
$$;
revoke all on function public.workspace_report from public,anon,authenticated;
grant execute on function public.workspace_report to service_role;
create function public.search_products(workspace uuid,catalog text,query_text text)
returns table(retailer_id text,name text,price_amount numeric,currency text) language sql stable set search_path='' as $$
with terms as (select distinct term from regexp_split_to_table(lower(left(query_text,300)),'[^[:alnum:]]+') term where length(term)>2 and term not in ('the','and','have','for','can','you','any','under','with','show','please','want','buy','some','what','are','how','much','your') limit 15)
select p.retailer_id,p.name,p.price_amount,p.currency from public.meta_catalog_cache p
cross join lateral(select count(*) score from terms where strpos(lower(p.name||' '||p.category||' '||p.description),term)>0) r
where p.tenant_id=workspace and p.meta_catalog_id=catalog and p.last_sync_status='synced' and p.availability='in stock' and coalesce(p.inventory,1)>0 and p.meta_synced_at>now()-interval '24 hours' and r.score>0
order by r.score desc,p.price_amount,p.retailer_id limit 12;
$$;
revoke all on function public.search_products from public,anon,authenticated;
grant execute on function public.search_products to service_role;
commit;
