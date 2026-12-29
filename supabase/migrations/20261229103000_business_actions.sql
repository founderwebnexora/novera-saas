create table public.action_requests (
 id uuid primary key default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id) on delete cascade,
 conversation_id uuid not null,
 message_id uuid not null unique,
 revision integer not null,
 proposal jsonb not null,
 state text not null default 'pending' check(state in ('pending','approved','declined','expired')),
 created_at timestamptz not null default now(), decided_at timestamptz, decided_by uuid,
 foreign key(tenant_id,conversation_id) references public.conversations(tenant_id,id) on delete cascade,
 foreign key(tenant_id,message_id) references public.messages(tenant_id,id) on delete cascade
);
create index requests_inbox on public.action_requests(tenant_id,state,created_at desc);
create table public.rule_history (
 tenant_id uuid references public.tenants(id) on delete cascade,
 revision integer, profile jsonb not null, saved_at timestamptz default now(), primary key(tenant_id,revision)
);
alter table public.action_requests enable row level security;
alter table public.rule_history enable row level security;
revoke all on public.action_requests,public.rule_history from public,anon,authenticated;
grant select,insert,update on public.action_requests,public.rule_history to service_role;

create function private.archive_profile() returns trigger language plpgsql set search_path='' as $$
begin
 if old.finished and new.revision<>old.revision then
   insert into public.rule_history(tenant_id,revision,profile) values(old.tenant_id,old.revision,old.draft) on conflict do nothing;
   update public.action_requests set state='expired',decided_at=now() where tenant_id=old.tenant_id and state='pending';
 end if;
 return new;
end $$;
create trigger archive_profile after update of revision on public.assistants for each row execute function private.archive_profile();

create function public.reserve_business_reply(job uuid,token uuid,version integer,answer text,request_data jsonb,memory text,lead boolean)
returns uuid language plpgsql set search_path='' as $$
declare mid uuid; msg public.messages; config jsonb; cid uuid; req uuid; item public.meta_catalog_cache;
begin
 mid:=public.reserve_reply(job,token,version,answer);
 if mid is null then return null; end if;
 select * into strict msg from public.messages where id=mid and not is_test;
 select published into strict config from public.assistants where tenant_id=msg.tenant_id and deployment='autopilot' and approved=version and revision=version;
 select contact_id into strict cid from public.conversations where tenant_id=msg.tenant_id and id=msg.conversation_id;
 if request_data is not null then
   if request_data->>'sku' is not null then
    select p.* into strict item from public.meta_catalog_cache p join public.whatsapp_integrations w on w.tenant_id=p.tenant_id and w.meta_catalog_id=p.meta_catalog_id
    where p.tenant_id=msg.tenant_id and p.retailer_id=request_data->>'sku' and p.last_sync_status='synced' and p.availability='in stock' and p.meta_synced_at>now()-interval '24 hours' and (p.inventory is null or p.inventory>=(request_data->>'quantity')::int) for share of p;
    if item.price_amount*100*(request_data->>'quantity')::int is distinct from (request_data->>'total')::numeric or item.currency is distinct from request_data->>'currency' then raise exception 'Price changed'; end if;
   end if;
   if request_data->>'automatic'='true' then
     if (((request_data->>'kind'='quote' and config#>>'{rules,quotes}'='true') or (request_data->>'kind'='order' and (config->'goals') ? 'Collect order requests')) and item.currency=config#>>'{rules,currency}'
       and (request_data->>'total')::numeric between 1 and (case when request_data->>'kind'='order' then config#>>'{rules,orderLimit}' else config#>>'{rules,quoteLimit}' end)::numeric*100
       and (request_data->>'quantity')::int between 1 and 1000) is not true then raise exception 'Quote not authorised';end if;
   end if;
   insert into public.action_requests(tenant_id,conversation_id,message_id,revision,proposal,state)
     values(msg.tenant_id,msg.conversation_id,(msg.metadata->>'reply_to')::uuid,version,request_data,case when request_data->>'automatic'='true' then 'approved' else 'pending' end) returning id into req;
   insert into public.audit_logs(tenant_id,actor,action,entity_type,entity_id) values(msg.tenant_id,'assistant','request_created','action_request',req);
 end if;
 if lead and (config->'goals') ? 'Qualify leads' then
   update public.conversations set lead_stage='engaged' where tenant_id=msg.tenant_id and id=msg.conversation_id and lead_stage='new';
 end if;
 if nullif(trim(memory),'') is not null and coalesce(config#>>'{rules,memory}','true')='true' then
   update public.contacts set ai_summary=left(memory,360) where tenant_id=msg.tenant_id and id=cid;
 end if;
 return mid;
end $$;

create function public.decide_request(workspace uuid,actor_id uuid,request_id uuid,decision text)
returns boolean language plpgsql set search_path='' as $$
declare rev int; r public.action_requests;
begin
 if decision not in ('approved','declined') or not exists(select 1 from public.tenant_memberships where tenant_id=workspace and user_id=actor_id and role='owner' and active) then return false; end if;
 select revision into rev from public.assistants where tenant_id=workspace for share;
 select * into r from public.action_requests where tenant_id=workspace and id=request_id and revision=rev and state='pending' for update;
 if not found then return false;end if;
 if decision='approved' and r.proposal->>'sku' is not null and not exists(
  select 1 from public.meta_catalog_cache p join public.whatsapp_integrations w on w.tenant_id=p.tenant_id and w.meta_catalog_id=p.meta_catalog_id
  where p.tenant_id=workspace and p.retailer_id=r.proposal->>'sku' and p.currency=r.proposal->>'currency'
  and p.price_amount*100*(r.proposal->>'quantity')::int=(r.proposal->>'total')::numeric
  and p.availability='in stock' and (p.inventory is null or p.inventory>=(r.proposal->>'quantity')::int)
  and p.meta_synced_at>now()-interval '24 hours' and p.last_sync_status='synced'
 ) then return false;end if;
 update public.action_requests set state=decision,decided_at=now(),decided_by=actor_id where id=r.id and tenant_id=workspace;
 insert into public.audit_logs(tenant_id,actor,action,entity_type,entity_id) values(workspace,actor_id,decision,'action_request',r.id);
 return true;
end $$;
revoke all on function public.decide_request,public.reserve_business_reply,private.archive_profile from public,anon,authenticated;
grant execute on function public.decide_request,public.reserve_business_reply,private.archive_profile to service_role;
