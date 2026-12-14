-- ENTRY 1358o (Cowork 14 Dec 2026, OWNER YES 18:21): revolving_door copies are MARKED gone (gone_at), not deleted; the
-- data_history trigger (keep_old_row) keeps every changed row. Cause: sync-revolving-door stored previous_role NULL for
-- titles it could not split, and unique_revolving_door (person_name, previous_role, approval_date) treats NULLs as distinct,
-- so each weekly run added one more copy (audit/1358m/DUPLICATES-1358n.md). Readers filter gone_at IS NULL (same push).
-- Apply BEFORE the code is deployed (the column must exist when the filter runs). Nullable column, no default.
BEGIN READ WRITE;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
ALTER TABLE public.revolving_door ADD COLUMN IF NOT EXISTS gone_at timestamptz;

-- (1a) the 7 groups: keep the lowest id of each (1088 Wallace, 1104 Rhys Williams, 1130 Barran, 1157 McVey, 1174 Berry,
-- 4794 Mann, 5039 Minto); mark the other 198.
UPDATE public.revolving_door SET gone_at = now() WHERE gone_at IS NULL AND id IN (2642,2668,2794,2820,2946,2972,3098,3124,3250,3276,3402,3428,3554,3580,3706,3732,3858,3884,4010,4036,4162,4188,4314,4340,4466,4492,4752,4768,4793,4819,4835,5078,5093,5118,5119,5144,5160,5183,5222,5237,5262,5263,5288,5304,5375,5414,5429,5454,5455,5480,5496,5519,5558,5573,5598,5599,5624,5640,5663,5702,5717,5742,5743,5768,5784,5813,5852,5867,5892,5893,5918,5934,5957,5996,6011,6036,6037,6062,6078,6101,6140,6155,6180,6181,6206,6222,6245,6284,6299,6324,6325,6350,6366,6389,6428,6443,6468,6469,6494,6510,6533,6572,6587,6612,6613,6638,6654,6677,6716,6731,6756,6757,6782,6798,6821,6860,6875,6900,6901,6926,6942,6965,7004,7019,7044,7045,7070,7086,7109,7148,7163,7188,7189,7214,7230,7254,7293,7308,7333,7334,7359,7375,7399,7438,7453,7478,7479,7504,7520,7545,7584,7599,7624,7625,7650,7666,7689,7728,7743,7768,7769,7794,7810,7833,7872,7887,7912,7913,7938,7954,7977,8016,8031,8056,8057,8082,8098,8125,8164,8179,8204,8205,8230,8246,8270,8309,8324,8349,8350,8375,8391,8414,8453,8468,8493,8494,8519,8535);
-- (1b) the two pairs Cowork named: keep 4875 (Frost) and 4955 (Da Costa), the filled rows; mark 1219 and 1302.
UPDATE public.revolving_door SET gone_at = now() WHERE gone_at IS NULL AND id IN (1219, 1302);
-- (1c) ENTRY 1358p (Cowork 14 Dec 18:30, within the owner's 18:21 yes): four more NULL-role pairs that the new key in (3)
-- cannot hold together. Keep the fuller row, mark the other: 1190 (Amber; 4848 has role, conditions, description), 1304 (Director General; 4957 has the
-- role), 1306 (Stuart; 4959 has role and conditions), 4991 (Lidington; new_role 'The' is scrape debris, 1342 kept).
UPDATE public.revolving_door SET gone_at = now() WHERE gone_at IS NULL AND id IN (1190, 1304, 1306, 4991);

DO $$ DECLARE n int; BEGIN
  SELECT count(*) INTO n FROM public.revolving_door WHERE gone_at IS NOT NULL;
  IF n <> 204 THEN RAISE EXCEPTION 'expected 204 rows marked gone, found %', n; END IF;
END $$;

-- (3) root fix: among current rows a NULL previous_role counts as equal, so a copy can never be added again. Partial on
-- gone_at IS NULL so the marked copies can stay. The old unique_revolving_door stays: it is the ON CONFLICT arbiter for the
-- routes' upsert (person_name, previous_role, approval_date).
CREATE UNIQUE INDEX IF NOT EXISTS revolving_door_current_key ON public.revolving_door (person_name, previous_role, approval_date)
  NULLS NOT DISTINCT WHERE gone_at IS NULL;
COMMIT;
