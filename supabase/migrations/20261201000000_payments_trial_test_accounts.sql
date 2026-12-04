-- Reversible test accounts, 14-day trial for every approved provider, and the Razorpay payments record.
-- Applied to the live project on 2026-12-01.

-- 1. Reversible test accounts: one flag per profile and ONE switch (Admin dashboard). Nothing is deleted.
alter table public.profiles add column if not exists is_test boolean not null default false;

create table if not exists public.app_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.app_settings enable row level security;
drop policy if exists app_settings_admin on public.app_settings;
create policy app_settings_admin on public.app_settings for all to authenticated using (is_admin()) with check (is_admin());
insert into public.app_settings (key, value) values ('hide_test_accounts', 'false'::jsonb) on conflict (key) do nothing;

create or replace function public.hide_test_accounts() returns boolean language sql stable security definer set search_path to 'public' as
$$ select coalesce((select (value)::text = 'true' from app_settings where key = 'hide_test_accounts'), false) $$;

create or replace function public.provider_is_live(uid uuid) returns boolean language sql stable security definer set search_path to 'public' as
$$ select exists (select 1 from subscriptions s where s.provider_user_id = uid and now() between s.starts_at and s.ends_at)
   and not (coalesce((select p.is_test from profiles p where p.id = uid), false) and public.hide_test_accounts()) $$;

create or replace function public.admin_set_hide_test(p_hide boolean) returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if not is_admin() then raise exception 'Admins only'; end if;
  insert into app_settings (key, value, updated_at) values ('hide_test_accounts', to_jsonb(p_hide), now())
  on conflict (key) do update set value = to_jsonb(p_hide), updated_at = now();
end $$;

create or replace function public.admin_test_summary() returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
begin
  if not is_admin() then raise exception 'Admins only'; end if;
  return jsonb_build_object(
    'hidden', hide_test_accounts(),
    'test_doctors', (select count(*) from doctors d join profiles p on p.id = d.user_id where p.is_test),
    'test_pharmacies', (select count(*) from pharmacies d join profiles p on p.id = d.user_id where p.is_test),
    'test_patients', (select count(*) from profiles p where p.is_test and p.role = 'patient'));
end $$;

revoke execute on function public.admin_set_hide_test(boolean) from public, anon;
revoke execute on function public.admin_test_summary() from public, anon;
grant execute on function public.admin_set_hide_test(boolean) to authenticated;
grant execute on function public.admin_test_summary() to authenticated;

-- Mark every non-admin account that existed on 1 Dec 2026 as a test account.
update public.profiles set is_test = true where role <> 'admin' and id <> '00000000-0000-4000-8000-00000000dead';

-- 2. 14-day free trial for EVERY newly approved doctor and pharmacy, once each.
create or replace function public.grant_free_trial_on_approval() returns trigger language plpgsql security definer set search_path to 'public' as $function$
declare nm text; has_sub boolean;
begin
  if new.verification = 'approved' and old.verification is distinct from 'approved' then
    nm := coalesce(to_jsonb(new)->>'display_name', to_jsonb(new)->>'name');
    if tg_table_name = 'doctors' then nm := _dr(nm); end if;
    select exists (select 1 from subscriptions where provider_user_id = new.user_id) into has_sub;
    if has_sub then
      perform notify(new.user_id, 'Profile verified', nm || ', your profile is verified by MediTrust.', 'general', null);
    else
      insert into subscriptions (provider_user_id, plan, starts_at, ends_at, payment_method, payment_ref)
      values (new.user_id, 'trial', now(), now() + interval '14 days', 'manual', 'FREE-TRIAL-14D');
      perform notify(new.user_id, 'Free trial started',
        'Congratulations ' || nm || '! You are verified and your 14-day free trial is active until '
        || to_char(now() + interval '14 days', 'DD Mon YYYY') || '. Complete your fee, schedule and details so patients can find you. After the trial, choose a plan to keep receiving patients.',
        'general', '/SubscriptionPlans');
    end if;
  end if;
  return new;
end $function$;

-- 3. Every Razorpay payment is recorded. Only the server (service role) can write here.
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete set null,
  kind text not null check (kind in ('subscription','booking_fee','order_fee')),
  reference_id uuid,
  amount_paise integer not null check (amount_paise > 0),
  currency text not null default 'INR',
  razorpay_order_id text not null unique,
  razorpay_payment_id text unique,
  status text not null default 'created' check (status in ('created','paid','failed')),
  note text,
  created_at timestamptz not null default now(),
  paid_at timestamptz
);
alter table public.payments enable row level security;
drop policy if exists payments_read on public.payments;
create policy payments_read on public.payments for select to authenticated using (user_id = (select auth.uid()) or is_admin());

-- 4. Called only by the payment server after Razorpay's signature and amount are verified. Safe to call twice.
create or replace function public.finalize_subscription_payment(p_order text, p_payment text, p_amount_paise integer)
returns timestamptz language plpgsql security definer set search_path to 'public' as $function$
declare pay payments%rowtype; r subscription_requests%rowtype; base timestamptz; ends timestamptz;
begin
  select * into pay from payments where razorpay_order_id = p_order for update;
  if not found then raise exception 'Unknown order'; end if;
  if pay.kind <> 'subscription' then raise exception 'Not a subscription payment'; end if;
  if pay.status = 'paid' then return (select ends_at from subscription_requests where id = pay.reference_id); end if;
  if pay.amount_paise <> p_amount_paise then raise exception 'Amount mismatch'; end if;
  select * into r from subscription_requests where id = pay.reference_id for update;
  if not found then raise exception 'Plan request not found'; end if;
  if r.status = 'pending' then
    base := greatest(now(), coalesce((select max(ends_at) from subscriptions where provider_user_id = r.provider_user_id), now()));
    ends := case when r.billing_cycle = 'yearly' then base + interval '1 year' else base + interval '1 month' end;
    insert into subscriptions (provider_user_id, plan, starts_at, ends_at, payment_method, payment_ref)
    values (r.provider_user_id, r.tier, base, ends, 'razorpay', p_payment);
    update subscription_requests set status = 'active', payment_ref = p_payment, starts_at = base, ends_at = ends where id = r.id;
    perform notify(r.provider_user_id, 'Payment received', 'Thank you. Your plan is active until ' || to_char(ends, 'DD Mon YYYY') || '.', 'general', null);
    update payments set status = 'paid', razorpay_payment_id = p_payment, paid_at = now() where id = pay.id;
  else
    update payments set status = 'paid', razorpay_payment_id = p_payment, paid_at = now(), note = 'Plan request was not pending: check manually' where id = pay.id;
    ends := r.ends_at;
  end if;
  return ends;
end $function$;
revoke execute on function public.finalize_subscription_payment(text, text, integer) from public, anon, authenticated;
grant execute on function public.finalize_subscription_payment(text, text, integer) to service_role;

-- 5. What the provider dashboard banner reads.
create or replace function public.my_plan_status() returns jsonb language plpgsql stable security definer set search_path to 'public' as $function$
declare uid uuid := auth.uid(); r text; v text; s record;
begin
  select role::text into r from profiles where id = uid;
  if r = 'doctor' then select verification::text into v from doctors where user_id = uid;
  elsif r = 'pharmacy' then select verification::text into v from pharmacies where user_id = uid;
  else return jsonb_build_object('role', r); end if;
  select plan, ends_at into s from subscriptions where provider_user_id = uid order by ends_at desc limit 1;
  return jsonb_build_object('role', r, 'verification', v, 'plan', s.plan, 'ends_at', s.ends_at,
    'live', provider_is_live(uid),
    'days_left', case when s.ends_at is null then null else ceil(extract(epoch from (s.ends_at - now())) / 86400)::int end);
end $function$;
revoke execute on function public.my_plan_status() from public, anon;
grant execute on function public.my_plan_status() to authenticated;
