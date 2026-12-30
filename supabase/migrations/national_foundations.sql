-- Applied 31 Dec 2026. Lets pins and searches be anywhere in Australia, records the state of each spot,
-- and adds the "Based here" point and region to vendors.
alter table public.vendor_live_locations drop constraint vendor_live_locations_lat_check, drop constraint vendor_live_locations_lng_check;
alter table public.vendor_live_locations
  add constraint vendor_live_locations_lat_check check (lat between -44 and -9),
  add constraint vendor_live_locations_lng_check check (lng between 112 and 154);
alter table public.search_events drop constraint search_events_lat_check, drop constraint search_events_lng_check;
alter table public.search_events
  add constraint search_events_lat_check check (lat between -44 and -9),
  add constraint search_events_lng_check check (lng between 112 and 154);
alter table public.vendor_live_locations add column state text not null default 'TAS'
  check (state in ('NSW','VIC','QLD','WA','SA','TAS','ACT','NT'));
alter table public.vendor_schedule add column state text not null default 'TAS'
  check (state in ('NSW','VIC','QLD','WA','SA','TAS','ACT','NT'));
alter table public.vendors add constraint vendors_state_check check (state in ('NSW','VIC','QLD','WA','SA','TAS','ACT','NT'));
alter table public.vendors
  add column home_lat double precision check (home_lat between -44 and -9),
  add column home_lng double precision check (home_lng between 112 and 154),
  add column region text check (char_length(region) <= 40);
