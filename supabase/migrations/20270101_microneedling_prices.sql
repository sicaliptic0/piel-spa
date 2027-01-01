-- Microneedling $300 per session; with salmon PDRN or exosomes $450. Asked by the clinic on 2026-12-25.
-- One service each, so the history says which product was used. No promo, hidden from the WhatsApp assistant.
begin;

update public.sale_services
set sale_price = 300, notes = 'TF-04 (Dermapen + ácido hialurónico) es una variante distinta.', updated_at = now()
where code = 'MICROAGUJAS';

insert into public.sale_services
  (code, name, category, unit, status, sale_price, sort_order, short_name, billing_code, bot_visible)
values
  ('MICROAGUJAS-PDRN', 'Microagujas (microneedling) con PDRN de salmón', 'Textura y poros', 'sesión', 'available', 450, 10, 'Renovación de la piel II', 'MICROAGUJAS-PDRN', false),
  ('MICROAGUJAS-EXOSOMAS', 'Microagujas (microneedling) con exosomas', 'Textura y poros', 'sesión', 'available', 450, 10, 'Renovación de la piel III', 'MICROAGUJAS-EXOSOMAS', false)
on conflict (code) do nothing;

update public.recommendation_templates
set service_codes = service_codes || array['MICROAGUJAS-PDRN', 'MICROAGUJAS-EXOSOMAS'], updated_at = now()
where 'MICROAGUJAS' = any(service_codes) and not ('MICROAGUJAS-PDRN' = any(service_codes));

commit;
