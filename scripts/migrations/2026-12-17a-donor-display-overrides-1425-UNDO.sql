-- UNDO for 2026-12-17a-donor-display-overrides-1425.sql. Drops the list (its rows are kept in a private file outside the repository).
BEGIN READ WRITE;
SET LOCAL statement_timeout = '60s';
SET LOCAL lock_timeout = '5s';
DROP FUNCTION IF EXISTS public.donor_display_overrides_list();
DROP TABLE IF EXISTS public.donor_display_overrides;
COMMIT;
