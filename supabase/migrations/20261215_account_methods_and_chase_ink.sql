begin;

alter table public.acct_accounts
    add column methods text[] not null default '{}',
    add column default_payer text,
    add column allowed_payers text[] not null default '{}',
    add column last_four text,
    add column active boolean not null default true,
    add constraint acct_accounts_metadata_check check (
        methods <@ array['cash','transfer','zelle','debit','credit','cherry','check','other']
        and allowed_payers <@ array['LLC','Freddy LLC','Samuel LLC','Freddy','Samuel','Ambos (50/50)','Otra persona','Sin dato']
        and (default_payer is null or default_payer = any(array['LLC','Freddy LLC','Samuel LLC','Freddy','Samuel','Ambos (50/50)','Otra persona','Sin dato']))
        and (cardinality(allowed_payers) = 0 or (default_payer is not null and default_payer = any(allowed_payers)))
        and (last_four is null or last_four ~ '^[0-9]{4}$')
    );

insert into public.acct_accounts (name, sort, methods, default_payer, allowed_payers, last_four)
values
    ('Chase Ink Business Cash 8272', 1, '{credit}', 'Samuel LLC', '{}', '8272'),
    ('Chase Ink Business Unlimited 2098', 2, '{credit}', 'Freddy LLC', '{}', '2098'),
    ('Amex Business', 3, '{credit}', 'Freddy LLC', '{}', null),
    ('Débito Chase Business', 4, '{debit}', 'Freddy LLC', '{"Freddy LLC","Samuel LLC"}', null),
    ('Cuenta Corriente Chase LLC', 5, '{transfer}', 'LLC', '{}', null),
    ('Zelle Chase LLC', 6, '{zelle}', 'LLC', '{}', null),
    ('Cheque Chase LLC', 7, '{check}', 'LLC', '{}', null),
    ('Efectivo', 8, '{cash}', null, '{}', null),
    ('BOFA Cash R 7190', 9, '{credit}', 'Samuel', '{}', '7190'),
    ('BOFA Travel R 3928', 10, '{credit}', 'Samuel', '{}', '3928'),
    ('BOFA Travel R', 11, '{credit}', 'Freddy', '{}', null),
    ('BOFA Master', 12, '{credit}', 'Freddy', '{}', null),
    ('Cheque (otro)', 13, '{check}', null, '{}', null),
    ('Chase personal', 20, '{transfer}', null, '{}', null),
    ('Tarjeta Chase', 21, '{credit}', null, '{}', null),
    ('Visa (sin identificar)', 22, '{credit}', null, '{}', null),
    ('Tarjeta personal', 23, '{credit}', null, '{}', null),
    ('Zelle / transferencia personal', 24, '{zelle,transfer}', null, '{}', null)
on conflict (name) do update set sort = excluded.sort, methods = excluded.methods,
    default_payer = excluded.default_payer, allowed_payers = excluded.allowed_payers, last_four = excluded.last_four;

update public.acct_accounts set active = false
where name in ('Chase Ink Business','Chase Corriente','Cuenta LLC (Zelle/cheque)','BOFA Cash R',
               'BofA Mastercard','BofA Travel','Cheque');

-- Keep the original classification and any recorded settlement evidence for review.
create table private.chase_ink_expense_reclassification as
select id, account, paid_by, reimb_status, reimbursed_on, reimbursed_from, reimbursement_funds, reimbursed_amount
from public.acct_expenses
where deleted_at is null and ledger = 'LLC'
    and account in ('Chase Ink Business','Chase Ink Business Cash 8272','Chase Ink Business Unlimited 2098')
    and paid_by in ('Freddy','Samuel');
revoke all on private.chase_ink_expense_reclassification from public, anon, authenticated;

update public.acct_expenses e set
    account = case when e.account = 'Chase Ink Business' then
        case when original.paid_by = 'Samuel' then 'Chase Ink Business Cash 8272' else 'Chase Ink Business Unlimited 2098' end
        else e.account end,
    paid_by = original.paid_by || ' LLC',
    reimb_status = case original.reimb_status
        when 'Pendiente' then 'Deuda pendiente'
        when 'Parcial' then 'Deuda pagada parcialmente'
        when 'Reembolsado' then case when original.reimbursed_on is not null then 'Deuda pagada' else 'Sin dato' end
        else original.reimb_status end,
    reimbursement_funds = case when original.reimb_status = 'Parcial'
        or (original.reimb_status = 'Reembolsado' and original.reimbursed_on is not null)
        then coalesce(nullif(btrim(original.reimbursement_funds), ''), 'Sin dato') else original.reimbursement_funds end,
    note = case when original.reimb_status = 'Reembolsado' and original.reimbursed_on is null
        then concat_ws(E'\n', nullif(e.note, ''), 'Antes figuraba como reembolsado sin fecha. Verificar la liquidación de la tarjeta.')
        else e.note end
from private.chase_ink_expense_reclassification original where e.id = original.id;

update public.acct_expenses
set account = case paid_by when 'Samuel LLC' then 'Chase Ink Business Cash 8272' else 'Chase Ink Business Unlimited 2098' end
where deleted_at is null and ledger = 'LLC' and account = 'Chase Ink Business' and paid_by in ('Freddy LLC','Samuel LLC');

update public.acct_recurring
set account = case when account = 'Chase Ink Business' then
        case when paid_by in ('Samuel','Samuel LLC') then 'Chase Ink Business Cash 8272' else 'Chase Ink Business Unlimited 2098' end
        else account end,
    paid_by = case when paid_by in ('Freddy','Samuel') then paid_by || ' LLC' else paid_by end
where account in ('Chase Ink Business','Chase Ink Business Cash 8272','Chase Ink Business Unlimited 2098')
    and paid_by in ('Freddy','Samuel','Freddy LLC','Samuel LLC');

-- Shortcuts and older forms may still submit the previous Chase Ink name.
create function private.classify_chase_ink_expense()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
    holder text;
begin
    if new.ledger <> 'LLC' then return new; end if;
    holder := case new.account
        when 'Chase Ink Business Cash 8272' then 'Samuel LLC'
        when 'Chase Ink Business Unlimited 2098' then 'Freddy LLC'
        when 'Chase Ink Business' then case
            when new.paid_by in ('Samuel','Samuel LLC') then 'Samuel LLC'
            when new.paid_by in ('Freddy','Freddy LLC') then 'Freddy LLC' end end;
    if holder is null then return new; end if;
    new.account := case holder when 'Samuel LLC' then 'Chase Ink Business Cash 8272' else 'Chase Ink Business Unlimited 2098' end;
    if new.paid_by in ('Freddy','Samuel') then
        new.paid_by := holder;
        if new.reimb_status = 'Pendiente' then new.reimb_status := 'Deuda pendiente'; end if;
    end if;
    return new;
end;
$$;

create trigger acct_expenses_chase_ink_classification
before insert or update of account, paid_by on public.acct_expenses
for each row execute function private.classify_chase_ink_expense();

do $$
declare
    definition text := pg_get_functiondef('private.acct_generate_recurring_core()'::regprocedure);
    marker constant text := 'when r.paid_by in (''Freddy LLC'', ''Samuel LLC'') then ''Deuda pendiente''';
begin
    if position(marker in definition) = 0 then raise exception 'Unexpected recurring expense function'; end if;
    execute replace(definition, marker,
        'when r.paid_by in (''Freddy LLC'', ''Samuel LLC'') then case when exists (
            select 1 from public.acct_accounts a where a.name = r.account and cardinality(a.methods) > 0 and not (''credit'' = any(a.methods))
        ) then ''No aplica (pagó la LLC)'' else ''Deuda pendiente'' end');
end;
$$;

notify pgrst, 'reload schema';
commit;
