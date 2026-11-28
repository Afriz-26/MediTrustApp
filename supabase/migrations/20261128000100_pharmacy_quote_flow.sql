-- Pharmacy "quote" flow (applied to the live project on 2026-11-28).
-- 1. Patient asks a pharmacy for medicines (no prices shown).
-- 2. Pharmacy marks each medicine available / not available and sets its price  -> status "quoted".
-- 3. Patient accepts (status "accepted") or declines (status "cancelled").
-- 4. Pharmacy marks ready for pickup; patient pays at the pharmacy.

alter type public.reservation_status add value if not exists 'quoted' after 'pending';
-- (Run the rest as a separate statement after the line above has committed.)

alter table public.reservation_items add column if not exists available boolean;
alter table public.reservations add column if not exists pharmacy_note text;
alter table public.reservations add column if not exists quoted_at timestamptz;

create or replace function public.reserve_medicines(p_pharmacy uuid, p_items jsonb, p_pickup_date date default null, p_note text default null, p_prescription uuid default null)
returns uuid language plpgsql security definer set search_path to 'public' as $function$
declare r_id uuid; it jsonb; ph pharmacies%rowtype; n int;
begin
  if auth.uid() is null or my_role() <> 'patient' then raise exception 'Only patients can request medicines'; end if;
  select * into ph from pharmacies where id = p_pharmacy;
  if not found or not exists (select 1 from pharmacies_public where id = p_pharmacy) then
    raise exception 'This pharmacy is not accepting requests yet'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' then raise exception 'Add at least one medicine'; end if;
  n := jsonb_array_length(p_items);
  if n = 0 then raise exception 'Add at least one medicine'; end if;
  if n > 30 then raise exception 'Please request at most 30 medicines at a time'; end if;
  if (select count(*) from reservations where patient_id = auth.uid() and status in ('pending','quoted')) >= 5 then
    raise exception 'You already have 5 open requests. Wait for the pharmacies to reply or cancel one.'; end if;
  insert into reservations (patient_id, pharmacy_id, prescription_id, pickup_date, note)
  values (auth.uid(), p_pharmacy, p_prescription, p_pickup_date, left(p_note, 300)) returning id into r_id;
  for it in select * from jsonb_array_elements(p_items) loop
    if not exists (select 1 from medicines m where m.id = (it->>'medicine_id')::uuid) then
      raise exception 'A medicine in your request was not found'; end if;
    if exists (select 1 from medicines m where m.id = (it->>'medicine_id')::uuid and m.rx_only) then
      if p_prescription is null or not exists (
        select 1 from prescriptions pr
        where pr.id = p_prescription and pr.patient_id = auth.uid() and pr.created_at > now() - interval '30 days'
      ) then
        raise exception 'This medicine needs a prescription from a doctor. Please visit a doctor first.';
      end if;
    end if;
    insert into reservation_items (reservation_id, medicine_id, quantity)
    values (r_id, (it->>'medicine_id')::uuid, least(greatest(coalesce((it->>'quantity')::int, 1), 1), 20));
  end loop;
  perform notify(ph.user_id, 'New medicine request',
    ph.name || ', ' || _first_name(auth.uid()) || ' is asking for ' || n
    || case when n = 1 then ' medicine' else ' medicines' end
    || '. Open Orders to check stock and send your prices.', 'order', '/PharmacyOrders');
  return r_id;
end $function$;

create or replace function public.quote_reservation(p_id uuid, p_items jsonb, p_note text default null)
returns void language plpgsql security definer set search_path to 'public' as $function$
declare r reservations%rowtype; ph pharmacies%rowtype; it jsonb; avail_count int := 0; item_total int; total numeric := 0;
begin
  select * into r from reservations where id = p_id for update;
  if not found then raise exception 'Request not found'; end if;
  select * into ph from pharmacies where id = r.pharmacy_id;
  if ph.user_id is distinct from auth.uid() then raise exception 'Not allowed'; end if;
  if r.status not in ('pending','quoted') then raise exception 'This request can no longer be quoted'; end if;
  select count(*) into item_total from reservation_items where reservation_id = p_id;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) <> item_total then
    raise exception 'Answer every medicine in the request'; end if;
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
  if avail_count = 0 then raise exception 'You marked nothing as available. Use "Cannot supply" instead.'; end if;
  select coalesce(sum(unit_price * quantity), 0) into total from reservation_items where reservation_id = p_id and available;
  update reservations set status = 'quoted', pharmacy_note = nullif(left(coalesce(p_note, ''), 300), ''), quoted_at = now(), updated_at = now() where id = p_id;
  perform notify(r.patient_id, 'Prices are ready',
    'Hi ' || _first_name(r.patient_id) || ', ' || ph.name || ' sent prices for ' || avail_count || ' of ' || item_total
    || case when item_total = 1 then ' medicine' else ' medicines' end || ' (total Rs ' || total || '). Open to accept or decline.',
    'order', '/PatientReservations');
end $function$;

create or replace function public.respond_to_quote(p_id uuid, p_accept boolean)
returns void language plpgsql security definer set search_path to 'public' as $function$
declare r reservations%rowtype; ph pharmacies%rowtype;
begin
  select * into r from reservations where id = p_id for update;
  if not found or r.patient_id is distinct from auth.uid() then raise exception 'Not allowed'; end if;
  if r.status <> 'quoted' then raise exception 'There is no price quote to answer'; end if;
  select * into ph from pharmacies where id = r.pharmacy_id;
  if p_accept then
    update reservations set status = 'accepted', updated_at = now() where id = p_id;
    perform notify(ph.user_id, 'Prices accepted', ph.name || ', ' || _first_name(r.patient_id) || ' accepted your prices. Please get the medicines ready and mark them ready for pickup.', 'order', '/PharmacyOrders');
  else
    update reservations set status = 'cancelled', updated_at = now() where id = p_id;
    perform notify(ph.user_id, 'Prices declined', ph.name || ', ' || _first_name(r.patient_id) || ' declined your prices.', 'order', '/PharmacyOrders');
  end if;
end $function$;

revoke execute on function public.quote_reservation(uuid, jsonb, text) from public, anon;
revoke execute on function public.respond_to_quote(uuid, boolean) from public, anon;
grant execute on function public.quote_reservation(uuid, jsonb, text) to authenticated;
grant execute on function public.respond_to_quote(uuid, boolean) to authenticated;

create or replace function public.update_reservation_status(p_id uuid, p_new reservation_status)
returns void language plpgsql security definer set search_path to 'public' as $function$
declare r reservations%rowtype; ph pharmacies%rowtype;
begin
  select * into r from reservations where id = p_id for update;
  if not found then raise exception 'Reservation not found'; end if;
  select * into ph from pharmacies where id = r.pharmacy_id;
  if r.patient_id = auth.uid() then
    if p_new = 'cancelled' and r.status in ('pending','quoted','accepted') then
      update reservations set status = 'cancelled', updated_at = now() where id = p_id;
      perform notify(ph.user_id, 'Request cancelled', ph.name || ', ' || _first_name(r.patient_id) || ' cancelled a medicine request.', 'order', '/PharmacyOrders');
      return;
    end if;
    raise exception 'That change is not allowed';
  end if;
  if ph.user_id is distinct from auth.uid() then raise exception 'Not allowed'; end if;
  if r.status in ('pending','quoted') and p_new = 'rejected' then
    update reservations set status = 'rejected', updated_at = now() where id = p_id;
    perform notify(r.patient_id, 'Medicines not available', 'Hi ' || _first_name(r.patient_id) || ', ' || ph.name || ' could not supply your request. You can try another pharmacy.', 'order', '/PatientReservations');
  elsif r.status = 'accepted' and p_new in ('preparing','ready') then
    update reservations set status = p_new, updated_at = now() where id = p_id;
    if p_new = 'ready' then perform notify(r.patient_id, 'Ready for pickup', 'Hi ' || _first_name(r.patient_id) || ', your medicines are ready at ' || ph.name || '. Please pay at the pharmacy.', 'order_ready', '/PatientReservations'); end if;
  elsif r.status = 'preparing' and p_new = 'ready' then
    update reservations set status = 'ready', updated_at = now() where id = p_id;
    perform notify(r.patient_id, 'Ready for pickup', 'Hi ' || _first_name(r.patient_id) || ', your medicines are ready at ' || ph.name || '. Please pay at the pharmacy.', 'order_ready', '/PatientReservations');
  elsif r.status = 'ready' and p_new = 'completed' then
    update reservations set status = 'completed', updated_at = now() where id = p_id;
  else raise exception 'Invalid status change. To answer a new request, send your prices.'; end if;
end $function$;

create or replace view public.v_reservations as
 SELECT r.id,
    r.patient_id,
    pp.email AS patient_email,
    pp.full_name AS patient_name,
    pp.phone AS patient_phone,
    r.pharmacy_id,
    ph.name AS pharmacy_name,
    ph.address AS pharmacy_address,
    ph.lat,
    ph.lng,
    r.prescription_id,
    r.status,
    r.pickup_date,
    r.note,
    r.created_at,
    COALESCE(( SELECT jsonb_agg(jsonb_build_object('medicine_id', ri.medicine_id, 'medicine_name', m.name, 'quantity', ri.quantity, 'price', ri.unit_price, 'available', ri.available))
           FROM reservation_items ri
             JOIN medicines m ON m.id = ri.medicine_id
          WHERE ri.reservation_id = r.id), '[]'::jsonb) AS items,
    r.pharmacy_note,
    r.quoted_at
   FROM reservations r
     JOIN pharmacies ph ON ph.id = r.pharmacy_id
     JOIN profiles pp ON pp.id = r.patient_id
  WHERE r.patient_id = auth.uid() OR ph.user_id = auth.uid() OR is_admin();
