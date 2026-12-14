// Shared logic for Early Day Motions (Oral Questions and Motions API,
// oralquestionsandmotions-api.parliament.uk, no API key). Used by both the
// daily sync route (app/api/sync-edms/route.ts) and the one-off backfill
// (scripts/import-edms.ts, run with `npx tsx`). No path-alias imports, so
// the script can import it under tsx.

import type { SupabaseClient } from '@supabase/supabase-js';
import { displayMpName } from '@/lib/mp-name';
import { politeFetch, isPoliteStop, type SyncBudget } from '@/lib/sync-budget';

export const EDM_API = 'https://oralquestionsandmotions-api.parliament.uk';
// Start of the current Parliament (general election 4 July 2024).
export const EDM_PARLIAMENT_START = '2024-07-04';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// With a budget (the daily sync, lib/sync-budget.ts), each try's timeout is cut to the time left, a 429 is handled by
// politeFetch (a short Retry-After waited out, otherwise RateLimited), and the budget or a rate limit is never retried.
// Without one (scripts/import-edms.ts), 30 s per try as before.
export async function fetchEdmJson(url: string, attempts = 4, budget?: SyncBudget): Promise<any> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const res = await politeFetch(url, {
        headers: { 'User-Agent': 'opengovt/1.0 (+https://opengovt.uk)', Accept: 'application/json' },
        cache: 'no-store',
      }, { budget, timeoutMs: 30_000 });
      if (res.status >= 500) throw new Error(`HTTP ${res.status}`);
      if (!res.ok) {
        const err = new Error(`HTTP ${res.status} for ${url}`) as Error & { noRetry?: boolean };
        err.noRetry = true;
        throw err;
      }
      return await res.json();
    } catch (e) {
      if (isPoliteStop(e)) throw e;
      lastErr = e;
      if ((e as { noRetry?: boolean }).noRetry || attempt === attempts) break;
      const wait = 1000 * attempt * attempt; // 1s, 4s, 9s
      if (budget && budget.msLeft() < wait + 2_000) break;
      await sleep(wait);
    }
  }
  throw lastErr;
}

export type EdmListEntry = { id: number; sponsorsCount: number | null };

// Every EDM tabled on or after startDate, with the list endpoint's
// SponsorsCount (used only for change detection). Paged 100 at a time
// (take=100 live-verified) until PagingInfo.Total is reached. The first page
// gives the total; the rest are read `concurrency` at a time (one at a time by
// default), each request followed by a delayMs pause.
export async function listEdms(startDate: string, delayMs = 250, concurrency = 1): Promise<EdmListEntry[]> {
  const out = new Map<number, EdmListEntry>();
  const take = 100;
  const page = async (skip: number): Promise<number> => {
    const json = await fetchEdmJson(
      `${EDM_API}/EarlyDayMotions/list?parameters.tabledStartDate=${startDate}&parameters.orderBy=DateTabledAsc&parameters.skip=${skip}&parameters.take=${take}`,
    );
    const items: any[] = Array.isArray(json?.Response) ? json.Response : [];
    for (const it of items) {
      if (typeof it?.Id === 'number') {
        out.set(it.Id, { id: it.Id, sponsorsCount: typeof it.SponsorsCount === 'number' ? it.SponsorsCount : null });
      }
    }
    await sleep(delayMs);
    return typeof json?.PagingInfo?.Total === 'number' ? json.PagingInfo.Total : items.length;
  };
  const total = Math.min(await page(0), 100_000);
  const skips: number[] = [];
  for (let skip = take; skip < total; skip += take) skips.push(skip);
  const worker = async () => { while (skips.length > 0) await page(skips.shift()!); };
  await Promise.all(Array.from({ length: Math.max(1, concurrency) }, worker));
  if (out.size < total) {
    throw new Error(`EDM list returned ${out.size} of ${total} motions`);
  }
  return [...out.values()];
}

// The list, read so it can stop and carry on (owner's approval, 22 Oct 2026). `done` holds the pages already read
// (by skip, from an earlier run); only the others are fetched, `concurrency` at a time, each tried up to 3 times
// (1 s and 4 s apart). Stops starting pages at `deadline`. Returns every page read so far and whether the list is
// complete; nothing is thrown for a page that failed, it is simply left for the next run.
export type EdmListPages = { total: number; pages: Record<string, EdmListEntry[]> };

export async function listEdmsResumable(
  startDate: string, done: EdmListPages | null, deadline: number, delayMs = 250, concurrency = 3, budget?: SyncBudget,
): Promise<{ state: EdmListPages; complete: boolean; motions: number; pagesRead: number; pagesFailed: number; lastError: string | null; stoppedBy: string | null }> {
  const take = 100;
  const pages: Record<string, EdmListEntry[]> = { ...(done?.pages ?? {}) };
  let total = done?.total ?? -1;
  let pagesRead = 0, pagesFailed = 0;
  let lastError: string | null = null;
  let stoppedBy: string | null = null;
  const read = async (skip: number): Promise<boolean> => {
    try {
      const json = await fetchEdmJson(
        `${EDM_API}/EarlyDayMotions/list?parameters.tabledStartDate=${startDate}&parameters.orderBy=DateTabledAsc&parameters.skip=${skip}&parameters.take=${take}`,
        3, budget,
      );
      const items: any[] = Array.isArray(json?.Response) ? json.Response : [];
      pages[String(skip)] = items
        .filter((it) => typeof it?.Id === 'number')
        .map((it) => ({ id: it.Id, sponsorsCount: typeof it.SponsorsCount === 'number' ? it.SponsorsCount : null }));
      // The first page read in a run sets the total (motions are added all the time).
      if (typeof json?.PagingInfo?.Total === 'number' && (skip === 0 || total < 0)) total = Math.min(json.PagingInfo.Total, 100_000);
      pagesRead++;
      await sleep(delayMs);
      return true;
    } catch (e) {
      // Out of time or asked to stop: no more pages this run; the pages read are kept for the next.
      if (isPoliteStop(e)) { stoppedBy ??= (e as Error).message; return false; }
      pagesFailed++;
      lastError = `page skip=${skip}: ${(e as Error).message}`;
      return false;
    }
  };
  // Page 0 is read again each run: new motions are added at the end (oldest first), so it gives the new total.
  if (Date.now() < deadline) await read(0);
  if (total < 0) return { state: { total: 0, pages }, complete: false, motions: 0, pagesRead, pagesFailed, lastError, stoppedBy };
  const skips: number[] = [];
  for (let skip = take; skip < total; skip += take) if (!pages[String(skip)] || skip + take >= total) skips.push(skip);
  const worker = async () => {
    while (skips.length > 0 && Date.now() < deadline && !stoppedBy) await read(skips.shift()!);
  };
  await Promise.all(Array.from({ length: Math.max(1, concurrency) }, worker));
  const ids = new Set<number>();
  for (let skip = 0; skip < total; skip += take) for (const e of pages[String(skip)] ?? []) ids.add(e.id);
  // Complete when every page is in hand. Pages kept from an earlier run can be out of step by a motion or two if the
  // list changed in between; the caller starts afresh next time (`motions` short of `total`).
  let complete = true;
  for (let skip = 0; skip < total; skip += take) if (!pages[String(skip)]) complete = false;
  return { state: { total, pages }, complete, motions: ids.size, pagesRead, pagesFailed, lastError, stoppedBy };
}

function statusText(v: unknown): 'published' | 'withdrawn' {
  if (v === 1 || (typeof v === 'string' && v.toLowerCase() === 'withdrawn')) return 'withdrawn';
  return 'published';
}

function dateOnly(v: unknown): string | null {
  return typeof v === 'string' && v.length >= 10 ? v.slice(0, 10) : null;
}

export type EdmSignatureRow = {
  edm_id: number;
  member_id: number;
  member_name: string;
  party: string | null;
  sponsoring_order: number | null;
  signed_at: string | null;
  is_withdrawn: boolean;
  withdrawn_at: string | null;
};

export function buildEdmRows(
  json: any,
  sourceSponsorsCount: number | null,
): { edm: Record<string, unknown>; signatures: EdmSignatureRow[] } {
  const r = json?.Response;
  if (typeof r?.Id !== 'number' || typeof r?.Title !== 'string') throw new Error('Unexpected EDM JSON shape');
  const tabled = dateOnly(r.DateTabled);
  if (!tabled) throw new Error(`EDM ${r.Id} has no DateTabled`);

  // One row per member. If a member appears twice (e.g. withdrew then
  // signed again), keep the live signature over the withdrawn one.
  const byMember = new Map<number, EdmSignatureRow>();
  for (const s of Array.isArray(r.Sponsors) ? r.Sponsors : []) {
    if (typeof s?.MemberId !== 'number') continue;
    const row: EdmSignatureRow = {
      edm_id: r.Id,
      member_id: s.MemberId,
      member_name: displayMpName((typeof s.Member?.Name === 'string' && s.Member.Name) || `Member ${s.MemberId}`),
      party: (typeof s.Member?.Party === 'string' && s.Member.Party) || null,
      sponsoring_order: typeof s.SponsoringOrder === 'number' ? s.SponsoringOrder : null,
      signed_at: typeof s.CreatedWhen === 'string' ? s.CreatedWhen : null,
      is_withdrawn: s.IsWithdrawn === true,
      withdrawn_at: typeof s.WithdrawnDate === 'string' ? s.WithdrawnDate : null,
    };
    const existing = byMember.get(s.MemberId);
    if (!existing || (existing.is_withdrawn && !row.is_withdrawn)) byMember.set(s.MemberId, row);
  }
  const signatures = [...byMember.values()];
  const now = new Date().toISOString();

  const edm = {
    id: r.Id,
    uin: typeof r.UIN === 'number' ? r.UIN : null,
    uin_with_suffix: typeof r.UINWithAmendmentSuffix === 'string' ? r.UINWithAmendmentSuffix : null,
    title: r.Title,
    motion_text: typeof r.MotionText === 'string' ? r.MotionText : null,
    date_tabled: tabled,
    status: statusText(r.Status),
    status_date: typeof r.StatusDate === 'string' ? r.StatusDate : null,
    primary_sponsor_id: typeof r.MemberId === 'number' ? r.MemberId : (typeof r.PrimarySponsor?.MnisId === 'number' ? r.PrimarySponsor.MnisId : null),
    amendment_to_motion_id: typeof r.AmendmentToMotionId === 'number' ? r.AmendmentToMotionId : null,
    is_prayer: r.PrayingAgainstNegativeStatutoryInstrumentId != null,
    statutory_instrument_title: typeof r.StatutoryInstrumentTitle === 'string' ? r.StatutoryInstrumentTitle : null,
    signature_count: signatures.filter((s) => !s.is_withdrawn).length,
    source_sponsors_count: sourceSponsorsCount,
    synced_at: now,
    updated_at: now,
  };
  return { edm, signatures };
}

export async function writeEdm(
  db: SupabaseClient,
  { edm, signatures }: { edm: Record<string, unknown>; signatures: EdmSignatureRow[] },
): Promise<void> {
  const id = edm.id as number;
  const { error: eErr } = await db.from('early_day_motions').upsert(edm, { onConflict: 'id' });
  if (eErr) throw new Error(`early_day_motions upsert ${id}: ${eErr.message}`);

  for (let i = 0; i < signatures.length; i += 500) {
    const { error } = await db
      .from('early_day_motion_signatures')
      .upsert(signatures.slice(i, i + 500).map((s) => ({ ...s, gone_at: null })), { onConflict: 'edm_id,member_id' });
    if (error) throw new Error(`early_day_motion_signatures upsert ${id}: ${error.message}`);
  }

  // A signature row no longer in the source is MARKED gone (gone_at), not deleted: ENTRY 1358e(4) (owner rule 1358c, 14 Dec 2026: no deletes). Pages read
  // only rows with gone_at null; a signature that comes back is upserted above with gone_at null. Member ids are integers,
  // so the in-list is safe. A motion the source lists with NO signatures at all marks nothing (it used to clear every row):
  // withdrawn names stay listed with is_withdrawn, so an empty list is far more likely a fault than a real change.
  if (signatures.length === 0) return;
  const { error: dErr } = await db.from('early_day_motion_signatures')
    .update({ gone_at: new Date().toISOString() })
    .eq('edm_id', id)
    .is('gone_at', null)
    .not('member_id', 'in', `(${signatures.map((s) => s.member_id).join(',')})`);
  if (dErr) throw new Error(`stale signature mark ${id}: ${dErr.message}`);
}
