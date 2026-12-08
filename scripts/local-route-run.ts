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
// 'server-only' is a guard package Next.js supplies at build time (it throws if server code is bundled for a browser);
// it is not installed for plain node. This process is server-side by definition, so that one name resolves to an
// empty module here. Nothing else is stubbed.
import Module from 'node:module';
const M = Module as unknown as { _resolveFilename: (req: string, ...rest: unknown[]) => string };
const origResolve = M._resolveFilename;
M._resolveFilename = function (req: string, ...rest: unknown[]) {
  if (req === 'server-only') return require.resolve('./local-route-run-server-only.cjs');
  return origResolve.call(this, req, ...rest);
};
import { config } from 'dotenv';
config({ path: '.env.local', quiet: true });
import { createClient } from '@supabase/supabase-js';
import { runSiTreatiesSync } from '@/lib/si-treaties-sync';

// 'route' (T1, 8 Dec 21:3x): for routes whose sync code is inline in the route file (no library function to call), call
// the route's own exported GET handler in this process with the CRON_SECRET bearer it checks, exactly as Vercel's cron
// would, at no Vercel cost. Allowed routes only (each shown to T2 before its first write). --dry adds the route's own
// ?dry=1 (reads and compares, writes nothing). The route's refresh calls go through lib/refresh-count.ts, which catches
// and records an error inside withHeartbeat's counter, so next/cache's live-site refresh (unavailable outside Vercel)
// fails harmlessly and is recorded; the R2 pages come from the refresh/resave run. The route writes its own heartbeat.
const ROUTES: Record<string, () => Promise<{ GET: (req: Request) => Promise<Response> }>> = {
  'sync-hansard-contributions': () => import('@/app/api/sync-hansard-contributions/route'),
};
async function runRoute(route: string | undefined, dry: boolean): Promise<{ status: number; body: unknown }> {
  if (!route || !ROUTES[route]) throw new Error(`route not allowed: '${route}' (allowed: ${Object.keys(ROUTES).join(', ')})`);
  const secret = process.env.CRON_SECRET;
  if (!secret) throw new Error('CRON_SECRET missing in .env.local');
  const mod = await ROUTES[route]();
  const res = await mod.GET(new Request(`http://localhost/api/${route}${dry ? '?dry=1' : ''}`, { headers: { authorization: `Bearer ${secret}` } }));
  const text = await res.text();
  let body: unknown = text;
  try { body = JSON.parse(text); } catch { /* not JSON: print the text */ }
  return { status: res.status, body };
}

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
  else if (name === 'route') ({ status, body } = await runRoute(process.argv[3], process.argv.includes('--dry')));
  else throw new Error(`unknown name '${name}' (known: si-treaties, route)`);
  const secs = Math.round((Date.now() - t0) / 1000);
  console.log(JSON.stringify({ name, status, secs, body }, null, 1));
  if (process.argv.includes('--dry')) return;
  const { error } = await supabase.from('sync_heartbeat').upsert(
    { route: `/local/${name}`, last_ran_at: new Date().toISOString(), last_status: status },
    { onConflict: 'route' },
  );
  if (error) console.log(`heartbeat not written: ${error.message}`);
  process.exitCode = status >= 200 && status < 300 ? 0 : 1;
}

main().catch((e) => { console.error(`STOPPED: ${(e as Error).message}`); process.exitCode = 1; });
