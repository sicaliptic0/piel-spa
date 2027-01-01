-- "Pedir foto" in the encounter's follow-up WhatsApp — 2026-12-23.
-- When on, send-wellbeing-checks also asks the patient for a front photo.
alter table public.wellbeing_checks add column if not exists request_photo boolean not null default false;
notify pgrst, 'reload schema';
