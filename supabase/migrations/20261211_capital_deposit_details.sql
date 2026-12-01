begin;

alter table public.acct_partner_movements
    add column payment_method text,
    add column receiving_account text,
    add constraint acct_partner_movements_deposit_details_check check (
        (payment_method is null and receiving_account is null)
        or (kind = 'Aporte de capital'
            and (payment_method is null or char_length(btrim(payment_method)) between 1 and 80)
            and (receiving_account is null or char_length(btrim(receiving_account)) between 1 and 120))
    );

notify pgrst, 'reload schema';
commit;
