-- Prepaid packages of 3 microneedling sessions, asked by the clinic on 2026-12-25:
-- $765 alone; $1,170 with salmon PDRN or exosomes.
update public.sale_services
set package_min_sessions = 3,
    package_session_price = case code when 'MICROAGUJAS' then 255 else 390 end,
    updated_at = now()
where code in ('MICROAGUJAS', 'MICROAGUJAS-PDRN', 'MICROAGUJAS-EXOSOMAS');
