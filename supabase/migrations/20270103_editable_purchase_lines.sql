-- Compras de productos / Insumos y kits: admins can correct, add and hide purchase lines.
-- Nothing is erased: a removed line keeps its data with deleted_at.
begin;

alter table public.inventory_purchase_lines
    add column if not exists id uuid not null default gen_random_uuid(),
    add column if not exists deleted_at timestamptz;

-- The old key was brand + receipt + code, and not every purchase has a code.
alter table public.inventory_purchase_lines drop constraint if exists inventory_purchase_lines_pkey;
alter table public.inventory_purchase_lines alter column sku drop not null;
alter table public.inventory_purchase_lines add constraint inventory_purchase_lines_pkey primary key (id);
create unique index if not exists inventory_purchase_lines_once
    on public.inventory_purchase_lines (brand, receipt, sku) where deleted_at is null;

drop policy if exists admin_insert_inventory_purchase_lines on public.inventory_purchase_lines;
create policy admin_insert_inventory_purchase_lines on public.inventory_purchase_lines
    for insert to authenticated with check (public.is_admin());
drop policy if exists admin_update_inventory_purchase_lines on public.inventory_purchase_lines;
create policy admin_update_inventory_purchase_lines on public.inventory_purchase_lines
    for update to authenticated using (public.is_admin()) with check (public.is_admin());
grant insert, update on public.inventory_purchase_lines to authenticated;

commit;
