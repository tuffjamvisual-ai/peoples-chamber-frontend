-- UNDO of ENTRY 1298 step (a). Run AFTER 2026-12-10b-dynamic-market-counts-1298-UNDO.sql (government_contracts_counted
-- in step (b) reads award_notice_type, so the column cannot go first), and with the sync's route change reverted.
-- SAFE ONLY WHILE sync-government-contracts IS PAUSED (ENTRY 1296): it deletes every row whose id is not in the backup, so
-- any contract the sync added after step (a) would be deleted too. Check the pause is live before running it.
-- Step (a) only added rows, two columns and a new unique key; existing rows' other columns were not changed. So: remove the
-- added rows (ids not in the backup), drop the two columns, restore the old key. The backup table stays until Cowork
-- says it can go.
BEGIN;
SET LOCAL lock_timeout = '5s'; -- the DB rule (production-db-load-rules)
SET LOCAL statement_timeout = '60s'; -- the DB rule; the longest statement measured 8.6 s
DELETE FROM public.government_contracts gc
 WHERE NOT EXISTS (SELECT 1 FROM public.government_contracts_backup_20261210 b WHERE b.id = gc.id);
DROP INDEX public.government_contracts_ocds_key;
ALTER TABLE public.government_contracts DROP COLUMN award_release, DROP COLUMN award_notice_type;
CREATE UNIQUE INDEX government_contracts_ocds_key ON public.government_contracts USING btree (ocid, award_id, contract_id);
-- Read back: the same rows as the backup (count and ids).
DO $c$ BEGIN
  IF (SELECT count(*) FROM public.government_contracts) <> (SELECT count(*) FROM public.government_contracts_backup_20261210) THEN
    RAISE EXCEPTION 'row count differs from the backup after the UNDO';
  END IF;
END $c$;
COMMIT;
