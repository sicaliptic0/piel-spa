-- One name for the patient and the books.
--   * sale_services.short_name: what the receipt and the Libro Contable say (subtle, no product
--     or technique names). The staff keep seeing sale_services.name. billing_code stays in the
--     table for old records but is no longer shown or asked.
--   * payments.service_short_name: copy taken when the payment is saved, so renaming a service
--     never rewrites a past receipt. Each service line keeps its own short_name too.
--   * accounting_export (Sheets): Servicio = short name; no codes, no unit counts.
begin;

alter table public.sale_services
    add column if not exists short_name text
        check (short_name is null or char_length(btrim(short_name)) between 1 and 40);

update public.sale_services s set short_name = v.short_name
from (values
    ('CONSULTA', 'Consulta'),
    ('FAC-ACNE', 'Facial purificante'),
    ('FAC-ESENCIAL', 'Facial esencial'),
    ('FAC-PIEL-GLOW', 'Facial luminoso'),
    ('FAC-GLASS-SKIN', 'Facial Glass Skin'),
    ('DRENAJE-FACIAL', 'Drenaje facial'),
    ('MICROAGUJAS', 'Renovación de la piel'),
    ('PEEL-CATEGORIA', 'Exfoliación facial'),
    ('PEEL-CLARIFICANTE', 'Exfoliación clarificante'),
    ('PEEL-DESPIG', 'Exfoliación aclarante'),
    ('PEEL-MANDELICO', 'Exfoliación reafirmante'),
    ('PEEL-LUMINOSIDAD', 'Exfoliación luminosa'),
    ('PEEL-CALMANTE', 'Exfoliación calmante'),
    ('PEEL-RENOVADOR', 'Exfoliación renovadora'),
    ('COSMELAN', 'Tratamiento de manchas'),
    ('TOXINA-UNIDAD', 'Suavizado de líneas'),
    ('NM-01', 'Suavizado de líneas · 3 zonas'),
    ('NM-02', 'Suavizado de líneas · 1 zona'),
    ('NM-05', 'Suavizado de líneas sutil'),
    ('BE-01', 'Bioestimulación facial I'),
    ('BE-02', 'Bioestimulación facial II'),
    ('S-B5FE8FEF-D679-453C-934D-467EAE14696F', 'Bioestimulación facial III'),
    ('S-079BBE6E-FF5B-41F1-88A6-5803F85E783E', 'Redensificación facial I'),
    ('HA-FLACIDEZ', 'Redensificación facial II'),
    ('S-545F6997-2E5A-4CE6-8D9C-237374AD19A6', 'Remodelación facial'),
    ('S-AD853C46-3703-4FE5-B69F-4171D6C6DAF6', 'Revitalización facial I'),
    ('NCTF', 'Revitalización facial II'),
    ('ENDOLIFTING', 'Reafirmación facial'),
    ('S-23889BC3-5A44-4257-B33D-AD0F0476730D', 'Reafirmación de rostro y cuello'),
    ('S-64F0D215-5355-4B27-AEF4-83A18E4C98BC', 'Reafirmación de brazos'),
    ('S-69090EBB-3590-4528-9092-D517535553FA', 'Reafirmación corporal'),
    ('S-FEEDC747-DF34-4782-A762-C342CB38CA8A', 'Hidratación profunda I'),
    ('S-4FF8219E-F7E2-4A61-A81C-BE3AA6F31802', 'Hidratación profunda II'),
    ('HA-HIDRATACION', 'Hidratación profunda III'),
    ('PDRN-SALMON', 'Regeneración de la piel'),
    ('OJERAS-VALORACION', 'Valoración de ojeras'),
    ('RD-02', 'Tratamiento de ojeras'),
    ('S-996F118D-732A-41C6-BC48-9971445A4CDC', 'Bioestimulación de ojeras'),
    ('RD-01', 'Armonización de labios'),
    ('RD-03', 'Armonización de contorno'),
    ('RD-05', 'Armonización de surcos'),
    ('S-61F341EE-25E2-42BE-B75B-1122F521386D', 'Armonización facial'),
    ('DV-01-BOZO', 'Depilación láser · bozo'),
    ('DV-01-MENTON', 'Depilación láser · mentón'),
    ('DV-01-AXILAS', 'Depilación láser · axilas'),
    ('DV-02-BRAZOS', 'Depilación láser · brazos'),
    ('DV-02-BIKINI', 'Depilación láser · bikini'),
    ('DV-03-PIERNAS', 'Depilación láser · piernas'),
    ('DV-05-ESPALDA', 'Depilación láser · espalda'),
    ('DV-05-PECHO', 'Depilación láser · pecho'),
    ('DV-04-CUERPO', 'Depilación láser · cuerpo')
) as v(code, short_name)
where s.code = v.code;

do $$
begin
    if exists (select 1 from public.sale_services where short_name is null) then
        raise exception 'Servicios sin nombre corto: %', (select string_agg(code, ', ') from public.sale_services where short_name is null);
    end if;
end $$;

alter table public.payments add column if not exists service_short_name text;

-- Short name of a payment's services, from its lines or its single catalog service.
create or replace function private.payment_short_name(p public.payments)
returns text language sql stable security definer set search_path = '' as $$
    select coalesce(
        (select string_agg(coalesce(nullif(line->>'short_name', ''), svc.short_name, line->>'name'), ' + ' order by position)
           from jsonb_array_elements(coalesce(p.service_lines, '[]')) with ordinality as entry(line, position)
           left join public.sale_services svc on svc.code = line->>'service_id'),
        (select svc.short_name || case when p.package_sessions is not null then ' · paquete' else '' end
           from public.sale_services svc where svc.code = p.service_catalog_code));
$$;
revoke all on function private.payment_short_name(public.payments) from public, anon, authenticated;

create or replace function private.snapshot_service_short_name()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
    if jsonb_typeof(new.service_lines) = 'array' and jsonb_array_length(new.service_lines) > 0 then
        select jsonb_agg(case when coalesce(line->>'short_name', '') = '' and svc.short_name is not null
                              then line || jsonb_build_object('short_name', svc.short_name) else line end order by position)
          into new.service_lines
          from jsonb_array_elements(new.service_lines) with ordinality as entry(line, position)
          left join public.sale_services svc on svc.code = line->>'service_id';
    end if;
    if nullif(btrim(new.service_short_name), '') is null then
        new.service_short_name := private.payment_short_name(new);
    end if;
    return new;
end;
$$;
revoke all on function private.snapshot_service_short_name() from public, anon, authenticated;

drop trigger if exists payments_service_short_name on public.payments;
create trigger payments_service_short_name before insert on public.payments
for each row execute function private.snapshot_service_short_name();

-- Past payments: lines get their short_name; free-text ones are named by hand.
update public.payments p set
    service_lines = (select jsonb_agg(line || jsonb_build_object('short_name', coalesce(svc.short_name, line->>'name')) order by position)
                       from jsonb_array_elements(p.service_lines) with ordinality as entry(line, position)
                       left join public.sale_services svc on svc.code = line->>'service_id')
where p.service_lines is not null and jsonb_array_length(p.service_lines) > 0;
update public.payments p set service_short_name = private.payment_short_name(p)
where p.service_short_name is null;
update public.payments set service_short_name = 'Suavizado de líneas'
where service_short_name is null and service_catalog_code is null and service_lines is null
  and category = 'Otro servicio' and service_desc ilike 'Botox%';

-- Sheets export: short names only.
create or replace function public.accounting_export(p_token text)
 returns json
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
    if p_token is null or not exists (select 1 from private.sync_tokens where name = 'contabilidad_sheets' and token = p_token) then
        raise exception 'not allowed' using errcode = '42501';
    end if;
    perform private.acct_generate_recurring_core();
    return json_build_object(
        'generated_at', now(),
        'settings', (select row_to_json(s) from public.acct_settings s where id = 1),
        'categories', (select coalesce(json_agg(c order by c.sort, c.name), '[]') from public.acct_categories c),
        'expenses', (select coalesce(json_agg(json_build_object(
            'fecha', e.spent_on, 'descripcion', e.description, 'proveedor', e.vendor, 'categoria', e.category, 'libro', e.ledger,
            'monto', e.amount, 'cuenta', e.account, 'pagado_por', e.paid_by, 'estado', e.reimb_status, 'fecha_reembolso', e.reimbursed_on, 'metodo_pago', e.payment_method, 'reembolsado_desde', e.reimbursed_from, 'origen_fondos', e.reimbursement_funds, 'monto_reembolsado', e.reimbursed_amount,
            'nota', e.note, 'origen', e.source, 'recibo', e.receipt_path is not null, 'fijo', e.recurring_id is not null) order by e.spent_on), '[]')
            from public.acct_expenses e where e.deleted_at is null),
        'movements', (select coalesce(json_agg(json_build_object(
            'fecha', m.moved_on, 'socio', m.partner, 'tipo', m.kind, 'monto', m.amount, 'concepto', m.concept, 'confirmado', m.confirmed, 'destino', m.allocation_kind, 'asignado', m.allocation_amount, 'detalle', m.allocation_detail,
            'nota', replace(coalesce(m.note, ''), ' [libro]', '')) order by m.moved_on), '[]')
            from public.acct_partner_movements m where m.deleted_at is null),
        'income', (select coalesce(json_agg(x order by x.fecha), '[]') from (
            select i.received_on as fecha, i.client as cliente, i.service as servicio, i.category as categoria, i.method as metodo,
                   i.amount as monto, 0::numeric as impuesto, 0::numeric as recargo, i.amount as total, i.ledger as libro,
                   false as anulado, 'Libro original' as origen, i.note as nota, 0::numeric as descuento,
                   null::text as codigo_servicio, null::uuid as cobro_id, null::jsonb as detalle_servicios,
                   null::numeric as total_original, 0::numeric as ajuste, 0::numeric as propina, null::uuid as cobro_conjunto
              from public.acct_income i where i.deleted_at is null
            union all
            select p.paid_on, p.patient_name,
                   concat_ws(' + ', case when p.amount > 0 or p.product_desc is null then coalesce(p.service_short_name, p.category) end, p.product_desc),
                   coalesce(p.category, 'Sin categoría'), p.method,
                   p.amount - p.discount + p.product_amount, p.tax, p.surcharge, p.total, p.ledger,
                   p.voided_at is not null, 'Cobros', p.notes, p.discount,
                   null::text, p.id,
                   coalesce(details.lines, case when p.service_catalog_code is not null then jsonb_build_array(jsonb_build_object(
                       'name', coalesce(p.service_short_name, p.category), 'category', p.category,
                       'amount', p.amount, 'discount', p.discount)) end),
                   p.original_total, coalesce(p.total - p.original_total, 0), p.tip_amount, p.checkout_id
              from public.payments p
              left join public.sale_services svc on svc.code = p.service_catalog_code
              left join lateral (
                  select jsonb_agg((entry.line - 'billing_code' - 'service_id' - 'quantity' - 'unit' - 'unit_price' - 'short_name')
                             || jsonb_build_object('name', coalesce(entry.line->>'short_name', entry.line->>'name')) order by entry.position) as lines
                    from jsonb_array_elements(coalesce(p.service_lines, '[]')) with ordinality as entry(line, position)
                  having count(*) > 0
              ) details on true) x),
        'recurring', (select coalesce(json_agg(json_build_object(
            'descripcion', r.description, 'proveedor', r.vendor, 'categoria', r.category, 'monto', r.amount, 'dia', r.day_of_month,
            'pagado_por', r.paid_by, 'cuenta', r.account, 'desde', r.starts_on, 'hasta', r.ends_on, 'activo', r.active) order by r.description), '[]')
            from public.acct_recurring r)
    );
end $function$;

notify pgrst, 'reload schema';
commit;

-- register_checkout keeps a typed "Otro servicio" name as the short name (it lists its columns).
begin;
do $migration$
declare
    definition text := pg_get_functiondef('public.register_checkout(uuid, jsonb, date, text, text, text, text, numeric, text)'::regprocedure);
    cols constant text := 'category, ledger, service_tax, service_desc,';
    vals constant text := 'line.category, p_ledger, line.service_tax, line.service_desc,';
begin
    if position('service_short_name' in definition) > 0 then return; end if;
    if (length(definition) - length(replace(definition, cols, ''))) <> length(cols)
        or (length(definition) - length(replace(definition, vals, ''))) <> length(vals) then
        raise exception 'Unexpected register_checkout definition';
    end if;
    definition := replace(definition, cols, 'category, ledger, service_tax, service_short_name, service_desc,');
    definition := replace(definition, vals, 'line.category, p_ledger, line.service_tax, nullif(btrim(line.service_short_name), ''''), line.service_desc,');
    execute definition;
end;
$migration$;
notify pgrst, 'reload schema';
commit;
