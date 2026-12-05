-- Payment sync fix. Applied to the live project on 2026-12-05 (as "payment_sync_livemode_plan_details").

-- 1. Mark whether a payment was made with LIVE Razorpay keys. Existing rows were all made in Test Mode.
alter table public.payments add column if not exists livemode boolean not null default false;

-- 2. When a plan payment is confirmed, the provider's leftover "pending" requests for the same plan are cancelled
--    (every click on "Choose Plan" used to leave a pending request behind).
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
    update subscription_requests set status = 'cancelled'
      where provider_user_id = r.provider_user_id and tier = r.tier and status = 'pending' and id <> r.id;
    perform notify(r.provider_user_id, 'Payment received', 'Thank you. Your plan is active until ' || to_char(ends at time zone 'Asia/Kolkata', 'DD Mon YYYY') || '.', 'general', null);
    update payments set status = 'paid', razorpay_payment_id = p_payment, paid_at = now() where id = pay.id;
  else
    update payments set status = 'paid', razorpay_payment_id = p_payment, paid_at = now(), note = 'Plan request was not pending: check manually' where id = pay.id;
    ends := r.ends_at;
  end if;
  return ends;
end $function$;
revoke execute on function public.finalize_subscription_payment(text, text, integer) from public, anon, authenticated;
grant execute on function public.finalize_subscription_payment(text, text, integer) to service_role;

-- 3. What the Select a Plan screen reads: the paid plan (even if it starts after the trial) and the trial / test plan.
create or replace function public.my_plan_details() returns jsonb language plpgsql stable security definer set search_path to 'public' as $function$
declare uid uuid := auth.uid(); paid record; free record;
begin
  if uid is null then return null; end if;
  select plan, starts_at, ends_at into paid from subscriptions
    where provider_user_id = uid and plan in ('basic','pro','elite') and ends_at > now() order by ends_at desc limit 1;
  select plan, ends_at into free from subscriptions
    where provider_user_id = uid and plan in ('trial','test') and ends_at > now() order by ends_at desc limit 1;
  return jsonb_build_object(
    'paid_plan', paid.plan, 'paid_starts_at', paid.starts_at, 'paid_ends_at', paid.ends_at,
    'paid_days_left', case when paid.ends_at is null then null else ceil(extract(epoch from (paid.ends_at - now())) / 86400)::int end,
    'free_plan', free.plan, 'free_ends_at', free.ends_at,
    'free_days_left', case when free.ends_at is null then null else ceil(extract(epoch from (free.ends_at - now())) / 86400)::int end);
end $function$;
revoke execute on function public.my_plan_details() from public, anon;
grant execute on function public.my_plan_details() to authenticated;

-- 4. One-time clean-up: duplicate pending requests left behind by repeated "Choose Plan" clicks, for providers who already paid.
update public.subscription_requests s set status = 'cancelled'
where s.status = 'pending'
  and exists (select 1 from public.subscription_requests a
              where a.provider_user_id = s.provider_user_id and a.tier = s.tier and a.status = 'active');
