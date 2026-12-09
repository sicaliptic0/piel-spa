-- Historical purchases. Stock on hand remains a separate, location-specific count.
begin;

create table if not exists public.inventory_purchase_lines (
    receipt text not null,
    purchased_on date not null,
    brand text not null,
    sku text not null,
    name text not null,
    size text,
    product_use text not null check (product_use in ('retail', 'professional')),
    quantity integer not null check (quantity > 0),
    unit_cost numeric(10,2) not null check (unit_cost >= 0),
    suggested_price numeric(10,2),
    primary key (brand, receipt, sku)
);

alter table public.inventory_purchase_lines enable row level security;
drop policy if exists admin_read_inventory_purchase_lines on public.inventory_purchase_lines;
create policy admin_read_inventory_purchase_lines on public.inventory_purchase_lines
    for select to authenticated using (public.is_admin());
grant select on public.inventory_purchase_lines to authenticated;

-- Allocate the order discount rounding cent to Purifying Mousse. Fast Skin
-- Recovery includes its order's shipping and tax. DGC-3766 shipping was $26.
insert into public.inventory_purchase_lines
    (receipt, purchased_on, brand, sku, name, size, product_use, quantity, unit_cost, suggested_price)
values
    ('bojg11082603', '2026-11-08', 'mesoestetic', 'T-DABS0002', 'Age Element Brightening Cream', '50 ml', 'retail', 1, 35.7, 92.99),
    ('DGC-3766', '2026-09-29', 'mesoestetic', 'T-DABS0003', 'Age Element Brightening Eye Contour', '15 ml', 'retail', 3, 39, 69.99),
    ('bojg11082603', '2026-11-08', 'mesoestetic', 'T-DABS0003', 'Age Element Brightening Eye Contour', '15 ml', 'retail', 1, 26.6, 69.99),
    ('bojg11082603', '2026-11-08', 'mesoestetic', 'T-DAWS0004', 'Age Element Renewal Eye Contour (antes Anti-Wrinkle)', '15 ml', 'retail', 2, 32.2, 89),
    ('jg11082610', '2026-11-08', 'mesoestetic', 'T-DABL0001', 'Blemiderm Treatment', '50 ml', 'retail', 2, 40.8, 79),
    ('bojg11082603', '2026-11-08', 'mesoestetic', 'T-DABL0001', 'Blemiderm Treatment', '50 ml', 'retail', 1, 33.6, 79),
    ('DGC-3766', '2026-09-29', 'mesoestetic', 'T-DPIG0009', 'Cosmelan Home Pack', null, 'retail', 1, 193, 350),
    ('bojg11082603', '2026-11-08', 'mesoestetic', 'T-DSEN0002', 'Couperend Maintenance Cream', '50 ml', 'retail', 1, 34, 73),
    ('bojg11082605', '2026-11-08', 'mesoestetic', 'T-DSEN0003', 'Fast Skin Recovery', '50 ml', 'retail', 2, 48.15, 73),
    ('bojg11082603', '2026-11-08', 'mesoestetic', 'T-DMOI0001', 'HA Densimatrix', '30 ml', 'retail', 1, 42.7, 109.99),
    ('jg11082610', '2026-11-08', 'mesoestetic', 'T-DMOI0003', 'Hydra-Vital Light', '50 ml', 'retail', 1, 33.15, 70),
    ('DGC-3766', '2026-09-29', 'mesoestetic', 'T-DHIG0004', 'Hydracream Fusion', '100 ml', 'retail', 2, 22.5, 35),
    ('DGC-3766', '2026-09-29', 'mesoestetic', 'T-DPIG0001', 'Melan Tran3x Concentrate', '30 ml', 'retail', 2, 72, 129.99),
    ('DGC-3766', '2026-09-29', 'mesoestetic', 'T-DPIG0002', 'Melan Tran3x Gel Cream', '50 ml', 'retail', 2, 47, 84.5),
    ('DGC-3766', '2026-09-29', 'mesoestetic', 'T-DSUN0039', 'Mesoprotech Melan 130+ Pigment Control', '50 ml', 'retail', 1, 35, 63),
    ('jg11082610', '2026-11-08', 'mesoestetic', 'T-DSUN0039', 'Mesoprotech Melan 130+ Pigment Control', '50 ml', 'retail', 1, 29.75, 63),
    ('DGC-3766', '2026-09-29', 'mesoestetic', 'T-DSUN0032', 'Mesoprotech Mineral Fluid', '50 ml', 'retail', 1, 35, 63),
    ('jg11082610', '2026-11-08', 'mesoestetic', 'T-DHIG0013', 'Pure Renewing Mask', '100 ml', 'retail', 1, 33.15, 59),
    ('jg11082610', '2026-11-08', 'mesoestetic', 'T-DHIG0006', 'Purifying Mousse', '150 ml', 'retail', 1, 20.82, 39.99),
    ('jg11082610', '2026-11-08', 'mesoestetic', 'T-DGLA0008', 'Skinretin 0.3% (retinol + bakuchiol)', '50 ml', 'retail', 1, 55.25, 116.99),
    ('DGC-3766', '2026-09-29', 'mesoestetic', 'T-PPIG0004', 'Cosmelan Pack PRO', null, 'professional', 1, 355, null),
    ('jg11092613', '2026-11-09', 'mesoestetic', 'T-PPIG0004', 'Cosmelan Pack PRO', null, 'professional', 1, 301.75, null),
    ('bojg11082602', '2026-11-08', 'mesoestetic', 'T-MABL0001', 'Blemiderm Pack profesional', null, 'professional', 3, 140, null),
    ('DGC-3766', '2026-09-29', 'mesoestetic', 'T-PPEL0004', 'Mesopeel Melanostop Tran3x', '50 ml', 'professional', 1, 105, null),
    ('DGC-3766', '2026-09-29', 'mesoestetic', 'T-PPEL0006', 'Mesopeel Eyecon', '50 ml', 'professional', 1, 105, null),
    ('jg11092613', '2026-11-09', 'mesoestetic', 'T-PPEL0005', 'Mesopeel Blemiskin', '50 ml', 'professional', 1, 89.25, null),
    ('DGC-3766', '2026-09-29', 'mesoestetic', 'T-PACC0013', 'c.prof 215 Global Aging Solution', '5 × 5 ml', 'professional', 1, 165, null),
    ('DGC-3766', '2026-09-29', 'mesoestetic', 'T-PACC0014', 'c.prof 216 Eyecon Solution', '6 × 3 ml', 'professional', 1, 150, null),
    ('DGC-3766', '2026-09-29', 'mesoestetic', 'T-PHIG0025', 'Pre-Procedure Cleansing Solution', '150 ml', 'professional', 1, 35, null),
    ('jg11082610', '2026-11-08', 'mesoestetic', 'T-PSEN0001', 'Post-Peel Crystal Fiber Mask', 'Caja de 5', 'professional', 2, 55.25, null),
    ('jg11082610', '2026-11-08', 'mesoestetic', 'T-PHIG0007', 'Anti-Stress Mask', '500 ml', 'professional', 1, 129.2, null),
    ('jg11082610', '2026-11-08', 'mesoestetic', 'T-PSEN0002', 'Fast Skin Repair profesional', '500 ml', 'professional', 1, 165.75, null),
    ('jg11082610', '2026-11-08', 'mesoestetic', 'T-PGLA0004', 'Skinretin Xpert Pack', null, 'professional', 1, 289, null)
on conflict (brand, receipt, sku) do nothing;

-- Match existing verified retail records and set their blank SKUs.
update public.sale_products p
set sku = purchased.sku, updated_at = now()
from (select distinct sku, name, size from public.inventory_purchase_lines
      where brand = 'mesoestetic' and product_use = 'retail') purchased
where lower(p.brand) = 'mesoestetic' and lower(p.name) = lower(purchased.name)
  and p.size is not distinct from purchased.size and nullif(trim(p.sku), '') is null;

insert into public.sale_products (brand, name, size, category, sku, supplier, cost, suggested_price, stock_qty)
select 'mesoestetic', v.name, v.size, v.category, v.sku, 'DG Cosmetics (mesoestetic)', v.cost, v.suggested, 0
from (values
    ('Cosmelan Home Pack', null, 'Kit', 'T-DPIG0009', 193.00, 350.00),
    ('Fast Skin Recovery', '50 ml', 'Crema', 'T-DSEN0003', 48.15, 73.00)
) as v(name, size, category, sku, cost, suggested)
where not exists (
    select 1 from public.sale_products p where lower(p.brand) = 'mesoestetic'
    and (p.sku = v.sku or lower(p.name) = lower(v.name))
);

commit;
