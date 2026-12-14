-- ENTRY 1358e(4) (owner rule 1358c, 14 Dec 2026: no deletes): rows the source no longer lists are MARKED gone, not deleted.
-- gone_at NULL = current. Nullable, no default: a catalogue-only change, no table rewrite. The sync code (lib/petitions.ts,
-- lib/lords-votes.ts, lib/edms.ts, scripts/import-petitions.js) sets it; the pages read only rows with gone_at IS NULL.
-- Apply BEFORE the code is deployed (the readers filter on the column). The keep_old_row triggers record each marking.
BEGIN READ WRITE;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
ALTER TABLE public.petition_constituency_signatures ADD COLUMN IF NOT EXISTS gone_at timestamptz;
ALTER TABLE public.lords_division_votes ADD COLUMN IF NOT EXISTS gone_at timestamptz;
ALTER TABLE public.early_day_motion_signatures ADD COLUMN IF NOT EXISTS gone_at timestamptz;
NOTIFY pgrst, 'reload schema';
COMMIT;
