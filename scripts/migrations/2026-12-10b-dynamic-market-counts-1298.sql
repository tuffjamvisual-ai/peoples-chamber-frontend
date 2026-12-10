-- ENTRY 1298 step (b): dynamic market notices (UK13 to UK16, supplier admissions) leave contract COUNTS (T2 condition 1: by
-- each release's notice_type, not by ocid). government_contracts_counted: CREATE OR REPLACE, same columns. contract_awards
-- is a materialized view, so it is rebuilt with its two dependants (organisation_contracts, organisation_index: same
-- definitions as live on 10 Dec 2026, saved in the UNDO), their indexes and grants. Run after step (a).
-- apply
BEGIN;
SET LOCAL lock_timeout = '5s'; -- the DB rule (production-db-load-rules)
SET LOCAL statement_timeout = '60s'; -- the DB rule; the longest statement measured 8.6 s
CREATE OR REPLACE VIEW public.government_contracts_counted AS
 WITH g AS (
         SELECT gc.id,
            gc.dept_slug,
            gc.title,
            gc.supplier,
            gc.value,
            gc.awarded_date,
            gc.status,
            gc.description,
            gc.updated_at,
            gc.ocid,
            gc.award_id,
            gc.contract_id,
            upper(regexp_replace(btrim(gc.supplier), '\s+'::text, ' '::text, 'g'::text)) AS norm,
            gc.title ~* 'framework|dynamic purchasing|\mDPS\M|flexible purchasing|purchasing system'::text OR gc.dept_slug ~ '(commercial-agency|crown-commercial|purchasing-organisation|^espo|^nepo|healthtrust-europe|nhs-shared-business|procurement-for-housing|pagabo|fusion21|efficiency-east-midlands|consortium)'::text AS is_framework
           FROM government_contracts gc
          WHERE gc.supplier IS NOT NULL AND btrim(gc.supplier) <> ''::text AND COALESCE(gc.award_notice_type, ''::text) <> ALL (ARRAY['UK13'::text, 'UK14'::text, 'UK15'::text, 'UK16'::text])
        ), g2 AS (
         SELECT g.id,
            g.dept_slug,
            g.title,
            g.supplier,
            g.value,
            g.awarded_date,
            g.status,
            g.description,
            g.updated_at,
            g.ocid,
            g.award_id,
            g.contract_id,
            g.norm,
            g.is_framework,
            count(*) OVER (PARTITION BY g.ocid, g.norm, g.awarded_date) AS same_signing_rows,
            max(g.contract_id) OVER (PARTITION BY g.ocid, g.norm, g.awarded_date) AS newest_notice
           FROM g
        ), d AS (
         SELECT DISTINCT ON ((COALESCE(g2.ocid, 'row:'::text || g2.id)), g2.norm, g2.value) g2.id,
            g2.dept_slug,
            g2.title,
            g2.supplier,
            g2.value,
            g2.awarded_date,
            g2.status,
            g2.description,
            g2.updated_at,
            g2.ocid,
            g2.award_id,
            g2.contract_id,
            g2.norm,
            g2.is_framework,
            g2.same_signing_rows,
            g2.newest_notice
           FROM g2
          ORDER BY (COALESCE(g2.ocid, 'row:'::text || g2.id)), g2.norm, g2.value, (g2.contract_id ~~ 'award:%'::text), g2.id
        )
 SELECT id,
    ocid,
    norm,
    supplier,
    dept_slug,
    title,
    value,
    awarded_date,
    status,
    contract_id,
    is_framework,
    COALESCE(contract_id ~ '^\d{6}-\d{4}-'::text AND "substring"(contract_id, '^\d{6}-(\d{4})'::text)::integer > "left"(awarded_date, 4)::integer AND ocid IS NOT NULL AND same_signing_rows > 1 AND contract_id < newest_notice, false) AS superseded
   FROM d;
DROP MATERIALIZED VIEW public.contract_awards CASCADE; -- drops organisation_contracts and organisation_index (rebuilt below)
CREATE MATERIALIZED VIEW public.contract_awards AS
 WITH sup AS (
         SELECT cn.ocid,
            COALESCE(NULLIF(cn.award_id, ''::text), 'notice:'::text || cn.release_id) AS award_key,
            cn.published_at,
            cn.value,
            cn.currency,
            cn.value_type,
            cn.is_framework,
            cn.status,
            cn.value_from_text,
            cn.title,
            cn.buyer_name,
            cn.buyer_slug,
            cn.source_url,
            GREATEST(jsonb_array_length(cn.suppliers), 1) AS n_suppliers,
            NULLIF(btrim(s.value ->> 'id'::text), ''::text) AS supplier_id,
            btrim(s.value ->> 'name'::text) AS supplier,
            upper(regexp_replace(btrim(s.value ->> 'name'::text), '\s+'::text, ' '::text, 'g'::text)) AS norm
           FROM contract_notices cn
             CROSS JOIN LATERAL jsonb_array_elements(cn.suppliers) s(value)
          WHERE cn.ocid IS NOT NULL AND COALESCE(cn.notice_type, ''::text) <> ALL (ARRAY['UK13'::text, 'UK14'::text, 'UK15'::text, 'UK16'::text]) AND COALESCE(btrim(s.value ->> 'name'::text), ''::text) <> ''::text AND btrim(s.value ->> 'name'::text) !~* '(see contracts finder|full list|please refer|successful suppliers|various suppliers|multiple suppliers|refer to|see attached|see notice)'::text
        ), reg AS (
         SELECT sup.norm,
            min(sup.supplier_id) AS reg_id
           FROM sup
          WHERE sup.supplier_id ~ '^GB-(COH|NHS|CHC|PPON|SC|NIC|UKPRN)-'::text
          GROUP BY sup.norm
         HAVING count(DISTINCT sup.supplier_id) = 1
        ), keyed AS (
         SELECT sup.ocid,
            sup.award_key,
            sup.published_at,
            sup.value,
            sup.currency,
            sup.value_type,
            sup.is_framework,
            sup.status,
            sup.value_from_text,
            sup.title,
            sup.buyer_name,
            sup.buyer_slug,
            sup.source_url,
            sup.n_suppliers,
            sup.supplier_id,
            sup.supplier,
            sup.norm,
            COALESCE(
                CASE
                    WHEN sup.supplier_id ~ '^GB-(COH|NHS|CHC|PPON|SC|NIC|UKPRN)-'::text THEN sup.supplier_id
                    ELSE NULL::text
                END, reg.reg_id, 'name:'::text || sup.norm) AS supplier_key
           FROM sup
             LEFT JOIN reg USING (norm)
        ), ranked AS (
         SELECT keyed.ocid,
            keyed.award_key,
            keyed.published_at,
            keyed.value,
            keyed.currency,
            keyed.value_type,
            keyed.is_framework,
            keyed.status,
            keyed.value_from_text,
            keyed.title,
            keyed.buyer_name,
            keyed.buyer_slug,
            keyed.source_url,
            keyed.n_suppliers,
            keyed.supplier_id,
            keyed.supplier,
            keyed.norm,
            keyed.supplier_key,
            keyed.value IS NOT NULL AND keyed.currency = 'GBP'::text AND NOT COALESCE(keyed.value_from_text, false) AND COALESCE(keyed.status, ''::text) <> 'cancelled'::text AND (keyed.value_type = ANY (ARRAY['contract'::text, 'change_new'::text, 'final'::text])) AND NOT keyed.is_framework AS eligible,
            bool_or(keyed.is_framework OR keyed.value_type = 'framework_maximum'::text) OVER w AS framework_group,
            min(keyed.published_at) OVER w AS first_published,
            count(*) OVER w AS notices
           FROM keyed
          WINDOW w AS (PARTITION BY keyed.ocid, keyed.award_key, keyed.supplier_key)
        ), best AS (
         SELECT DISTINCT ON (ranked.ocid, ranked.award_key, ranked.supplier_key) ranked.ocid,
            ranked.award_key,
            ranked.published_at,
            ranked.value,
            ranked.currency,
            ranked.value_type,
            ranked.is_framework,
            ranked.status,
            ranked.value_from_text,
            ranked.title,
            ranked.buyer_name,
            ranked.buyer_slug,
            ranked.source_url,
            ranked.n_suppliers,
            ranked.supplier_id,
            ranked.supplier,
            ranked.norm,
            ranked.supplier_key,
            ranked.eligible,
            ranked.framework_group,
            ranked.first_published,
            ranked.notices
           FROM ranked
          ORDER BY ranked.ocid, ranked.award_key, ranked.supplier_key, ranked.eligible DESC, (ranked.value_type = 'final'::text) DESC, (ranked.value_type = 'change_new'::text) DESC, ranked.published_at DESC
        ), ceiling AS (
         SELECT DISTINCT ON (ranked.ocid, ranked.award_key, ranked.supplier_key) ranked.ocid,
            ranked.award_key,
            ranked.supplier_key,
            ranked.value AS framework_ceiling
           FROM ranked
          WHERE (ranked.is_framework OR ranked.value_type = 'framework_maximum'::text) AND ranked.value IS NOT NULL AND ranked.currency = 'GBP'::text
          ORDER BY ranked.ocid, ranked.award_key, ranked.supplier_key, ranked.published_at DESC
        )
 SELECT md5((((b.ocid || '|'::text) || b.award_key) || '|'::text) || b.supplier_key) AS id,
    b.ocid,
    b.award_key,
    b.supplier_key,
        CASE
            WHEN b.supplier_key ~~ 'GB-COH-%'::text THEN normalise_company_number(substr(b.supplier_key, 8))
            ELSE NULL::text
        END AS company_number,
    b.supplier,
    b.buyer_name,
    b.buyer_slug,
    b.title,
    b.source_url AS notice_url,
    to_char((b.first_published AT TIME ZONE 'Europe/London'::text), 'YYYY-MM-DD'::text) AS awarded_date,
    b.framework_group AS is_framework,
        CASE
            WHEN b.framework_group THEN c.framework_ceiling
            WHEN b.eligible THEN round(b.value / b.n_suppliers::numeric, 2)
            ELSE NULL::numeric
        END AS value,
    b.n_suppliers,
    b.notices,
    NOT b.framework_group AND b.eligible AND (b.value / b.n_suppliers::numeric) > 1000000000::numeric AS held_back
   FROM best b
     LEFT JOIN ceiling c USING (ocid, award_key, supplier_key);
CREATE MATERIALIZED VIEW public.organisation_contracts AS
 SELECT company_number,
    id,
    ocid,
    supplier,
    buyer_slug AS dept_slug,
    title,
    value,
    awarded_date,
    is_framework,
    false AS superseded
   FROM contract_awards
  WHERE company_number IS NOT NULL AND NOT held_back;
CREATE MATERIALIZED VIEW public.organisation_index AS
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
            count(*) FILTER (WHERE NOT organisation_contracts.is_framework AND NOT organisation_contracts.superseded) AS contracts,
            COALESCE(sum(organisation_contracts.value) FILTER (WHERE NOT organisation_contracts.is_framework AND NOT organisation_contracts.superseded), 0::numeric) AS contract_value,
            count(*) FILTER (WHERE organisation_contracts.value IS NULL AND NOT organisation_contracts.is_framework AND NOT organisation_contracts.superseded) AS contracts_unpublished,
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
                   FROM lobby_meeting_mentions m_1
                  WHERE m_1.org_id = o.id AND m_1.match_type = 'alias'::text)) OR (EXISTS ( SELECT 1
                   FROM orcl_client_returns r
                  WHERE r.client_org_id = o.id AND r.match_type = 'alias'::text)))
        ), m AS (
         SELECT lobby_meeting_mentions.org_id,
            count(DISTINCT lobby_meeting_mentions.meeting_key) AS meetings,
            max(lobby_meeting_mentions.meeting_date) FILTER (WHERE lobby_meeting_mentions.date_flag IS NULL) AS last_meeting
           FROM lobby_meeting_mentions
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
     LEFT JOIN l ON l.org_id = p.lobby_org_id;
CREATE INDEX contract_awards_company_idx ON public.contract_awards USING btree (company_number, awarded_date DESC);
CREATE INDEX contract_awards_held_back_idx ON public.contract_awards USING btree (company_number) WHERE held_back;
CREATE UNIQUE INDEX contract_awards_id_idx ON public.contract_awards USING btree (id);
CREATE UNIQUE INDEX organisation_contracts_id_idx ON public.organisation_contracts USING btree (id);
CREATE INDEX organisation_contracts_number_idx ON public.organisation_contracts USING btree (company_number, awarded_date DESC);
CREATE INDEX organisation_index_lobby_org_idx ON public.organisation_index USING btree (lobby_org_id);
CREATE INDEX organisation_index_number_idx ON public.organisation_index USING btree (company_number);
CREATE UNIQUE INDEX organisation_index_slug_idx ON public.organisation_index USING btree (slug);
ALTER MATERIALIZED VIEW public.contract_awards OWNER TO postgres;
ALTER MATERIALIZED VIEW public.organisation_contracts OWNER TO postgres;
ALTER MATERIALIZED VIEW public.organisation_index OWNER TO postgres;
DO $g$ BEGIN -- grants as live (postgres owner, service_role ALL); the local render copies have no such roles
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT ALL ON public.contract_awards, public.organisation_contracts, public.organisation_index TO service_role; END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON public.contract_awards, public.organisation_contracts, public.organisation_index FROM anon, authenticated; END IF;
END $g$;
COMMIT;
