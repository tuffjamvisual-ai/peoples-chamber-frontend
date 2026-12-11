import { supabase } from '@/lib/supabase';
import { listingKicker } from '@/lib/report-label';
import { govUrlToSlug } from '@/lib/govUrlSlug';
import { DEPT_SLUG_TO_ORGS } from '@/lib/govOrgSlug';
import { listSummary } from '@/lib/editorials/list-summary';
import { displayMpName } from '@/lib/mp-name';
import { londonDay } from '@/lib/london-date';
import { searchFormerMps } from '@/lib/former-mps';
import { billStatus } from '@/lib/bill-status';
import { getParliamentSessions, sessionTitle } from '@/lib/parliament-sessions';
import { looseStages, keptWords, looseScore, nameWords, wordStartRe, startsWords } from '@/lib/search/query-understanding';

export type SearchResultType =
  | 'editorial'
  | 'pressRelease'
  | 'briefing'
  | 'bill'
  | 'division'
  | 'mp';

export type SearchResult = {
  type: SearchResultType;
  title: string;
  standfirst?: string;
  date?: string;        // YYYY-MM-DD
  dateLabel?: string;   // what the date is, shown before it (bills: when Parliament last changed the record)
  url: string;
  kicker?: string;
  org?: string;
  party?: string;
  constituency?: string;
};

export const VALID_SEARCH_TYPES = [
  'all', 'editorial', 'pressRelease', 'briefing', 'bill', 'division', 'mp',
] as const;

export type SearchType = typeof VALID_SEARCH_TYPES[number];

// Rows read from each table, and kept in all. A table that gives its full PER_TABLE has more: /search then says '20+'.
export const PER_TABLE    = 20;
export const TOTAL_LIMIT  = 50;
export const PHRASE_PER_TABLE = 100;
export const PHRASE_LIMIT = 100;

const TYPE_WEIGHT: Record<SearchResultType, number> = {
  editorial:    0.90,
  briefing:     0.80,
  mp:           0.70,
  bill:         0.55,
  division:     0.25,
  pressRelease: 0.10,
};

function titleScore(title: string, q: string): 0 | 1 | 2 {
  const tl = title.trim().toLowerCase();
  const ql = q.trim().toLowerCase();
  if (!ql) return 0;
  if (tl === ql) return 2;
  if (tl.includes(ql)) return 1;
  return 0;
}

/** True when q is a quoted phrase: starts AND ends with " with content between. */
export function isPhrase(q: string): boolean {
  const t = q.trim();
  return t.length > 2 && t.startsWith('"') && t.endsWith('"');
}

function unwrapPhrase(q: string): string {
  return q.trim().slice(1, -1);
}

// The London day a piece was published, as its own page says it (ENTRY 645).
function publishedDay(v: string | null | undefined): string | undefined {
  return v ? (v.length > 10 ? londonDay(new Date(v)) : v) : undefined;
}

function toDateStr(v: string | null | undefined): string | undefined {
  if (!v) return undefined;
  return v.slice(0, 10);
}

type TsType = 'phrase' | 'websearch';

async function queryEditorials(
  q: string,
  tsType: TsType,
  dept: string | null,
  from: string | null,
  to: string | null,
  limitOverride?: number,
): Promise<SearchResult[]> {
  const limit = limitOverride ?? (tsType === 'phrase' ? PHRASE_PER_TABLE : PER_TABLE);
  let query = supabase
    .from('editorials')
    .select('slug, headline, standfirst, summary, published_at, kicker')
    .textSearch('search_vec', q, { type: tsType, config: 'english' })
    .eq('unpublished', false) // ENTRY 967: a hidden piece (unpublished) is never found, as in lib/editorials-source.ts
    .order('published_at', { ascending: false })
    .limit(limit);

  if (dept) query = query.contains('related_dept_slugs', [dept]);
  if (from) query = query.gte('published_at', from);
  if (to)   query = query.lte('published_at', to);

  const { data, error } = await query;
  if (error) throw new Error(`editorials: ${error.message}`);

  return (data ?? []).map((r) => ({
    type: 'editorial' as const,
    title: r.headline,
    standfirst: listSummary(r) || undefined,
    date: publishedDay(r.published_at),
    url: `/editorials/${r.slug}`,
    kicker: listingKicker(r.kicker), // ENTRY 1325, 1328a: no 'Investigation', 'News' or 'EXCLUSIVE INVESTIGATION' label in listings
  }));
}

async function queryPressReleases(
  q: string,
  tsType: TsType,
  dept: string | null,
  from: string | null,
  to: string | null,
): Promise<SearchResult[]> {
  let orgNames: string[] | null = null;
  if (dept) {
    orgNames = DEPT_SLUG_TO_ORGS[dept] ?? [];
    if (orgNames.length === 0) return [];
  }

  const limit = tsType === 'phrase' ? PHRASE_PER_TABLE : PER_TABLE;
  let query = supabase
    .from('press_releases')
    .select('title, description, organisation, published_at, gov_url')
    .textSearch('search_vec', q, { type: tsType, config: 'english' })
    .not('removed_upstream', 'is', true)
    .not('gov_url', 'is', null)
    .order('published_at', { ascending: false })
    .limit(limit);

  if (orgNames) query = query.in('organisation', orgNames);
  if (from) query = query.gte('published_at', from);
  if (to)   query = query.lte('published_at', to);

  const { data, error } = await query;
  if (error) throw new Error(`press_releases: ${error.message}`);

  return (data ?? []).flatMap((r) => {
    if (!r.gov_url) return [];
    const newsSlug = govUrlToSlug(r.gov_url);
    if (!newsSlug) return [];
    return [{
      type: 'pressRelease' as const,
      title: r.title,
      standfirst: r.description ?? undefined,
      date: publishedDay(r.published_at),
      url: `/news/${newsSlug}`,
      org: r.organisation ?? undefined,
    }];
  });
}

async function queryBriefings(
  q: string,
  tsType: TsType,
  from: string | null,
  to: string | null,
  limitOverride?: number,
): Promise<SearchResult[]> {
  const limit = limitOverride ?? (tsType === 'phrase' ? PHRASE_PER_TABLE : PER_TABLE);
  let query = supabase
    .from('briefings')
    .select('slug, headline, published_at')
    .textSearch('search_vec', q, { type: tsType, config: 'english' })
    .eq('is_published', true)
    .not('published_at', 'is', null)
    .order('published_at', { ascending: false })
    .limit(limit);

  if (from) query = query.gte('published_at', from);
  if (to)   query = query.lte('published_at', to);

  const { data, error } = await query;
  if (error) throw new Error(`briefings: ${error.message}`);

  return (data ?? []).map((r) => ({
    type: 'briefing' as const,
    title: r.headline,
    date: publishedDay(r.published_at),
    url: `/briefings/${r.slug}`,
  }));
}

async function queryBills(
  q: string,
  tsType: TsType,
  from: string | null,
  to: string | null,
): Promise<SearchResult[]> {
  const limit = tsType === 'phrase' ? PHRASE_PER_TABLE : PER_TABLE;
  let query = supabase
    .from('bill')
    .select('id, title, current_stage, last_update, is_act, is_defeated, bill_withdrawn')
    .textSearch('search_vec', q, { type: tsType, config: 'english' })
    .is('hidden_reason', null)
    .order('last_update', { ascending: false, nullsFirst: false })
    .limit(limit);

  if (from) query = query.gte('last_update', from);
  if (to)   query = query.lte('last_update', to);

  const { data, error } = await query;
  if (error) throw new Error(`bill: ${error.message}`);

  // Each bill's latest session and its one status (UX1a, lib/bill-status.ts): two bills of the same name in different
  // sessions read apart, and a withdrawn bill or one that fell with its session never reads as in progress.
  const ids = (data ?? []).map((r) => r.id as number);
  const [{ data: inSessions, error: sErr }, sessions] = ids.length
    ? await Promise.all([supabase.from('bill_in_session_stored').select('bill_id, session_id').in('bill_id', ids), getParliamentSessions()])
    : [{ data: [], error: null }, []];
  if (sErr) throw new Error(`bill sessions: ${sErr.message}`);
  const latest = new Map<number, number>();
  for (const r of inSessions ?? []) latest.set(r.bill_id as number, Math.max(latest.get(r.bill_id as number) ?? 0, r.session_id as number));
  const byId = new Map(sessions.map((s) => [s.id, s]));
  const current = sessions.find((s) => s.is_current)?.id ?? null;

  return (data ?? []).map((r) => {
    const sid = latest.get(r.id as number) ?? null;
    const session = sid != null ? byId.get(sid) : undefined;
    const status = billStatus(r, { sessionEnded: sid != null && current != null && sid !== current });
    return {
    type: 'bill' as const,
    title: r.title,
    standfirst: [session ? sessionTitle(session) : null, status.label].filter(Boolean).join(' · '),
    // bill.last_update is the Bills API's lastUpdate (sync-bills-incremental.js): when Parliament last changed the
    // bill's record in any way, not the date of its stage, so it is labelled as such (BD1).
    date: toDateStr(r.last_update),
    dateLabel: 'Last updated',
    url: `/bills/${r.id}`,
    };
  });
}

async function queryDivisions(
  q: string,
  tsType: TsType,
  from: string | null,
  to: string | null,
): Promise<SearchResult[]> {
  const limit = tsType === 'phrase' ? PHRASE_PER_TABLE : PER_TABLE;
  let query = supabase
    .from('commons_divisions_fts')
    .select('division_date_only, division_number, division_title')
    .textSearch('search_vec', q, { type: tsType, config: 'english' })
    .order('division_date_only', { ascending: false })
    .limit(limit);

  if (from) query = query.gte('division_date_only', from);
  if (to)   query = query.lte('division_date_only', to);

  const { data, error } = await query;
  if (error) throw new Error(`commons_divisions_fts: ${error.message}`);

  return (data ?? []).map((r) => ({
    type: 'division' as const,
    title: r.division_title ?? `Division ${r.division_number}`,
    date: toDateStr(r.division_date_only),
    url: `/divisions/pw-${r.division_date_only}-${r.division_number}-commons`,
  }));
}

async function queryMPs(q: string, tsType: TsType): Promise<SearchResult[]> {
  const limit = tsType === 'phrase' ? PHRASE_PER_TABLE : PER_TABLE;
  const { data, error } = await supabase
    .from('mps')
    .select('member_id, display_name, constituency, party')
    .textSearch('search_vec', q, { type: tsType, config: 'english' })
    .eq('current_member', true)
    .limit(limit);

  if (error) throw new Error(`mps: ${error.message}`);

  return (data ?? []).map((r) => ({
    type: 'mp' as const,
    title: displayMpName(r.display_name) ?? r.member_id?.toString() ?? '',
    constituency: r.constituency ?? undefined,
    party: r.party ?? undefined,
    url: `/mps/${r.member_id}`,
  }));
}

async function queryFormerMPs(q: string): Promise<SearchResult[]> {
  // Parliament's search matches inside names ('hmo' gave Khalid Mahmood): only names with each word at a word start are
  // kept (Cowork ENTRY 384 stage B2).
  const typed = nameWords(q, 2);
  const found = (await searchFormerMps(q, PER_TABLE)).filter((m) => startsWords(m.name, typed));
  return found.map((m) => ({
    type: 'mp' as const,
    title: m.name,
    constituency: m.constituency ? `Former MP for ${m.constituency}` : 'Former MP',
    party: m.party ?? undefined,
    url: `/mps/${m.memberId}`,
  }));
}

// Council profiles (23 Oct 2026): matched on the council's name or short name, as the council search does, and
// shown as their own group above the other results rather than mixed into them.
export type CouncilSearchResult = { slug: string; name: string; typeLabel: string | null; country: string | null };
const COUNCIL_LIMIT = 10;

export async function searchCouncils(q: string, limit = COUNCIL_LIMIT): Promise<CouncilSearchResult[]> {
  const term = (isPhrase(q) ? unwrapPhrase(q) : q).trim();
  // % and _ are ilike wildcards; commas and parentheses would break the .or() filter.
  const safe = term.replace(/[%_,()\\"]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100);
  if (safe.length < 2) return [];
  // Each word at the start of a word of the name or short name (Cowork ENTRY 384 stage B2: 'hmo' found Richmond and
  // Rushmoor inside their names). nameWords keeps letters and digits only, so nothing typed reaches the filter syntax.
  const ws = nameWords(safe);
  if (!ws.length) return [];
  const all = (col: string) => (ws.length === 1 ? `${col}.imatch.${wordStartRe(ws[0])}` : `and(${ws.map((w) => `${col}.imatch.${wordStartRe(w)}`).join(',')})`);
  const { data, error } = await supabase
    .from('councils')
    .select('slug, name, short_name, type_label, country')
    .or(`${all('name')},${all('short_name')}`)
    .order('name', { ascending: true })
    .limit(limit);
  if (error) {
    console.warn('[search] councils error:', error.message);
    return [];
  }
  const lower = safe.toLowerCase();
  // The exact name first, then names that start with what was typed, then A to Z.
  const exact = (r: { name: string; short_name: string | null }) =>
    r.name.toLowerCase() === lower || (r.short_name ?? '').toLowerCase() === lower ? 0 : r.name.toLowerCase().startsWith(lower) || (r.short_name ?? '').toLowerCase().startsWith(lower) ? 1 : 2;
  return (data ?? [])
    .slice()
    .sort((x, y) => exact(x) - exact(y))
    .map((r) => ({ slug: r.slug, name: r.name, typeLabel: r.type_label ?? null, country: r.country ?? null }));
}

// 0 for the exact name, 1 for a name that starts with what was typed, 2 for any other.
const closeness = (name: string, lower: string) => (name.toLowerCase() === lower ? 0 : name.toLowerCase().startsWith(lower) ? 1 : 2);

// Constituencies (UX1b, 9 Nov 2026; the audit searched "Yeovil" and found no way to the seat or its MP): matched on the
// seat's name, an exact match first, each with its current MP. Shown first among the records, so the seat and its MP
// lead the page.
export type ConstituencySearchResult = { slug: string; name: string; nation: string | null; mp: { memberId: number; name: string; party: string | null } | null };

export async function searchConstituencies(q: string, limit = 10): Promise<ConstituencySearchResult[]> {
  const term = (isPhrase(q) ? unwrapPhrase(q) : q).trim();
  const safe = term.replace(/[%_,()\\"]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100);
  if (safe.length < 2) return [];
  // Each word at the start of a word of the seat's name (Cowork ENTRY 384 stage B2).
  const ws = nameWords(safe);
  if (!ws.length) return [];
  const { data, error } = await ws
    .reduce((qb, w) => qb.filter('name', 'imatch', wordStartRe(w)), supabase.from('constituencies').select('ons_code, slug, name, nation'))
    .order('name', { ascending: true })
    .limit(limit);
  if (error) {
    console.warn('[search] constituencies error:', error.message);
    return [];
  }
  const rows = data ?? [];
  if (!rows.length) return [];
  const { data: mps, error: mpErr } = await supabase
    .from('mps')
    .select('member_id, display_name, party, constituency_gss_code')
    .in('constituency_gss_code', rows.map((r) => r.ons_code))
    .eq('current_member', true);
  if (mpErr) console.warn('[search] constituency MPs error:', mpErr.message);
  const mpBySeat = new Map((mps ?? []).map((m) => [m.constituency_gss_code, m]));
  const lower = safe.toLowerCase();
  return rows
    .slice()
    .sort((x, y) => closeness(x.name, lower) - closeness(y.name, lower))
    .map((r) => {
      const m = mpBySeat.get(r.ons_code);
      return {
        slug: r.slug, name: r.name, nation: r.nation ?? null,
        mp: m ? { memberId: m.member_id, name: displayMpName(m.display_name) ?? String(m.member_id), party: m.party ?? null } : null,
      };
    });
}

// Members of the House of Lords (owner, 4 Nov 2026), from the peers table, matched on any form of their name, current
// members first. Every peer links to their page here: earlier former peers have a basic page (Cowork ENTRY 369).
export type PeerSearchResult = { memberId: number; name: string; party: string | null; peerageType: string | null; isCurrent: boolean; href: string };

export async function searchPeers(q: string, limit = 10): Promise<PeerSearchResult[]> {
  const term = (isPhrase(q) ? unwrapPhrase(q) : q).trim();
  const safe = term.replace(/[%_,()\\"]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100);
  if (safe.length < 2) return [];
  // Each word at the start of a word of any form of the name (Cowork ENTRY 384 stage B2: 'hmo' listed ten 'of Richmond').
  const ws = nameWords(safe);
  if (!ws.length) return [];
  const all = (col: string) => (ws.length === 1 ? `${col}.imatch.${wordStartRe(ws[0])}` : `and(${ws.map((w) => `${col}.imatch.${wordStartRe(w)}`).join(',')})`);
  const { data, error } = await supabase
    .from('peers')
    .select('member_id, name_display, name_list_as, name_full_title, party, peerage_type, is_current, end_date')
    .or(`${all('name_display')},${all('name_list_as')},${all('name_full_title')}`)
    .order('is_current', { ascending: false })
    .order('name_list_as', { ascending: true })
    .limit(limit);
  if (error) {
    console.warn('[search] peers error:', error.message);
    return [];
  }
  const lower = safe.toLowerCase();
  return (data ?? []).slice().sort((x, y) => (x.name_display.toLowerCase() === lower ? 0 : 1) - (y.name_display.toLowerCase() === lower ? 0 : 1)).map((r) => ({
    memberId: r.member_id,
    name: r.name_display,
    party: r.party ?? null,
    peerageType: r.peerage_type ?? null,
    isCurrent: r.is_current,
    href: `/lords/${r.member_id}`,
  }));
}

export async function searchContent(
  q: string,
  type: string,
  dept: string | null,
  from: string | null,
  to: string | null,
  sort: 'relevance' | 'newest' = 'relevance',
): Promise<SearchResult[]> {
  if (!q || !VALID_SEARCH_TYPES.includes(type as SearchType)) return [];

  const phrase = isPhrase(q);
  const effectiveQ = phrase ? unwrapPhrase(q) : q;
  const tsType: TsType = phrase ? 'phrase' : 'websearch';
  const totalLimit = phrase ? PHRASE_LIMIT : TOTAL_LIMIT;

  const want = (t: SearchResultType) => type === 'all' || type === t;

  const tasks: Promise<SearchResult[]>[] = [];
  if (want('editorial'))    tasks.push(queryEditorials(effectiveQ, tsType, dept, from, to));
  if (want('pressRelease')) tasks.push(queryPressReleases(effectiveQ, tsType, dept, from, to));
  // The Reports filter (type=editorial) covers database briefings too (23 Oct 2026).
  if (want('briefing') || type === 'editorial') tasks.push(queryBriefings(effectiveQ, tsType, from, to));
  if (want('bill'))         tasks.push(queryBills(effectiveQ, tsType, from, to));
  if (want('division'))     tasks.push(queryDivisions(effectiveQ, tsType, from, to));
  if (want('mp'))           tasks.push(queryMPs(effectiveQ, tsType));
  // Former MPs (28 Oct 2026): every former member has a page at /mps/<id> (lib/former-mps.ts), found here through
  // Parliament's own member search.
  if (want('mp'))           tasks.push(queryFormerMPs(effectiveQ));

  const settled = await Promise.allSettled(tasks);

  const results: SearchResult[] = [];
  for (const outcome of settled) {
    if (outcome.status === 'fulfilled') {
      results.push(...outcome.value);
    } else {
      console.warn('[search] fan-out error:', outcome.reason);
    }
  }

  if (sort === 'relevance') {
    results.sort((a, b) => {
      const ta = titleScore(a.title, effectiveQ);
      const tb = titleScore(b.title, effectiveQ);
      if (ta !== tb) return tb - ta;
      const wa = TYPE_WEIGHT[a.type] ?? 0;
      const wb = TYPE_WEIGHT[b.type] ?? 0;
      if (wa !== wb) return wb - wa;
      if (!a.date && !b.date) return 0;
      if (!a.date) return 1;
      if (!b.date) return -1;
      return b.date.localeCompare(a.date);
    });
    // Cap: max 3 results per type in the first 10 positions.
    // Overflow items are appended after position 10 rather than dropped.
    const typeCounts: Partial<Record<SearchResultType, number>> = {};
    const top: SearchResult[] = [];
    const rest: SearchResult[] = [];
    for (const r of results) {
      const n = typeCounts[r.type] ?? 0;
      if (top.length < 10 && n < 3) {
        top.push(r);
        typeCounts[r.type] = n + 1;
      } else {
        rest.push(r);
      }
    }
    return [...top, ...rest].slice(0, totalLimit);
  }

  results.sort((a, b) => {
    if (!a.date && !b.date) return 0;
    if (!a.date) return 1;
    if (!b.date) return -1;
    return b.date.localeCompare(a.date);
  });

  return results.slice(0, totalLimit);
}

// Some of the words (Cowork ENTRY 384 stage B2, ENTRY 390; PLAN.md layer b4): when the every-word search above finds
// fewer than LOOSE_BELOW reports, releases, bills and votes, /search tries again (never for a "quoted phrase"): the
// words without filler ('uk', 'list', 'how many', years), then all but one word, then any word, stopping once enough are
// found. Each try uses the same full-text indexes and limits as the every-word search (websearch 'or'); editorials and
// briefings, small tables, read up to 50 so the best can be picked from more than the newest. The rows found are
// ranked here by how many of the words each title (counted twice) and summary holds, then by type and date: PostgREST
// cannot order by Postgres's ts_rank without a new database function, and this needs none. The page labels them
// 'with some of your words'. Saved search alerts (lib/member-digest.ts) keep the every-word search only.
export const LOOSE_BELOW = 3;
export type LooseSearch = { results: SearchResult[]; words: string[] };

export async function searchContentLoose(
  q: string,
  type: string,
  dept: string | null,
  from: string | null,
  to: string | null,
  exclude: ReadonlySet<string> = new Set(),
): Promise<LooseSearch> {
  const none: LooseSearch = { results: [], words: [] };
  if (!q || isPhrase(q) || !VALID_SEARCH_TYPES.includes(type as SearchType) || type === 'mp') return none;
  const stages = looseStages(q);
  const words = keptWords(q);
  if (!stages.length) return none;
  const want = (t: SearchResultType) => type === 'all' || type === t;
  const found = new Map<string, SearchResult>();
  for (const stage of stages) {
    const tasks: Promise<SearchResult[]>[] = [];
    if (want('editorial'))    tasks.push(queryEditorials(stage, 'websearch', dept, from, to, 50));
    if (want('pressRelease')) tasks.push(queryPressReleases(stage, 'websearch', dept, from, to));
    if (want('briefing') || type === 'editorial') tasks.push(queryBriefings(stage, 'websearch', from, to, 50));
    if (want('bill'))         tasks.push(queryBills(stage, 'websearch', from, to));
    if (want('division'))     tasks.push(queryDivisions(stage, 'websearch', from, to));
    for (const outcome of await Promise.allSettled(tasks)) {
      if (outcome.status === 'rejected') { console.warn('[search] some words:', outcome.reason); continue; }
      for (const r of outcome.value) if (!exclude.has(r.url) && !found.has(r.url)) found.set(r.url, r);
    }
    if (found.size >= LOOSE_BELOW) break;
  }
  const scored = [...found.values()].map((r) => ({ r, s: looseScore(words, r.title, r.standfirst ?? '') }));
  scored.sort((a, b) => b.s - a.s || (TYPE_WEIGHT[b.r.type] ?? 0) - (TYPE_WEIGHT[a.r.type] ?? 0) || (b.r.date ?? '').localeCompare(a.r.date ?? ''));
  return { results: scored.map((x) => x.r).slice(0, TOTAL_LIMIT), words };
}
