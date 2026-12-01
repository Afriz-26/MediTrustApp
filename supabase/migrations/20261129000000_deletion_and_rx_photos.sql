-- Account deletion + prescription photos (applied to the live project on 2026-11-29).

-- 1. Placeholder "Deleted user". Records a doctor or pharmacy must keep are re-pointed here when a patient deletes their account.
--    It cannot sign in (no password, banned forever).
insert into auth.users (id, aud, role, email, raw_user_meta_data, banned_until, is_sso_user, is_anonymous, created_at, updated_at)
values ('00000000-0000-4000-8000-00000000dead', 'authenticated', 'authenticated', 'deleted-user@meditrust.invalid',
        '{"role":"patient","full_name":"Deleted user"}'::jsonb, 'infinity', false, false, now(), now())
on conflict (id) do nothing;

-- 2. Prescription photo columns, free-form lines for photo-only requests, private storage with strict policies.
alter table public.reservation_items alter column medicine_id drop not null;
alter table public.reservation_items add column if not exists custom_name text;
alter table public.reservations add column if not exists rx_photo_path text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('rx-photos', 'rx-photos', false, 10485760, array['image/jpeg','image/png','image/webp','image/heic','image/heif','application/pdf'])
on conflict (id) do update set public = false, file_size_limit = 10485760,
  allowed_mime_types = array['image/jpeg','image/png','image/webp','image/heic','image/heif','application/pdf'];

drop policy if exists rx_photos_patient_insert on storage.objects;
drop policy if exists rx_photos_patient_read on storage.objects;
drop policy if exists rx_photos_patient_delete on storage.objects;
drop policy if exists rx_photos_pharmacy_read on storage.objects;
create policy rx_photos_patient_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'rx-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy rx_photos_patient_read on storage.objects for select to authenticated
  using (bucket_id = 'rx-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy rx_photos_patient_delete on storage.objects for delete to authenticated
  using (bucket_id = 'rx-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy rx_photos_pharmacy_read on storage.objects for select to authenticated
  using (bucket_id = 'rx-photos' and exists (
    select 1 from public.reservations r join public.pharmacies ph on ph.id = r.pharmacy_id
    where r.rx_photo_path = objects.name and ph.user_id = (select auth.uid()) and r.status <> 'cancelled'));

-- 3. reserve_medicines now accepts an optional prescription photo (and a request may be photo-only).
drop function if exists public.reserve_medicines(uuid, jsonb, date, text, uuid);
create or replace function public.reserve_medicines(p_pharmacy uuid, p_items jsonb, p_pickup_date date default null, p_note text default null, p_prescription uuid default null, p_rx_photo text default null)
returns uuid language plpgsql security definer set search_path to 'public' as $function$
declare r_id uuid; it jsonb; ph pharmacies%rowtype; n int; has_photo boolean;
begin
  if auth.uid() is null or my_role() <> 'patient' then raise exception 'Only patients can request medicines'; end if;
  select * into ph from pharmacies where id = p_pharmacy;
  if not found or not exists (select 1 from pharmacies_public where id = p_pharmacy) then
    raise exception 'This pharmacy is not accepting requests yet'; end if;
  has_photo := p_rx_photo is not null and length(p_rx_photo) > 0;
  if has_photo and (p_rx_photo not like auth.uid()::text || '/%' or length(p_rx_photo) > 300 or p_rx_photo like '%..%') then
    raise exception 'The prescription photo is not valid. Please upload it again.'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' then p_items := '[]'::jsonb; end if;
  n := jsonb_array_length(p_items);
  if n = 0 and not has_photo then raise exception 'Add at least one medicine or a prescription photo'; end if;
  if n > 30 then raise exception 'Please request at most 30 medicines at a time'; end if;
  if (select count(*) from reservations where patient_id = auth.uid() and status in ('pending','quoted')) >= 5 then
    raise exception 'You already have 5 open requests. Wait for the pharmacies to reply or cancel one.'; end if;
  insert into reservations (patient_id, pharmacy_id, prescription_id, pickup_date, note, rx_photo_path)
  values (auth.uid(), p_pharmacy, p_prescription, p_pickup_date, left(p_note, 300), case when has_photo then p_rx_photo end) returning id into r_id;
  for it in select * from jsonb_array_elements(p_items) loop
    if not exists (select 1 from medicines m where m.id = (it->>'medicine_id')::uuid) then
      raise exception 'A medicine in your request was not found'; end if;
    if exists (select 1 from medicines m where m.id = (it->>'medicine_id')::uuid and m.rx_only) then
      if not has_photo and (p_prescription is null or not exists (
        select 1 from prescriptions pr
        where pr.id = p_prescription and pr.patient_id = auth.uid() and pr.created_at > now() - interval '30 days'
      )) then
        raise exception 'This medicine needs a prescription. Upload a photo of your prescription, or visit a doctor first.';
      end if;
    end if;
    insert into reservation_items (reservation_id, medicine_id, quantity)
    values (r_id, (it->>'medicine_id')::uuid, least(greatest(coalesce((it->>'quantity')::int, 1), 1), 20));
  end loop;
  perform notify(ph.user_id, 'New medicine request',
    ph.name || ', ' || _first_name(auth.uid()) || case when n = 0 then ' sent a prescription photo.' else ' is asking for ' || n || case when n = 1 then ' medicine' else ' medicines' end || case when has_photo then ' (prescription photo attached).' else '.' end end
    || ' Open Orders to send your prices.', 'order', '/PharmacyOrders');
  return r_id;
end $function$;
revoke execute on function public.reserve_medicines(uuid, jsonb, date, text, uuid, text) from public, anon;
grant execute on function public.reserve_medicines(uuid, jsonb, date, text, uuid, text) to authenticated;

-- 4. quote_reservation: a photo-only request is answered by the pharmacist typing the medicines in (free-form).
create or replace function public.quote_reservation(p_id uuid, p_items jsonb, p_note text default null)
returns void language plpgsql security definer set search_path to 'public' as $function$
declare r reservations%rowtype; ph pharmacies%rowtype; it jsonb; avail_count int := 0; item_total int; total numeric := 0; free_mode boolean; nm text; qty int;
begin
  select * into r from reservations where id = p_id for update;
  if not found then raise exception 'Request not found'; end if;
  select * into ph from pharmacies where id = r.pharmacy_id;
  if ph.user_id is distinct from auth.uid() then raise exception 'Not allowed'; end if;
  if r.status not in ('pending','quoted') then raise exception 'This request can no longer be quoted'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' then raise exception 'Add at least one medicine'; end if;
  free_mode := r.rx_photo_path is not null and not exists (select 1 from reservation_items where reservation_id = p_id and medicine_id is not null);
  if free_mode then
    if jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 30 then raise exception 'Add between 1 and 30 medicines'; end if;
    delete from reservation_items where reservation_id = p_id;
    for it in select * from jsonb_array_elements(p_items) loop
      nm := btrim(coalesce(it->>'name', ''));
      qty := coalesce((it->>'quantity')::int, 1);
      if length(nm) < 2 or length(nm) > 100 then raise exception 'Type the medicine name for every line'; end if;
      if qty < 1 or qty > 50 then raise exception 'Quantity must be between 1 and 50'; end if;
      if coalesce((it->>'available')::boolean, false) then
        if (it->>'unit_price') is null or (it->>'unit_price')::numeric <= 0 or (it->>'unit_price')::numeric > 100000 then
          raise exception 'Enter a price for every medicine you have'; end if;
        insert into reservation_items (reservation_id, medicine_id, custom_name, quantity, available, unit_price)
        values (p_id, null, nm, qty, true, round((it->>'unit_price')::numeric, 2));
        avail_count := avail_count + 1;
      else
        insert into reservation_items (reservation_id, medicine_id, custom_name, quantity, available, unit_price)
        values (p_id, null, nm, qty, false, null);
      end if;
    end loop;
    select count(*) into item_total from reservation_items where reservation_id = p_id;
  else
    select count(*) into item_total from reservation_items where reservation_id = p_id;
    if jsonb_array_length(p_items) <> item_total then raise exception 'Answer every medicine in the request'; end if;
    update reservation_items set available = null, unit_price = null where reservation_id = p_id;
    for it in select * from jsonb_array_elements(p_items) loop
      if not exists (select 1 from reservation_items where reservation_id = p_id and medicine_id = (it->>'medicine_id')::uuid) then
        raise exception 'A medicine in the quote is not part of this request'; end if;
      if coalesce((it->>'available')::boolean, false) then
        if (it->>'unit_price') is null or (it->>'unit_price')::numeric <= 0 or (it->>'unit_price')::numeric > 100000 then
          raise exception 'Enter a price for every medicine you have'; end if;
        update reservation_items set available = true, unit_price = round((it->>'unit_price')::numeric, 2)
          where reservation_id = p_id and medicine_id = (it->>'medicine_id')::uuid;
        avail_count := avail_count + 1;
      else
        update reservation_items set available = false, unit_price = null
          where reservation_id = p_id and medicine_id = (it->>'medicine_id')::uuid;
      end if;
    end loop;
    if exists (select 1 from reservation_items where reservation_id = p_id and available is null) then
      raise exception 'Answer every medicine in the request'; end if;
  end if;
  if avail_count = 0 then raise exception 'You marked nothing as available. Use "Cannot supply" instead.'; end if;
  select coalesce(sum(unit_price * quantity), 0) into total from reservation_items where reservation_id = p_id and available;
  update reservations set status = 'quoted', pharmacy_note = nullif(left(coalesce(p_note, ''), 300), ''), quoted_at = now(), updated_at = now() where id = p_id;
  perform notify(r.patient_id, 'Prices are ready',
    'Hi ' || _first_name(r.patient_id) || ', ' || ph.name || ' sent prices for ' || avail_count || ' of ' || item_total
    || case when item_total = 1 then ' medicine' else ' medicines' end || ' (total Rs ' || total || '). Open to accept or decline.',
    'order', '/PatientReservations');
end $function$;

create or replace view public.v_reservations as
 SELECT r.id, r.patient_id, pp.email AS patient_email, pp.full_name AS patient_name, pp.phone AS patient_phone,
    r.pharmacy_id, ph.name AS pharmacy_name, ph.address AS pharmacy_address, ph.lat, ph.lng,
    r.prescription_id, r.status, r.pickup_date, r.note, r.created_at,
    COALESCE(( SELECT jsonb_agg(jsonb_build_object('medicine_id', ri.medicine_id, 'medicine_name', COALESCE(m.name, ri.custom_name), 'quantity', ri.quantity, 'price', ri.unit_price, 'available', ri.available) ORDER BY ri.id)
           FROM reservation_items ri LEFT JOIN medicines m ON m.id = ri.medicine_id
          WHERE ri.reservation_id = r.id), '[]'::jsonb) AS items,
    r.pharmacy_note, r.quoted_at, r.rx_photo_path
   FROM reservations r
     JOIN pharmacies ph ON ph.id = r.pharmacy_id
     JOIN profiles pp ON pp.id = r.patient_id
  WHERE r.patient_id = auth.uid() OR ph.user_id = auth.uid() OR is_admin();

-- 5. Self-service account deletion (patients). Providers and admins are deleted on request by email.
create or replace function public.delete_my_account()
returns void language plpgsql security definer set search_path to 'public', 'auth' as $function$
declare uid uuid := auth.uid(); r text; gone constant uuid := '00000000-0000-4000-8000-00000000dead';
begin
  if uid is null then raise exception 'Please sign in first'; end if;
  select role::text into r from public.profiles where id = uid;
  if r is distinct from 'patient' then
    raise exception 'Doctor, pharmacy and admin accounts are deleted on request by email, so that open bookings can be closed safely.';
  end if;
  update reservations set status = 'cancelled', updated_at = now()
    where patient_id = uid and status in ('pending','quoted','accepted','preparing','ready');
  update appointments set status = 'cancelled', updated_at = now()
    where patient_id = uid and status in ('pending','confirmed');
  update appointments  set patient_id = gone, notes = null where patient_id = uid;
  update prescriptions set patient_id = gone where patient_id = uid;
  update reservations  set patient_id = gone, note = null, rx_photo_path = null where patient_id = uid;
  delete from auth.users where id = uid;
end $function$;
revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
