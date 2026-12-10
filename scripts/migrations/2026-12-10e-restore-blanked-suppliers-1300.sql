-- ENTRY 1300 (4) step (e) (Cowork 10 Dec 2026; rule agreed by T1 and T2 at 18:4x): restore the supplier of government_contracts
-- rows that a later notice blanked. A row is restored when ALL hold: its supplier is empty; an earlier notice for the same
-- (ocid, award_id) named a supplier; the newest notice for that (ocid, award_id) names none and is a UK9 implementation,
-- UK10 amendment or UK11 termination notice (or tagged contractTermination, contractAmendment or implementation); and it is
-- not a cancellation (UK12, tenderCancellation or status cancelled: an empty supplier is then correct). 588 rows on the
-- 10 Dec copy. Supplier = the newest notice that named one (suppliers[0]); status = the blanking notice's status where it
-- has one (UK11: terminated), else the row's own. A full backup table first (UNDO source; refresh-no.txt line, ENTRY 1260).
-- UNDO: 2026-12-10e-restore-blanked-suppliers-1300-UNDO.sql.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

CREATE TABLE public.government_contracts_backup_20261210e AS SELECT * FROM public.government_contracts;

-- The empty rows and their (ocid, award_id) pairs first, analysed, so the notice lookups use the ocid index (the first dry
-- run, one query, took 32 s).
CREATE TEMP TABLE empty ON COMMIT DROP AS
  SELECT g.id, g.ocid, g.award_id, g.status FROM public.government_contracts g
  WHERE g.ocid IS NOT NULL AND coalesce(btrim(g.supplier), '') = '';
CREATE TEMP TABLE ep ON COMMIT DROP AS SELECT DISTINCT ocid, award_id FROM empty;
CREATE INDEX ON ep (ocid, award_id);
ANALYZE empty; ANALYZE ep;
CREATE TEMP TABLE pn ON COMMIT DROP AS
  SELECT cn.ocid, cn.award_id, cn.published_at, cn.tags, cn.notice_type, cn.status,
    jsonb_array_length(coalesce(cn.suppliers, '[]'::jsonb)) AS nsup, btrim(cn.suppliers->0->>'name') AS s0
  FROM public.contract_notices cn
  WHERE cn.ocid IN (SELECT ocid FROM ep) AND cn.award_id IS NOT NULL;
DELETE FROM pn WHERE NOT EXISTS (SELECT 1 FROM ep WHERE ep.ocid = pn.ocid AND ep.award_id = pn.award_id);
ANALYZE pn;

CREATE TEMP TABLE blanked ON COMMIT DROP AS
WITH latest AS (
  SELECT DISTINCT ON (ocid, award_id) ocid, award_id, tags, notice_type, status, nsup FROM pn ORDER BY ocid, award_id, published_at DESC),
named AS (
  SELECT DISTINCT ON (ocid, award_id) ocid, award_id, s0 AS supplier FROM pn WHERE coalesce(s0, '') <> '' ORDER BY ocid, award_id, published_at DESC)
SELECT e.id, n.supplier, coalesce(l.status, e.status) AS status
FROM empty e JOIN latest l USING (ocid, award_id) JOIN named n USING (ocid, award_id)
WHERE l.nsup = 0
  AND (l.notice_type IN ('UK9', 'UK10', 'UK11') OR l.tags && ARRAY['contractTermination', 'contractAmendment', 'implementation'])
  AND NOT ('tenderCancellation' = ANY (l.tags) OR coalesce(l.notice_type, '') = 'UK12' OR coalesce(e.status, '') = 'cancelled');

UPDATE public.government_contracts g SET supplier = b.supplier, status = b.status, updated_at = g.updated_at
FROM blanked b WHERE b.id = g.id;

COMMIT;
