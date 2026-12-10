-- ENTRY 1299 step (c) apply: government_contracts_counted leaves out cancelled and unsuccessful awards (T2, 10 Dec 2026): the
-- sync now keeps a row's stored supplier when a later notice has none (keepStoredSuppliers), so without this a cancelled
-- award would start counting as a contract. Terminated contracts are counted unless Cowork decides otherwise. Same columns.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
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
          WHERE gc.supplier IS NOT NULL AND btrim(gc.supplier) <> ''::text AND (COALESCE(gc.award_notice_type, ''::text) <> ALL (ARRAY['UK13'::text, 'UK14'::text, 'UK15'::text, 'UK16'::text])) AND (COALESCE(gc.status, ''::text) <> ALL (ARRAY['cancelled'::text, 'unsuccessful'::text]))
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
COMMIT;
