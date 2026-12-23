alter table public.meta_catalog_cache
  add column if not exists meta_product_id text,
  add column if not exists product_url text,
  add column if not exists inventory integer,
  add column if not exists additional_image_urls jsonb not null default '[]'::jsonb,
  add column if not exists last_sync_status text not null default 'synced',
  add column if not exists last_sync_error text;

alter table public.meta_catalog_cache
  drop constraint if exists meta_catalog_cache_availability_check;

alter table public.meta_catalog_cache
  add constraint meta_catalog_cache_availability_check
  check (availability in ('in stock', 'out of stock', 'preorder', 'available for order', 'discontinued', 'pending', 'mark_as_sold', 'mark_as_expired'));

alter table public.meta_catalog_cache
  add constraint meta_catalog_cache_inventory_check
  check (inventory is null or inventory >= 0);

alter table public.meta_catalog_cache
  add constraint meta_catalog_cache_last_sync_status_check
  check (last_sync_status in ('synced', 'pending', 'failed'));

create unique index if not exists meta_catalog_cache_product_id_unique
  on public.meta_catalog_cache (tenant_id, meta_catalog_id, meta_product_id)
  where meta_product_id is not null;

revoke insert, update, delete on public.meta_catalog_cache from authenticated;
grant select on public.meta_catalog_cache to authenticated;
