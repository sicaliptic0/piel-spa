-- Cobros phase 3a: one checkout paid with several methods, or only in part.
--   * The checkout is registered as today (register_checkout validates every amount),
--     then each encounter row is split by tender: the first tender keeps the row,
--     every other tender gets a sibling row (split_of = the first row).
--   * charge_total on the first row = what the encounter owes (services, products and
--     taxes, without card surcharge or tip). Less than that paid = balance pending.
--   * pay_encounter_balance() adds a later installment as another sibling row.
-- Money stays one row per method and date, so Contabilidad, taxes and the Chase
-- reconciliation keep working by row.
begin;

alter table public.payments
    add column if not exists split_of uuid references public.payments (id),
    add column if not exists charge_total numeric(12, 2) check (charge_total >= 0);
create index if not exists payments_split_of_idx on public.payments (split_of);

-- Siblings share the checkout and its position.
alter table public.payments drop constraint if exists payments_checkout_position_unique;
create unique index if not exists payments_checkout_position_unique
    on public.payments (checkout_id, checkout_position) where split_of is null;

-- Siblings are parts of a row already validated on insert.
drop trigger if exists payments_quantity_checkout on public.payments;
create trigger payments_quantity_checkout before insert on public.payments
for each row when (new.service_lines is null and new.split_of is null) execute function public.validate_quantity_checkout();
drop trigger if exists payments_multi_service_checkout on public.payments;
create trigger payments_multi_service_checkout before insert on public.payments
for each row when (new.service_lines is not null and new.split_of is null) execute function public.validate_multi_service_checkout();

-- One part of a row: every money field scaled to `share` (of base = total - surcharge - tip).
create or replace function private.payment_part(r public.payments, share numeric)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare
    base numeric := r.total - r.surcharge - r.tip_amount;
    f numeric;
    disc numeric; svc numeric; prod numeric; stax numeric; ptax numeric; residual numeric;
begin
    if base <= 0 then
        return jsonb_build_object('amount', 0, 'discount', 0, 'product_amount', r.product_amount, 'service_tax', 0, 'product_tax', 0, 'tax', 0);
    end if;
    f := share / base;
    disc := round(r.discount * f, 2);
    svc := round((r.amount - r.discount) * f, 2);
    prod := round(coalesce(r.product_amount, 0) * f, 2);
    stax := round(coalesce(r.service_tax, 0) * f, 2);
    ptax := round(coalesce(r.product_tax, 0) * f, 2);
    residual := share - (svc + prod + stax + ptax);
    if svc > 0 or prod = 0 then svc := svc + residual; else prod := prod + residual; end if;
    return jsonb_build_object(
        'amount', svc + disc, 'discount', disc,
        'product_amount', case when r.product_amount is null and prod = 0 then null else prod end,
        'service_tax', stax, 'product_tax', ptax, 'tax', stax + ptax)
        || case when r.service_lines is null then '{}'::jsonb else jsonb_build_object('service_lines', (
            select coalesce(jsonb_agg(line || jsonb_build_object(
                'amount', round(coalesce((line->>'amount')::numeric, 0) * f, 2),
                'discount', round(coalesce((line->>'discount')::numeric, 0) * f, 2),
                'share', round(f, 6))), '[]'::jsonb)
            from jsonb_array_elements(r.service_lines) line)) end;
end;
$$;

-- Writes one tender's part of a row: in place for the first tender, as a sibling otherwise.
create or replace function private.write_payment_part(
    r public.payments, share numeric, in_place boolean, t jsonb, sur numeric, tip numeric, fee numeric,
    paid_on date, processor text
) returns uuid language plpgsql security invoker set search_path = '' as $$
declare
    part jsonb := private.payment_part(r, share);
    card boolean := t->>'method' in ('credit', 'debit');
    row_id uuid;
    changes jsonb;
begin
    changes := part || jsonb_build_object(
        'method', t->>'method', 'paid_on', paid_on,
        'surcharge', sur, 'tip_amount', tip, 'total', share + sur + tip, 'processor_fee', fee,
        'card_last4', case when card then t->>'last4' end, 'card_receipt', case when card then t->>'receipt' end,
        'processor_channel', case when card then t->>'channel' end,
        'processor_rate', case when card then (t->>'rate')::numeric end,
        'processor_fixed_charge', case when card then (t->>'fixed')::numeric end,
        'reconciled_at', null, 'created_by', auth.uid());
    if in_place then
        update public.payments p set
            amount = (changes->>'amount')::numeric, discount = (changes->>'discount')::numeric,
            product_amount = (changes->>'product_amount')::numeric,
            service_tax = (changes->>'service_tax')::numeric, product_tax = (changes->>'product_tax')::numeric,
            tax = (changes->>'tax')::numeric,
            service_lines = case when changes ? 'service_lines' then changes->'service_lines' else p.service_lines end,
            method = changes->>'method', surcharge = sur, tip_amount = tip, total = share + sur + tip, processor_fee = fee,
            card_last4 = changes->>'card_last4', card_receipt = changes->>'card_receipt',
            processor_channel = changes->>'processor_channel', processor_rate = (changes->>'processor_rate')::numeric,
            processor_fixed_charge = (changes->>'processor_fixed_charge')::numeric
        where p.id = r.id;
        row_id := r.id;
    else
        insert into public.payments
        select (jsonb_populate_record(null::public.payments, to_jsonb(r) || changes || jsonb_build_object(
            'id', gen_random_uuid(), 'split_of', r.id, 'charge_total', null, 'created_at', now(),
            'product_lines', '[]'::jsonb, 'product_id', null, 'product_qty', null, 'inventory_product_at_sale', null,
            'friend_coupon', false, 'correction_history', '[]'::jsonb, 'original_total', null,
            'voided_at', null, 'voided_by', null, 'void_reason', null))).*
        returning id into row_id;
    end if;
    if fee > 0 then
        insert into public.acct_expenses (
            spent_on, description, vendor, category, ledger, amount, account, paid_by, reimb_status, note, payment_id, source, created_by
        ) values (
            paid_on, 'Comisión ' || processor || ', cobro a ' || r.patient_name, processor,
            'Comisiones bancarias y de tarjeta', r.ledger, fee, 'Débito Chase Business', 'LLC',
            'No aplica (pagó la LLC)', 'Automático desde Cobros. Comisión estimada.', row_id, 'cobros', auth.uid()
        );
    end if;
    return row_id;
end;
$$;
revoke all on function private.payment_part(public.payments, numeric) from public, anon;
revoke all on function private.write_payment_part(public.payments, numeric, boolean, jsonb, numeric, numeric, numeric, date, text) from public, anon;
grant usage on schema private to authenticated;
grant execute on function private.payment_part(public.payments, numeric) to authenticated;
grant execute on function private.write_payment_part(public.payments, numeric, boolean, jsonb, numeric, numeric, numeric, date, text) to authenticated;

create or replace function private.check_tender(t jsonb, first boolean)
returns void language plpgsql immutable set search_path = '' as $$
declare
    card boolean := t->>'method' in ('credit', 'debit');
    num text := '^[0-9]+([.][0-9]{1,2})?$';
begin
    if jsonb_typeof(t) <> 'object' or t->>'method' is null
        or t->>'method' not in ('cash', 'zelle', 'transfer', 'debit', 'credit', 'cherry', 'check', 'other')
        or coalesce(t->>'base', '') !~ num or (t->>'base')::numeric <= 0
        or coalesce(t->>'surcharge', '0') !~ num or coalesce(t->>'tip', '0') !~ num or coalesce(t->>'fee', '0') !~ num
        or (not card and (coalesce((t->>'surcharge')::numeric, 0) > 0 or coalesce((t->>'fee')::numeric, 0) > 0))
        or (not first and coalesce((t->>'tip')::numeric, 0) > 0)
        or (card and (t->>'channel' not in ('in_person', 'online', 'manual') or (t->>'rate') is null or (t->>'fixed') is null)) then
        raise exception 'Revisa los métodos y montos del pago dividido.';
    end if;
end;
$$;

create or replace function public.register_checkout_split(
    p_checkout uuid, p_lines jsonb, p_paid_on date, p_ledger text, p_tenders jsonb, p_processor text
) returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
    encs public.payments[];
    r public.payments;
    t jsonb;
    n_tenders integer;
    grand numeric;
    paying numeric;
    ti integer; ri integer;
    share numeric; given numeric; sur numeric; fee numeric; tip numeric;
    sur_given numeric; fee_given numeric;
begin
    if public.is_admin() is not true then
        raise exception 'Solo un administrador puede registrar cobros.';
    end if;
    n_tenders := jsonb_array_length(p_tenders);
    if jsonb_typeof(p_tenders) <> 'array' or n_tenders not between 1 and 4 then
        raise exception 'Usa entre 1 y 4 métodos de pago.';
    end if;
    for ti in 0 .. n_tenders - 1 loop
        perform private.check_tender(p_tenders->ti, ti = 0);
    end loop;
    if exists (select 1 from jsonb_array_elements(p_lines) e
               where coalesce((e->>'surcharge')::numeric, 0) <> 0 or coalesce((e->>'tip_amount')::numeric, 0) <> 0
                  or e->>'package_sessions' is not null) then
        raise exception 'El pago dividido no admite paquetes, y el recargo y la propina van por método.';
    end if;
    if exists (select 1 from public.payments where checkout_id = p_checkout) then
        return;
    end if;

    perform public.register_checkout(p_checkout, p_lines, p_paid_on, p_tenders->0->>'method', p_ledger, null, null, 0, p_processor);
    select array_agg(p order by p.checkout_position) into encs from public.payments p where p.checkout_id = p_checkout;
    select sum(x.total) into grand from unnest(encs) x;
    select sum((e->>'base')::numeric) into paying from jsonb_array_elements(p_tenders) e;
    if paying > grand then
        raise exception 'Los métodos suman % y el cobro es de %.', paying, grand;
    end if;
    if paying < grand and exists (select 1 from unnest(encs) x where x.encounter_id is null) then
        raise exception 'Para dejar saldo pendiente, cada parte del cobro debe tener su encuentro.';
    end if;
    update public.payments p set charge_total = p.total where p.checkout_id = p_checkout;

    -- Each tender is spread over the encounters in proportion to what each owes.
    for ti in 0 .. n_tenders - 1 loop
        t := p_tenders->ti;
        given := 0; sur_given := 0; fee_given := 0;
        for ri in 1 .. array_length(encs, 1) loop
            r := encs[ri];
            if ri = array_length(encs, 1) then
                share := (t->>'base')::numeric - given;
                sur := coalesce((t->>'surcharge')::numeric, 0) - sur_given;
                fee := coalesce((t->>'fee')::numeric, 0) - fee_given;
            else
                share := round((t->>'base')::numeric * r.total / grand, 2);
                sur := round(coalesce((t->>'surcharge')::numeric, 0) * r.total / grand, 2);
                fee := round(coalesce((t->>'fee')::numeric, 0) * r.total / grand, 2);
            end if;
            given := given + share; sur_given := sur_given + sur; fee_given := fee_given + fee;
            tip := case when ri = 1 then coalesce((t->>'tip')::numeric, 0) else 0 end;
            if share <= 0 and tip = 0 then continue; end if;
            perform private.write_payment_part(r, share, ti = 0, t, sur, tip, fee, p_paid_on, p_processor);
        end loop;
    end loop;
end;
$$;
revoke all on function public.register_checkout_split(uuid, jsonb, date, text, jsonb, text) from public, anon;
grant execute on function public.register_checkout_split(uuid, jsonb, date, text, jsonb, text) to authenticated;

-- What an encounter still owes: charge_total of its first rows minus what all its parts covered.
create or replace function public.encounter_balance(p_encounter uuid)
returns numeric language sql stable security invoker set search_path = '' as $$
    select coalesce(sum(p.charge_total), 0)
         - coalesce(sum(p.total - p.surcharge - p.tip_amount) filter (where p.charge_total is not null or p.split_of is not null), 0)
    from public.payments p
    where p.encounter_id = p_encounter and p.voided_at is null;
$$;
grant execute on function public.encounter_balance(uuid) to authenticated;

-- A later installment of an encounter's balance.
create or replace function public.pay_encounter_balance(p_encounter uuid, p_paid_on date, p_tender jsonb, p_processor text)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
    root public.payments%rowtype;
    balance numeric;
begin
    if public.is_admin() is not true then
        raise exception 'Solo un administrador puede registrar cobros.';
    end if;
    perform private.check_tender(p_tender, true);
    perform pg_advisory_xact_lock(hashtextextended(p_encounter::text, 3192));
    select * into root from public.payments
     where encounter_id = p_encounter and voided_at is null and charge_total is not null
     order by created_at limit 1 for update;
    if not found then raise exception 'Este encuentro no tiene un cobro con saldo pendiente.'; end if;
    balance := public.encounter_balance(p_encounter);
    if (p_tender->>'base')::numeric > balance then
        raise exception 'El saldo pendiente es %.', balance;
    end if;
    perform private.write_payment_part(root, (p_tender->>'base')::numeric, false, p_tender,
        coalesce((p_tender->>'surcharge')::numeric, 0), coalesce((p_tender->>'tip')::numeric, 0),
        coalesce((p_tender->>'fee')::numeric, 0), p_paid_on, p_processor);
end;
$$;
revoke all on function public.pay_encounter_balance(uuid, date, jsonb, text) from public, anon;
grant execute on function public.pay_encounter_balance(uuid, date, jsonb, text) to authenticated;

create or replace function public.void_payment(p_id uuid, p_reason text, p_restore_supplies boolean default false)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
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
    for item in
        select product_id, sum(quantity)::integer as quantity from (
            select line.product_id, line.quantity
              from jsonb_to_recordset(coalesce(p.product_lines, '[]')) as line(product_id uuid, quantity integer)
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
$$;
revoke all on function public.void_payment(uuid, text, boolean) from public, anon;
grant execute on function public.void_payment(uuid, text, boolean) to authenticated;

notify pgrst, 'reload schema';
commit;
