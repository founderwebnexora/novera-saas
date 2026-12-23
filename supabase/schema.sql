-- =============================================================================
-- NOVERA BUSINESS SUITE — MULTI-TENANT SUPABASE POSTGRESQL SCHEMA
-- Covers Requirements A through J with strict Row-Level Security (RLS)
-- =============================================================================

create extension if not exists "pgcrypto";

-- -----------------------------------------------------------------------------
-- ENUMS
-- -----------------------------------------------------------------------------
create type public.user_role as enum ('superadmin', 'owner', 'admin', 'agent');
create type public.conversation_mode as enum ('autopilot', 'copilot', 'human_only');
create type public.lead_priority as enum ('urgent', 'high', 'medium', 'low');
create type public.lead_stage as enum ('new', 'qualified', 'engaged', 'proposal', 'booked', 'won', 'lost');
create type public.message_sender_type as enum ('customer', 'ai', 'human', 'system');
create type public.message_source as enum ('whatsapp_cloud', 'web_dashboard', 'mobile_app_echo', 'system_automation');
create type public.meta_pricing_category as enum ('service', 'utility', 'marketing', 'authentication', 'non_billable');
create type public.booking_mode as enum ('simple', 'advanced');
create type public.booking_status as enum ('pending', 'confirmed', 'rescheduled', 'cancelled', 'completed');
create type public.onboarding_method as enum ('manual_cloud_api', 'meta_coexistence');
create type public.supported_language as enum ('en', 'hi', 'te');
create type public.job_status as enum ('queued', 'running', 'succeeded', 'retrying', 'failed');

-- -----------------------------------------------------------------------------
-- J. TENANTS, MEMBERSHIPS & ISOLATION
-- -----------------------------------------------------------------------------
create table public.tenants (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  industry text,
  created_by uuid references auth.users(id) on delete set null,
  status text not null default 'active' check (status in ('active', 'onboarding', 'paused', 'deletion_pending')),
  default_language public.supported_language not null default 'en',
  supported_languages public.supported_language[] not null default array['en','hi','te']::public.supported_language[],
  timezone text not null default 'Asia/Kolkata',
  business_hours jsonb not null default '{}'::jsonb,
  holidays jsonb not null default '[]'::jsonb,
  default_ai_mode public.conversation_mode not null default 'copilot',
  ai_handoff_rules jsonb not null default '{}'::jsonb,
  qualification_rules jsonb not null default '{}'::jsonb,
  booking_mode public.booking_mode not null default 'simple',
  subscription_plan_code text not null default 'usage_deferred', -- billing deferred
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.tenant_memberships (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.user_role not null default 'agent',
  display_name text not null,
  email text not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (tenant_id, user_id)
);

-- Keep the RLS helper outside the exposed public API schema.
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated, service_role;
create or replace function private.user_tenant_ids()
returns setof uuid
language sql stable security definer as $$
  select tenant_id
  from public.tenant_memberships
  where user_id = auth.uid() and active = true;
$$;

-- -----------------------------------------------------------------------------
-- A. PER-TENANT WHATSAPP ONBOARDING & ENCRYPTED CREDENTIALS AT REST
-- Zero global Meta keys required: every client stores their own Meta App ID,
-- App Secret, Verify Token, WABA ID, Phone Number ID, Catalog ID & Token.
-- -----------------------------------------------------------------------------
create table public.whatsapp_integrations (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null unique references public.tenants(id) on delete cascade,
  onboarding_method public.onboarding_method not null default 'manual_cloud_api',
  webhook_slug text not null unique, -- unique URL: /api/webhooks/whatsapp/:webhook_slug
  meta_app_id text not null,
  waba_id text not null,
  phone_number_id text not null unique,
  display_phone_number text,
  meta_catalog_id text,
  coexistence_enabled boolean not null default false,
  coexistence_verified_at timestamptz,
  -- Masked hints safe for admin UI display
  token_hint text not null, -- e.g. "EAAG••••9xQ2"
  app_secret_hint text not null, -- e.g. "••••b099"
  webhook_verify_token_hint text not null, -- e.g. "nvr_••••4f1a"
  -- Encrypted access token (AES-256-GCM envelope — server-side only)
  encrypted_access_token text not null,
  token_iv text not null,
  token_auth_tag text not null,
  -- Encrypted per-tenant Meta App Secret (for X-Hub-Signature-256 verification)
  encrypted_app_secret text not null,
  app_secret_iv text not null,
  app_secret_auth_tag text not null,
  -- Encrypted per-tenant webhook verify token (for Meta GET challenge)
  encrypted_verify_token text not null,
  verify_token_iv text not null,
  verify_token_auth_tag text not null,
  token_key_version integer not null default 1,
  walkthrough_completed boolean not null default false,
  permissions_verified jsonb not null default '[]'::jsonb,
  last_health_check_at timestamptz,
  health_status text not null default 'unverified' check (health_status in ('healthy', 'degraded', 'disconnected', 'unverified')),
  webhook_subscribed boolean not null default false,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Never expose encrypted secret columns to non-service roles
revoke select (
  encrypted_access_token, token_iv, token_auth_tag,
  encrypted_app_secret, app_secret_iv, app_secret_auth_tag,
  encrypted_verify_token, verify_token_iv, verify_token_auth_tag
) on public.whatsapp_integrations from anon, authenticated;

-- -----------------------------------------------------------------------------
-- B, C, E, G. CONTACTS, CONVERSATIONS, CONCURRENCY LOCKS & LEAD HISTORY
-- -----------------------------------------------------------------------------
create table public.contacts (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  wa_id text not null,
  full_name text not null,
  profile_photo_url text,
  email text,
  detected_language public.supported_language not null default 'en',
  preferred_language public.supported_language,
  language_auto_detect boolean not null default true,
  tags text[] not null default '{}',
  ai_summary text,
  interested_product_ids text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, wa_id)
);

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  contact_id uuid not null references public.contacts(id) on delete cascade,
  mode public.conversation_mode not null default 'autopilot',
  assigned_member_id uuid references public.tenant_memberships(id) on delete set null,
  -- Distinct lead stage vs lead priority (Requirement B & E)
  lead_score integer not null default 0 check (lead_score between 0 and 100),
  lead_priority public.lead_priority not null default 'low',
  lead_stage public.lead_stage not null default 'new',
  qualification_data jsonb not null default '{}'::jsonb,
  qualification_reason text,
  unread_count integer not null default 0,
  needs_response boolean not null default false,
  is_general_enquiry boolean not null default false,
  service_window_expires_at timestamptz,
  last_message_preview text,
  last_message_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Concurrency lock preventing AI vs human response race conditions (Requirement C)
create table public.conversation_locks (
  conversation_id uuid primary key references public.conversations(id) on delete cascade,
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  locked_by text not null, -- e.g. 'ai:worker-1' or 'member:<uuid>'
  lock_reason text not null,
  acquired_at timestamptz not null default now(),
  expires_at timestamptz not null
);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  wamid text unique, -- idempotency key from Meta webhooks
  sender_type public.message_sender_type not null,
  sender_member_id uuid references public.tenant_memberships(id),
  source public.message_source not null default 'whatsapp_cloud',
  message_type text not null check (message_type in ('text', 'image', 'document', 'audio', 'interactive', 'product', 'product_list', 'order', 'template')),
  body text,
  media_url text,
  metadata jsonb not null default '{}'::jsonb, -- product cards, cart payloads, template vars
  detected_language public.supported_language,
  delivery_status text not null default 'sent' check (delivery_status in ('queued', 'sent', 'delivered', 'read', 'failed')),
  pricing_category public.meta_pricing_category not null default 'non_billable',
  is_billable boolean not null default false,
  ai_model text,
  created_at timestamptz not null default now()
);

create table public.internal_notes (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  author_member_id uuid references public.tenant_memberships(id),
  content text not null,
  created_at timestamptz not null default now()
);

create table public.lead_score_history (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  changed_by text not null, -- 'ai' or staff member name
  previous_score integer,
  new_score integer not null,
  previous_stage public.lead_stage,
  new_stage public.lead_stage not null,
  previous_priority public.lead_priority,
  new_priority public.lead_priority not null,
  reason text not null,
  is_manual_override boolean not null default false,
  created_at timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- D. META COMMERCE CATALOG MIRROR (Meta is remote source; mutations go through the server API)
-- -----------------------------------------------------------------------------
create table public.meta_catalog_cache (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  meta_catalog_id text not null,
  meta_product_id text,
  retailer_id text not null,
  name text not null,
  description text not null,
  category text not null,
  currency text not null default 'INR',
  price_amount numeric(12,2) not null,
  availability text not null check (availability in ('in stock', 'out of stock', 'preorder', 'available for order', 'discontinued', 'pending', 'mark_as_sold', 'mark_as_expired')),
  image_url text not null,
  product_url text,
  inventory integer check (inventory is null or inventory >= 0),
  additional_image_urls jsonb not null default '[]'::jsonb,
  last_sync_status text not null default 'synced' check (last_sync_status in ('synced', 'pending', 'failed')),
  last_sync_error text,
  meta_synced_at timestamptz not null default now(),
  unique (tenant_id, meta_catalog_id, retailer_id)
);
create unique index if not exists meta_catalog_cache_product_id_unique
  on public.meta_catalog_cache (tenant_id, meta_catalog_id, meta_product_id)
  where meta_product_id is not null;

-- -----------------------------------------------------------------------------
-- F. UNIFIED BOOKING ENGINE (SIMPLE & ADVANCED)
-- -----------------------------------------------------------------------------
create table public.booking_calendars (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  google_calendar_id text not null,
  label text not null,
  assigned_member_id uuid references public.tenant_memberships(id) on delete set null,
  is_shared_default boolean not null default false,
  working_hours jsonb not null default '{}'::jsonb,
  last_synced_at timestamptz,
  sync_status text not null default 'synced' check (sync_status in ('synced', 'pending', 'error'))
);

create table public.booking_services (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  name text not null,
  duration_minutes integer not null default 30,
  buffer_before_minutes integer not null default 0,
  buffer_after_minutes integer not null default 10,
  active boolean not null default true
);

create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  contact_id uuid not null references public.contacts(id) on delete cascade,
  calendar_id uuid not null references public.booking_calendars(id),
  service_id uuid not null references public.booking_services(id),
  assigned_member_id uuid references public.tenant_memberships(id),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status public.booking_status not null default 'pending',
  google_event_id text,
  sync_state text not null default 'pending' check (sync_state in ('synced', 'pending', 'failed')),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at)
);

-- -----------------------------------------------------------------------------
-- H. USAGE & COST METERING (BILLING DEFERRED)
-- -----------------------------------------------------------------------------
create table public.usage_events (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  event_type text not null check (event_type in ('ai_completion', 'whatsapp_message', 'cloudinary_asset')),
  provider text not null,
  model_or_category text not null,
  input_tokens integer default 0,
  output_tokens integer default 0,
  reasoning_tokens integer default 0,
  estimated_cost_usd numeric(12,6) not null default 0,
  paid_by text not null check (paid_by in ('novera_platform', 'client_meta_account')),
  is_free_tier_quota boolean not null default false,
  is_billable boolean not null default false,
  storage_bytes bigint default 0,
  reference_id text,
  occurred_at timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- J. AUDIT LOGS, BACKGROUND JOBS & DATA RETENTION
-- -----------------------------------------------------------------------------
create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  actor text not null,
  action text not null,
  entity_type text not null,
  entity_id text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table public.background_jobs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  job_type text not null,
  status public.job_status not null default 'queued',
  attempts integer not null default 0,
  max_attempts integer not null default 5,
  last_error text,
  next_retry_at timestamptz,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.data_retention_requests (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  request_type text not null check (request_type in ('export', 'retention_purge', 'account_deletion')),
  status text not null default 'pending' check (status in ('pending', 'scheduled', 'completed', 'cancelled')),
  requested_by text not null,
  scheduled_for timestamptz not null,
  created_at timestamptz not null default now()
);

-- Tenant isolation and least-privilege access.
-- The backend uses the service role for integration credentials; browser roles
-- cannot read or write whatsapp_integrations at all.
create or replace function public.user_tenant_ids()
returns setof uuid
language sql stable security definer
set search_path = ''
as $$
  select tm.tenant_id
  from public.tenant_memberships as tm
  where tm.user_id = (select auth.uid()) and tm.active = true;
$$;
revoke all on function private.user_tenant_ids() from public, anon;
grant execute on function private.user_tenant_ids() to authenticated, service_role;

alter table public.tenants enable row level security;
alter table public.tenant_memberships enable row level security;
alter table public.whatsapp_integrations enable row level security;
alter table public.contacts enable row level security;
alter table public.conversations enable row level security;
alter table public.conversation_locks enable row level security;
alter table public.messages enable row level security;
alter table public.internal_notes enable row level security;
alter table public.lead_score_history enable row level security;
alter table public.meta_catalog_cache enable row level security;
alter table public.booking_calendars enable row level security;
alter table public.booking_services enable row level security;
alter table public.bookings enable row level security;
alter table public.usage_events enable row level security;
alter table public.audit_logs enable row level security;
alter table public.background_jobs enable row level security;
alter table public.data_retention_requests enable row level security;

-- Remove ambient/default table privileges; grant only what the app needs.
revoke all on all tables in schema public from anon, authenticated;
grant select, insert on public.tenants to authenticated;
grant select on public.tenant_memberships to authenticated;
grant select, insert, update, delete on
  public.contacts, public.conversations, public.conversation_locks,
  public.messages, public.internal_notes, public.lead_score_history,
  public.booking_calendars, public.booking_services,
  public.bookings, public.usage_events, public.audit_logs,
  public.background_jobs, public.data_retention_requests
  to authenticated;
grant select on public.meta_catalog_cache to authenticated;
revoke all on public.whatsapp_integrations from anon, authenticated;
grant all on all tables in schema public to service_role;

create policy tenant_select on public.tenants
  for select to authenticated using (id in (select private.user_tenant_ids()));
create policy tenant_create_by_owner on public.tenants
  for insert to authenticated
  with check ((select auth.uid()) is not null and created_by = (select auth.uid()));
create policy membership_select on public.tenant_memberships
  for select to authenticated using (tenant_id in (select private.user_tenant_ids()));

create or replace function private.assign_tenant_owner()
returns trigger language plpgsql security definer set search_path = '' as $$
declare owner_email text; owner_name text;
begin
  select u.email, coalesce(u.raw_user_meta_data ->> 'full_name', split_part(coalesce(u.email, 'owner'), '@', 1))
    into owner_email, owner_name from auth.users as u where u.id = new.created_by;
  if owner_email is null then raise exception 'Authenticated user not found'; end if;
  insert into public.tenant_memberships (tenant_id, user_id, role, display_name, email)
    values (new.id, new.created_by, 'owner', owner_name, owner_email);
  return new;
end;
$$;
revoke all on function private.assign_tenant_owner() from public, anon, authenticated;
create trigger tenants_assign_owner after insert on public.tenants
  for each row execute function private.assign_tenant_owner();

do $$
declare t text;
begin
  foreach t in array array[
    'contacts','conversations','conversation_locks','messages','internal_notes',
    'lead_score_history','meta_catalog_cache','booking_calendars','booking_services',
    'bookings','usage_events','audit_logs','background_jobs','data_retention_requests'
  ] loop
    execute format(
      'create policy tenant_isolation on public.%I for all to authenticated using (tenant_id in (select private.user_tenant_ids())) with check (tenant_id in (select private.user_tenant_ids()))',
      t
    );
  end loop;
end $$;
