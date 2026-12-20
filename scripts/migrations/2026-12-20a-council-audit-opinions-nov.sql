-- ENTRY 1570/1572 (Cowork; owner's standing rule: verified data loads add or update only, never delete), 20 Dec 2026.
-- council_audit_opinions: update the 46 English council rows whose 2025-26 audit opinion PSAA's November 2026 monthly
-- workbook shows as signed since the October workbook (all 'Unsigned' -> 'Delivered by backstop', with the signed date).
-- Source: https://www.psaa.co.uk/wp-content/uploads/2026/12/Opinion-data-detailed-30Nov2026-website.xlsx (md5 e90f64a2ba6d7529017955baf5f62bec; rows built with scripts/councils/build-psaa-audit-migration.mjs; the
-- other 902 rows are identical to the loaded ones). No insert, no delete. Guarded on each row still being Unsigned with no
-- date; stops unless exactly 46 rows change.
BEGIN READ WRITE;
SET LOCAL statement_timeout = '60s';
SET LOCAL lock_timeout = '5s';
DO $$
DECLARE n int;
BEGIN
  WITH v(gss, year, status, signed_date) AS (VALUES
  ('E06000016', '2025-26', 'Delivered by backstop', '2026-11-19'::date),
  ('E06000020', '2025-26', 'Delivered by backstop', '2026-11-30'::date),
  ('E06000030', '2025-26', 'Delivered by backstop', '2026-11-25'::date),
  ('E06000032', '2025-26', 'Delivered by backstop', '2026-11-30'::date),
  ('E06000042', '2025-26', 'Delivered by backstop', '2026-11-30'::date),
  ('E06000050', '2025-26', 'Delivered by backstop', '2026-11-26'::date),
  ('E06000056', '2025-26', 'Delivered by backstop', '2026-11-30'::date),
  ('E06000059', '2025-26', 'Delivered by backstop', '2026-11-25'::date),
  ('E06000061', '2025-26', 'Delivered by backstop', '2026-11-30'::date),
  ('E07000037', '2025-26', 'Delivered by backstop', '2026-11-25'::date),
  ('E07000041', '2025-26', 'Delivered by backstop', '2026-11-27'::date),
  ('E07000043', '2025-26', 'Delivered by backstop', '2026-11-13'::date),
  ('E07000047', '2025-26', 'Delivered by backstop', '2026-11-26'::date),
  ('E07000084', '2025-26', 'Delivered by backstop', '2026-11-20'::date),
  ('E07000107', '2025-26', 'Delivered by backstop', '2026-11-30'::date),
  ('E07000108', '2025-26', 'Delivered by backstop', '2026-11-27'::date),
  ('E07000111', '2025-26', 'Delivered by backstop', '2026-11-17'::date),
  ('E07000114', '2025-26', 'Delivered by backstop', '2026-11-27'::date),
  ('E07000118', '2025-26', 'Delivered by backstop', '2026-11-27'::date),
  ('E07000123', '2025-26', 'Delivered by backstop', '2026-11-26'::date),
  ('E07000124', '2025-26', 'Delivered by backstop', '2026-11-30'::date),
  ('E07000126', '2025-26', 'Delivered by backstop', '2026-11-26'::date),
  ('E07000138', '2025-26', 'Delivered by backstop', '2026-11-30'::date),
  ('E07000174', '2025-26', 'Delivered by backstop', '2026-11-24'::date),
  ('E07000176', '2025-26', 'Delivered by backstop', '2026-11-11'::date),
  ('E07000195', '2025-26', 'Delivered by backstop', '2026-11-27'::date),
  ('E07000198', '2025-26', 'Delivered by backstop', '2026-11-20'::date),
  ('E07000207', '2025-26', 'Delivered by backstop', '2026-11-30'::date),
  ('E07000210', '2025-26', 'Delivered by backstop', '2026-11-30'::date),
  ('E07000214', '2025-26', 'Delivered by backstop', '2026-11-27'::date),
  ('E08000005', '2025-26', 'Delivered by backstop', '2026-11-12'::date),
  ('E08000011', '2025-26', 'Delivered by backstop', '2026-11-27'::date),
  ('E08000013', '2025-26', 'Delivered by backstop', '2026-11-27'::date),
  ('E08000016', '2025-26', 'Delivered by backstop', '2026-11-27'::date),
  ('E08000017', '2025-26', 'Delivered by backstop', '2026-11-26'::date),
  ('E08000018', '2025-26', 'Delivered by backstop', '2026-11-30'::date),
  ('E08000024', '2025-26', 'Delivered by backstop', '2026-11-27'::date),
  ('E08000031', '2025-26', 'Delivered by backstop', '2026-11-24'::date),
  ('E09000020', '2025-26', 'Delivered by backstop', '2026-11-12'::date),
  ('E09000023', '2025-26', 'Delivered by backstop', '2026-11-30'::date),
  ('E09000028', '2025-26', 'Delivered by backstop', '2026-11-30'::date),
  ('E09000030', '2025-26', 'Delivered by backstop', '2026-11-19'::date),
  ('E09000033', '2025-26', 'Delivered by backstop', '2026-11-25'::date),
  ('E10000013', '2025-26', 'Delivered by backstop', '2026-11-25'::date),
  ('E10000016', '2025-26', 'Delivered by backstop', '2026-11-26'::date),
  ('E10000018', '2025-26', 'Delivered by backstop', '2026-11-30'::date)
  )
  UPDATE public.council_audit_opinions c
     SET status = v.status, signed_date = v.signed_date, source_month = '2026-11-30'::date,
         source_url = 'https://www.psaa.co.uk/wp-content/uploads/2026/12/Opinion-data-detailed-30Nov2026-website.xlsx'
    FROM v
   WHERE c.gss = v.gss AND c.year = v.year AND c.status = 'Unsigned' AND c.signed_date IS NULL;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 46 THEN RAISE EXCEPTION 'expected 46 rows updated, got %', n; END IF;
END $$;
COMMIT;
