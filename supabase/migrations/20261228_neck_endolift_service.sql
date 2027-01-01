-- Neck-only endolift, $1,200, approved by the clinic on 2026-12-12.
-- Hidden from the WhatsApp assistant until the clinic asks for it; no promo.
-- Uses the face and neck aftercare text. Safe to run again.
begin;

insert into public.sale_services
  (code, name, category, unit, status, sale_price, sort_order, short_name, billing_code,
   bot_visible, bot_price_mode, bot_description, bot_name_en, bot_description_en)
values
  ('ENDOLIFTING-CUELLO', 'Endolifting con endoláser de cuello', 'Flacidez', 'sesión', 'available', 1200, 30,
   'Reafirmación de cuello', 'ENDOLIFTINGCUELLO',
   false, 'from', 'Requiere valoración médica previa.', 'Neck endolift (endolaser)', 'Requires a prior medical assessment.')
on conflict (code) do nothing;

update public.recommendation_templates
set service_codes = array_append(service_codes, 'ENDOLIFTING-CUELLO'), updated_at = now()
where id = '1caf5a40-1e4c-4fd1-bd05-d3d23337c96b'
  and not ('ENDOLIFTING-CUELLO' = any(service_codes));

commit;
