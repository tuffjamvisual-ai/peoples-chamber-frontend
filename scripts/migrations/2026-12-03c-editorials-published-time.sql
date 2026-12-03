-- ENTRY 898 (owner yes to option 1 of 897 (3), 30 Nov 2026; restarted by ENTRY 984 item 3): the time an article was first
-- published. Nullable, no default, no backfill: old articles keep NULL and their pages keep the date as now. The publish
-- script fills it with the write time on INSERT only (never on a later update). No index (read with the row it belongs to).
-- Run in BEGIN READ WRITE with statement_timeout 60s and lock_timeout 5s, not 03:00 to 04:00. UNDO: *-UNDO.sql.
ALTER TABLE public.editorials ADD COLUMN published_time timestamptz NULL;
COMMENT ON COLUMN public.editorials.published_time IS 'When the article was first published (ENTRY 898); NULL for articles published before 3 Dec 2026 unless set by hand with UNDO.';
