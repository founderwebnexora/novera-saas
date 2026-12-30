alter table public.sales_leads
  add column meta_assets jsonb not null default '{}'::jsonb
    check (jsonb_typeof(meta_assets) = 'object' and octet_length(meta_assets::text) <= 2400),
  add column meta_revision integer not null default 0;
notify pgrst, 'reload schema';
