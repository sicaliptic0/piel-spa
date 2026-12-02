begin;

alter table public.acct_settings
    alter column tax_products type numeric(8, 6),
    alter column tax_products set default 0.08875;

-- Restore the intended NYC rate where the previous column rounded it to 8.88%.
update public.acct_settings
set tax_products = 0.08875, updated_at = now()
where id = 1 and tax_products = 0.0888;

alter table public.payments
    add column processor_channel text,
    add column processor_rate numeric(8, 6),
    add column processor_fixed_charge numeric(10, 2),
    add constraint payments_processor_pricing_check check (
        (processor_channel is null and processor_rate is null and processor_fixed_charge is null)
        or (processor_channel is not null and processor_channel in ('in_person', 'online', 'manual')
            and processor_rate is not null and processor_rate between 0 and 1
            and processor_fixed_charge is not null and processor_fixed_charge >= 0)
    );

-- Retain the installed checkout RPC and its atomic payment and expense writes.
do $$
declare
    definition text := pg_get_functiondef('public.register_checkout(uuid,jsonb,date,text,text,text,text,numeric,text)'::regprocedure);
    columns_marker constant text := 'checkout_position, checkout_size, created_by';
    values_marker constant text := 'p_checkout, line_number, size, auth.uid()';
begin
    if position(columns_marker in definition) = 0 or position(values_marker in definition) = 0 then
        raise exception 'Unexpected register_checkout definition';
    end if;
    definition := replace(definition, columns_marker, columns_marker || ', processor_channel, processor_rate, processor_fixed_charge');
    definition := replace(definition, values_marker, values_marker || ', line.processor_channel, line.processor_rate, line.processor_fixed_charge');
    execute definition;
end;
$$;

notify pgrst, 'reload schema';
commit;
