-- Where each encounter happened — 2026-12-11.
--
-- Divine Bliss Studio charges its own patients, so encounters there must not
-- show "Por cobrar" / "Cobrar" in Atendidos, the patient history or Inicio.
-- clinical_history.clinic: 'piel_spa' (Manhattan) or 'divine_bliss'.
-- Backfill: Divine Bliss when that day the patient had a Divine Bliss
-- appointment, or the visit was a Friday (Manhattan doesn't open Fridays).

alter table public.clinical_history add column if not exists clinic text;
alter table public.clinical_history drop constraint if exists clinical_history_clinic_check;
alter table public.clinical_history add constraint clinical_history_clinic_check
    check (clinic is null or clinic in ('piel_spa', 'divine_bliss'));

update public.clinical_history ch
set clinic = case
    when extract(dow from ch.visit_date) = 5
      or exists (select 1 from public.appointments a
                 where a.patient_id::text = ch.patient_id::text
                   and a.appointment_date = ch.visit_date
                   and a.location = 'divine_bliss')
    then 'divine_bliss' else 'piel_spa' end
where ch.clinic is null;

-- day_sheet ("Atendidos") also returns the clinic. The return type changes, so drop first.
drop function if exists public.day_sheet(date);
create function public.day_sheet(p_date date)
returns table (
    id text,
    patient_id text,
    visit_date text,
    visit_time text,
    first_name text,
    last_name text,
    dob text,
    phone text,
    city text,
    state text,
    procedures_summary text,
    procedures_detail jsonb,
    procedures_realized_ids text,
    amount numeric,
    frontdesk_notes text,
    clinic text
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
    if not (public.is_admin() or public.is_frontdesk()) then
        raise exception 'not allowed' using errcode = '42501';
    end if;
    return query
    select
        ch.id::text,
        ch.patient_id::text,
        ch.visit_date::text,
        ch.visit_time::text,
        p.first_name::text,
        p.last_name::text,
        p.dob::text,
        p.phone::text,
        ah.city::text,
        ah.state::text,
        ch.procedures_summary,
        ch.procedures_detail,
        to_jsonb(ch.procedures_realized_ids)::text,
        ch.amount,
        ch.frontdesk_notes,
        ch.clinic
    from public.clinical_history ch
    left join public.profiles p on p.id = ch.patient_id
    left join lateral (
        select a.city, a.state from public.admission_history a
        where a.patient_id = ch.patient_id
        limit 1
    ) ah on true
    where ch.visit_date = p_date
    order by ch.visit_time nulls last;
end;
$$;
revoke all on function public.day_sheet(date) from public, anon;
grant execute on function public.day_sheet(date) to authenticated;
