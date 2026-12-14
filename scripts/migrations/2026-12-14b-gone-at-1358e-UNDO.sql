-- Undo of 2026-12-14b only AFTER the code that reads gone_at is rolled back. Refuses if any row is marked gone (that would
-- bring removed rows back onto the pages and lose the date).
BEGIN READ WRITE;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM public.petition_constituency_signatures WHERE gone_at IS NOT NULL)
     OR EXISTS (SELECT 1 FROM public.lords_division_votes WHERE gone_at IS NOT NULL)
     OR EXISTS (SELECT 1 FROM public.early_day_motion_signatures WHERE gone_at IS NOT NULL)
  THEN RAISE EXCEPTION 'rows are marked gone: not undone'; END IF;
END $$;
ALTER TABLE public.petition_constituency_signatures DROP COLUMN gone_at;
ALTER TABLE public.lords_division_votes DROP COLUMN gone_at;
ALTER TABLE public.early_day_motion_signatures DROP COLUMN gone_at;
NOTIFY pgrst, 'reload schema';
COMMIT;
