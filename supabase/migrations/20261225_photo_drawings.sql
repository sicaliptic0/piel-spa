-- Drawings over the encounter photos — 2026-12-12.
--
-- photo_drawings: strokes by photo URL, or by "before URL|after URL" for a
-- comparison (format in admin-photos.js). The photo files are never modified.
-- Same access rules as the rest of clinical_history.

alter table public.clinical_history add column if not exists photo_drawings jsonb not null default '{}'::jsonb;
