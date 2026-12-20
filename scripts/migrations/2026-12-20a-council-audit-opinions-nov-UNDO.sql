-- UNDO of 2026-12-20a: puts the 46 rows back to their October 2026 values (Unsigned, no signed date, source month
-- 2026-10-31, the October workbook URL), only where they still carry the November source.
BEGIN READ WRITE;
SET LOCAL statement_timeout = '60s';
SET LOCAL lock_timeout = '5s';
DO $$
DECLARE n int;
BEGIN
  WITH v(gss, year) AS (VALUES
  ('E06000016', '2025-26'),
  ('E06000020', '2025-26'),
  ('E06000030', '2025-26'),
  ('E06000032', '2025-26'),
  ('E06000042', '2025-26'),
  ('E06000050', '2025-26'),
  ('E06000056', '2025-26'),
  ('E06000059', '2025-26'),
  ('E06000061', '2025-26'),
  ('E07000037', '2025-26'),
  ('E07000041', '2025-26'),
  ('E07000043', '2025-26'),
  ('E07000047', '2025-26'),
  ('E07000084', '2025-26'),
  ('E07000107', '2025-26'),
  ('E07000108', '2025-26'),
  ('E07000111', '2025-26'),
  ('E07000114', '2025-26'),
  ('E07000118', '2025-26'),
  ('E07000123', '2025-26'),
  ('E07000124', '2025-26'),
  ('E07000126', '2025-26'),
  ('E07000138', '2025-26'),
  ('E07000174', '2025-26'),
  ('E07000176', '2025-26'),
  ('E07000195', '2025-26'),
  ('E07000198', '2025-26'),
  ('E07000207', '2025-26'),
  ('E07000210', '2025-26'),
  ('E07000214', '2025-26'),
  ('E08000005', '2025-26'),
  ('E08000011', '2025-26'),
  ('E08000013', '2025-26'),
  ('E08000016', '2025-26'),
  ('E08000017', '2025-26'),
  ('E08000018', '2025-26'),
  ('E08000024', '2025-26'),
  ('E08000031', '2025-26'),
  ('E09000020', '2025-26'),
  ('E09000023', '2025-26'),
  ('E09000028', '2025-26'),
  ('E09000030', '2025-26'),
  ('E09000033', '2025-26'),
  ('E10000013', '2025-26'),
  ('E10000016', '2025-26'),
  ('E10000018', '2025-26')
  )
  UPDATE public.council_audit_opinions c
     SET status = 'Unsigned', signed_date = NULL, source_month = '2026-10-31'::date,
         source_url = 'https://www.psaa.co.uk/wp-content/uploads/2026/11/Opinion-data-detailed-31Oct2026-website.xlsx'
    FROM v
   WHERE c.gss = v.gss AND c.year = v.year AND c.source_url = 'https://www.psaa.co.uk/wp-content/uploads/2026/12/Opinion-data-detailed-30Nov2026-website.xlsx';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 46 THEN RAISE EXCEPTION 'expected 46 rows restored, got %', n; END IF;
END $$;
COMMIT;
