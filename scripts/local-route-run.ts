// ENTRY 1254c item 2 (owner 8 Dec 2026: catch up every feed, at no Vercel cost): run a sync ROUTE'S OWN library code on
// the Mac against the database, instead of calling the Vercel route. Nothing is re-implemented: each entry below calls
// the same exported function the route calls, with the same Supabase client the route builds. What is left out is only
// the route's live-site cache refresh (refreshTables / revalidate*), which Vercel needs and the saved bucket pages do not
// (they come from the refresh/resave run, which publishes changed pages only).
//
//   npx tsx --tsconfig tsconfig.json scripts/local-route-run.ts <name>
//
// Names (one so far; more are added one at a time, each shown to T2 before its first write):
//   si-treaties   lib/si-treaties-sync.ts runSiTreatiesSync (route app/api/sync-statutory-instruments-treaties):
//                 only what can have changed, 240 s budget, saves its position for the next run, stops on a 429.
// Prints the function's own result body. Requires NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY in .env.local (never
// printed). Records a heartbeat row under /local/<name> so the freshness checks see the run.
import { config } from 'dotenv';
config({ path: '.env.local', quiet: true });
import { createClient } from '@supabase/supabase-js';
import { runSiTreatiesSync } from '@/lib/si-treaties-sync';

async function main() {
  const name = process.argv[2];
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new Error('NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY missing');
  const supabase = createClient(url, key);
  const t0 = Date.now();
  let status = 0;
  let body: unknown;
  if (name === 'si-treaties') ({ status, body } = await runSiTreatiesSync({ supabase }));
  else throw new Error(`unknown name '${name}' (known: si-treaties)`);
  const secs = Math.round((Date.now() - t0) / 1000);
  console.log(JSON.stringify({ name, status, secs, body }, null, 1));
  const { error } = await supabase.from('sync_heartbeat').upsert(
    { route: `/local/${name}`, last_ran_at: new Date().toISOString(), last_status: status },
    { onConflict: 'route' },
  );
  if (error) console.log(`heartbeat not written: ${error.message}`);
  process.exitCode = status >= 200 && status < 300 ? 0 : 1;
}

main().catch((e) => { console.error(`STOPPED: ${(e as Error).message}`); process.exitCode = 1; });
