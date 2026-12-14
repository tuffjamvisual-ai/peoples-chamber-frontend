import { bearerMatches } from '@/lib/cron-auth';
import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { fetchAndParseWikipedia, pollKey, type VIPoll } from '@/lib/votingIntention';

import { withHeartbeat } from '@/lib/sync-heartbeat';
import { isPoliteStop } from '@/lib/sync-budget';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// Sync Westminster voting-intention polls into vi_polls from Wikipedia's /wiki/ page (one request; ENTRY 1358i).
// ADD-ONLY: a poll already stored (pollster, fieldwork_end, area, poll_type) is never changed or deleted
// (ignoreDuplicates). If the page cannot be read or parses to fewer than WIKI_MIN_ROWS polls (layout change or
// vandalism), NOTHING is written and the route answers 502 STOPPED. ?dry=1 reads the page and lists the polls it
// would add (not in vi_polls), writing nothing.

const WIKI_MIN_ROWS = 30;

async function GET_impl(req: Request) {
  const expected = process.env.CRON_SECRET;
  if (!expected) return NextResponse.json({ error: 'CRON_SECRET not configured' }, { status: 500 });
  if (!bearerMatches(req.headers.get('authorization'), expected)) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) return NextResponse.json({ error: 'supabase env missing' }, { status: 500 });
  const supabase = createClient(url, key);

  const dry = new URL(req.url).searchParams.get('dry') === '1';
  let wiki: VIPoll[] = [];
  try {
    wiki = await fetchAndParseWikipedia();
  } catch (e) {
    if (isPoliteStop(e)) throw e; // a 429: stop cleanly (lib/sync-budget.ts)
    return NextResponse.json({ ok: false, stopped: `wikipedia: ${(e as Error).message}`, written: 0 }, { status: 502 });
  }
  if (wiki.length < WIKI_MIN_ROWS) {
    return NextResponse.json({ ok: false, stopped: `wikipedia parse gave ${wiki.length} polls (< ${WIKI_MIN_ROWS})`, written: 0 }, { status: 502 });
  }
  // One row per key (a table can list the same poll twice); first seen wins.
  const byKey = new Map<string, VIPoll>();
  for (const p of wiki) if (!byKey.has(pollKey(p))) byKey.set(pollKey(p), p);

  const stored = new Set<string>();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from('vi_polls').select('pollster, fieldwork_end, area, poll_type').range(from, from + 999);
    if (error) return NextResponse.json({ ok: false, stopped: `vi_polls read: ${error.message}`, written: 0 }, { status: 502 });
    for (const r of data ?? []) stored.add(pollKey(r as VIPoll));
    if (!data || data.length < 1000) break;
  }
  const fresh = [...byKey.values()].filter((p) => !stored.has(pollKey(p)));
  fresh.sort((x, y) => (x.fieldwork_end < y.fieldwork_end ? 1 : -1));

  const now = new Date().toISOString();
  if (dry) {
    return NextResponse.json({ ok: true, dry: true, wikiRows: wiki.length, unique: byKey.size, stored: stored.size, wouldAdd: fresh.length, newest: wiki.reduce((m, p) => (p.fieldwork_end > m ? p.fieldwork_end : m), ''), rows: fresh });
  }
  const records = fresh.map((p) => ({ ...p, fetched_at: now }));
  let upserted = 0;
  const CHUNK = 500;
  for (let i = 0; i < records.length; i += CHUNK) {
    const { error, count } = await supabase
      .from('vi_polls')
      .upsert(records.slice(i, i + CHUNK), { onConflict: 'pollster,fieldwork_end,area,poll_type', ignoreDuplicates: true, count: 'exact' });
    if (error) return NextResponse.json({ ok: false, error: error.message, written: upserted }, { status: 502 });
    upserted += count ?? 0;
  }

  return NextResponse.json({
    ok: true,
    wikiRows: wiki.length,
    unique: byKey.size,
    added: fresh.length,
    upserted,
    syncedAt: now,
  });
}

export const GET = withHeartbeat('/api/sync-voting-intention', GET_impl);
