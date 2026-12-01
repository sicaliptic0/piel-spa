begin;

alter table public.payments
    add column original_total numeric(10, 2),
    add column correction_history jsonb not null default '[]'::jsonb;

create function public.correct_payment(
    p_id uuid, p_revision integer, p_total numeric, p_method text, p_paid_on date,
    p_notes text, p_reason text
) returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
    previous public.payments%rowtype;
    changed boolean;
begin
    if public.is_admin() is not true then
        raise exception 'Solo un administrador puede corregir cobros.';
    end if;
    select * into previous from public.payments where id = p_id and voided_at is null for update;
    if not found or jsonb_array_length(previous.correction_history) is distinct from p_revision then
        raise exception 'El cobro cambió o fue anulado. Vuelve a abrirlo.';
    end if;
    if p_total is null or p_total < 0 or p_total > 99999999.99 or p_total <> round(p_total, 2)
        or p_method is null or p_paid_on is null then
        raise exception 'Revisa el total, el método y la fecha.';
    end if;
    changed := (previous.total, previous.method, previous.paid_on) is distinct from (p_total, p_method, p_paid_on);
    if changed and nullif(btrim(p_reason), '') is null then
        raise exception 'Escribe el motivo de la corrección.';
    end if;
    if not changed and previous.notes is not distinct from p_notes then
        return;
    end if;
    update public.payments
       set total = p_total, method = p_method, paid_on = p_paid_on, notes = p_notes,
           original_total = case when previous.total <> p_total then coalesce(previous.original_total, previous.total)
                                 else previous.original_total end,
           reconciled_at = case when changed then null else previous.reconciled_at end,
           correction_history = previous.correction_history || jsonb_build_array(jsonb_build_object(
               'at', now(), 'by', auth.uid(), 'reason', nullif(btrim(p_reason), ''),
               'old_total', previous.total, 'total', p_total,
               'old_method', previous.method, 'method', p_method,
               'old_date', previous.paid_on, 'date', p_paid_on,
               'old_notes', previous.notes, 'notes', p_notes))
     where id = p_id;

    if previous.paid_on <> p_paid_on then
        update public.acct_expenses set spent_on = p_paid_on
         where payment_id = p_id and source = 'cobros' and deleted_at is null;
    end if;
end;
$$;

revoke all on function public.correct_payment(uuid, integer, numeric, text, date, text, text) from public, anon;
grant execute on function public.correct_payment(uuid, integer, numeric, text, date, text, text) to authenticated;

alter table public.acct_expenses
    drop constraint acct_expenses_paid_by_check,
    add constraint acct_expenses_paid_by_check
        check (paid_by in ('LLC', 'Freddy LLC', 'Samuel LLC', 'Freddy', 'Samuel', 'Ambos (50/50)', 'Otra persona', 'Sin dato')),
    drop constraint acct_expenses_reimb_status_check,
    add constraint acct_expenses_reimb_status_check
        check (reimb_status in ('Pendiente', 'Parcial', 'Reembolsado', 'Aportado como capital', 'No aplica (pagó la LLC)', 'Sin dato',
                                'Deuda pendiente', 'Deuda pagada parcialmente', 'Deuda pagada')),
    drop constraint acct_expenses_partial_reimbursement_check,
    add constraint acct_expenses_partial_reimbursement_check
        check (case when reimb_status in ('Parcial', 'Deuda pagada parcialmente') then
            reimbursed_amount is not null and reimbursed_amount > 0 and reimbursed_amount < amount and reimbursed_on is not null
        else reimbursed_amount is null end),
    add constraint acct_expenses_business_debt_check
        check (reimb_status not in ('Deuda pendiente', 'Deuda pagada parcialmente', 'Deuda pagada')
               or (ledger = 'LLC' and paid_by in ('LLC', 'Freddy LLC', 'Samuel LLC'))),
    add constraint acct_expenses_debt_payment_source_check
        check (reimb_status not in ('Deuda pagada parcialmente', 'Deuda pagada')
               or (reimbursed_on is not null and nullif(btrim(reimbursement_funds), '') is not null));

alter table public.acct_recurring
    drop constraint acct_recurring_paid_by_check,
    add constraint acct_recurring_paid_by_check
        check (paid_by in ('LLC', 'Freddy LLC', 'Samuel LLC', 'Freddy', 'Samuel', 'Ambos (50/50)'));

alter table public.acct_partner_movements
    add column allocation_kind text,
    add column allocation_amount numeric(10, 2),
    add column allocation_detail text,
    add constraint acct_partner_movements_allocation_check check (
        (allocation_kind is null and allocation_amount is null and allocation_detail is null)
        or (kind = 'Aporte de capital' and allocation_kind is not null
            and allocation_kind in ('Pago de tarjeta LLC', 'Pago de otra deuda', 'Reembolso a socio')
            and allocation_amount is not null and allocation_amount > 0 and allocation_amount <= amount
            and nullif(btrim(allocation_detail), '') is not null)
    );

do $$
declare
    definition text := pg_get_functiondef('private.acct_generate_recurring_core()'::regprocedure);
    marker constant text := 'then ''No aplica (pagó la LLC)'' else ''Pendiente'' end';
begin
    if position(marker in definition) = 0 then
        raise exception 'Unexpected acct_generate_recurring definition';
    end if;
    execute replace(definition, marker,
        'then ''No aplica (pagó la LLC)'' when r.paid_by in (''Freddy LLC'', ''Samuel LLC'') then ''Deuda pendiente'' else ''Pendiente'' end');
end;
$$;

do $$
declare
    definition text := pg_get_functiondef('public.accounting_export(text)'::regprocedure);
    original_income constant text := 'from public.acct_income i where i.deleted_at is null';
    payment_income constant text := 'from public.payments p left join public.sale_services svc';
    movement constant text := '''confirmado'', m.confirmed,';
begin
    if position(original_income in definition) = 0 or position(payment_income in definition) = 0
        or position(movement in definition) = 0 then
        raise exception 'Unexpected accounting_export definition';
    end if;
    definition := replace(definition, original_income,
        ', null::numeric as total_original, 0::numeric as ajuste ' || original_income);
    definition := replace(definition, payment_income,
        ', p.original_total, coalesce(p.total - p.original_total, 0) ' || payment_income);
    definition := replace(definition, movement, movement ||
        ' ''destino'', m.allocation_kind, ''asignado'', m.allocation_amount, ''detalle'', m.allocation_detail,');
    execute definition;
end;
$$;

notify pgrst, 'reload schema';
commit;
