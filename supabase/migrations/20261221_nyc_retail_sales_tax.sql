-- Retail product classification for sales delivered in New York City.
-- NY TB-ST-193, TB-ST-135 and TSB-A-11(31)S: classify by primary use.
-- Tinted sunscreens remain distinct from complexion makeup with SPF.
begin;

with tax_rules(brand, sku, name_prefix, taxable) as (
    values
        ('colorescience', null, 'Barrier Pro Serum Spray', true),
        ('colorescience', null, 'Sunforgettable Total Protection Color Balm SPF 50', true),
        ('colorescience', null, 'Total Eye Treatment SPF 35', true),
        ('colorescience', null, 'Total Eye 3-in-1 Renewal Therapy SPF 35', true),
        ('colorescience', null, 'Sunforgettable Total Protection Brush-on Shield SPF 50', false),
        ('colorescience', null, 'Sunforgettable Total Protection Face Shield Flex SPF 50', false),
        ('colorescience', null, 'Sunforgettable Total Protection Sport Stick SPF 50', false),
        ('colorescience', '403104508R1', 'Total Protection No Show SPF 50 Mineral Sunscreen', false)
),
ny_products as (
    select p.id, r.taxable
    from public.sale_products p
    join tax_rules r on lower(trim(p.brand)) = r.brand
        and (upper(trim(p.sku)) = upper(r.sku) or lower(p.name) like lower(r.name_prefix) || '%')
    where p.location is distinct from 'divine_bliss'
    union all
    select p.id, bool_and(i.sku not in ('T-DSUN0039', 'T-DSUN0032'))
    from public.sale_products p
    join public.inventory_purchase_lines i on lower(trim(p.brand)) = i.brand
        and (p.sku = i.sku or lower(p.name) = lower(i.name))
    where i.brand = 'mesoestetic' and i.product_use = 'retail'
        and p.location is distinct from 'divine_bliss'
    group by p.id
)
update public.sale_products p
set sales_taxable = n.taxable, updated_at = now()
from ny_products n
where p.id = n.id and p.sales_taxable is distinct from n.taxable;

commit;
