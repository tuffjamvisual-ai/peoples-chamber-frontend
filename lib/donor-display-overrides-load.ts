// Server-only loader for the donor display list (ENTRY 1425 / 1425a). Reads the private table donor_display_overrides
// through the service-role function donor_display_overrides_list() and hands the rows to lib/donor-display-overrides.ts.
// No names are in this repository.
//
// Fails closed: if the list has never been read in this process and the read fails, it throws, so a page errors (and the
// saved or cached copy stays) rather than showing a name that should be hidden. After one good read, a failed refresh
// keeps the last good list. Read at most once every 10 minutes per server process; instrumentation.ts reads it when a
// server starts, and every page and route that shows donor names awaits loadDonorDisplayOverrides() before it renders.

import { setDonorDisplayOverrides, donorDisplayOverridesLoaded, type DonorDisplayOverride } from './donor-display-overrides';

const TTL_MS = 10 * 60 * 1000;
const TIMEOUT_MS = 8000;
type Row = { donor_id: number | string; registered_name: string; display_name: string; slug: string; old_slug: string };

const KEY = Symbol.for('opengovt.donorDisplayOverridesLoad');
type LoadState = { at: number; pending: Promise<void> | null };
function state(): LoadState {
  const g = globalThis as unknown as Record<symbol, LoadState | undefined>;
  return (g[KEY] ??= { at: 0, pending: null });
}

type FetchFn = typeof fetch;
function untrackedFetch(): FetchFn {
  const f = globalThis.fetch as FetchFn & { _nextOriginalFetch?: FetchFn };
  return f._nextOriginalFetch ?? f;
}

async function read(): Promise<DonorDisplayOverride[]> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new Error('[donor-display-overrides] NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY is not set');
  // The fetch Next keeps unpatched (T2, 18 Dec 2026). Next tracks every fetch made while a page renders: this 'no-store'
  // read inside an ISR render of /mps/[id] (the list's 10-minute TTL had run out) made Next throw 'Page changed from
  // static to dynamic at runtime', and the page answered 500. Next 16 keeps its own fetch's original on the patched one
  // as _nextOriginalFetch ('for external consumers', next/dist/server/lib/patch-fetch.js); a read through it is not a
  // render fetch, so the page keeps its own revalidate time and the list keeps its TTL below. Where fetch is not
  // patched (a script, a test), it is the plain fetch.
  const res = await untrackedFetch()(`${url}/rest/v1/rpc/donor_display_overrides_list`, {
    headers: { apikey: key, authorization: `Bearer ${key}` },
    cache: 'no-store',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`[donor-display-overrides] read failed: HTTP ${res.status}`);
  const rows = (await res.json()) as Row[];
  if (!Array.isArray(rows)) throw new Error('[donor-display-overrides] read returned no list');
  return rows.map((r) => ({ donorId: Number(r.donor_id), registeredName: r.registered_name, display: r.display_name, slug: r.slug, oldSlug: r.old_slug }));
}

export async function loadDonorDisplayOverrides(): Promise<void> {
  const s = state();
  if (donorDisplayOverridesLoaded() && Date.now() - s.at < TTL_MS) return;
  if (s.pending) return s.pending;
  s.pending = (async () => {
    try {
      setDonorDisplayOverrides(await read());
      s.at = Date.now();
    } catch (e) {
      if (!donorDisplayOverridesLoaded()) throw e;
      console.error((e as Error).message, '(keeping the last good list)');
      s.at = Date.now() - TTL_MS + 60_000; // try again in a minute
    } finally {
      s.pending = null;
    }
  })();
  return s.pending;
}
