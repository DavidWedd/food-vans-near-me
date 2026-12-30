-- Applied 31 Dec 2026. The Free plan is stored as 'basic'. New listings start with 30 days of Pro.
-- The vendors_guard trigger sets pro_trial_ends_at for new listings and stops vendors changing it.
alter table public.vendors add column pro_trial_ends_at timestamptz;
alter table public.vendor_private
  add column abn text check (char_length(abn) <= 20),
  add column food_registration text check (char_length(food_registration) <= 200);
create or replace function private.vendors_guard()
 returns trigger language plpgsql security definer set search_path to ''
as $function$
begin
  if private.is_admin() or auth.role() = 'service_role' then
    new.updated_at := now();
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.owner_id := auth.uid();
    new.status := 'pending';
    new.subscription_tier := 'basic';
    new.founding := false;
    new.plan_status := null;
    new.pro_trial_ends_at := now() + interval '30 days';
  else
    new.owner_id := old.owner_id;
    new.status := old.status;
    new.subscription_tier := old.subscription_tier;
    new.founding := old.founding;
    new.plan_status := old.plan_status;
    new.slug := old.slug;
    new.pro_trial_ends_at := old.pro_trial_ends_at;
  end if;
  new.updated_at := now();
  return new;
end;
$function$;
