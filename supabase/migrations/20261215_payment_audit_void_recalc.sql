-- Cobros, control phase 1:
--   * payment_audit: every update or delete of a payment is kept (who, when, before, after),
--     including direct edits, so admins can still fix anything and nothing is lost.
--   * void_payment(): voids a payment with a reason, in one transaction with its card-fee
--     expense and the retail stock it sold (optionally the clinical supplies too).
--   * correct_payment(): a new total re-splits services, products, taxes and surcharge in
--     proportion and recomputes the card fee and its expense. product_lines keep what was
--     sold at list price; product_amount holds the corrected product subtotal.
begin;

alter table public.payments
    add column if not exists void_reason text;

create table if not exists public.payment_audit (
    id bigint generated always as identity primary key,
    payment_id uuid not null,
    action text not null check (action in ('update', 'delete')),
    at timestamptz not null default now(),
    by uuid default auth.uid(),
    old_row jsonb not null,
    new_row jsonb
);
create index if not exists payment_audit_payment_idx on public.payment_audit (payment_id, at desc);
alter table public.payment_audit enable row level security;
drop policy if exists "admin_read_payment_audit" on public.payment_audit;
create policy "admin_read_payment_audit" on public.payment_audit
    for select to authenticated using (public.is_admin());
revoke insert, update, delete on public.payment_audit from anon, authenticated;

create or replace function private.log_payment_change()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
    if tg_op = 'DELETE' then
        insert into public.payment_audit (payment_id, action, old_row) values (old.id, 'delete', to_jsonb(old));
        return old;
    end if;
    if to_jsonb(old) is distinct from to_jsonb(new) then
        insert into public.payment_audit (payment_id, action, old_row, new_row)
        values (new.id, 'update', to_jsonb(old), to_jsonb(new));
    end if;
    return new;
end;
$$;
revoke all on function private.log_payment_change() from public, anon, authenticated;

drop trigger if exists payments_audit on public.payments;
create trigger payments_audit after update or delete on public.payments
for each row execute function private.log_payment_change();

-- Void: payment, fee expense and stock together, or nothing.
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

    update public.acct_expenses set deleted_at = now()
     where payment_id = p_id and deleted_at is null;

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

-- Correction with recalculation.
drop function if exists public.correct_payment(uuid, integer, numeric, text, date, text, text);
create function public.correct_payment(
    p_id uuid, p_revision integer, p_total numeric, p_method text, p_paid_on date,
    p_notes text, p_reason text
) returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
    prev public.payments%rowtype;
    rates public.acct_settings%rowtype;
    changed boolean;
    old_pre numeric; new_pre numeric; k numeric;
    svc_net numeric; prod_net numeric; svc_net2 numeric; prod_net2 numeric;
    stax numeric; ptax numeric; sur numeric; residual numeric;
    new_amount numeric; new_discount numeric;
    is_card boolean; channel text; rate numeric; fixed numeric; fee numeric;
begin
    if public.is_admin() is not true then
        raise exception 'Solo un administrador puede corregir cobros.';
    end if;
    select * into prev from public.payments where id = p_id and voided_at is null for update;
    if not found or jsonb_array_length(prev.correction_history) is distinct from p_revision then
        raise exception 'El cobro cambió o fue anulado. Vuelve a abrirlo.';
    end if;
    if p_total is null or p_total < 0 or p_total > 99999999.99 or p_total <> round(p_total, 2)
        or p_method is null or p_paid_on is null then
        raise exception 'Revisa el total, el método y la fecha.';
    end if;
    changed := (prev.total, prev.method, prev.paid_on) is distinct from (p_total, p_method, p_paid_on);
    if changed and nullif(btrim(p_reason), '') is null then
        raise exception 'Escribe el motivo de la corrección.';
    end if;
    if not changed and prev.notes is not distinct from p_notes then
        return;
    end if;
    if p_total < prev.tip_amount then
        raise exception 'El total no puede ser menor que la propina (%).', prev.tip_amount;
    end if;

    -- Re-split everything except the tip in proportion to the new total.
    svc_net := prev.amount - prev.discount;
    prod_net := coalesce(prev.product_amount, 0);
    old_pre := prev.total - prev.tip_amount;
    new_pre := p_total - prev.tip_amount;
    if p_total <> prev.total then
        if old_pre <= 0 then
            raise exception 'Este cobro no tiene importe que repartir. Anúlalo y regístralo de nuevo.';
        end if;
        k := new_pre / old_pre;
        svc_net2 := round(svc_net * k, 2);
        prod_net2 := round(prod_net * k, 2);
        stax := round(coalesce(prev.service_tax, 0) * k, 2);
        ptax := round(coalesce(prev.product_tax, 0) * k, 2);
        sur := round(coalesce(prev.surcharge, 0) * k, 2);
        residual := new_pre - (svc_net2 + prod_net2 + stax + ptax + sur);
        if svc_net2 > 0 or prod_net2 = 0 then svc_net2 := svc_net2 + residual;
        else prod_net2 := prod_net2 + residual; end if;
        -- A raise above the list price becomes the new service amount; a cut is a discount.
        new_amount := greatest(prev.amount, svc_net2);
        new_discount := new_amount - svc_net2;
    else
        svc_net2 := svc_net; prod_net2 := prod_net;
        stax := coalesce(prev.service_tax, 0); ptax := coalesce(prev.product_tax, 0); sur := coalesce(prev.surcharge, 0);
        new_amount := prev.amount; new_discount := prev.discount;
    end if;

    -- Card fee: same channel and rates as the sale; a share of the group fee when grouped.
    select * into rates from public.acct_settings where id = 1;
    is_card := p_method in ('credit', 'debit');
    if is_card then
        channel := coalesce(prev.processor_channel, 'in_person');
        rate := coalesce(prev.processor_rate, rates.fee_pct);
        fixed := coalesce(prev.processor_fixed_charge, rates.fee_fixed);
        if coalesce(prev.checkout_size, 1) > 1 and prev.total > 0 and prev.method in ('credit', 'debit') then
            fee := round(coalesce(prev.processor_fee, 0) * p_total / prev.total, 2);
        else
            fee := case when p_total > 0 then round(p_total * rate, 2) + fixed else 0 end;
        end if;
    else
        channel := null; rate := null; fixed := null;
        fee := case when p_method = 'cherry' then prev.processor_fee else 0 end;
    end if;

    update public.payments
       set total = p_total, method = p_method, paid_on = p_paid_on, notes = p_notes,
           amount = new_amount, discount = new_discount,
           product_amount = case when prev.product_amount is null and prod_net2 = 0 then null else prod_net2 end,
           service_tax = stax, product_tax = ptax, tax = stax + ptax, surcharge = sur,
           processor_fee = fee, processor_channel = channel, processor_rate = rate, processor_fixed_charge = fixed,
           original_total = case when prev.total <> p_total then coalesce(prev.original_total, prev.total)
                                 else prev.original_total end,
           reconciled_at = case when changed then null else prev.reconciled_at end,
           correction_history = prev.correction_history || jsonb_build_array(jsonb_build_object(
               'at', now(), 'by', auth.uid(), 'reason', nullif(btrim(p_reason), ''),
               'old_total', prev.total, 'total', p_total,
               'old_method', prev.method, 'method', p_method,
               'old_date', prev.paid_on, 'date', p_paid_on,
               'old_notes', prev.notes, 'notes', p_notes,
               'old_tax', prev.tax, 'tax', stax + ptax,
               'old_fee', prev.processor_fee, 'fee', fee))
     where id = p_id;

    -- Keep the automatic fee expense in step.
    if fee > 0 and p_method <> 'cherry' then
        update public.acct_expenses set amount = fee, spent_on = p_paid_on,
               note = 'Automático desde Cobros. Comisión estimada (recalculada).'
         where payment_id = p_id and source = 'cobros' and deleted_at is null;
        if not found then
            insert into public.acct_expenses (
                spent_on, description, vendor, category, ledger, amount, account, paid_by, reimb_status, note, payment_id, source, created_by
            ) values (
                p_paid_on, 'Comisión ' || coalesce(rates.processor, 'tarjeta') || ', cobro a ' || prev.patient_name,
                coalesce(rates.processor, 'Chase QuickAccept'), 'Comisiones bancarias y de tarjeta', prev.ledger, fee,
                'Débito Chase Business', 'LLC', 'No aplica (pagó la LLC)', 'Automático desde Cobros. Comisión estimada (recalculada).',
                p_id, 'cobros', auth.uid()
            );
        end if;
    elsif p_method <> 'cherry' then
        update public.acct_expenses set deleted_at = now()
         where payment_id = p_id and source = 'cobros' and deleted_at is null;
    else
        update public.acct_expenses set spent_on = p_paid_on
         where payment_id = p_id and source = 'cobros' and deleted_at is null;
    end if;
end;
$$;
revoke all on function public.correct_payment(uuid, integer, numeric, text, date, text, text) from public, anon;
grant execute on function public.correct_payment(uuid, integer, numeric, text, date, text, text) to authenticated;

notify pgrst, 'reload schema';
commit;
