-- ENTRY 1362a (1) (Cowork 14 Dec 18:36, pre-approved: one row, reversible, no wording). Search Console 404
-- /organisations/scottish-power-limited: the slug the page had before 27 Nov (it followed the display name), never kept in
-- organisation_slugs. Recorded as an old (not current) slug of SC193794, so oldSlugTarget answers 308 to
-- /organisations/scottish-power. organisation_index has no row with this slug; the one-current index is not touched.
BEGIN READ WRITE;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
INSERT INTO public.organisation_slugs (slug, company_number, current, replaced_at)
VALUES ('scottish-power-limited', 'SC193794', false, now())
ON CONFLICT (slug) DO NOTHING;
DO $$ BEGIN
  IF (SELECT count(*) FROM public.organisation_slugs WHERE slug = 'scottish-power-limited' AND company_number = 'SC193794' AND NOT current) <> 1
  THEN RAISE EXCEPTION 'scottish-power-limited row not as expected'; END IF;
END $$;
COMMIT;
