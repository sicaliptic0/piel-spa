-- Reminder one week before, for appointments booked far ahead — 2026-12-12.
--
-- scheduled_at: when the current date was chosen (booked, or last moved to
-- another day). More than a month before the appointment = it also gets the
-- one-week notice (send-appointment-reminders), besides the day-before one.
-- week_reminder_sent_at / week_reminder_channel: when and how it went out.
--
-- The reset function also clears whatsapp_reminder_at again: 20261103 dropped
-- that line, so a moved appointment lost its WhatsApp reminder.

alter table public.appointments add column if not exists scheduled_at timestamptz;
update public.appointments set scheduled_at = created_at where scheduled_at is null;
alter table public.appointments alter column scheduled_at set default now();
alter table public.appointments add column if not exists week_reminder_sent_at timestamptz;
alter table public.appointments add column if not exists week_reminder_channel text;

create or replace function public.appointments_reset_reminder()
returns trigger
language plpgsql
as $$
begin
    if new.appointment_date is distinct from old.appointment_date
       or new.appointment_time is distinct from old.appointment_time then
        new.reminder_sent_at := null;
        new.reminder_channel := null;
        new.whatsapp_reminder_at := null;
        new.patient_confirmed_at := null;
        new.patient_confirmed_via := null;
    end if;
    -- Another hour on the same day doesn't repeat the one-week notice.
    if new.appointment_date is distinct from old.appointment_date then
        new.scheduled_at := now();
        new.week_reminder_sent_at := null;
        new.week_reminder_channel := null;
    end if;
    return new;
end;
$$;
