BEGIN READ ONLY;
SELECT data_type, is_nullable FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'revolving_door' AND column_name = 'gone_at';
SELECT indexname, indexdef FROM pg_indexes WHERE tablename = 'revolving_door' ORDER BY 1;
SELECT count(*) AS total, count(*) FILTER (WHERE gone_at IS NULL) AS current, count(*) FILTER (WHERE gone_at IS NOT NULL) AS gone FROM public.revolving_door;
ROLLBACK;
