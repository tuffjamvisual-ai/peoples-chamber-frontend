-- ENTRY 1358f (Cowork 14 Dec 2026, owner rule 1358c: no deletes): hospitality, ministers' meetings, school inspections and the
-- lobbying index MARK rows the source dropped (gone_at) instead of deleting them; pages, the view and the three lobbying
-- materialized views read current rows only. Nullable column, no default (catalogue only). With every gone_at NULL the views
-- hold exactly what they hold now: each materialized view is built beside the old one, its row count checked equal, then
-- swapped in by rename (no long lock on the live one). Definitions are the live ones (pg_get_viewdef, 14 Dec) with only the
-- FROM lobby_meeting_mentions changed to its current rows under the same name. Apply BEFORE the code is deployed.
BEGIN READ WRITE;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
ALTER TABLE public.ministers_hospitality ADD COLUMN IF NOT EXISTS gone_at timestamptz;
ALTER TABLE public.ministers_meetings ADD COLUMN IF NOT EXISTS gone_at timestamptz;
ALTER TABLE public.school_inspections ADD COLUMN IF NOT EXISTS gone_at timestamptz;
ALTER TABLE public.lobby_meeting_mentions ADD COLUMN IF NOT EXISTS gone_at timestamptz;

CREATE OR REPLACE VIEW public.ministers_meetings_quarters AS
SELECT govuk_org_slug,
    quarter,
    max(source_published_on) AS published_on,
    count(*) AS meetings
   FROM ministers_meetings
  WHERE govuk_org_slug IS NOT NULL AND quarter IS NOT NULL AND gone_at IS NULL
  GROUP BY govuk_org_slug, quarter;

-- lobby_org_rankings: 1 FROM lobby_meeting_mentions read current rows only
CREATE MATERIALIZED VIEW public.lobby_org_rankings_1358f AS
WITH m AS (
         SELECT lobby_meeting_mentions.org_id,
            count(DISTINCT lobby_meeting_mentions.meeting_key) AS meetings_all,
            count(DISTINCT lobby_meeting_mentions.meeting_key) FILTER (WHERE lobby_meeting_mentions.meeting_date > (CURRENT_DATE - 365) AND lobby_meeting_mentions.meeting_date <= CURRENT_DATE) AS meetings_12m,
            count(DISTINCT lobby_meeting_mentions.minister_name) AS ministers_all,
            count(DISTINCT lobby_meeting_mentions.minister_name) FILTER (WHERE lobby_meeting_mentions.meeting_date > (CURRENT_DATE - 365) AND lobby_meeting_mentions.meeting_date <= CURRENT_DATE) AS ministers_12m,
            max(lobby_meeting_mentions.meeting_date) FILTER (WHERE lobby_meeting_mentions.date_flag IS NULL) AS last_meeting
           FROM (SELECT * FROM public.lobby_meeting_mentions WHERE gone_at IS NULL) lobby_meeting_mentions
          WHERE lobby_meeting_mentions.match_type = 'alias'::text AND lobby_meeting_mentions.org_id IS NOT NULL
          GROUP BY lobby_meeting_mentions.org_id
        ), c AS (
         SELECT orcl_client_returns.client_org_id AS org_id,
            count(DISTINCT orcl_client_returns.firm_norm) AS lobbying_firms,
            count(DISTINCT orcl_client_returns.quarter_start) AS lobbying_quarters,
            max(orcl_client_returns.quarter_start) AS last_lobbying_quarter
           FROM orcl_client_returns
          WHERE orcl_client_returns.match_type = 'alias'::text AND orcl_client_returns.client_org_id IS NOT NULL
          GROUP BY orcl_client_returns.client_org_id
        )
 SELECT o.id AS org_id,
    o.slug,
    o.name,
    o.org_type,
    o.source,
    o.reviewed,
    COALESCE(m.meetings_all, 0::bigint) AS meetings_all,
    COALESCE(m.meetings_12m, 0::bigint) AS meetings_12m,
    COALESCE(m.ministers_all, 0::bigint) AS ministers_all,
    COALESCE(m.ministers_12m, 0::bigint) AS ministers_12m,
    m.last_meeting,
    COALESCE(c.lobbying_firms, 0::bigint) AS lobbying_firms,
    COALESCE(c.lobbying_quarters, 0::bigint) AS lobbying_quarters,
    c.last_lobbying_quarter,
    now() AS refreshed_at
   FROM lobby_orgs o
     LEFT JOIN m ON m.org_id = o.id
     LEFT JOIN c ON c.org_id = o.id
  WHERE m.org_id IS NOT NULL OR c.org_id IS NOT NULL
WITH DATA;
CREATE UNIQUE INDEX lobby_org_rankings_1358f_org_id_idx ON public.lobby_org_rankings_1358f USING btree (org_id);
CREATE UNIQUE INDEX lobby_org_rankings_1358f_slug_idx ON public.lobby_org_rankings_1358f USING btree (slug);
DO $$ BEGIN IF (SELECT count(*) FROM public.lobby_org_rankings_1358f) <> (SELECT count(*) FROM public.lobby_org_rankings) THEN RAISE EXCEPTION 'lobby_org_rankings: new row count differs'; END IF; END $$;
DROP MATERIALIZED VIEW public.lobby_org_rankings;
ALTER MATERIALIZED VIEW public.lobby_org_rankings_1358f RENAME TO lobby_org_rankings;
ALTER INDEX public.lobby_org_rankings_1358f_org_id_idx RENAME TO lobby_org_rankings_org_id_idx;
ALTER INDEX public.lobby_org_rankings_1358f_slug_idx RENAME TO lobby_org_rankings_slug_idx;
REVOKE ALL ON public.lobby_org_rankings FROM PUBLIC;
DO $$ BEGIN IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN EXECUTE 'REVOKE ALL ON public.lobby_org_rankings FROM anon'; END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN EXECUTE 'REVOKE ALL ON public.lobby_org_rankings FROM authenticated'; END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN EXECUTE 'GRANT ALL ON public.lobby_org_rankings TO service_role'; END IF; END $$;

-- lobby_summary: 9 FROM lobby_meeting_mentions read current rows only
CREATE MATERIALIZED VIEW public.lobby_summary_1358f AS
WITH k AS (
         SELECT lobby_meeting_mentions.meeting_key,
            bool_or(lobby_meeting_mentions.match_type <> 'excluded'::text) AS counted,
            bool_or(lobby_meeting_mentions.match_type = 'alias'::text) AS matched
           FROM (SELECT * FROM public.lobby_meeting_mentions WHERE gone_at IS NULL) lobby_meeting_mentions
          GROUP BY lobby_meeting_mentions.meeting_key
        )
 SELECT 1 AS id,
    ( SELECT count(DISTINCT lobby_meeting_mentions.meeting_key) AS count
           FROM (SELECT * FROM public.lobby_meeting_mentions WHERE gone_at IS NULL) lobby_meeting_mentions) AS meeting_entries,
    ( SELECT count(*) AS count
           FROM (SELECT * FROM public.lobby_meeting_mentions WHERE gone_at IS NULL) lobby_meeting_mentions) AS mentions,
    ( SELECT count(*) AS count
           FROM (SELECT * FROM public.lobby_meeting_mentions WHERE gone_at IS NULL) lobby_meeting_mentions
          WHERE lobby_meeting_mentions.match_type = 'alias'::text) AS mentions_matched,
    ( SELECT count(*) AS count
           FROM (SELECT * FROM public.lobby_meeting_mentions WHERE gone_at IS NULL) lobby_meeting_mentions
          WHERE lobby_meeting_mentions.match_type = 'unmatched'::text) AS mentions_unmatched,
    ( SELECT count(*) AS count
           FROM (SELECT * FROM public.lobby_meeting_mentions WHERE gone_at IS NULL) lobby_meeting_mentions
          WHERE lobby_meeting_mentions.match_type = 'excluded'::text) AS mentions_excluded,
    ( SELECT count(*) AS count
           FROM k
          WHERE k.counted) AS meetings_counted,
    ( SELECT count(*) AS count
           FROM k
          WHERE k.counted AND k.matched) AS meetings_matched,
    ( SELECT min(lobby_meeting_mentions.meeting_date) AS min
           FROM (SELECT * FROM public.lobby_meeting_mentions WHERE gone_at IS NULL) lobby_meeting_mentions
          WHERE lobby_meeting_mentions.date_flag IS NULL) AS first_meeting,
    ( SELECT max(lobby_meeting_mentions.meeting_date) AS max
           FROM (SELECT * FROM public.lobby_meeting_mentions WHERE gone_at IS NULL) lobby_meeting_mentions
          WHERE lobby_meeting_mentions.date_flag IS NULL) AS last_meeting,
    ( SELECT max(lobby_meeting_mentions.built_at) AS max
           FROM (SELECT * FROM public.lobby_meeting_mentions WHERE gone_at IS NULL) lobby_meeting_mentions) AS meetings_built_at,
    ( SELECT count(*) AS count
           FROM orcl_client_returns) AS orcl_rows,
    ( SELECT count(DISTINCT orcl_client_returns.firm_norm) AS count
           FROM orcl_client_returns) AS orcl_firms,
    ( SELECT count(DISTINCT orcl_client_returns.client_norm) AS count
           FROM orcl_client_returns) AS orcl_clients,
    ( SELECT min(orcl_client_returns.quarter_start) AS min
           FROM orcl_client_returns) AS orcl_first_quarter,
    ( SELECT max(orcl_client_returns.quarter_start) AS max
           FROM orcl_client_returns) AS orcl_last_quarter,
    ( SELECT max(orcl_client_returns.built_at) AS max
           FROM orcl_client_returns) AS orcl_built_at,
    now() AS refreshed_at
WITH DATA;
CREATE UNIQUE INDEX lobby_summary_1358f_id_idx ON public.lobby_summary_1358f USING btree (id);
DO $$ BEGIN IF (SELECT count(*) FROM public.lobby_summary_1358f) <> (SELECT count(*) FROM public.lobby_summary) THEN RAISE EXCEPTION 'lobby_summary: new row count differs'; END IF; END $$;
DROP MATERIALIZED VIEW public.lobby_summary;
ALTER MATERIALIZED VIEW public.lobby_summary_1358f RENAME TO lobby_summary;
ALTER INDEX public.lobby_summary_1358f_id_idx RENAME TO lobby_summary_id_idx;
REVOKE ALL ON public.lobby_summary FROM PUBLIC;
DO $$ BEGIN IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN EXECUTE 'REVOKE ALL ON public.lobby_summary FROM anon'; END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN EXECUTE 'REVOKE ALL ON public.lobby_summary FROM authenticated'; END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN EXECUTE 'GRANT ALL ON public.lobby_summary TO service_role'; END IF; END $$;

-- organisation_index: 2 FROM lobby_meeting_mentions read current rows only
CREATE MATERIALIZED VIEW public.organisation_index_1358f AS
WITH legacy_contracts AS (
         WITH supplier_numbers AS (
                 SELECT cn.ocid,
                    upper(regexp_replace(btrim(s.value ->> 'name'::text), '\s+'::text, ' '::text, 'g'::text)) AS norm,
                    normalise_company_number(substr(s.value ->> 'id'::text, 8)) AS company_number
                   FROM contract_notices cn,
                    LATERAL jsonb_array_elements(cn.suppliers) s(value)
                  WHERE (s.value ->> 'id'::text) ~~ 'GB-COH-%'::text
                ), one_number AS (
                 SELECT supplier_numbers.ocid,
                    supplier_numbers.norm,
                    min(supplier_numbers.company_number) AS company_number
                   FROM supplier_numbers
                  WHERE supplier_numbers.company_number IS NOT NULL
                  GROUP BY supplier_numbers.ocid, supplier_numbers.norm
                 HAVING count(DISTINCT supplier_numbers.company_number) = 1
                )
         SELECT o.company_number,
            g_1.id,
            g_1.ocid,
            g_1.supplier,
            g_1.dept_slug,
            g_1.title,
            g_1.value,
            g_1.awarded_date,
            g_1.is_framework,
            g_1.superseded
           FROM government_contracts_counted g_1
             JOIN one_number o ON o.ocid = g_1.ocid AND o.norm = g_1.norm
        ), don AS (
         SELECT normalise_company_number(political_donations.company_registration_number) AS company_number,
            political_donations.company_registration_number AS raw,
            btrim(political_donations.donor_name) AS name,
            political_donations.amount,
            political_donations.donation_action,
            COALESCE(political_donations.accepted_date::text, political_donations.received_date) AS on_date
           FROM political_donations
          WHERE political_donations.donor_type IS DISTINCT FROM 'Individual'::text AND political_donations.company_registration_number IS NOT NULL
        ), d AS (
         SELECT don.company_number,
            count(*) AS donations,
            count(*) FILTER (WHERE don.donation_action IS NULL) AS donations_accepted,
            COALESCE(sum(don.amount) FILTER (WHERE don.donation_action IS NULL), 0::numeric) AS donated_accepted,
            count(*) FILTER (WHERE don.donation_action IS NOT NULL) AS donations_not_accepted,
            max(don.on_date) AS last_donation,
            array_agg(DISTINCT don.raw) AS donation_number_raws
           FROM don
          WHERE don.company_number IS NOT NULL
          GROUP BY don.company_number
        ), c AS (
         SELECT organisation_contracts.company_number,
            count(*) FILTER (WHERE NOT organisation_contracts.is_framework AND NOT organisation_contracts.superseded AND NOT organisation_contracts.panel_lot) AS contracts,
            COALESCE(sum(organisation_contracts.value) FILTER (WHERE NOT organisation_contracts.is_framework AND NOT organisation_contracts.superseded AND NOT organisation_contracts.panel_lot), 0::numeric) AS contract_value,
            count(*) FILTER (WHERE organisation_contracts.value IS NULL AND NOT organisation_contracts.is_framework AND NOT organisation_contracts.superseded AND NOT organisation_contracts.panel_lot) AS contracts_unpublished,
            count(DISTINCT ROW(organisation_contracts.ocid, organisation_contracts.title, organisation_contracts.value)) FILTER (WHERE organisation_contracts.panel_lot AND NOT organisation_contracts.superseded) AS panel_places,
            count(*) FILTER (WHERE organisation_contracts.is_framework AND NOT organisation_contracts.superseded) AS framework_places,
            COALESCE(sum(organisation_contracts.value) FILTER (WHERE organisation_contracts.is_framework AND NOT organisation_contracts.superseded), 0::numeric) AS framework_max_value,
            max(organisation_contracts.awarded_date) FILTER (WHERE NOT organisation_contracts.superseded) AS last_contract
           FROM organisation_contracts
          GROUP BY organisation_contracts.company_number
        ), gr AS (
         SELECT normalise_company_number(government_grants.recipient_company_number) AS company_number,
            government_grants.recipient_company_number AS raw,
            btrim(government_grants.recipient_name) AS name,
            government_grants.amount,
            government_grants.award_date
           FROM government_grants
          WHERE government_grants.recipient_company_number IS NOT NULL
        ), g AS (
         SELECT gr.company_number,
            count(*) AS grants,
            COALESCE(sum(gr.amount), 0::numeric) AS grant_value,
            max(gr.award_date) AS last_grant,
            array_agg(DISTINCT gr.raw) AS grant_number_raws
           FROM gr
          WHERE gr.company_number IS NOT NULL
          GROUP BY gr.company_number
        ), spellings AS (
         SELECT x.company_number,
            x.name,
            count(*) AS n
           FROM ( SELECT don.company_number,
                    don.name
                   FROM don
                  WHERE don.company_number IS NOT NULL
                UNION ALL
                 SELECT legacy_contracts.company_number,
                    btrim(legacy_contracts.supplier) AS btrim
                   FROM legacy_contracts
                UNION ALL
                 SELECT gr.company_number,
                    gr.name
                   FROM gr
                  WHERE gr.company_number IS NOT NULL) x
          WHERE x.name IS NOT NULL AND x.name <> ''::text
          GROUP BY x.company_number, x.name
        ), ranked AS (
         SELECT spellings.company_number,
            spellings.name,
            row_number() OVER (PARTITION BY spellings.company_number ORDER BY spellings.n DESC, (length(spellings.name)), spellings.name) AS rn
           FROM spellings
        ), names AS (
         SELECT ranked.company_number,
            min(ranked.name) FILTER (WHERE ranked.rn = 1) AS display_name,
            (array_agg(ranked.name ORDER BY ranked.rn) FILTER (WHERE ranked.rn > 1))[1:12] AS variants
           FROM ranked
          GROUP BY ranked.company_number
        ), registry AS (
         SELECT o.id,
            o.slug,
            o.name,
            o.org_type,
            normalise_company_number(o.companies_house_number) AS company_number
           FROM lobby_orgs o
          WHERE (o.org_type <> ALL (ARRAY['public_body'::text, 'academic'::text])) AND ((EXISTS ( SELECT 1
                   FROM (SELECT * FROM public.lobby_meeting_mentions WHERE gone_at IS NULL) m_1
                  WHERE m_1.org_id = o.id AND m_1.match_type = 'alias'::text)) OR (EXISTS ( SELECT 1
                   FROM orcl_client_returns r
                  WHERE r.client_org_id = o.id AND r.match_type = 'alias'::text)))
        ), m AS (
         SELECT lobby_meeting_mentions.org_id,
            count(DISTINCT lobby_meeting_mentions.meeting_key) AS meetings,
            max(lobby_meeting_mentions.meeting_date) FILTER (WHERE lobby_meeting_mentions.date_flag IS NULL) AS last_meeting
           FROM (SELECT * FROM public.lobby_meeting_mentions WHERE gone_at IS NULL) lobby_meeting_mentions
          WHERE lobby_meeting_mentions.match_type = 'alias'::text AND lobby_meeting_mentions.org_id IS NOT NULL
          GROUP BY lobby_meeting_mentions.org_id
        ), l AS (
         SELECT orcl_client_returns.client_org_id AS org_id,
            count(DISTINCT orcl_client_returns.quarter_start) AS lobbying_quarters,
            count(DISTINCT orcl_client_returns.firm_norm) AS lobbying_firms,
            max(orcl_client_returns.quarter_start) AS last_lobbying_quarter
           FROM orcl_client_returns
          WHERE orcl_client_returns.match_type = 'alias'::text AND orcl_client_returns.client_org_id IS NOT NULL
          GROUP BY orcl_client_returns.client_org_id
        ), aliases AS (
         SELECT a.org_id,
            (array_agg(DISTINCT btrim(a.alias_example)) FILTER (WHERE btrim(a.alias_example) <> btrim(o.name)))[1:12] AS variants
           FROM lobby_org_aliases a
             JOIN lobby_orgs o ON o.id = a.org_id
          WHERE a.alias_example IS NOT NULL
          GROUP BY a.org_id
        ), numbers AS (
         SELECT company_number,
            (d_1.company_number IS NOT NULL)::integer + (c_1.company_number IS NOT NULL)::integer + (g_1.company_number IS NOT NULL)::integer AS number_datasets
           FROM d d_1
             FULL JOIN ( SELECT DISTINCT legacy_contracts.company_number
                   FROM legacy_contracts) c_1 USING (company_number)
             FULL JOIN g g_1 USING (company_number)
        ), companies AS (
         SELECT n.company_number,
            nm.display_name,
            nm.variants,
            organisation_slug(nm.display_name) AS base_slug
           FROM numbers n
             JOIN names nm USING (company_number)
          WHERE n.number_datasets >= 2 AND NOT (n.company_number IN ( SELECT organisation_company_pages.company_number
                   FROM organisation_company_pages)) AND NOT (n.company_number IN ( SELECT registry.company_number
                   FROM registry
                  WHERE registry.company_number IS NOT NULL)) AND nm.display_name !~* '\m(university|universities|council|nhs|police|constabulary)\M|\m(primary|secondary|high|grammar|infant|junior|special) schools?\M|university college|king''?s college|imperial college|college of policing|academy trust|academies trust|multi academy|fire and rescue|combined authority|health board|integrated care board|department for|ministry of|secretary of state|\mborough of\M'::text
        ), company_slugs AS (
         SELECT c_1.company_number,
            c_1.display_name,
            c_1.variants,
            c_1.base_slug,
            COALESCE(( SELECT os.slug
                   FROM organisation_slugs os
                  WHERE os.company_number = c_1.company_number AND os.current),
                CASE
                    WHEN c_1.base_slug = ''::text OR (c_1.base_slug IN ( SELECT registry.slug
                       FROM registry)) OR (c_1.base_slug IN ( SELECT organisation_company_pages.slug
                       FROM organisation_company_pages)) OR (c_1.base_slug IN ( SELECT os2.slug
                       FROM organisation_slugs os2
                      WHERE os2.company_number <> c_1.company_number)) OR count(*) OVER (PARTITION BY c_1.base_slug) > 1 THEN concat_ws('-'::text, NULLIF(c_1.base_slug, ''::text), lower(c_1.company_number))
                    ELSE c_1.base_slug
                END) AS slug
           FROM companies c_1
        ), pages AS (
         SELECT r.slug,
            'registry'::text AS kind,
            r.id AS lobby_org_id,
            r.name,
            r.org_type,
            r.company_number,
            al.variants AS name_variants
           FROM registry r
             LEFT JOIN aliases al ON al.org_id = r.id
        UNION ALL
         SELECT cs.slug,
            'company'::text AS text,
            NULL::bigint AS int8,
            cs.display_name,
            NULL::text AS text,
            cs.company_number,
            cs.variants
           FROM company_slugs cs
        UNION ALL
         SELECT cp.slug,
            'company'::text AS text,
            NULL::bigint AS int8,
            cp.name,
            NULL::text AS text,
            cp.company_number,
            cp.variants
           FROM organisation_company_pages cp
          WHERE NOT (cp.company_number IN ( SELECT registry.company_number
                   FROM registry
                  WHERE registry.company_number IS NOT NULL))
        )
 SELECT p.slug,
    p.kind,
    p.lobby_org_id,
    p.name,
    p.org_type,
    p.company_number,
    p.name_variants,
    COALESCE(d.donations, 0::bigint) AS donations,
    COALESCE(d.donations_accepted, 0::bigint) AS donations_accepted,
    COALESCE(d.donated_accepted, 0::numeric) AS donated_accepted,
    COALESCE(d.donations_not_accepted, 0::bigint) AS donations_not_accepted,
    d.last_donation,
    d.donation_number_raws,
    COALESCE(c.contracts, 0::bigint) AS contracts,
    COALESCE(c.contract_value, 0::numeric) AS contract_value,
    COALESCE(c.contracts_unpublished, 0::bigint) AS contracts_unpublished,
    COALESCE(c.framework_places, 0::bigint) AS framework_places,
    COALESCE(c.panel_places, 0::bigint) AS panel_places,
    COALESCE(c.framework_max_value, 0::numeric) AS framework_max_value,
    c.last_contract,
    COALESCE(g.grants, 0::bigint) AS grants,
    COALESCE(g.grant_value, 0::numeric) AS grant_value,
    g.last_grant,
    g.grant_number_raws,
    COALESCE(m.meetings, 0::bigint) AS meetings,
    m.last_meeting,
    COALESCE(l.lobbying_quarters, 0::bigint) AS lobbying_quarters,
    COALESCE(l.lobbying_firms, 0::bigint) AS lobbying_firms,
    l.last_lobbying_quarter,
    (d.company_number IS NOT NULL)::integer + (c.company_number IS NOT NULL)::integer + (g.company_number IS NOT NULL)::integer + (m.org_id IS NOT NULL)::integer + (l.org_id IS NOT NULL)::integer AS datasets,
    now() AS refreshed_at
   FROM pages p
     LEFT JOIN d ON d.company_number = p.company_number
     LEFT JOIN c ON c.company_number = p.company_number
     LEFT JOIN g ON g.company_number = p.company_number
     LEFT JOIN m ON m.org_id = p.lobby_org_id
     LEFT JOIN l ON l.org_id = p.lobby_org_id
WITH DATA;
CREATE INDEX organisation_index_1358f_lobby_org_idx ON public.organisation_index_1358f USING btree (lobby_org_id);
CREATE INDEX organisation_index_1358f_number_idx ON public.organisation_index_1358f USING btree (company_number);
CREATE UNIQUE INDEX organisation_index_1358f_slug_idx ON public.organisation_index_1358f USING btree (slug);
DO $$ BEGIN IF (SELECT count(*) FROM public.organisation_index_1358f) <> (SELECT count(*) FROM public.organisation_index) THEN RAISE EXCEPTION 'organisation_index: new row count differs'; END IF; END $$;
DROP MATERIALIZED VIEW public.organisation_index;
ALTER MATERIALIZED VIEW public.organisation_index_1358f RENAME TO organisation_index;
ALTER INDEX public.organisation_index_1358f_lobby_org_idx RENAME TO organisation_index_lobby_org_idx;
ALTER INDEX public.organisation_index_1358f_number_idx RENAME TO organisation_index_number_idx;
ALTER INDEX public.organisation_index_1358f_slug_idx RENAME TO organisation_index_slug_idx;
REVOKE ALL ON public.organisation_index FROM PUBLIC;
DO $$ BEGIN IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN EXECUTE 'REVOKE ALL ON public.organisation_index FROM anon'; END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN EXECUTE 'REVOKE ALL ON public.organisation_index FROM authenticated'; END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN EXECUTE 'GRANT ALL ON public.organisation_index TO service_role'; END IF; END $$;

NOTIFY pgrst, 'reload schema';
COMMIT;
