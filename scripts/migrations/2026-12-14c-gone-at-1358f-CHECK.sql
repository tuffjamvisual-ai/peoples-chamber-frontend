BEGIN READ ONLY;
SELECT table_name, data_type, is_nullable FROM information_schema.columns WHERE table_schema = 'public' AND column_name = 'gone_at' AND table_name IN ('ministers_hospitality','ministers_meetings','school_inspections','lobby_meeting_mentions') ORDER BY 1;
SELECT c.relname, c.relkind, c.relacl, (SELECT count(*) FROM pg_index i WHERE i.indrelid = c.oid) AS indexes, position('gone_at IS NULL' IN pg_get_viewdef(c.oid)) > 0 AS filtered FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relname IN ('ministers_meetings_quarters','lobby_org_rankings','lobby_summary','organisation_index') ORDER BY 1;
SELECT 'lobby_org_rankings', count(*) FROM public.lobby_org_rankings UNION ALL SELECT 'lobby_summary', count(*) FROM public.lobby_summary UNION ALL SELECT 'organisation_index', count(*) FROM public.organisation_index UNION ALL SELECT 'ministers_meetings_quarters', count(*) FROM public.ministers_meetings_quarters;
ROLLBACK;
