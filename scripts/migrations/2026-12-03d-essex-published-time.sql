-- ENTRY 898 (4): the Essex article's real publish time, as T1 recorded it (STATUS 30 Nov 21:05: the row's updated_at at
-- insert, 19:57:12Z, before any later edit; ENTRY 895 PUBLISHED at 19:57 GMT). One row, guarded: only if it is still NULL.
-- Run after 2026-12-03c, in BEGIN READ WRITE with the usual timeouts. UNDO: *-UNDO.sql.
UPDATE public.editorials SET published_time = '2026-11-30T19:57:12Z' WHERE slug = '2ni6zpg1vb' AND published_time IS NULL;
