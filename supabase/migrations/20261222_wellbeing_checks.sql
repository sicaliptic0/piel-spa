-- "Enviar WhatsApp preguntando cómo está" — 2026-12-11.
--
-- A check in each encounter (new or already saved). On send_on, at 11 AM New
-- York time or later, send-wellbeing-checks sends the approved template
-- seguimiento_tratamiento ("¿cómo te has sentido después de tu … del …?",
-- buttons Todo bien / Tengo una pregunta). The reply lands in Mensajes.
-- One per encounter. Unchecking before it goes out deletes the row.

create table if not exists public.wellbeing_checks (
    id uuid primary key default gen_random_uuid(),
    patient_id uuid not null,
    encounter_id text not null unique,
    days_after int not null default 2,
    send_on date not null,                 -- New York date it goes out
    treatment text not null,               -- {{2}} of the template, e.g. "aplicación de Botox"
    visit_date date not null,              -- {{3}}
    status text not null default 'scheduled'
        check (status in ('scheduled', 'sending', 'sent', 'failed', 'skipped')),
    sent_at timestamptz,
    error text,
    created_by uuid default auth.uid(),
    created_at timestamptz not null default now()
);
create index if not exists wellbeing_checks_due_idx on public.wellbeing_checks (send_on) where status = 'scheduled';
create index if not exists wellbeing_checks_patient_idx on public.wellbeing_checks (patient_id);
alter table public.wellbeing_checks enable row level security;

drop policy if exists "admin_all_wellbeing_checks" on public.wellbeing_checks;
create policy "admin_all_wellbeing_checks" on public.wellbeing_checks
    for all to authenticated
    using (public.is_admin())
    with check (public.is_admin());

-- Hourly; the function itself only sends between 11:00 and 19:59 New York time.
select cron.unschedule('wellbeing-checks')
where exists (select 1 from cron.job where jobname = 'wellbeing-checks');

select cron.schedule(
    'wellbeing-checks',
    '15 * * * *',
    $job$
    select net.http_post(
        url := 'https://qkjmrnqkoipdltauweub.supabase.co/functions/v1/send-wellbeing-checks',
        headers := '{"Content-Type": "application/json", "Authorization": "Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFram1ybnFrb2lwZGx0YXV3ZXViIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzM1MTkyMjgsImV4cCI6MjA4OTA5NTIyOH0.EGqgJ9RNY9vYfuVeeEcGoMu_cIaygRq0hnyT-iE7zTw"}'::jsonb,
        body := '{}'::jsonb
    );
    $job$
);
