-- Undo of 2026-12-14d only AFTER the code reading gone_at is rolled back. Unmarks exactly the rows this migration marked
-- (all gone_at values on revolving_door come from it), drops the new index and the column.
BEGIN READ WRITE;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
DROP INDEX IF EXISTS public.revolving_door_current_key;
ALTER TABLE public.revolving_door DROP COLUMN IF EXISTS gone_at;
COMMIT;
