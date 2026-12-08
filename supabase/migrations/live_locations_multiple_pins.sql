-- Allow more than one live pin per vendor (Premium: several vans or events at once).
-- Apply in the Supabase project ibvurnewvaksidzszphf before or at the same time as merging this change.
alter table public.vendor_live_locations add column if not exists id uuid not null default gen_random_uuid();
alter table public.vendor_live_locations drop constraint if exists vendor_live_locations_pkey;
alter table public.vendor_live_locations add constraint vendor_live_locations_pkey primary key (id);
create index if not exists vendor_live_locations_vendor_id_idx on public.vendor_live_locations (vendor_id, expires_at);
