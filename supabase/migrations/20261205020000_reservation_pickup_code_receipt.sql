-- Reservation receipt with pickup code. Applied to the live project on 2026-12-05 (as "reservation_pickup_code_receipt").
-- When a patient accepts a pharmacy's price quote, the reservation gets a short pickup code (like MT-4829).
-- The patient shows the receipt and the pharmacy checks the code at the counter. No money moves through the app.
alter table public.reservations add column if not exists pickup_code text;
alter table public.reservations add column if not exists accepted_at timestamptz;

-- A code is unique among the pharmacy's open (not yet collected) orders, so two waiting patients never share one.
create unique index if not exists reservations_open_pickup_code_uq on public.reservations (pharmacy_id, pickup_code)
  where pickup_code is not null and status in ('accepted','preparing','ready');

create or replace function public.gen_pickup_code(p_pharmacy uuid) returns text language plpgsql security definer set search_path to 'public' as $function$
declare c text; i int := 0;
begin
  loop
    c := 'MT-' || lpad((1000 + floor(random() * 9000))::int::text, 4, '0');
    exit when not exists (select 1 from reservations where pharmacy_id = p_pharmacy and pickup_code = c and status in ('accepted','preparing','ready'));
    i := i + 1;
    if i > 50 then raise exception 'Could not make a pickup code. Please try again.'; end if;
  end loop;
  return c;
end $function$;
revoke execute on function public.gen_pickup_code(uuid) from public, anon, authenticated;

create or replace function public.respond_to_quote(p_id uuid, p_accept boolean) returns void language plpgsql security definer set search_path to 'public' as $function$
declare r reservations%rowtype; ph pharmacies%rowtype; code text;
begin
  select * into r from reservations where id = p_id for update;
  if not found or r.patient_id is distinct from auth.uid() then raise exception 'Not allowed'; end if;
  if r.status <> 'quoted' then raise exception 'There is no price quote to answer'; end if;
  select * into ph from pharmacies where id = r.pharmacy_id;
  if p_accept then
    code := gen_pickup_code(r.pharmacy_id);
    update reservations set status = 'accepted', pickup_code = code, accepted_at = now(), updated_at = now() where id = p_id;
    perform notify(ph.user_id, 'Prices accepted', ph.name || ', ' || _first_name(r.patient_id) || ' accepted your prices. Pickup code ' || code || '. Please get the medicines ready and mark them ready for pickup.', 'order', '/PharmacyOrders');
  else
    update reservations set status = 'cancelled', updated_at = now() where id = p_id;
    perform notify(ph.user_id, 'Prices declined', ph.name || ', ' || _first_name(r.patient_id) || ' declined your prices.', 'order', '/PharmacyOrders');
  end if;
end $function$;

-- Orders that were already accepted before this change get a code too.
do $$
declare x record;
begin
  for x in select id, pharmacy_id, updated_at from reservations where status in ('accepted','preparing','ready') and pickup_code is null loop
    update reservations set pickup_code = gen_pickup_code(x.pharmacy_id), accepted_at = coalesce(accepted_at, x.updated_at) where id = x.id;
  end loop;
end $$;

-- The view gets three new columns at the end (pickup_code, accepted_at, pharmacy_phone).
create or replace view public.v_reservations as
 select r.id, r.patient_id, pp.email as patient_email, pp.full_name as patient_name, pp.phone as patient_phone,
    r.pharmacy_id, ph.name as pharmacy_name, ph.address as pharmacy_address, ph.lat, ph.lng, r.prescription_id, r.status,
    r.pickup_date, r.note, r.created_at,
    coalesce((select jsonb_agg(jsonb_build_object('medicine_id', ri.medicine_id, 'medicine_name', coalesce(m.name, ri.custom_name), 'quantity', ri.quantity, 'price', ri.unit_price, 'available', ri.available) order by ri.id)
           from reservation_items ri left join medicines m on m.id = ri.medicine_id where ri.reservation_id = r.id), '[]'::jsonb) as items,
    r.pharmacy_note, r.quoted_at, r.rx_photo_path,
    r.pickup_code, r.accepted_at, ph.phone as pharmacy_phone
   from reservations r
     join pharmacies ph on ph.id = r.pharmacy_id
     join profiles pp on pp.id = r.patient_id
  where r.patient_id = auth.uid() or ph.user_id = auth.uid() or is_admin();
