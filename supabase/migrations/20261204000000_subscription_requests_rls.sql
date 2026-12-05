-- subscription_requests: remove two over-permissive hand-made policies and keep the correct ones (applied 2026-12-04).
-- The removed policies let ANY signed-in user read every provider's plan requests and insert any request.
drop policy if exists "Allow authenticated users to insert subscription requests" on public.subscription_requests;
drop policy if exists "Allow authenticated users to view own subscription requests" on public.subscription_requests;

alter table public.subscription_requests enable row level security;

-- A doctor or pharmacy can create a PENDING request for THEMSELVES only.
drop policy if exists sub_req_insert on public.subscription_requests;
create policy sub_req_insert on public.subscription_requests for insert to authenticated
  with check (provider_user_id = (select auth.uid()) and status = 'pending' and my_role() = any (array['doctor'::user_role, 'pharmacy'::user_role]));

-- A provider sees only their own requests; the admin sees all.
drop policy if exists sub_req_read on public.subscription_requests;
create policy sub_req_read on public.subscription_requests for select to authenticated
  using (provider_user_id = (select auth.uid()) or is_admin());

-- Also applied 2026-12-04: closes a tiny function to anonymous visitors.
revoke execute on function public.hide_test_accounts() from public, anon;
grant execute on function public.hide_test_accounts() to authenticated;

-- NOTE: patients and the admin cannot create plan requests (only doctors and pharmacies can).
-- To test plan payments, sign in as the TEST DOCTOR or TEST PHARMACY, not as admin or patient.
