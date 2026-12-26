-- Inventory by place (NY / NJ), tied to encounters and Cobros.
--   * sale_products gains kind, unit and service_codes (which treatments use it).
--   * inventory_movements: every change of stock_qty is written by a trigger, whoever makes it.
--   * Saving, editing or deleting an encounter moves the stock of its products and supplies in
--     the same transaction (only the difference). The count may go below zero: what was used
--     was used, and the sheet then shows that the count needs a review.
--   * Cobros does not take again what the encounter already took (product_lines.from_encounter,
--     supplies per service) and accepts a treatment total written by hand.
--   * Inicio: "no charge" per encounter and dismissed reminders.
begin;

alter table public.sale_products
    add column if not exists kind text not null default 'retail' check (kind in ('retail', 'supply', 'both')),
    add column if not exists unit text,
    add column if not exists service_codes text[] not null default '{}';

alter table public.clinical_history add column if not exists no_charge_reason text;

create table if not exists public.inventory_movements (
    id bigint generated always as identity primary key,
    product_id uuid not null references public.sale_products (id) on delete cascade,
    qty integer not null,
    kind text not null default 'ajuste',      -- venta, uso, entrada, ajuste, traslado, devolucion
    encounter_id uuid,                        -- no foreign key: the history outlives the encounter
    patient_id uuid,
    created_by uuid default auth.uid(),
    created_at timestamptz not null default now()
);
create index if not exists inventory_movements_encounter_idx on public.inventory_movements (encounter_id) where encounter_id is not null;
create index if not exists inventory_movements_date_idx on public.inventory_movements (created_at desc);
alter table public.inventory_movements enable row level security;
drop policy if exists "admin_read_inventory_movements" on public.inventory_movements;
create policy "admin_read_inventory_movements" on public.inventory_movements for select to authenticated using (public.is_admin());
revoke all on public.inventory_movements from anon, authenticated;
grant select on public.inventory_movements to authenticated;

create table if not exists public.home_dismissed (
    key text primary key,                     -- 'intake:<patient>', 'birthday:<patient>:<year>', …
    created_by uuid default auth.uid(),
    created_at timestamptz not null default now()
);
alter table public.home_dismissed enable row level security;
drop policy if exists "admin_all_home_dismissed" on public.home_dismissed;
create policy "admin_all_home_dismissed" on public.home_dismissed for all to authenticated
    using (public.is_admin()) with check (public.is_admin());
revoke all on public.home_dismissed from anon;

-- Why the next stock change of this transaction happens; read by the trigger below.
create or replace function private.stock_context(p_kind text, p_encounter uuid, p_patient uuid)
returns void language sql set search_path = '' as $$
    select set_config('piel.stock_kind', coalesce(p_kind, ''), true),
           set_config('piel.stock_encounter', coalesce(p_encounter::text, ''), true),
           set_config('piel.stock_patient', coalesce(p_patient::text, ''), true);
$$;

create or replace function private.log_stock_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
    moved integer := new.stock_qty - case when tg_op = 'UPDATE' then old.stock_qty else 0 end;
begin
    if moved <> 0 then
        insert into public.inventory_movements (product_id, qty, kind, encounter_id, patient_id) values (
            new.id, moved,
            coalesce(nullif(current_setting('piel.stock_kind', true), ''), case when tg_op = 'INSERT' then 'entrada' else 'ajuste' end),
            nullif(current_setting('piel.stock_encounter', true), '')::uuid,
            nullif(current_setting('piel.stock_patient', true), '')::uuid);
    end if;
    return null;
end;
$$;
drop trigger if exists sale_products_stock_log on public.sale_products;
create trigger sale_products_stock_log after insert or update of stock_qty on public.sale_products
for each row execute function private.log_stock_change();

-- Encounter saved, edited or deleted → stock.
create or replace function private.sync_encounter_inventory()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
    encounter uuid := case when tg_op = 'DELETE' then old.id else new.id end;
    patient uuid := case when tg_op = 'DELETE' then old.patient_id else new.patient_id end;
    detail jsonb := case when tg_op = 'DELETE' then '{}'::jsonb else coalesce(new.procedures_detail, '{}'::jsonb) end;
    item record;
begin
    for item in
        with listed as (
            select e->>'product_id' as product, e->>'qty' as qty, 'venta' as kind
              from jsonb_array_elements(case when jsonb_typeof(detail->'products') = 'array' then detail->'products' else '[]' end) e
            union all
            select e->>'product_id', e->>'qty', 'uso'
              from jsonb_each(case when jsonb_typeof(detail->'supplies') = 'object' then detail->'supplies' else '{}' end) s,
                   jsonb_array_elements(case when jsonb_typeof(s.value) = 'array' then s.value else '[]' end) e
        ), want as (
            select product::uuid as product_id, sum(qty::integer) as qty, min(kind) as kind from listed
             where product ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' and qty ~ '^[0-9]{1,6}$' group by 1
        ), had as (
            select product_id, -sum(m.qty) as qty from public.inventory_movements m where m.encounter_id = encounter group by 1
        )
        select product_id, (coalesce(want.qty, 0) - coalesce(had.qty, 0))::integer as diff, want.kind
          from want full join had using (product_id)
         where coalesce(want.qty, 0) <> coalesce(had.qty, 0) order by product_id
    loop
        perform private.stock_context(case when item.diff > 0 then item.kind else 'devolucion' end, encounter, patient);
        update public.sale_products set stock_qty = stock_qty - item.diff, updated_at = now() where id = item.product_id;
    end loop;
    perform private.stock_context(null, null, null);
    return null;
end;
$$;
drop trigger if exists encounter_inventory on public.clinical_history;
create trigger encounter_inventory after insert or delete or update of procedures_detail on public.clinical_history
for each row execute function private.sync_encounter_inventory();

create or replace function private.encounter_has_supplies(p_detail jsonb, p_code text)
returns boolean language sql immutable set search_path = '' as $$
    select coalesce(jsonb_typeof(p_detail #> array['supplies', p_code]) = 'array' and p_detail #> array['supplies', p_code] <> '[]'::jsonb, false);
$$;

-- A line marked from_encounter must really be there, charged by Piel Spa.
create or replace function private.check_encounter_products(p_encounter uuid, p_lines jsonb)
returns void language plpgsql stable set search_path = '' as $$
begin
    if exists (
        select 1 from (
            select l.product_id, sum(l.quantity) as qty
              from jsonb_to_recordset(coalesce(p_lines, '[]')) as l(product_id uuid, quantity integer, from_encounter boolean)
             where l.from_encounter group by 1
        ) asked where asked.qty > coalesce((
            select sum((e->>'qty')::numeric) from public.clinical_history h,
                   jsonb_array_elements(case when jsonb_typeof(h.procedures_detail->'products') = 'array' then h.procedures_detail->'products' else '[]' end) e
             where h.id = p_encounter and e->>'charged_by' = 'piel_spa' and (e->>'product_id')::uuid is not distinct from asked.product_id), 0)
    ) then
        raise exception 'Los productos del encuentro cambiaron. Vuelve a elegir el encuentro en Cobros.';
    end if;
end;
$$;

-- The inventory sheet.
create or replace function public.set_stock(p_product_id uuid, p_qty integer, p_kind text default 'ajuste')
returns void language plpgsql security invoker set search_path = '' as $$
begin
    if public.is_admin() is not true then raise exception 'Solo un administrador puede cambiar el inventario.'; end if;
    if p_qty is null or p_qty not between 0 and 1000000 or p_kind is null or p_kind not in ('ajuste', 'entrada') then
        raise exception 'Escribe una cantidad válida.';
    end if;
    perform private.stock_context(p_kind, null, null);
    update public.sale_products set stock_qty = p_qty, updated_at = now() where id = p_product_id;
    if not found then raise exception 'El producto ya no existe. Actualiza el inventario.'; end if;
end;
$$;

-- Units go to the other place, keeping lot and expiry: same lot adds up, a new one gets its own row.
create or replace function public.move_stock(p_product_id uuid, p_qty integer)
returns void language plpgsql security invoker set search_path = '' as $$
declare
    source public.sale_products%rowtype;
    target uuid;
    place text;
begin
    if public.is_admin() is not true then raise exception 'Solo un administrador puede cambiar el inventario.'; end if;
    perform pg_catalog.pg_advisory_xact_lock(261208, 1);
    select * into source from public.sale_products where id = p_product_id and active for update;
    if not found or source.location is null then raise exception 'Elige un producto que tenga sede.'; end if;
    if p_qty is null or p_qty < 1 or p_qty > source.stock_qty then raise exception 'Solo quedan % unidades en el origen.', source.stock_qty; end if;
    place := case source.location when 'piel_spa' then 'divine_bliss' else 'piel_spa' end;
    select p.id into target from public.sale_products p
     where p.active and p.location = place
       and lower(btrim(p.brand)) = lower(btrim(source.brand)) and lower(btrim(p.name)) = lower(btrim(source.name))
       and lower(btrim(coalesce(p.size, ''))) = lower(btrim(coalesce(source.size, '')))
       and (p.stock_qty = 0 and p.lot is null and p.expires_on is null
            or p.lot is not distinct from source.lot and p.expires_on is not distinct from source.expires_on)
     order by (p.lot is not distinct from source.lot) desc, p.created_at limit 1 for update;
    perform private.stock_context('traslado', null, null);
    if target is null then
        insert into public.sale_products (catalog_id, brand, name, size, category, sku, supplier, cost, suggested_price, sale_price, promo_price, promo_percent,
            stock_qty, min_stock, expires_on, lot, sales_taxable, notes, location, created_by, kind, unit, service_codes)
        values (source.catalog_id, source.brand, source.name, source.size, source.category, source.sku, source.supplier, source.cost, source.suggested_price, source.sale_price,
            source.promo_price, source.promo_percent, p_qty, source.min_stock, source.expires_on, source.lot, source.sales_taxable, source.notes, place, auth.uid(),
            source.kind, source.unit, source.service_codes);
    else
        update public.sale_products set stock_qty = stock_qty + p_qty, lot = source.lot, expires_on = source.expires_on, updated_at = now() where id = target;
    end if;
    update public.sale_products set stock_qty = stock_qty - p_qty, updated_at = now() where id = source.id;
end;
$$;

revoke all on function private.stock_context(text, uuid, uuid), private.encounter_has_supplies(jsonb, text), private.check_encounter_products(uuid, jsonb),
    private.log_stock_change(), private.sync_encounter_inventory() from public, anon;
grant execute on function private.stock_context(text, uuid, uuid), private.encounter_has_supplies(jsonb, text), private.check_encounter_products(uuid, jsonb) to authenticated;
revoke all on function public.set_stock(uuid, integer, text), public.move_stock(uuid, integer) from public, anon;
grant execute on function public.set_stock(uuid, integer, text), public.move_stock(uuid, integer) to authenticated;

-- Cobros: same functions as before, without taking twice what the encounter took.
create or replace function public.validate_multi_service_checkout()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
    encounter_detail jsonb;
    normalized jsonb := '[]';
    line record;
    svc public.sale_services%rowtype;
    saved_quantity text;
    pricing jsonb;
    selected_subtotal numeric;
    price_discount numeric;
    volume numeric;
    courtesy numeric;
    gross numeric := 0;
    discounts numeric := 0;
    item record;
begin
    if new.encounter_id is null or new.patient_id is null or new.service_catalog_code is not null
        or new.service_quantity is not null or new.friend_coupon
        or jsonb_array_length(new.service_lines) not between 1 and 100 then
        raise exception 'Selecciona los servicios registrados en el encuentro.';
    end if;

    select procedures_detail into encounter_detail from public.clinical_history
    where id = new.encounter_id and patient_id = new.patient_id for share;
    if not found then raise exception 'El encuentro no corresponde al paciente.'; end if;

    for line in select * from jsonb_to_recordset(new.service_lines)
        as entry(service_id text, quantity integer, unit_price numeric, amount numeric, discount numeric, courtesy_percent numeric)
    loop
        select * into svc from public.sale_services where code = line.service_id and active and status in ('available', 'assessment') for share;
        if not found or line.quantity is null or line.quantity not between 1 and 100000 or line.unit_price is null
            or line.unit_price < 0 or line.amount is distinct from round(line.unit_price * line.quantity, 2)
            or exists (select 1 from jsonb_array_elements(normalized) entry where entry->>'service_id' = line.service_id) then
            raise exception 'Hay un servicio duplicado, no disponible o con datos inválidos.';
        end if;
        if encounter_detail ? 'catalog_services' and not (encounter_detail->'catalog_services' ? svc.code) then
            raise exception 'El servicio debe estar marcado en el encuentro.';
        end if;
        volume := 0;
        courtesy := 0;
        price_discount := 0;
        selected_subtotal := line.amount;
        pricing := encounter_detail #> array['catalog_services', svc.code, 'pricing'];
        if svc.code = 'CONSULTA' and jsonb_array_length(new.service_lines) > 1 then
            if line.quantity <> 1 or line.amount <> 0 or coalesce(line.courtesy_percent, 0) <> 0 then
                raise exception 'La consulta va incluida cuando se cobra un tratamiento.';
            end if;
        elsif encounter_detail ? 'treatments_override' then
            -- Total written by hand in the encounter: Cobros spreads it over the services.
            saved_quantity := encounter_detail #>> array['catalog_services', svc.code, 'qty'];
            if coalesce(line.discount, 0) <> 0 or coalesce(line.courtesy_percent, 0) <> 0
                or ((jsonb_typeof(pricing) = 'object' or svc.unit_price is not null)
                    and (saved_quantity is null or saved_quantity !~ '^[0-9]+([.]0+)?$' or saved_quantity::numeric <> line.quantity))
                or (jsonb_typeof(pricing) is distinct from 'object' and svc.unit_price is null and line.quantity <> 1) then
                raise exception 'El total se escribió a mano en el encuentro. Corrígelo allí y vuelve a abrir Cobros.';
            end if;
        elsif jsonb_typeof(pricing) = 'object' then
            saved_quantity := encounter_detail #>> array['catalog_services', svc.code, 'qty'];
            if saved_quantity is null or saved_quantity !~ '^[0-9]+([.]0+)?$' or saved_quantity::numeric <> line.quantity
                or coalesce(pricing->>'mode', '') not in ('regular','promo','manual')
                or line.unit_price is distinct from (pricing->>'regular_unit_price')::numeric
                or (pricing->>'unit_price')::numeric is null or (pricing->>'unit_price')::numeric not between 0 and line.unit_price
                or (pricing->>'mode' <> 'promo' and line.unit_price is distinct from (pricing->>'unit_price')::numeric) then
                raise exception 'La cantidad o tarifa no coincide con el encuentro.';
            end if;
            selected_subtotal := round((pricing->>'unit_price')::numeric * line.quantity, 2);
            price_discount := line.amount - selected_subtotal;
            if svc.unit_price is not null then
                select coalesce((select round(selected_subtotal * t.percent / 100, 2)
                    from jsonb_to_recordset(svc.volume_tiers) t(min integer, percent numeric)
                    where t.min <= line.quantity order by t.min desc limit 1), 0) into volume;
            end if;
            if coalesce(line.courtesy_percent, 0) <> 0 then
                if svc.unit_price is null or svc.courtesy_min is null or line.quantity < svc.courtesy_min
                    or line.courtesy_percent is distinct from svc.courtesy_percent then
                    raise exception 'La cortesía no está disponible para este servicio.';
                end if;
                courtesy := round((selected_subtotal - volume) * svc.courtesy_percent / 100, 2);
            end if;
        elsif svc.unit_price is not null then
            saved_quantity := coalesce(encounter_detail #>> array['catalog_services', svc.code, 'qty'],
                                       encounter_detail #>> array[svc.quantity_source, 'qty']);
            if saved_quantity is null or saved_quantity !~ '^[0-9]+([.]0+)?$'
                or saved_quantity::numeric <> line.quantity or line.unit_price is distinct from svc.unit_price then
                raise exception 'La cantidad o tarifa no coincide con el encuentro y el catálogo.';
            end if;
            select coalesce((select round(line.amount * t.percent / 100, 2)
                from jsonb_to_recordset(svc.volume_tiers) t(min integer, percent numeric)
                where t.min <= line.quantity order by t.min desc limit 1), 0) into volume;
            if coalesce(line.courtesy_percent, 0) <> 0 then
                if svc.courtesy_min is null or line.quantity < svc.courtesy_min
                    or line.courtesy_percent is distinct from svc.courtesy_percent then
                    raise exception 'La cortesía no está disponible para este servicio.';
                end if;
                courtesy := round((line.amount - volume) * svc.courtesy_percent / 100, 2);
            end if;
        else
            if line.quantity <> 1 or coalesce(line.courtesy_percent, 0) <> 0 then
                raise exception 'El servicio de precio fijo debe tener una unidad.';
            end if;
            if coalesce(line.discount, 0) <> 0 and svc.sale_price = line.amount and svc.promo_price < svc.sale_price then
                volume := svc.sale_price - svc.promo_price;
            end if;
        end if;
        if line.discount is distinct from (price_discount + volume + courtesy) then
            raise exception 'El descuento no coincide con la configuración del servicio.';
        end if;
        gross := gross + line.amount;
        discounts := discounts + line.discount;
        normalized := normalized || jsonb_build_array(jsonb_build_object(
            'service_id', svc.code, 'billing_code', svc.billing_code, 'name', svc.name, 'category', svc.category, 'unit', svc.unit,
            'quantity', line.quantity, 'unit_price', line.unit_price, 'amount', line.amount, 'discount', line.discount,
            'price_discount', price_discount, 'volume_discount', volume, 'courtesy_discount', courtesy,
            'inventory_product_id', case when svc.unit_price is not null and not (svc.code = 'CONSULTA'
                and jsonb_array_length(new.service_lines) > 1)
                -- Supplies written in the encounter already left the inventory.
                and not private.encounter_has_supplies(encounter_detail, svc.code) then svc.inventory_product_id end
        ));
    end loop;
    if encounter_detail ? 'treatments_override' and gross > (encounter_detail #>> '{treatments_override,to}')::numeric then
        raise exception 'El cobro supera el total escrito en el encuentro.';
    end if;
    perform private.check_encounter_products(new.encounter_id, new.product_lines);
    if new.amount is distinct from gross or new.discount is distinct from discounts then
        raise exception 'Los totales de servicios no coinciden.';
    end if;

    if exists (select 1 from jsonb_to_recordset(coalesce(new.product_lines, '[]'))
        as entry(quantity integer, unit_price numeric, name text)
        where entry.quantity is null or entry.quantity < 1 or entry.unit_price is null or entry.unit_price <= 0 or coalesce(btrim(entry.name), '') = '')
        or new.product_amount is distinct from coalesce((select sum(round(entry.quantity * entry.unit_price, 2))
            from jsonb_to_recordset(coalesce(new.product_lines, '[]')) as entry(quantity integer, unit_price numeric)), 0) then
        raise exception 'Los productos o su subtotal no coinciden.';
    end if;
    perform private.stock_context('venta', null, new.patient_id);
    for item in
        select product_id, sum(quantity) as quantity from (
            select entry.product_id, entry.quantity from jsonb_to_recordset(coalesce(new.product_lines, '[]'))
                as entry(product_id uuid, quantity integer, from_encounter boolean) where entry.from_encounter is not true
            union all
            select entry.inventory_product_id, entry.quantity from jsonb_to_recordset(normalized)
                as entry(inventory_product_id uuid, quantity integer)
        ) tracked where product_id is not null group by product_id order by product_id
    loop
        update public.sale_products set stock_qty = (stock_qty - item.quantity)::integer, updated_at = now()
        where id = item.product_id and active and stock_qty >= item.quantity and (expires_on is null or expires_on >= new.paid_on);
        if not found then raise exception 'Stock insuficiente, producto inactivo o vencido. Actualiza Cobros.'; end if;
    end loop;
    new.service_lines := normalized;
    return new;
end;
$$;

CREATE OR REPLACE FUNCTION public.validate_quantity_checkout()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare svc public.sale_services%rowtype; saved_quantity text; volume_percent numeric; courtesy_percent numeric; volume_discount numeric; expected_discount numeric; item record;
begin
 if new.service_catalog_code is not null then
  select * into svc from public.sale_services where code=new.service_catalog_code;
  if svc.unit_price is not null and new.service_quantity is null then raise exception 'Este servicio requiere registrar la cantidad.'; end if;
 end if;
 new.inventory_product_at_sale:=null;
 if new.service_quantity is not null then
  if not coalesce(svc.active,false) or svc.unit_price is null or new.unit_price_at_sale is distinct from svc.unit_price or new.amount is distinct from round(svc.unit_price*new.service_quantity,2) or new.friend_coupon then
   raise exception 'Cambió el precio del servicio o el descuento. Reabre Cobros.';
  end if;
  select coalesce(procedures_detail #>> array['catalog_services',svc.code,'qty'], procedures_detail #>> array[svc.quantity_source,'qty']) into saved_quantity from public.clinical_history where id=new.encounter_id and patient_id=new.patient_id;
  if svc.quantity_source <> 'manual' or saved_quantity is not null then
   if saved_quantity is null or saved_quantity !~ '^[0-9]+([.]0+)?$' or saved_quantity::numeric <> new.service_quantity then raise exception 'La cantidad debe coincidir con las unidades registradas en el encuentro.'; end if;
  end if;
  select coalesce((select tier.percent from jsonb_to_recordset(svc.volume_tiers) as tier(min integer,percent numeric) where tier.min<=new.service_quantity order by tier.min desc limit 1),0) into volume_percent;
  courtesy_percent:=coalesce((new.discount_detail->>'courtesy_percent')::numeric,0);
  if courtesy_percent<>0 and (svc.courtesy_min is null or new.service_quantity<svc.courtesy_min or courtesy_percent is distinct from svc.courtesy_percent) then raise exception 'La cortesía no está disponible para esta cantidad.'; end if;
  volume_discount:=round(new.amount*volume_percent/100,2);
  expected_discount:=volume_discount+round((new.amount-volume_discount)*courtesy_percent/100,2);
  if new.discount is distinct from expected_discount then raise exception 'El descuento cambió. Reabre Cobros para recalcularlo.'; end if;
  if not exists (select 1 from public.clinical_history h where h.id=new.encounter_id and private.encounter_has_supplies(h.procedures_detail,svc.code)) then
   new.inventory_product_at_sale:=svc.inventory_product_id;
  end if;
 end if;
 if new.product_lines is not null then
  if exists (select 1 from jsonb_to_recordset(new.product_lines) as line(product_id uuid, quantity integer, unit_price numeric, name text) where line.quantity is null or line.quantity<1 or line.unit_price is null or line.unit_price<=0 or coalesce(btrim(line.name),'')='') then raise exception 'Revisa las cantidades, nombres y precios de los productos.'; end if;
  if new.product_amount is distinct from coalesce((select sum(round(line.quantity*line.unit_price,2)) from jsonb_to_recordset(new.product_lines) as line(quantity integer, unit_price numeric)),0) then raise exception 'El subtotal de productos no coincide.'; end if;
 end if;
 perform private.check_encounter_products(new.encounter_id,new.product_lines);
 perform private.stock_context('venta',null,new.patient_id);
 for item in select product_id,sum(quantity) as quantity from (
  select line.product_id,line.quantity from jsonb_to_recordset(coalesce(new.product_lines,'[]')) as line(product_id uuid,quantity integer,from_encounter boolean) where line.from_encounter is not true
  union all select new.inventory_product_at_sale,new.service_quantity) tracked where product_id is not null group by product_id order by product_id
 loop
  update public.sale_products set stock_qty=(stock_qty-item.quantity)::integer,updated_at=now() where id=item.product_id and active and stock_qty>=item.quantity and (expires_on is null or expires_on>=new.paid_on);
  if not found then raise exception 'Un producto está vencido, inactivo o no tiene stock suficiente. Actualiza Cobros.'; end if;
 end loop;
 return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.void_payment(p_id uuid, p_reason text, p_restore_supplies boolean DEFAULT false)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
    p public.payments%rowtype;
    item record;
begin
    if public.is_admin() is not true then
        raise exception 'Solo un administrador puede anular cobros.';
    end if;
    if nullif(btrim(p_reason), '') is null then
        raise exception 'Elige el motivo de la anulación.';
    end if;
    select * into p from public.payments where id = p_id for update;
    if not found then raise exception 'El cobro no existe.'; end if;
    if p.voided_at is not null then raise exception 'El cobro ya estaba anulado. Actualiza la lista.'; end if;

    update public.payments
       set voided_at = now(), voided_by = auth.uid(), void_reason = btrim(p_reason)
     where id = p_id;

    -- Voiding the first row of a split payment voids its other parts too.
    update public.payments
       set voided_at = now(), voided_by = auth.uid(), void_reason = btrim(p_reason)
     where split_of = p_id and voided_at is null;

    update public.acct_expenses set deleted_at = now()
     where deleted_at is null
       and (payment_id = p_id or payment_id in (select id from public.payments where split_of = p_id));

    -- Retail products sold from inventory always return; clinical supplies only when asked.
    -- Products that came from the encounter return when they are removed there.
    perform private.stock_context('devolucion', null, p.patient_id);
    for item in
        select product_id, sum(quantity)::integer as quantity from (
            select line.product_id, line.quantity
              from jsonb_to_recordset(coalesce(p.product_lines, '[]')) as line(product_id uuid, quantity integer, from_encounter boolean)
             where line.from_encounter is not true
            union all
            select p.inventory_product_at_sale, p.service_quantity where p_restore_supplies
            union all
            select entry.inventory_product_id, entry.quantity
              from jsonb_to_recordset(case when p_restore_supplies then coalesce(p.service_lines, '[]') else '[]' end)
                   as entry(inventory_product_id uuid, quantity integer)
        ) returned
        where product_id is not null and quantity > 0
        group by product_id order by product_id
    loop
        update public.sale_products set stock_qty = stock_qty + item.quantity, updated_at = now()
         where id = item.product_id;
    end loop;
end;
$function$;

create or replace function public.change_sale_product_location(
    p_product_id uuid, p_destination text, p_quantity integer, p_move boolean
)
returns setof public.sale_products
language plpgsql
security invoker
set search_path = ''
as $$
declare
    source_product public.sale_products%rowtype;
    destination_product public.sale_products%rowtype;
    matches uuid[];
begin
    if not coalesce(public.is_admin(), false) then
        raise exception 'Se requiere acceso de administrador' using errcode = '42501';
    end if;
    if p_destination is null or p_destination not in ('piel_spa', 'divine_bliss')
        or p_quantity is null or p_quantity < 1 or p_move is null then
        raise exception 'Elige una sede de destino y una cantidad entera mayor que cero.';
    end if;

    perform private.stock_context('traslado', null, null);
    -- Serialize these operations, including the case where the destination has no row yet.
    perform pg_catalog.pg_advisory_xact_lock(261208, 1);
    select * into source_product from public.sale_products
    where id = p_product_id and active for update;
    if not found then raise exception 'El producto de origen ya no está disponible.'; end if;
    if source_product.location = p_destination then
        raise exception 'Elige una sede distinta a la de origen.';
    end if;
    if p_move and source_product.stock_qty < p_quantity then
        raise exception 'Solo quedan % unidades en el origen.', source_product.stock_qty;
    end if;

    select array_agg(p.id) into matches
    from public.sale_products p
    where p.active and p.location = p_destination
        and lower(btrim(p.brand)) = lower(btrim(source_product.brand))
        and case when nullif(btrim(source_product.sku), '') is not null then
            lower(btrim(p.sku)) = lower(btrim(source_product.sku))
        else
            nullif(btrim(p.sku), '') is null
            and lower(btrim(p.name)) = lower(btrim(source_product.name))
            and lower(btrim(coalesce(p.size, ''))) = lower(btrim(coalesce(source_product.size, '')))
        end;

    if cardinality(matches) > 1 then
        raise exception 'Hay varias fichas activas para este producto en el destino. Revisa esas fichas antes de mover stock.';
    end if;
    if matches is not null then
        if not p_move then raise exception 'Ya existe una ficha activa en esa sede. Edita su stock o usa Mover stock.'; end if;
        select * into destination_product from public.sale_products
        where id = matches[1] and active and location = p_destination for update;
        if not found then raise exception 'La ficha de destino cambió. Intenta de nuevo.'; end if;
        if destination_product.stock_qty > 0 and
            (destination_product.lot is distinct from source_product.lot
                or destination_product.expires_on is distinct from source_product.expires_on) then
            raise exception 'El lote o vencimiento difiere en el destino. Conserva las unidades en fichas separadas.';
        end if;
        update public.sale_products set
            stock_qty = stock_qty + p_quantity,
            lot = source_product.lot,
            expires_on = source_product.expires_on,
            updated_at = now()
        where id = destination_product.id returning * into destination_product;
    else
        insert into public.sale_products (
            catalog_id, brand, name, size, category, sku, supplier, cost, suggested_price, sale_price,
            promo_price, promo_percent, stock_qty, min_stock, expires_on, lot, sales_taxable, notes, location, created_by
        ) values (
            source_product.catalog_id, source_product.brand, source_product.name, source_product.size, source_product.category,
            source_product.sku, source_product.supplier, source_product.cost, source_product.suggested_price, source_product.sale_price,
            source_product.promo_price, source_product.promo_percent, p_quantity, source_product.min_stock,
            case when p_move then source_product.expires_on end,
            case when p_move then source_product.lot end, source_product.sales_taxable, source_product.notes, p_destination, auth.uid()
        ) returning * into destination_product;
    end if;

    if p_move then
        update public.sale_products set stock_qty = stock_qty - p_quantity, updated_at = now()
        where id = source_product.id returning * into source_product;
        return next source_product;
    end if;
    return next destination_product;
end;
$$;

notify pgrst, 'reload schema';
commit;
