-- UNDO of 2026-12-03c-editorials-published-time.sql (ENTRY 898). Revert the code first (it reads and writes the column).
ALTER TABLE public.editorials DROP COLUMN published_time;
