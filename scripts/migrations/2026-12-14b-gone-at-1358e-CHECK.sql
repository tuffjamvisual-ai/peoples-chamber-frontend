BEGIN READ ONLY;
SELECT table_name, data_type, is_nullable, column_default FROM information_schema.columns
 WHERE table_schema = 'public' AND column_name = 'gone_at'
   AND table_name IN ('petition_constituency_signatures', 'lords_division_votes', 'early_day_motion_signatures') ORDER BY 1;
ROLLBACK;
