begin;

alter table public.payments
    add column tip_amount numeric(10, 2) not null default 0 check (tip_amount >= 0),
    add column checkout_id uuid,
    add column checkout_position integer,
    add column checkout_size integer,
    add constraint payments_checkout_position_check
        check ((checkout_id is null and checkout_position is null and checkout_size is null)
            or (checkout_id is not null and checkout_position is not null and checkout_size is not null
                and checkout_position between 1 and checkout_size and checkout_size between 1 and 20)),
    add constraint payments_checkout_position_unique unique (checkout_id, checkout_position);

create function public.register_checkout(
    p_checkout uuid, p_lines jsonb, p_paid_on date, p_method text, p_ledger text,
    p_last4 text, p_receipt text, p_fee numeric, p_processor text
) returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
    line public.payments%rowtype;
    item jsonb;
    encounter uuid;
    inserted_id uuid;
    line_number integer := 0;
    size integer;
    grand_total numeric;
    cumulative numeric := 0;
    fee_share numeric;
    applied_fee numeric := 0;
begin
    if public.is_admin() is not true then
        raise exception 'Solo un administrador puede registrar cobros.';
    end if;
    if p_checkout is null or jsonb_typeof(p_lines) is distinct from 'array' or p_paid_on is null
        or p_fee is null or p_fee < 0 or p_fee > 99999999.99 or p_fee <> round(p_fee, 2)
        or (p_fee > 0 and (p_method not in ('credit', 'debit') or nullif(btrim(p_processor), '') is null)) then
        raise exception 'Revisa los datos del cobro.';
    end if;
    size := jsonb_array_length(p_lines);
    if size not between 1 and 20 or exists (
        select 1 from jsonb_array_elements(p_lines) entry where jsonb_typeof(entry) <> 'object'
    ) then
        raise exception 'Selecciona entre 1 y 20 encuentros.';
    end if;

    perform pg_advisory_xact_lock(hashtextextended(p_checkout::text, 3191));
    if exists (select 1 from public.payments where checkout_id = p_checkout) then
        return;
    end if;

    -- Lock in a consistent order so two checkouts cannot claim the same pending encounter.
    for encounter in select distinct (entry->>'encounter_id')::uuid from jsonb_array_elements(p_lines) entry
        where entry->>'encounter_id' is not null order by 1
    loop
        perform pg_advisory_xact_lock(hashtextextended(encounter::text, 3192));
    end loop;
    if size > 1 and (
        (select count(distinct entry->>'encounter_id') from jsonb_array_elements(p_lines) entry) <> size
        or exists (select 1 from jsonb_array_elements(p_lines) entry
            join public.payments p on p.encounter_id = (entry->>'encounter_id')::uuid where p.voided_at is null)
    ) then
        raise exception 'El cobro conjunto contiene un encuentro repetido o que ya está pagado.';
    end if;

    select sum((entry->>'total')::numeric) into grand_total from jsonb_array_elements(p_lines) entry;
    if grand_total is null or grand_total < 0 or grand_total > 99999999.99 or (grand_total = 0 and p_fee > 0) then
        raise exception 'El total del cobro no es válido.';
    end if;

    for item in select value from jsonb_array_elements(p_lines)
    loop
        line_number := line_number + 1;
        line := jsonb_populate_record(null::public.payments, item);
        if line.tip_amount is null or line.tip_amount < 0 or (line_number > 1 and line.tip_amount <> 0)
            or line.tax is distinct from line.service_tax + line.product_tax
            or line.total is null or line.total < 0
            or line.total is distinct from line.amount - line.discount + line.product_amount + line.tax + line.surcharge + line.tip_amount
            or (line.encounter_id is not null and not exists (
                select 1 from public.clinical_history h where h.id = line.encounter_id and h.patient_id = line.patient_id
            )) then
            raise exception 'Revisa los importes y el paciente de cada encuentro.';
        end if;
        cumulative := cumulative + line.total;
        fee_share := case when grand_total = 0 then 0 else round(p_fee * cumulative / grand_total, 2) - applied_fee end;
        applied_fee := applied_fee + fee_share;
        insert into public.payments (
            category, ledger, service_tax, service_desc, service_catalog_code, package_sessions, package_unit_price,
            service_lines, service_quantity, unit_price_at_sale, discount_detail, product_desc, product_lines, product_id,
            product_qty, product_amount, product_tax, surcharge, processor_fee, card_last4, card_receipt, patient_id,
            patient_name, buyer_phone, encounter_id, visit_date, paid_on, method, amount, discount, friend_coupon, tax_rate,
            tax, total, tip_amount, checkout_id, checkout_position, checkout_size, created_by
        ) values (
            line.category, p_ledger, line.service_tax, line.service_desc, line.service_catalog_code, line.package_sessions, line.package_unit_price,
            line.service_lines, line.service_quantity, line.unit_price_at_sale, line.discount_detail, line.product_desc, line.product_lines, line.product_id,
            line.product_qty, line.product_amount, line.product_tax, line.surcharge, fee_share, p_last4, p_receipt, line.patient_id,
            line.patient_name, line.buyer_phone, line.encounter_id, line.visit_date, p_paid_on, p_method, line.amount, line.discount, line.friend_coupon,
            line.tax_rate, line.tax, line.total, line.tip_amount, p_checkout, line_number, size, auth.uid()
        ) returning id into inserted_id;

        if fee_share > 0 then
            insert into public.acct_expenses (
                spent_on, description, vendor, category, ledger, amount, account, paid_by, reimb_status, note, payment_id, source, created_by
            ) values (
                p_paid_on, 'Comisión ' || p_processor || ', cobro a ' || line.patient_name, p_processor,
                'Comisiones bancarias y de tarjeta', p_ledger, fee_share, 'Débito Chase Business', 'LLC',
                'No aplica (pagó la LLC)', 'Automático desde Cobros. Comisión estimada.', inserted_id, 'cobros', auth.uid()
            );
        end if;
    end loop;
end;
$$;

revoke all on function public.register_checkout(uuid, jsonb, date, text, text, text, text, numeric, text) from public, anon;
grant execute on function public.register_checkout(uuid, jsonb, date, text, text, text, text, numeric, text) to authenticated;

do $$
declare
    definition text := pg_get_functiondef('public.accounting_export(text)'::regprocedure);
    original_income constant text := 'from public.acct_income i where i.deleted_at is null';
    payment_income constant text := 'from public.payments p left join public.sale_services svc';
begin
    if position(original_income in definition) = 0 or position(payment_income in definition) = 0 then
        raise exception 'Unexpected accounting_export definition';
    end if;
    definition := replace(definition, original_income,
        ', 0::numeric as propina, null::uuid as cobro_conjunto ' || original_income);
    definition := replace(definition, payment_income, ', p.tip_amount, p.checkout_id ' || payment_income);
    execute definition;
end;
$$;

notify pgrst, 'reload schema';
commit;
