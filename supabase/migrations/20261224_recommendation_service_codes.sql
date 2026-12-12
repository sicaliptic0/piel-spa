-- Care texts that come with each treatment — 2026-12-12.
--
-- service_codes: the sale_services codes a text belongs to. Picking one of them
-- in an encounter adds the text by itself (it is still only sent if the staff
-- turns on "Enviar al guardar"). Edited in "Recomendaciones".
-- Only the matches that are certain are filled in; the rest wait for the
-- clinic's review.

alter table public.recommendation_templates add column if not exists service_codes text[] not null default '{}';

update public.recommendation_templates t
set service_codes = v.codes
from (values
    -- Botox, face or neck (the underarm text stays optional)
    ('bcb400dd-fc00-4cf0-80ec-8c603b3289d7', array['TOXINA-UNIDAD']),
    -- Hyaluronic acid fillers: lips, under-eye, facial harmonization
    ('4efc2e22-9792-4185-9577-4c232c7baab1', array['RD-01', 'RD-02', 'S-61F341EE-25E2-42BE-B75B-1122F521386D']),
    -- Sculptra
    ('52ed9070-18c8-45d8-853a-0894600f82a6', array['BE-02']),
    -- Endolifting: face, face and neck (not arms, abdomen or back)
    ('1caf5a40-1e4c-4fd1-bd05-d3d23337c96b', array['ENDOLIFTING', 'S-23889BC3-5A44-4257-B33D-AD0F0476730D'])
) as v(id, codes)
where t.id::text = v.id and t.service_codes = '{}';
