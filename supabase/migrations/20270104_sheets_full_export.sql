-- Google Sheet "Libro Contable PIEL SPA": the rest of Contabilidad and all of Productos y servicios.
-- sheets_tables_export(key) returns ready-made tables ({name, cols: [[title, type]], rows}), so a new
-- column or tab only needs SQL: the script in the Sheet (tools/contabilidad-sheets-sync.gs) writes what it gets.
-- Read-only, same private key as accounting_export(), which does not change.
-- Left out on purpose: iPhone codes, service codes, receipt and ST-100 files (only "Sí"/"No"),
-- and the patient behind each stock movement (Inventario shows the last three movements of each row).
begin;

create or replace function private.sheets_tables()
returns jsonb language sql stable set search_path = public as $$
with
-- NY sales tax quarters start in March, June, September and December.
quarter_sales as (
    select (date_trunc('quarter', p.paid_on + interval '1 month') - interval '1 month')::date as q,
           count(*) as cobros,
           sum(p.amount - coalesce(p.discount, 0)) as base_serv,
           sum(coalesce(p.product_amount, 0)) as base_prod,
           sum(case when coalesce(p.service_tax, 0) <> 0 then p.service_tax when coalesce(p.product_amount, 0) <> 0 then 0 else coalesce(p.tax, 0) end) as tax_serv,
           sum(coalesce(p.product_tax, 0)) as tax_prod
      from public.payments p
     where p.voided_at is null and coalesce(p.ledger, 'LLC') = 'LLC'
     group by 1
),
bounds as (
    select least((select min(spent_on) from public.acct_expenses where deleted_at is null),
                 (select min(received_on) from public.acct_income where deleted_at is null),
                 (select min(moved_on) from public.acct_partner_movements where deleted_at is null),
                 (select min(paid_on) from public.payments),
                 (select min(period_start) from public.acct_sales_tax_returns)) as first_day,
           greatest((now() at time zone 'America/New_York')::date,
                    (select max(period_start) from public.acct_sales_tax_returns)) as last_day
),
quarters as (
    select g::date as q from bounds,
        generate_series(date_trunc('quarter', first_day + interval '1 month') - interval '1 month',
                        date_trunc('quarter', last_day + interval '1 month') - interval '1 month', interval '3 months') g
)
select jsonb_build_array(
    jsonb_build_object('name', 'Ingresos', 'cols', '[["Fecha","date"],["Cliente","text"],["Servicio o producto","text"],["Detalle","text"],["Método","text"],["Venta","money"],["Impuesto","money"],["Recargo","money"],["Propina","money"],["Total cobrado","money"],["Estado","text"],["Categoría","text"],["Servicios","money"],["Productos","money"],["Descuento","money"],["Impuesto servicios","money"],["Impuesto productos","money"],["Total original","money"],["Ajuste","money"],["Comisión","money"],["Conciliado el","date"],["Tarjeta (últimos 4)","text"],["Recibo de la tarjeta","text"],["Canal","text"],["Libro","text"],["Viene de","text"],["Fecha de la visita","date"],["Corrección","text"],["Motivo de anulación","text"],["Nota","text"],["ID cobro","text"],["ID cobro conjunto","text"]]'::jsonb,
        'rows', (select coalesce(jsonb_agg(x.fila order by x.fecha desc nulls last, x.creado desc), '[]') from (
            select i.received_on as fecha, i.created_at as creado, jsonb_build_array(i.received_on, i.client, i.service, null, case i.method when 'cash' then 'Efectivo' when 'transfer' then 'Transferencia' when 'zelle' then 'Zelle' when 'debit' then 'Tarjeta de débito'
                when 'credit' then 'Tarjeta de crédito' when 'cherry' then 'Cherry' when 'check' then 'Cheque' when 'other' then 'Otro' else i.method end, i.amount, 0, 0, 0, i.amount, 'Vigente', i.category,
                   null, null, 0, 0, 0, null, 0, 0, null, null, null, null, i.ledger, 'Libro', null, null, null, i.note, null, null) as fila
              from public.acct_income i where i.deleted_at is null
            union all
            select p.paid_on, p.created_at, jsonb_build_array(p.paid_on, p.patient_name,
                   concat_ws(' + ', case when p.amount > 0 or p.product_desc is null then coalesce(p.service_short_name, p.category) end, p.product_desc),
                   concat_ws('; ',
                       case when p.package_sessions is not null then 'Paquete de ' || p.package_sessions || ' sesiones' end,
                       (select string_agg(concat_ws(' ', l->>'quantity', '×', coalesce(l->>'short_name', l->>'name'), '$' || to_char((l->>'amount')::numeric, 'FM999,990.00'),
                               case when (l->>'discount')::numeric > 0 then '(descuento ' || '$' || to_char((l->>'discount')::numeric, 'FM999,990.00') || ')' end), '; ' order by n) from jsonb_array_elements(case when jsonb_typeof(p.service_lines) = 'array' then p.service_lines else '[]' end) with ordinality e(l, n)),
                       (select string_agg(concat_ws(' ', l->>'quantity', '×', l->>'name', '$' || to_char((l->>'quantity')::numeric * (l->>'unit_price')::numeric, 'FM999,990.00'),
                               case when (l->>'discount')::numeric > 0 then '(descuento ' || '$' || to_char((l->>'discount')::numeric, 'FM999,990.00') || ')' end), '; ' order by n) from jsonb_array_elements(case when jsonb_typeof(p.product_lines) = 'array' then p.product_lines else '[]' end) with ordinality e(l, n))),
                   case p.method when 'cash' then 'Efectivo' when 'transfer' then 'Transferencia' when 'zelle' then 'Zelle' when 'debit' then 'Tarjeta de débito'
                when 'credit' then 'Tarjeta de crédito' when 'cherry' then 'Cherry' when 'check' then 'Cheque' when 'other' then 'Otro' else p.method end, p.amount - coalesce(p.discount, 0) + coalesce(p.product_amount, 0), p.tax, p.surcharge, p.tip_amount, p.total,
                   case when p.voided_at is null then 'Vigente' else 'Anulado' end, coalesce(p.category, 'Sin categoría'), p.amount, p.product_amount, p.discount,
                   case when coalesce(p.service_tax, 0) <> 0 then p.service_tax when coalesce(p.product_amount, 0) <> 0 then 0 else coalesce(p.tax, 0) end, p.product_tax,
                   p.original_total, coalesce(p.total - p.original_total, 0), p.processor_fee, (p.reconciled_at at time zone 'America/New_York')::date, p.card_last4, p.card_receipt,
                   case p.processor_channel when 'in_person' then 'En persona' when 'online' then 'Pedido en línea' when 'manual' then 'Entrada manual o enlace' else p.processor_channel end,
                   coalesce(p.ledger, 'LLC'), 'Cobros', p.visit_date, (select string_agg(h->>'reason', ' · ') from jsonb_array_elements(case when jsonb_typeof(p.correction_history) = 'array' then p.correction_history else '[]' end) h), p.void_reason, p.notes, p.id, p.checkout_id)
              from public.payments p) x)),

    jsonb_build_object('name', 'Gastos', 'cols', '[["Fecha","date"],["Gasto","text"],["Monto","money"],["Categoría","text"],["Tipo","text"],["Cuenta o tarjeta","text"],["Quién pagó","text"],["Estado","text"],["Proveedor","text"],["Método","text"],["Fecha de pago","date"],["Pagado","money"],["Pagado desde","text"],["Origen de fondos","text"],["Recibo","bool"],["Gasto fijo","bool"],["Libro","text"],["Registrado","text"],["Nota","text"]]'::jsonb,
        'rows', (select coalesce(jsonb_agg(jsonb_build_array(e.spent_on, e.description, e.amount, e.category, c.kind, e.account, e.paid_by, e.reimb_status, e.vendor, e.payment_method, e.reimbursed_on,
            case when e.reimb_status in ('Reembolsado', 'Deuda pagada') then e.amount else e.reimbursed_amount end, e.reimbursed_from, e.reimbursement_funds, e.receipt_path is not null, e.recurring_id is not null, e.ledger,
            case e.source when 'telefono' then 'iPhone' when 'cobros' then 'Cobros' when 'libro' then 'Libro anterior' when 'fijo' then 'Gasto fijo' else 'Admin' end, e.note) order by e.spent_on desc, e.created_at desc), '[]') from public.acct_expenses e left join public.acct_categories c on c.name = e.category where e.deleted_at is null)),

    jsonb_build_object('name', 'Socios', 'cols', '[["Fecha","date"],["Socio","text"],["Tipo","text"],["Monto","money"],["Concepto","text"],["Confirmado","bool"],["Método","text"],["Cuenta que recibe","text"],["Uso previsto","text"],["Monto destinado","money"],["Detalle","text"],["Nota","text"]]'::jsonb,
        'rows', (select coalesce(jsonb_agg(jsonb_build_array(
            m.moved_on, m.partner, case when not m.capital_fund then m.kind when m.kind = 'Retiro de capital' then 'Retiro del fondo de capital' else 'Aporte al fondo de capital' end,
            m.amount, m.concept, m.confirmed, m.payment_method, m.receiving_account, m.allocation_kind, m.allocation_amount, m.allocation_detail,
            replace(coalesce(m.note, ''), ' [libro]', '')) order by m.moved_on desc, m.created_at desc), '[]')
            from public.acct_partner_movements m where m.deleted_at is null)),

    jsonb_build_object('name', 'Impuestos', 'cols', '[["Trimestre desde","date"],["Trimestre hasta","date"],["Fecha límite","date"],["Estado","text"],["Cobros","int"],["Ventas servicios","money"],["Ventas productos","money"],["Impuesto servicios","money"],["Impuesto productos","money"],["Impuesto cobrado","money"],["Presentada el","date"],["Ventas brutas","money"],["No gravables","money"],["Gravables","money"],["Impuesto declarado","money"],["Monto pagado","money"],["Confirmación","text"],["PDF ST-100","bool"],["PDF confirmación","bool"],["Nota","text"]]'::jsonb,
        'rows', (select coalesce(jsonb_agg(jsonb_build_array(
            quarters.q, (quarters.q + interval '3 months' - interval '1 day')::date, (quarters.q + interval '3 months' + interval '19 days')::date, coalesce(t.status, 'Pendiente'),
            coalesce(s.cobros, 0), coalesce(s.base_serv, 0), coalesce(s.base_prod, 0), coalesce(s.tax_serv, 0), coalesce(s.tax_prod, 0), coalesce(s.tax_serv + s.tax_prod, 0),
            t.filed_on, t.gross_sales, t.nontaxable_sales, t.taxable_sales, t.tax_due, t.amount_paid, t.confirmation, t.return_path is not null, t.confirmation_path is not null, t.note)
            order by quarters.q desc), '[]')
            from quarters left join quarter_sales s on s.q = quarters.q left join public.acct_sales_tax_returns t on t.period_start = quarters.q)),

    jsonb_build_object('name', 'Inventario', 'cols', '[["Producto","text"],["Marca","text"],["Sede","text"],["Cantidad","int"],["Mínimo","int"],["Precio Piel Spa","money"],["Oferta %","number"],["Oferta $","money"],["Costo","money"],["Valor al costo","money"],["Margen %","number"],["Tipo","text"],["Categoría","text"],["Lote","text"],["Vence","date"],["Presentación","text"],["Se cuenta en","text"],["Se usa en","text"],["Sugerido","money"],["Lleva impuesto","bool"],["En WhatsApp","bool"],["Proveedor","text"],["Código","text"],["Activo","bool"],["Últimos movimientos","text"],["Notas","text"]]'::jsonb,
        'rows', (select coalesce(jsonb_agg(jsonb_build_array(p.name, p.brand, case p.location when 'piel_spa' then 'NY' when 'divine_bliss' then 'NJ' else 'Sin sede' end, p.stock_qty, p.min_stock,
            p.sale_price, p.promo_percent, p.promo_price, p.cost, round(greatest(p.stock_qty, 0) * p.cost, 2),
            case when v.price > 0 and p.cost is not null then round((v.price - p.cost) / v.price * 100) end,
            case p.kind when 'supply' then 'Insumo' when 'both' then 'Venta e insumo' else 'Venta' end, p.category, p.lot, p.expires_on, p.size, p.unit,
            (select string_agg(s.name, ', ' order by s.name) from public.sale_services s where s.code = any(p.service_codes)),
            p.suggested_price, p.sales_taxable, p.bot_visible, p.supplier, p.sku, p.active,
            (select string_agg(to_char(m.created_at at time zone 'America/New_York', 'YYYY-MM-DD') || ' ' || case m.kind when 'venta' then 'Venta' when 'uso' then 'Usado en tratamiento'
                    when 'entrada' then 'Entrada' when 'ajuste' then 'Ajuste' when 'traslado' then 'Traslado' when 'devolucion' then 'Devuelto al editar' else m.kind end || ' ' || to_char(m.qty, 'FMSG999990'), '; ' order by m.created_at desc, m.id desc)
               from (select * from public.inventory_movements where product_id = p.id order by created_at desc, id desc limit 3) m),
            p.notes) order by p.active desc, case p.kind when 'supply' then 1 else 0 end, lower(p.brand), lower(p.name), p.location, p.expires_on), '[]') from public.sale_products p, lateral (select case when p.promo_price > 0 then p.promo_price else coalesce(p.sale_price, p.suggested_price) end as price) v)),

    jsonb_build_object('name', 'Compras', 'cols', '[["Fecha","date"],["Comprobante","text"],["Uso","text"],["Producto","text"],["Marca","text"],["Presentación","text"],["Código","text"],["Cantidad","int"],["Costo unitario","money"],["Costo total","money"],["Precio sugerido","money"]]'::jsonb,
        'rows', (select coalesce(jsonb_agg(jsonb_build_array(l.purchased_on, l.receipt, case l.product_use when 'retail' then 'Para vender' else 'Insumos y kits' end, l.name, l.brand, l.size, l.sku,
            l.quantity, l.unit_cost, round(l.quantity * l.unit_cost, 2), l.suggested_price) order by l.purchased_on desc, l.receipt, l.name), '[]')
            from public.inventory_purchase_lines l where l.deleted_at is null)),

    jsonb_build_object('name', 'Servicios', 'cols', '[["Servicio","text"],["Nombre corto","text"],["Categoría","text"],["Se cobra por","text"],["Precio Piel Spa","money"],["Precio por unidad","money"],["Promoción %","number"],["Precio promo","money"],["Paquete desde","int"],["Paquete, por sesión","money"],["Descuento por volumen","text"],["Sugerido NYC","money"],["Tarifario interno","money"],["Estado","text"],["Descuenta del inventario","text"],["En WhatsApp","bool"],["Precio en WhatsApp","text"],["Descripción WhatsApp","text"],["Nombre en inglés","text"],["Descripción en inglés","text"],["Activo","bool"],["Notas","text"]]'::jsonb,
        'rows', (select coalesce(jsonb_agg(jsonb_build_array(s.name, s.short_name, s.category, s.unit, s.sale_price, s.unit_price, s.promo_percent, s.promo_price, s.package_min_sessions, s.package_session_price,
            (select string_agg((t->>'min') || ': ' || (t->>'percent') || '%', ', ') from jsonb_array_elements(case when jsonb_typeof(s.volume_tiers) = 'array' then s.volume_tiers else '[]' end) t),
            s.nyc_price, s.reference_price,
            case s.status when 'available' then 'Disponible' when 'assessment' then 'Tras valoración' when 'soon' then 'Próximamente' when 'pending' then 'Pendiente' when 'category' then 'Categoría' else s.status end,
            (select concat_ws(' · ', p.brand, p.name) from public.sale_products p where p.id = s.inventory_product_id), s.bot_visible,
            case s.bot_price_mode when 'exact' then 'Exacto' when 'from' then 'Desde' when 'consult' then 'Según consulta' else s.bot_price_mode end,
            s.bot_description, s.bot_name_en, s.bot_description_en, s.active, s.notes) order by s.active desc, s.sort_order, s.name), '[]') from public.sale_services s)),

    jsonb_build_object('name', 'Ajustes', 'cols', '[["Grupo","text"],["Nombre","text"],["Valor","text"],["Detalle","text"],["Activo","bool"],["Nota","text"]]'::jsonb,
        'rows', (select coalesce(jsonb_agg(jsonb_build_array(a.grupo, a.nombre, a.valor, a.detalle, a.activo, a.nota) order by a.g, a.activo desc, a.n, a.nombre), '[]') from (
            select 1 as g, 'Gasto fijo' as grupo, r.day_of_month as n, r.description as nombre, '$' || to_char(r.amount, 'FM999,990.00') as valor,
                   concat_ws(' · ', 'día ' || r.day_of_month, r.category, r.vendor, 'paga ' || r.paid_by, r.account, 'desde ' || r.starts_on, 'hasta ' || r.ends_on) as detalle, r.active as activo, r.note as nota
              from public.acct_recurring r
            union all
            select 2, 'Impuestos y comisiones', v.n, v.nombre, v.valor, null, true, null from public.acct_settings s, lateral (values
                   (1, 'Impuesto de servicios', trim_scale(s.tax_services * 100) || '%'), (2, 'Impuesto de productos', trim_scale(s.tax_products * 100) || '%'),
                   (3, 'Los servicios llevan impuesto', case when s.services_taxed then 'Sí' else 'No' end), (4, 'Recargo por tarjeta de crédito', trim_scale(s.surcharge_credit * 100) || '%'),
                   (5, 'Procesador de tarjetas', s.processor), (6, 'Comisión del procesador', trim_scale(s.fee_pct * 100) || '% + $' || to_char(s.fee_fixed, 'FM990.00')),
                   (7, 'Interés de préstamos de socios', trim_scale(s.loan_rate * 100) || '%'), (8, 'Participación de Freddy', trim_scale(s.share_freddy * 100) || '%'),
                   (9, 'Participación de Samuel', trim_scale(s.share_samuel * 100) || '%')) v(n, nombre, valor) where s.id = 1
            union all
            select 3, 'Cuenta o tarjeta', c.sort, c.name, c.last_four, concat_ws(' · ', (select string_agg(case x when 'cash' then 'Efectivo' when 'transfer' then 'Transferencia' when 'zelle' then 'Zelle' when 'debit' then 'Tarjeta de débito'
                when 'credit' then 'Tarjeta de crédito' when 'cherry' then 'Cherry' when 'check' then 'Cheque' when 'other' then 'Otro' else x end, ', ') from unnest(c.methods) x), 'titular ' || c.default_payer,
                   'permitidos: ' || nullif(array_to_string(c.allowed_payers, ', '), '')), c.active, null from public.acct_accounts c
            union all
            select 4, 'Categoría de gasto', k.sort, k.name, k.kind, k.form_line, true, k.note from public.acct_categories k) a))
)
$$;
revoke all on function private.sheets_tables() from public, anon, authenticated;

create or replace function public.sheets_tables_export(p_token text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
    if p_token is null or not exists (select 1 from private.sync_tokens where name = 'contabilidad_sheets' and token = p_token) then
        raise exception 'not allowed' using errcode = '42501';
    end if;
    return private.sheets_tables();
end $$;
revoke all on function public.sheets_tables_export(text) from public;
grant execute on function public.sheets_tables_export(text) to anon, authenticated;

notify pgrst, 'reload schema';
commit;
