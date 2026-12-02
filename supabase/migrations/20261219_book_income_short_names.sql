-- Libro original (acct_income, imported before Cobros): services renamed to their short names.
-- The original text is kept in original_service (not shown anywhere). Non-service rows (bank bonus, Jornada Estética) stay as they were.
begin;
update public.acct_income i set
    service = v.short_name,
    note = concat_ws(' ', nullif(btrim(i.note), ''), 'Texto original: ' || i.service || '.')
from (values
    ('07bb6068-fe1d-4be7-86de-1928e53e989f'::uuid, 'Suavizado de líneas'),
    ('1211143e-4fce-4b6c-80b6-25e518b78f73'::uuid, 'Suavizado de líneas'),
    ('85157975-1c49-4f75-920a-6f3702947f23'::uuid, 'Suavizado de líneas'),
    ('2998f9a9-9518-4e89-ba5f-45c418c8bada'::uuid, 'Suavizado de líneas'),
    ('af22ed13-be37-49c1-901c-c55000620385'::uuid, 'Suavizado de líneas'),
    ('4f7d72ff-42ec-4f79-a7bf-74598d72721e'::uuid, 'Suavizado de líneas'),
    ('1f52ed43-23e0-48ad-9281-faf572397ed1'::uuid, 'Suavizado de líneas'),
    ('bd677d24-5416-40a9-af5c-b0ee459a4820'::uuid, 'Bioestimulación facial II + Suavizado de líneas + Consulta'),
    ('9105f232-3f41-426b-8423-9290f2f44361'::uuid, 'Control de peso'),
    ('145f5b21-2727-40a8-bc11-397b734ab030'::uuid, 'Control de peso'),
    ('34aa6c8f-2737-4965-895b-1f14cf88a362'::uuid, 'Control de peso · envío')
) as v(id, short_name)
where i.id = v.id and i.deleted_at is null and i.service is distinct from v.short_name;
commit;

-- The note is printed in the book, so the original text moves to a column nothing shows.
begin;
alter table public.acct_income add column if not exists original_service text;
update public.acct_income
   set original_service = substring(note from 'Texto original: (.*)\.$'),
       note = nullif(btrim(regexp_replace(note, '\s*Texto original: .*\.$', '')), '')
 where note ~ 'Texto original: .*\.$' and original_service is null;
commit;
