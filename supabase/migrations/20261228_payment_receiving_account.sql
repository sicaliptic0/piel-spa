-- Cuenta donde entró el dinero de cada cobro e ingreso.
--   * payments.receiving_account and acct_income.receiving_account: a name from the same list
--     as "Cuenta / tarjeta" in Gastos (acct_accounts), so Zelle to the LLC and Zelle to a
--     personal account stay apart. Empty on the rows saved before this change.
--   * register_checkout saves each line's account; in a split payment or a later installment
--     every tender brings its own (write_payment_part).
--   * accounting_export adds "cuenta" to income, for the "Ingresos · Sistema" tab.
begin;

alter table public.payments
    add column receiving_account text references public.acct_accounts (name) on update cascade;
alter table public.acct_income
    add column receiving_account text references public.acct_accounts (name) on update cascade;

create or replace function private.patch_once(definition text, marker text, replacement text, what text)
returns text language plpgsql immutable set search_path = '' as $$
begin
    if (length(definition) - length(replace(definition, marker, ''))) <> length(marker) then
        raise exception 'Unexpected % definition', what;
    end if;
    return replace(definition, marker, replacement);
end;
$$;

do $migration$
declare
    definition text;
begin
    -- One checkout: each line carries the account chosen in Cobros.
    definition := pg_get_functiondef('public.register_checkout(uuid, jsonb, date, text, text, text, text, numeric, text)'::regprocedure);
    if position('receiving_account' in definition) = 0 then
        definition := private.patch_once(definition,
            'created_by, processor_channel, processor_rate, processor_fixed_charge',
            'created_by, processor_channel, processor_rate, processor_fixed_charge, receiving_account', 'register_checkout');
        definition := private.patch_once(definition,
            'auth.uid(), line.processor_channel, line.processor_rate, line.processor_fixed_charge',
            'auth.uid(), line.processor_channel, line.processor_rate, line.processor_fixed_charge, nullif(btrim(line.receiving_account), '''')',
            'register_checkout');
        execute definition;
    end if;

    -- Split payments and later installments: the account comes with each tender.
    definition := pg_get_functiondef('private.write_payment_part(public.payments, numeric, boolean, jsonb, numeric, numeric, numeric, date, text)'::regprocedure);
    if position('receiving_account' in definition) = 0 then
        definition := private.patch_once(definition,
            '''reconciled_at'', null, ''created_by'', auth.uid());',
            '''reconciled_at'', null, ''created_by'', auth.uid(), ''receiving_account'', nullif(btrim(t->>''account''), ''''));',
            'write_payment_part');
        definition := private.patch_once(definition,
            'processor_fixed_charge = (changes->>''processor_fixed_charge'')::numeric',
            'processor_fixed_charge = (changes->>''processor_fixed_charge'')::numeric, receiving_account = changes->>''receiving_account''',
            'write_payment_part');
        execute definition;
    end if;

    -- Sheets export: "cuenta" for book income and for Cobros.
    definition := pg_get_functiondef('public.accounting_export(text)'::regprocedure);
    if position('receiving_account' in definition) = 0 then
        definition := private.patch_once(definition,
            'null::uuid as cobro_conjunto',
            'null::uuid as cobro_conjunto, i.receiving_account as cuenta', 'accounting_export');
        definition := private.patch_once(definition,
            'p.tip_amount, p.checkout_id',
            'p.tip_amount, p.checkout_id, p.receiving_account', 'accounting_export');
        execute definition;
    end if;
end;
$migration$;

drop function private.patch_once(text, text, text, text);

notify pgrst, 'reload schema';
commit;
