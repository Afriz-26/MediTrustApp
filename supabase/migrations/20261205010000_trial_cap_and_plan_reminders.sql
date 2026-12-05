-- Trial spots + plan reminders. Applied to the live project on 2026-12-05 (as "trial_cap_and_plan_reminders").
-- Free-trial spots: the first 5 doctors and the first 3 pharmacies (real, non-test accounts) get a 14-day trial.
-- Providers approved after that must pay for a plan before they go live. Change the numbers in app_settings.
insert into public.app_settings (key, value) values ('trial_cap_doctors', '5'::jsonb), ('trial_cap_pharmacies', '3'::jsonb)
on conflict (key) do nothing;

create or replace function public.trial_slots_used(p_role text) returns integer language sql stable security definer set search_path to 'public' as $$
  select count(*)::int from subscriptions s join profiles p on p.id = s.provider_user_id
  where s.payment_ref = 'FREE-TRIAL-14D' and not p.is_test and p.role::text = p_role
$$;
revoke execute on function public.trial_slots_used(text) from public, anon, authenticated;

create or replace function public.grant_free_trial_on_approval() returns trigger language plpgsql security definer set search_path to 'public' as $function$
declare nm text; has_sub boolean; is_test_acct boolean; cap int; used int; role_name text;
begin
  if new.verification = 'approved' and old.verification is distinct from 'approved' then
    nm := coalesce(to_jsonb(new)->>'display_name', to_jsonb(new)->>'name');
    if tg_table_name = 'doctors' then nm := _dr(nm); end if;
    role_name := case when tg_table_name = 'doctors' then 'doctor' else 'pharmacy' end;
    select exists (select 1 from subscriptions where provider_user_id = new.user_id) into has_sub;
    if has_sub then
      perform notify(new.user_id, 'Profile verified', nm || ', your profile is verified by MediTrust.', 'general', null);
    else
      is_test_acct := coalesce((select p.is_test from profiles p where p.id = new.user_id), false);
      cap := coalesce((select (value)::text::int from app_settings where key = case when role_name = 'doctor' then 'trial_cap_doctors' else 'trial_cap_pharmacies' end), 0);
      used := trial_slots_used(role_name);
      if is_test_acct or used < cap then
        insert into subscriptions (provider_user_id, plan, starts_at, ends_at, payment_method, payment_ref)
        values (new.user_id, 'trial', now(), now() + interval '14 days', 'manual', 'FREE-TRIAL-14D');
        perform notify(new.user_id, 'Free trial started',
          'Congratulations ' || nm || '! You are verified and your 14-day free trial is active until '
          || to_char((now() + interval '14 days') at time zone 'Asia/Kolkata', 'DD Mon YYYY') || '. Complete your fee, schedule and details so patients can find you. After the trial, choose a plan to keep receiving patients.',
          'general', '/SubscriptionPlans');
      else
        perform notify(new.user_id, 'Profile verified: choose a plan',
          nm || ', your profile is verified by MediTrust. The free trial spots are full, so choose a plan to go live and start receiving patients.',
          'general', '/SubscriptionPlans');
      end if;
    end if;
  end if;
  return new;
end $function$;

-- Admin view: trial spots used, who is on a trial, and who needs a plan (to contact them on WhatsApp).
create or replace function public.admin_trial_summary() returns jsonb language plpgsql stable security definer set search_path to 'public' as $function$
begin
  if not is_admin() then raise exception 'Admins only'; end if;
  return (
    with prov as (
      select d.user_id, d.display_name as name, 'doctor'::text as role, p.phone from doctors d join profiles p on p.id = d.user_id
        where d.verification = 'approved' and not p.is_test
      union all
      select h.user_id, h.name, 'pharmacy', coalesce(h.phone, p.phone) from pharmacies h join profiles p on p.id = h.user_id
        where h.verification = 'approved' and not p.is_test
    ), st as (
      select pr.*,
        (select max(s.ends_at) from subscriptions s where s.provider_user_id = pr.user_id) as last_end,
        (select max(s.ends_at) from subscriptions s where s.provider_user_id = pr.user_id and s.plan = 'trial' and s.ends_at > now()) as trial_end,
        exists (select 1 from subscriptions s where s.provider_user_id = pr.user_id and s.plan in ('basic','pro','elite') and s.ends_at > now()) as has_paid
      from prov pr
    )
    select jsonb_build_object(
      'doctor_cap', coalesce((select (value)::text::int from app_settings where key = 'trial_cap_doctors'), 0),
      'doctor_used', trial_slots_used('doctor'),
      'pharmacy_cap', coalesce((select (value)::text::int from app_settings where key = 'trial_cap_pharmacies'), 0),
      'pharmacy_used', trial_slots_used('pharmacy'),
      'on_trial', coalesce((select jsonb_agg(jsonb_build_object('name', name, 'role', role, 'phone', phone, 'ends_at', trial_end,
           'days_left', ceil(extract(epoch from (trial_end - now())) / 86400)::int) order by trial_end) from st where trial_end is not null and not has_paid), '[]'::jsonb),
      'need_plan', coalesce((select jsonb_agg(jsonb_build_object('name', name, 'role', role, 'phone', phone, 'last_end', last_end) order by name)
           from st where (last_end is null or last_end <= now()) and not has_paid), '[]'::jsonb)
    )
  );
end $function$;
revoke execute on function public.admin_trial_summary() from public, anon;
grant execute on function public.admin_trial_summary() to authenticated;

-- Daily reminders inside the app (banner + bell). Email/WhatsApp are sent by hand for now.
create or replace function public.send_plan_reminders() returns integer language plpgsql security definer set search_path to 'public' as $function$
declare r record; n integer := 0; ttl text; msg text;
begin
  for r in
    select distinct on (s.provider_user_id) s.provider_user_id as uid, s.plan, s.ends_at
    from subscriptions s join profiles p on p.id = s.provider_user_id
    where not p.is_test order by s.provider_user_id, s.ends_at desc
  loop
    ttl := null;
    if r.ends_at > now() and r.ends_at <= now() + interval '3 days' then
      ttl := case when r.plan = 'trial' then 'Free trial ends soon' else 'Plan ends soon' end;
      msg := case when r.plan = 'trial'
        then 'Your free trial ends on ' || to_char(r.ends_at at time zone 'Asia/Kolkata', 'DD Mon YYYY') || '. Choose a plan now so patients can keep finding you. A plan you pay for starts right after the trial, so you lose no days.'
        else 'Your plan ends on ' || to_char(r.ends_at at time zone 'Asia/Kolkata', 'DD Mon YYYY') || '. Renew to stay visible to patients.' end;
    elsif r.ends_at <= now() and r.ends_at > now() - interval '3 days' then
      ttl := 'Plan ended';
      msg := 'Your plan has ended, so patients can no longer find or book you. Choose a plan to start receiving patients again.';
    end if;
    if ttl is not null and not exists (select 1 from notifications nt where nt.user_id = r.uid and nt.title = ttl and nt.created_at > now() - interval '6 days') then
      perform notify(r.uid, ttl, msg, 'general', '/SubscriptionPlans');
      n := n + 1;
    end if;
  end loop;
  return n;
end $function$;
revoke execute on function public.send_plan_reminders() from public, anon, authenticated;

select cron.schedule('plan-reminders', '30 4 * * *', $$select public.send_plan_reminders()$$);
