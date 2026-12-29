-- Founder access stays tied to staff user IDs. Each active founder occupies one of five slots.
alter table public.platform_staff
  add column full_name text,
  add column job_title text,
  add column founder_slot smallint check (founder_slot between 1 and 5);
update public.platform_staff set founder_slot=1 where 'founder'=any(roles);
alter table public.platform_staff add constraint founder_slot_required
  check (('founder'=any(roles)) = (founder_slot is not null));
create unique index founder_slots on public.platform_staff(founder_slot) where active;
drop index public.founder_only;
