-- Database-owned workspace opt-in. No provider keys or reusable secrets in cron.
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

create table private.catalogue_schedule (
  tenant_id uuid primary key references public.tenants(id) on delete cascade,
  enabled boolean not null default false,
  ticket_hash bytea unique,
  expires_at timestamptz,
  request_id bigint,
  claimed_at timestamptz
);
alter table private.catalogue_schedule enable row level security;
revoke all on private.catalogue_schedule from public, anon, authenticated, service_role;
grant select, update(ticket_hash,claimed_at) on private.catalogue_schedule to service_role;

create function public.claim_catalogue_refresh(ticket uuid) returns uuid
language sql volatile security invoker set search_path='' as $$
  update private.catalogue_schedule
  set ticket_hash=null, claimed_at=now()
  where enabled and expires_at>now()
    and ticket_hash=sha256(convert_to(ticket::text,'UTF8'))
  returning tenant_id
$$;
revoke all on function public.claim_catalogue_refresh(uuid) from public,anon,authenticated;
grant execute on function public.claim_catalogue_refresh(uuid) to service_role;

create function private.dispatch_catalogues() returns void
language plpgsql security invoker set search_path='' as $$
declare
  workspace uuid;
  ticket uuid;
begin
  for workspace in
    select s.tenant_id from private.catalogue_schedule s
    join public.tenants t on t.id=s.tenant_id
    where s.enabled and t.status in ('active','onboarding')
      and (s.expires_at is null or s.expires_at < now())
    for update of s skip locked
  loop
    ticket := gen_random_uuid();
    update private.catalogue_schedule
    set ticket_hash=sha256(convert_to(ticket::text,'UTF8')),
        expires_at=now()+interval '3 minutes',
        request_id=net.http_post(
          url:='https://novera.webnexora.com/api/catalogue/refresh',
          headers:=jsonb_build_object('Authorization','Bearer '||ticket::text,'Content-Type','application/json'),
          body:='{}'::jsonb, timeout_milliseconds:=60000)
    where tenant_id=workspace;
  end loop;
end $$;
revoke all on function private.dispatch_catalogues() from public,anon,authenticated,service_role;
