-- NY sales tax returns (ST-100): one record per sales tax quarter, with what was
-- declared and paid, plus the PDFs of the return and of its confirmation page.
-- Quarters: mar–may, jun–ago, sep–nov, dic–feb; period_start is the first day of
-- the quarter's first month. Admin-only. Additive: nothing existing is dropped.

begin;

create table if not exists public.acct_sales_tax_returns (
    period_start date primary key check (extract(day from period_start) = 1 and extract(month from period_start) in (3, 6, 9, 12)),
    status text not null default 'Pendiente' check (status in ('Pendiente', 'Presentada')),
    filed_on date,
    confirmation text,
    gross_sales numeric(12, 2) check (gross_sales >= 0),
    nontaxable_sales numeric(12, 2) check (nontaxable_sales >= 0),
    taxable_sales numeric(12, 2) check (taxable_sales >= 0),
    tax_due numeric(12, 2) check (tax_due >= 0),
    amount_paid numeric(12, 2) check (amount_paid >= 0),
    return_path text,                 -- PDF of the ST-100, private "tax-returns" bucket
    confirmation_path text,           -- PDF of the confirmation page
    note text,
    created_by uuid,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint acct_sales_tax_returns_filed_check check (status = 'Pendiente' or filed_on is not null),
    constraint acct_sales_tax_returns_nontaxable_check check (nontaxable_sales is null or gross_sales is null or nontaxable_sales <= gross_sales)
);
alter table public.acct_sales_tax_returns enable row level security;
drop policy if exists "admin_all_acct_sales_tax_returns" on public.acct_sales_tax_returns;
create policy "admin_all_acct_sales_tax_returns" on public.acct_sales_tax_returns for all to authenticated
    using (public.is_admin()) with check (public.is_admin());

-- Private bucket for the PDFs (10 MB each).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('tax-returns', 'tax-returns', false, 10485760, array['application/pdf'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists "admin_read_tax_returns" on storage.objects;
create policy "admin_read_tax_returns" on storage.objects
    for select to authenticated using (bucket_id = 'tax-returns' and public.is_admin());
drop policy if exists "admin_upload_tax_returns" on storage.objects;
create policy "admin_upload_tax_returns" on storage.objects
    for insert to authenticated with check (bucket_id = 'tax-returns' and public.is_admin());
drop policy if exists "admin_delete_tax_returns" on storage.objects;
create policy "admin_delete_tax_returns" on storage.objects
    for delete to authenticated using (bucket_id = 'tax-returns' and public.is_admin());

-- Returns already filed (PDFs are uploaded from the admin).
insert into public.acct_sales_tax_returns (period_start, status, filed_on, confirmation, gross_sales, nontaxable_sales, taxable_sales, tax_due, amount_paid)
values
    ('2026-06-01', 'Presentada', '2026-09-09', 'SW2621351571', 0, 0, 0, 0, 0),
    ('2026-09-01', 'Presentada', '2026-12-16', 'SW2621968688', 837, 837, 0, 0, 0)
on conflict (period_start) do nothing;

commit;
