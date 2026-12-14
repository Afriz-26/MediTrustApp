-- Free phone push notifications (Web Push). Applied to the live project on 2026-12-12 (as "push_notifications").
-- A phone that switches alerts on stores one row here. When an important in-app notification is created, a trigger asks the
-- `send-push` Edge Function to deliver it. Alerts never carry names, medicines or health details.
create extension if not exists pg_net with schema extensions;

alter table public.notifications add column if not exists push_sent_at timestamptz;

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;
-- People can see (but not edit) their own phones. All writes go through the functions below.
drop policy if exists push_subscriptions_select_own on public.push_subscriptions;
create policy push_subscriptions_select_own on public.push_subscriptions for select to authenticated using (user_id = auth.uid());

-- Which notifications are important enough for a phone alert (everything else stays inside the app).
create or replace function public.push_worthy(p_title text) returns boolean language sql immutable as $$
  select p_title = any (array[
    'New appointment request', 'Appointment confirmed', 'Appointment declined', 'Appointment cancelled',
    'New medicine request', 'Prices are ready', 'Prices accepted', 'Ready for pickup', 'Medicines not available',
    'Prescription ready',
    'Free trial ends soon', 'Plan ends soon', 'Plan ending soon', 'Plan ended',
    'Profile verified', 'Profile verified: choose a plan',
    'Test alert'
  ])
$$;

-- Used by the Edge Function: marks one notification as sent (only once) and returns who to alert.
create or replace function public.claim_push(p_id uuid) returns table (user_id uuid, title text, link text)
language sql security definer set search_path to 'public' as $$
  update notifications n set push_sent_at = now()
  where n.id = p_id and n.push_sent_at is null and push_worthy(n.title)
  returning n.user_id, n.title, n.link
$$;
revoke execute on function public.claim_push(uuid) from public, anon, authenticated;
grant execute on function public.claim_push(uuid) to service_role;

create or replace function public.push_after_notification() returns trigger language plpgsql security definer set search_path to 'public', 'extensions' as $function$
begin
  if push_worthy(new.title) then
    perform net.http_post(
      url := 'https://sdpudgatuhlripwubacb.supabase.co/functions/v1/send-push',
      headers := jsonb_build_object('Content-Type', 'application/json'),
      body := jsonb_build_object('id', new.id),
      timeout_milliseconds := 5000);
  end if;
  return new;
exception when others then
  return new; -- an alert problem must never stop the real action (booking, order...)
end $function$;
revoke execute on function public.push_after_notification() from public, anon, authenticated;

drop trigger if exists notifications_push on public.notifications;
create trigger notifications_push after insert on public.notifications for each row execute function public.push_after_notification();

-- Saves this phone for the signed-in person. A phone belongs to whoever switched alerts on last.
create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_user_agent text default null)
returns void language plpgsql security definer set search_path to 'public' as $function$
begin
  if auth.uid() is null then raise exception 'Please sign in first'; end if;
  if p_endpoint is null or p_endpoint !~ '^https://' or length(p_endpoint) > 2000 then raise exception 'Invalid alert address'; end if;
  if coalesce(p_p256dh, '') = '' or coalesce(p_auth, '') = '' then raise exception 'Invalid alert keys'; end if;
  insert into push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
  values (auth.uid(), p_endpoint, p_p256dh, p_auth, left(p_user_agent, 300))
  on conflict (endpoint) do update
    set user_id = auth.uid(), p256dh = excluded.p256dh, auth = excluded.auth, user_agent = excluded.user_agent, last_seen_at = now();
end $function$;
revoke execute on function public.save_push_subscription(text, text, text, text) from public, anon;
grant execute on function public.save_push_subscription(text, text, text, text) to authenticated;

create or replace function public.remove_push_subscription(p_endpoint text) returns void language plpgsql security definer set search_path to 'public' as $function$
begin
  if auth.uid() is null then return; end if;
  delete from push_subscriptions where endpoint = p_endpoint and user_id = auth.uid();
end $function$;
revoke execute on function public.remove_push_subscription(text) from public, anon;
grant execute on function public.remove_push_subscription(text) to authenticated;

-- The public (non-secret) half of the VAPID key. The secret half lives only in Edge Function secrets.
-- To set it:  insert into app_settings (key, value) values ('vapid_public_key', to_jsonb('<public key>'::text)) on conflict (key) do update set value = excluded.value;
create or replace function public.get_vapid_public_key() returns text language sql stable security definer set search_path to 'public' as $$
  select nullif(trim(both '"' from (select value::text from app_settings where key = 'vapid_public_key')), '')
$$;
revoke execute on function public.get_vapid_public_key() from public, anon;
grant execute on function public.get_vapid_public_key() to authenticated;

-- "Send a test alert" button in Account (at most one every 30 seconds).
create or replace function public.send_test_alert() returns void language plpgsql security definer set search_path to 'public' as $function$
begin
  if auth.uid() is null then raise exception 'Please sign in first'; end if;
  if exists (select 1 from notifications where user_id = auth.uid() and title = 'Test alert' and created_at > now() - interval '30 seconds') then
    raise exception 'Please wait a few seconds before sending another test';
  end if;
  perform notify(auth.uid(), 'Test alert', 'This is a test alert from MediTrust. Phone alerts are working.', 'general', '/Notifications');
end $function$;
revoke execute on function public.send_test_alert() from public, anon;
grant execute on function public.send_test_alert() to authenticated;
