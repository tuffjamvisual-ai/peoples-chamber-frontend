BEGIN READ WRITE;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
DELETE FROM public.organisation_slugs WHERE slug = 'scottish-power-limited' AND company_number = 'SC193794' AND NOT current;
COMMIT;
