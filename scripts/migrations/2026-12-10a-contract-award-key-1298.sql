-- ENTRY 1298 (Cowork decision, 10 Dec 2026; design T1 17:0x, T2 DESIGN OK with 6 conditions): reused award ids keep
-- separate rows; amendments replace; dynamic market notices (UK13 to UK16, supplier admissions) leave contract counts.
-- Scope: ocids already in government_contracts only. Nothing is deleted from contract_notices.
--   1. Backup table (UNDO source; listed in refresh-no.txt, ENTRY 1260).
--   2. government_contracts.award_release (the release_id of the award notice a row stands for) and award_notice_type.
--      Existing rows: the latest award notice of their (ocid, award_id) whose normalised first supplier equals the row's.
--   3. One row for each other first supplier of the same (ocid, award_id): the earlier awards a reused id overwrote.
--   4. Unique key (ocid, award_id, contract_id, award_release).
--   5. government_contracts_counted (CREATE OR REPLACE, same columns) and contract_awards (rebuilt with its dependants
--      organisation_contracts and organisation_index, same definitions) leave out rows from UK13 to UK16 notices.
-- UNDO: scripts/migrations/2026-12-10a-contract-award-key-1298-UNDO.sql.
BEGIN;
SET LOCAL lock_timeout = '5s'; -- the DB rule (production-db-load-rules)
SET LOCAL statement_timeout = '60s'; -- the DB rule; the longest statement measured 8.6 s

-- 1. Backup.
CREATE TABLE public.government_contracts_backup_20261210 AS SELECT * FROM public.government_contracts;

-- Normalised first-supplier name, as the dry runs measured (punctuation and company words removed).
CREATE OR REPLACE FUNCTION pg_temp.norm_supplier(t text) RETURNS text LANGUAGE sql IMMUTABLE AS $f$
  SELECT regexp_replace(btrim(regexp_replace(regexp_replace(upper(coalesce(t, '')), '[^A-Z0-9 ]', ' ', 'g'),
    '\m(LIMITED|LTD|PLC|LLP|UK|THE|CO|COMPANY|GROUP)\M', '', 'g')), '\s+', ' ', 'g')
$f$;

-- Award notices (not amendments), one per (ocid, release, award), with their first supplier.
CREATE TEMP TABLE aw ON COMMIT DROP AS
SELECT DISTINCT ON (cn.ocid, cn.release_id, cn.award_id)
  cn.ocid, cn.release_id, cn.award_id, cn.notice_type, cn.published_at, cn.status, cn.value, cn.title, cn.buyer_slug,
  cn.suppliers->0->>'name' AS supplier, pg_temp.norm_supplier(cn.suppliers->0->>'name') AS s0
FROM public.contract_notices cn
WHERE cn.ocid IN (SELECT DISTINCT ocid FROM public.government_contracts WHERE ocid IS NOT NULL)
  AND cn.award_id IS NOT NULL AND cn.award_id <> ''
  AND 'award' = ANY (cn.tags) AND NOT ('awardUpdate' = ANY (cn.tags))
  AND jsonb_array_length(coalesce(cn.suppliers, '[]'::jsonb)) > 0
ORDER BY cn.ocid, cn.release_id, cn.award_id, cn.published_at;
CREATE INDEX ON aw (ocid, award_id, s0);
ANALYZE aw; -- temp tables have no statistics until analysed; without them the insert took 64 s, with them 66 ms

-- 2. New columns, filled for existing rows.
ALTER TABLE public.government_contracts ADD COLUMN award_release text, ADD COLUMN award_notice_type text;
UPDATE public.government_contracts gc SET award_release = x.release_id, award_notice_type = x.notice_type
FROM (
  SELECT DISTINCT ON (g.id) g.id, a.release_id, a.notice_type
  FROM public.government_contracts g JOIN aw a ON a.ocid = g.ocid AND a.award_id = g.award_id AND a.s0 = pg_temp.norm_supplier(g.supplier)
  ORDER BY g.id, a.published_at DESC
) x WHERE x.id = gc.id;
-- Rows with no matching award notice keep one fixed value, so the key stays unique as before. Legacy rows with no ocid
-- (the NOT VALID check government_contracts_ocid_required) are left untouched: an update would re-check them.
UPDATE public.government_contracts SET award_release = '' WHERE award_release IS NULL AND ocid IS NOT NULL;
-- Their notice type, where any award notice of the pair names one (for the dynamic market exclusion).
UPDATE public.government_contracts gc SET award_notice_type = x.notice_type
FROM (SELECT DISTINCT ON (ocid, award_id) ocid, award_id, notice_type FROM aw ORDER BY ocid, award_id, published_at DESC) x
WHERE gc.award_notice_type IS NULL AND x.ocid = gc.ocid AND x.award_id = gc.award_id;

-- The existing rows' normalised suppliers, computed once (the dry run took 39 s computing them per row).
CREATE TEMP TABLE gcn ON COMMIT DROP AS SELECT ocid, award_id, pg_temp.norm_supplier(supplier) AS s0 FROM public.government_contracts WHERE ocid IS NOT NULL;
CREATE INDEX ON gcn (ocid, award_id, s0);
ANALYZE gcn;

-- 4 (before 3, so the added rows fit). The key.
DROP INDEX public.government_contracts_ocds_key;
CREATE UNIQUE INDEX government_contracts_ocds_key ON public.government_contracts USING btree (ocid, award_id, contract_id, award_release);

-- Fresh statistics after the update and the new index, so the insert's per-pair lookup uses the index (it took 41 s without).
ANALYZE public.government_contracts;

-- Each (ocid, award_id)'s first existing row, which gives an added row its department, description and contract_id
-- (a lateral lookup here made the planner scan the table 6,877 times: 27 to 41 s).
-- Only awards whose stored row was matched to an award notice (award_release <> ''): dry run 2 found 762 of 1,115 added
-- rows sat beside stored rows with an EMPTY supplier, where a new row would attribute a supplier the table never had,
-- not restore an overwritten award (outside ENTRY 1298).
CREATE TEMP TABLE gfirst ON COMMIT DROP AS SELECT DISTINCT ON (ocid, award_id) ocid, award_id, dept_slug, title, status, description, contract_id FROM public.government_contracts WHERE ocid IS NOT NULL AND award_release <> '' ORDER BY ocid, award_id, id;
CREATE INDEX ON gfirst (ocid, award_id);
ANALYZE gfirst;

-- 3. The earlier awards (updated_at = the notice's published time, not now(), so an older award never looks newer: T2): for each (ocid, award_id) in the table, one row per other first supplier (its latest notice).
INSERT INTO public.government_contracts (dept_slug, title, supplier, value, awarded_date, status, description, updated_at, ocid, award_id, contract_id, award_release, award_notice_type)
SELECT g.dept_slug, coalesce(a.title, g.title), a.supplier, a.value, to_char(a.published_at AT TIME ZONE 'Europe/London', 'YYYY-MM-DD'),
  coalesce(a.status, g.status), g.description, a.published_at, a.ocid, a.award_id, g.contract_id, a.release_id, a.notice_type
FROM (
  SELECT DISTINCT ON (a.ocid, a.award_id, a.s0) a.*
  FROM aw a
  WHERE coalesce(a.notice_type, '') NOT IN ('UK13', 'UK14', 'UK15', 'UK16')
  ORDER BY a.ocid, a.award_id, a.s0, a.published_at DESC
) a
JOIN gfirst g ON g.ocid = a.ocid AND g.award_id = a.award_id
WHERE NOT EXISTS (SELECT 1 FROM gcn e WHERE e.ocid = a.ocid AND e.award_id = a.award_id AND e.s0 = a.s0);

COMMIT;
