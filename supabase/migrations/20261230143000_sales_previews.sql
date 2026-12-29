create table public.sales_previews (
  token_hash text primary key,
  rep uuid not null references public.platform_staff(user_id),
  lead_id uuid references public.sales_leads(id) on delete cascade,
  settings jsonb not null,
  expires_at timestamptz not null default now()+interval '15 minutes'
);
create index sales_preview_expiry on public.sales_previews(expires_at);
create table public.preview_usage (
  id uuid primary key default gen_random_uuid(),
  rep uuid not null references public.platform_staff(user_id),
  input_tokens integer not null, output_tokens integer not null,
  estimated_cost_usd numeric(12,6) not null,
  occurred_at timestamptz not null default now()
);
alter table public.sales_previews enable row level security;
alter table public.preview_usage enable row level security;
revoke all on public.sales_previews,public.preview_usage from anon, authenticated, public;
grant select,insert,delete on public.sales_previews to service_role;
grant select,insert on public.preview_usage to service_role;
alter table public.platform_staff add column audit_reader boolean not null default false;
create unique index one_hq_audit_reader on public.platform_staff(audit_reader) where audit_reader;
alter table public.platform_staff add constraint audit_founder_only check (not audit_reader or ('founder'=any(roles) and founder_slot is not null));
