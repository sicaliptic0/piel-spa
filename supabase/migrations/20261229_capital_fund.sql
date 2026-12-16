-- Fondo capital Samuel / Fondo capital Freddy: partner money kept apart from the regular
-- capital contribution. It is still partner capital (same kind), so K-1/M-2 totals include it.
begin;

alter table public.acct_partner_movements
    add column capital_fund boolean not null default false,
    add constraint acct_partner_movements_capital_fund_check
        check (not capital_fund or kind in ('Aporte de capital', 'Retiro de capital'));

-- The Sheet shows the fund in front of the concept, so its script does not change.
do $migration$
declare
    definition text := pg_get_functiondef('public.accounting_export(text)'::regprocedure);
    marker constant text := '''concepto'', m.concept,';
begin
    if (length(definition) - length(replace(definition, marker, ''))) <> length(marker) then
        raise exception 'Unexpected accounting_export definition';
    end if;
    execute replace(definition, marker,
        '''concepto'', case when m.capital_fund then ''Fondo capital '' || m.partner || '': '' else '''' end || m.concept,');
end $migration$;

notify pgrst, 'reload schema';
commit;
