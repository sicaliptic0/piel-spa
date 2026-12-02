-- Recommendations picked in an encounter but not sent yet: kept with the encounter
-- until staff choose "Enviar recomendaciones al guardar". The portal does not show it
-- (a patient can read their own encounter rows through the API, as before).
begin;
alter table public.clinical_history
    add column if not exists pending_recommendations jsonb not null default '[]'::jsonb
        check (jsonb_typeof(pending_recommendations) = 'array');
notify pgrst, 'reload schema';
commit;
