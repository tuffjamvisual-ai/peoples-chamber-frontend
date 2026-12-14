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
// ENTRY 1327 (T2 OK 11 Dec 2026, finding A): a 1-request-a-second gate on every outside request. Routes such as
// sync-debates fetch 8 at a time through politeFetch, which does not pace; from the Mac our rule is one request a second.
// fetch is wrapped here, before any route module is imported (routes are imported later, inside runRoute), so every
// fetch the route makes goes through it. Request STARTS are spaced at least 1 s apart across all hosts together; only
// the exact host of NEXT_PUBLIC_SUPABASE_URL (our database) is exempt. A count per host is printed at the end.
const SUPABASE_HOST = (() => { try { return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? '').host; } catch { return ''; } })();
const GAP_MS = 1050; // 1 s plus a margin: timers can fire a few ms early (test: 998 ms at 1000)
const hostCounts = new Map<string, number>();
let nextStart = 0;
let gateChain: Promise<void> = Promise.resolve();
// ENTRY 1332g (2) (12 Dec 2026): a 429 or 403 from any outside host ends the run's outside requests. Our rule: a 429 or
// 403 stops that host for the day. After the first one, every later outside request (any host) is refused here without
// being sent: the gate throws, so the route sees a failed fetch and stops as it does on a network error. Requests to our
// database host still pass, so the route can save its position and its heartbeat. The stop is printed (stopped_on) and
// the run exits 1. Refused requests are counted in refused_after_stop, not in requests_per_host.
let stoppedOn: { host: string; status: number; at: string } | null = null;
let refusedAfterStop = 0;
// Read through a function so TypeScript does not narrow it across the await below (another request can set it meanwhile).
const currentStop = () => stoppedOn;
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  let host = '';
  try { host = new URL(url).host; } catch { /* relative or bad URL: gated like any other */ }
  if (host && host === SUPABASE_HOST) {
    hostCounts.set(host, (hostCounts.get(host) ?? 0) + 1);
    return realFetch(input, init);
  }
  const before = currentStop();
  if (before) {
    refusedAfterStop += 1;
    throw new Error(`local-route-run: outside requests stopped after ${before.status} from ${before.host}`);
  }
  const turn = gateChain.then(async () => {
    const wait = nextStart - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    nextStart = Date.now() + GAP_MS;
  });
  gateChain = turn.catch(() => undefined);
  await turn;
  const during = currentStop(); // another request in the queue was answered 429/403 while this one waited
  if (during) {
    refusedAfterStop += 1;
    throw new Error(`local-route-run: outside requests stopped after ${during.status} from ${during.host}`);
  }
  hostCounts.set(host, (hostCounts.get(host) ?? 0) + 1);
  const res = await realFetch(input, init);
  if ((res.status === 429 || res.status === 403) && !currentStop()) {
    stoppedOn = { host, status: res.status, at: new Date().toISOString() };
    console.error(`STOP: ${res.status} from ${host}; no further outside requests this run (host stopped for the day)`);
  }
  return res;
}) as typeof fetch;
const hostReport = () => Object.fromEntries([...hostCounts.entries()].sort((a, b) => b[1] - a[1]));

import { runSiTreatiesSync } from '@/lib/si-treaties-sync';

// 'route' (T1, 8 Dec 21:3x): for routes whose sync code is inline in the route file (no library function to call), call
// the route's own exported GET handler in this process with the CRON_SECRET bearer it checks, exactly as Vercel's cron
// would, at no Vercel cost. Allowed routes only (each shown to T2 before its first write). --dry adds the route's own
// ?dry=1 (reads and compares, writes nothing). The route's refresh calls go through lib/refresh-count.ts, which catches
// and records an error inside withHeartbeat's counter, so next/cache's live-site refresh (unavailable outside Vercel)
// fails harmlessly and is recorded; the R2 pages come from the refresh/resave run. The route writes its own heartbeat.
const ROUTES: Record<string, () => Promise<{ GET: (req: Request) => Promise<Response> }>> = {
  'sync-hansard-contributions': () => import('@/app/api/sync-hansard-contributions/route'),
  // T1 8 Dec 22:4x (after the unintended full run at 22:17): this route honours dry=1 ONLY with source= and date=
  // (testOptions, route.ts lines 384 to 394); without them it runs the full production path. So it is allowed only with
  // --query giving BOTH source= and date= (enforced in REQUIRED_QUERY below); one date per run.
  'sync-parliament-archive': () => import('@/app/api/sync-parliament-archive/route'),
  // sync-bill-stages: dry when VERCEL_ENV !== 'production' && ?dry=1 (route.ts line 84); VERCEL_ENV is not set in .env.local,
  // so --dry is read-only here. Normal run: bills from its queue, 240 s budget, cursor (lib/sync-budget.ts).
  'sync-bill-stages': () => import('@/app/api/sync-bill-stages/route'),
  // T1 9 Dec 00:5x, each route's own dry rule (read from route.ts; refresh calls all via lib/refresh-count.ts):
  //   sync-mp-parties, sync-peers: ?dry=1 via isDryRun (local only) -> use --dry.
  //   sync-committee-memberships: dryRun=true (NOT dry=1) -> use --query='dryRun=true'; --dry does nothing there.
  //   sync-committees, sync-mp-roster: NO dry mode at all; any run writes (run only after T2's OK).
  'sync-mp-parties': () => import('@/app/api/sync-mp-parties/route'),
  'sync-peers': () => import('@/app/api/sync-peers/route'),
  'sync-committee-memberships': () => import('@/app/api/sync-committee-memberships/route'),
  'sync-committees': () => import('@/app/api/sync-committees/route'),
  'sync-mp-roster': () => import('@/app/api/sync-mp-roster/route'),
  // T1 9 Dec 01:1x: sync-ministers-meetings and sync-ministers-hospitality: ?dry=1 via isDryRun (local only) -> --dry.
  //   sync-spad-roster and sync-spad-transparency: NO dry mode (any run writes; --dry refused below).
  'sync-ministers-meetings': () => import('@/app/api/sync-ministers-meetings/route'),
  'sync-ministers-hospitality': () => import('@/app/api/sync-ministers-hospitality/route'),
  'sync-spad-roster': () => import('@/app/api/sync-spad-roster/route'),
  'sync-spad-transparency': () => import('@/app/api/sync-spad-transparency/route'),
  // ENTRY 1327 feed (1) (owner yes 11 Dec 2026 17:32): sync-debates, the debates index. NO dry mode: every run upserts the
  // Commons debate list of the last 21 days on hansard_ext_id (up to 100 search pages of 100, then one detail request per
  // debate at 8 at a time, all through politeFetch); --dry refused below. Shown to T2 before its first write.
  'sync-debates': () => import('@/app/api/sync-debates/route'),
  // ENTRY 1332 (4) (owner 12 Dec 2026 01:33, one-off catch-up): both read GOV.UK's content API (www.gov.uk/api/content,
  // allowed for '*' by its robots.txt) and UPSERT only. NO dry mode in either (--dry refused below).
  //   sync-agency-cache: one request per distinct agency slug in dept_agencies (227), upsert agency_cache on slug.
  //   sync-person-cache: slugs of dept_ministers and dept_officials (352), stalest first, 240 s budget, upsert person_cache.
  'sync-agency-cache': () => import('@/app/api/sync-agency-cache/route'),
  'sync-person-cache': () => import('@/app/api/sync-person-cache/route'),
  // ENTRY 1332d (Cowork 12 Dec 2026 03:03, option (a); pause lifted in ec28a75a with T2's unpause OK): the contracts catch-up.
  // Find a Tender's OCDS feed newest first down to the saved position (sync_cursor), 240 s budget, at most 40 pages a run;
  // writes government_contracts (keep-supplier key), contract_notices and contract_lots by upsert. NO dry mode (--dry refused).
  'sync-government-contracts': () => import('@/app/api/sync-government-contracts/route'),
  // ENTRY 1358d(5) (Cowork 14 Dec 2026): sync-ministers-bars, the ministers' revolving door since ACOBA closed (13 Oct 2025):
  // the Independent Adviser's single GOV.UK advice table plus each new letter. ADD-ONLY: upsert ignoreDuplicates on
  // (person_name, previous_role, approval_date), so a stored row is never changed. ENTRY 1358k: also fills conditions
  // (and description) only where still NULL; ?dry=1 lists the new rows and fills and writes nothing.
  'sync-ministers-bars': () => import('@/app/api/sync-ministers-bars/route'),
  // ENTRY 1358g batch B (Cowork 14 Dec 2026, plan audit/1358/REPORT-1358-A-C-D.md): upsert only, no delete in the path
  // (1358c audit rows 20, 21, 23 to 27); the data_history trigger keeps every overwritten row. Dry switches as read in each route:
  //   ?dry=1 (isDryRun or searchParams 'dry' === '1'): members-contributions, mp-written-questions, claimant-count,
  //   dashboard-indicators, electoral-commission-donations (sync and sweep), voting-intention (ENTRY 1358i). NO dry mode:
  //   department-staffing.
  'sync-members-contributions': () => import('@/app/api/sync-members-contributions/route'),
  'sync-mp-written-questions': () => import('@/app/api/sync-mp-written-questions/route'),
  'sync-voting-intention': () => import('@/app/api/sync-voting-intention/route'),
  'sync-claimant-count': () => import('@/app/api/sync-claimant-count/route'),
  'sync-dashboard-indicators': () => import('@/app/api/sync-dashboard-indicators/route'),
  'sync-department-staffing': () => import('@/app/api/sync-department-staffing/route'),
  'sync-electoral-commission-donations': () => import('@/app/api/sync-electoral-commission-donations/route'),
  'sweep-electoral-commission-donations': () => import('@/app/api/sweep-electoral-commission-donations/route'),
};
const REQUIRED_QUERY: Record<string, string[]> = { 'sync-parliament-archive': ['source', 'date'] };
// Routes whose dry switch is not ?dry=1: --dry is refused for them, so a wrong flag can never mean a silent write.
const DRY_PARAM: Record<string, string | null> = { 'sync-committee-memberships': null, 'sync-committees': null, 'sync-mp-roster': null, 'sync-spad-roster': null, 'sync-spad-transparency': null, 'sync-debates': null, 'sync-agency-cache': null, 'sync-person-cache': null, 'sync-government-contracts': null , 'sync-department-staffing': null };
// --query=<k=v&k=v> is passed through to the route unchanged (T2 22:2x: source=speeches&date=YYYY-MM-DD[&dry=1]).
function queryArg(): URLSearchParams {
  const q = process.argv.find((a) => a.startsWith('--query='));
  return new URLSearchParams(q ? q.slice('--query='.length) : '');
}
async function runRoute(route: string | undefined, dry: boolean): Promise<{ status: number; body: unknown }> {
  if (!route || !ROUTES[route]) throw new Error(`route not allowed: '${route}' (allowed: ${Object.keys(ROUTES).join(', ')})`);
  const secret = process.env.CRON_SECRET;
  if (!secret) throw new Error('CRON_SECRET missing in .env.local');
  const q = queryArg();
  if (dry) {
    if (route in DRY_PARAM) throw new Error(`--dry does not make ${route} dry (its own rule differs; see the note above ROUTES); use --query or run without --dry after T2's OK`);
    q.set('dry', '1');
  }
  for (const k of REQUIRED_QUERY[route] ?? []) if (!q.get(k)) throw new Error(`route ${route} needs --query with ${REQUIRED_QUERY[route].join(' and ')} (without them it runs its full production path)`);
  const mod = await ROUTES[route]();
  const req = new Request(`http://localhost/api/${route}${q.toString() ? `?${q}` : ''}`, { headers: { authorization: `Bearer ${secret}` } });
  // The 22:17 run stopped with 'static generation store missing in revalidatePath': lib/refresh-count.ts rethrows when a
  // refresh runs outside its counter (refreshAnswerPages). Running the whole handler inside withRefreshCount means every
  // refresh call has a counter, so next/cache's live-site refresh (not available outside Vercel) is caught and recorded.
  const { withRefreshCount } = await import('@/lib/refresh-count');
  const { run } = withRefreshCount(req, () => mod.GET(req));
  const res = await run;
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
  console.log(JSON.stringify({ name, status, secs, requests_per_host: hostReport(), supabase_host_exempt: SUPABASE_HOST || null, stopped_on: stoppedOn, refused_after_stop: refusedAfterStop, body }, null, 1));
  if (process.argv.includes('--dry')) return;
  const { error } = await supabase.from('sync_heartbeat').upsert(
    { route: `/local/${name}`, last_ran_at: new Date().toISOString(), last_status: status },
    { onConflict: 'route' },
  );
  if (error) console.log(`heartbeat not written: ${error.message}`);
  process.exitCode = status >= 200 && status < 300 && !stoppedOn ? 0 : 1;
}

main().catch((e) => { console.error(`STOPPED: ${(e as Error).message}`); process.exitCode = 1; });
