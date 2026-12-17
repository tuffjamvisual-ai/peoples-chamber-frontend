-- ENTRY 1425 / 1425a (owner approved, 17 Dec 2026): a private list of donors the site shows in a shorter form (privacy
-- requests), and the old donor page addresses that answer 410 Gone. Generic: the rows are added separately and are never
-- kept in this public repository. Service role only: row level security on with NO policies, and no grants to anon or
-- authenticated, so the public API cannot read it. The nightly Electoral Commission sync never writes here.
BEGIN READ WRITE;
SET LOCAL statement_timeout = '60s';
SET LOCAL lock_timeout = '5s';
CREATE TABLE public.donor_display_overrides (
  donor_id        bigint PRIMARY KEY,          -- political_donations.donor_id (Electoral Commission donor id)
  registered_name text   NOT NULL,             -- the whole name as the register gives it (matched whole, never in part)
  display_name    text   NOT NULL,             -- what the site shows
  slug            text   NOT NULL UNIQUE,      -- the donor page address, /donors/<slug>
  old_slug        text   NOT NULL UNIQUE,      -- the address the registered name used to give; answers 410 Gone
  decided         text   NOT NULL,             -- who decided and when (e.g. 'owner, ENTRY 1425, 17 Dec 2026')
  created_at      timestamptz NOT NULL DEFAULT now(),
  CHECK (slug <> old_slug)
);
ALTER TABLE public.donor_display_overrides ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.donor_display_overrides FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.donor_display_overrides TO service_role;
COMMIT;

-- The site reads the list through this function (service role only on the live database). The local render copy is
-- restored without privileges, where the function runs as its owner and so also reads the list: saved pages get the
-- same display names.
BEGIN READ WRITE;
SET LOCAL statement_timeout = '60s';
SET LOCAL lock_timeout = '5s';
CREATE FUNCTION public.donor_display_overrides_list()
RETURNS TABLE (donor_id bigint, registered_name text, display_name text, slug text, old_slug text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT donor_id, registered_name, display_name, slug, old_slug FROM public.donor_display_overrides ORDER BY donor_id;
$$;
REVOKE ALL ON FUNCTION public.donor_display_overrides_list() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.donor_display_overrides_list() TO service_role;
COMMIT;
