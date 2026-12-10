-- UNDO of ENTRY 1300 step (e): put back the supplier and status of every row step (e) changed, from its backup table.
-- Safe while sync-government-contracts is paused (rows the sync changed afterwards would be reverted too).
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
UPDATE public.government_contracts g SET supplier = b.supplier, status = b.status
FROM public.government_contracts_backup_20261210e b
WHERE b.id = g.id AND (g.supplier IS DISTINCT FROM b.supplier OR g.status IS DISTINCT FROM b.status);
COMMIT;
