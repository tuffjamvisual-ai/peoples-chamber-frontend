// The single way the site gets editorials (owner's approval, 29 Oct 2026, "go stage B"). The editorials table is the
// only copy (Stage D, owner, 5 Nov 2026): read with the server key (server only), rebuilt into EditorialEntry objects,
// unpublished rows left out, in registry_order; topic lists from topic_positions. Reads go through unstable_cache for a
// week: the index and lists under 'editorials', one piece by slug under 'editorial:<slug>' and 'editorial-pieces' (ENTRY 1080),
// deduplicated within a render by React cache. scripts/publish-editorial.ts refreshes them after a write; after a hand
// database change run node scripts/revalidate.js --tag editorials --tag editorial-pieces. MP and bill pages read only the pieces linked to them (cache Stage 2a, owner, 30 Oct 2026), under
// 'editorial-links:mp:<id>' and 'editorial-links:bill:<id>' and not 'editorials', so a publish rebuilds only the MP and
// bill pages the piece names, before or after the change. Nothing here reads cookies, headers or no-store.
// If the database cannot be read, a read throws: a page already built keeps being served, and any other shows
// app/error.tsx.
import { skipAwareFetch, cachedOrDirect } from './data-cache-skip';
import 'server-only';
import { cache } from 'react';
import { unstable_cache } from 'next/cache';
import { createClient } from '@supabase/supabase-js';
import { topics } from '@/lib/topics';
import type { EditorialEntry } from '@/lib/editorials/types';
import { wordsOf } from '@/lib/search/words';

import { fromRow, indexEntryOf, type Row, type IndexEntry, type EditorialListEntry } from '@/lib/editorials/list-entry';
export type { EditorialListEntry } from '@/lib/editorials/list-entry';

export type EditorialSet = {
  list: EditorialListEntry[];                    // registry order
  bySlug: Record<string, EditorialListEntry>;    // built in memory from list
  topicSlugs: Record<string, string[]>;           // each topic's editorial slugs, in its order, built in memory
};

// Over this the build and development fail; production logs every rebuild's size, so growth shows long before 2 MB.
const INDEX_LIMIT = 1_000_000;

// ENTRY 1080 (T1, 5 Dec 2026): one piece's own reads carry its own tag and 'editorial-pieces' (all bodies, for a hand refresh),
// NOT 'editorials' (the lists), so a write to one piece no longer marks every piece's cached body stale.
export const PIECES_TAG = 'editorial-pieces';
const WEEK = 604800;   // owner, 30 Oct 2026 (was a day): a publish refreshes the tags straight away
const COLUMNS = 'slug, headline, standfirst, summary, published_at, published_time, author_byline, kind, kicker, body_json, related_dept_slugs, related_member_ids, related_bill_ids, opinion, hero_image, hero_alt, evidence, update_note, related_programme_slugs, related_council_slugs, explore, read_next, topic_positions, registry_order, unpublished';

function client() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
    auth: { persistSession: false },
    // Plain fetch: rows are used as written (quoted official titles keep their dashes). ENTRY 1046 C2: not kept in Vercel's
    // data cache in a marked request.
    global: { fetch: skipAwareFetch },
  });
}



const bySlugOf = (list: EditorialListEntry[]) => Object.fromEntries(list.map((e) => [e.slug, e]));

async function readIndex(): Promise<IndexEntry[]> {
  const { data, error } = await client().from('editorials').select(COLUMNS).eq('unpublished', false).order('registry_order', { ascending: true, nullsFirst: false }).range(0, 4999);
  if (error) throw new Error(`editorials source: ${error.message}`);
  const entries = ((data ?? []) as unknown as Row[]).map(indexEntryOf);
  // Runs only when the cache is rebuilt, so this logs each rebuild.
  const bytes = Buffer.byteLength(JSON.stringify(entries));
  console.log(`[editorials-source] index rebuilt: ${entries.length} pieces, ${bytes} bytes (limit ${INDEX_LIMIT})`);
  if (bytes > INDEX_LIMIT) {
    const message = `[editorials-source] the editorials index is ${bytes} bytes, over ${INDEX_LIMIT}: Vercel caches nothing over 2 MB, so trim the index fields in lib/editorials-source.ts`;
    if (process.env.NODE_ENV === 'development' || process.env.NEXT_PHASE === 'phase-production-build') throw new Error(message);
    console.error(message);
  }
  return entries;
}

// The list, the lookup by slug and the topics' lists, built in memory from the cached entries (topic order from
// topic_positions; entries are in registry order, and the sort is stable).
function expand(entries: IndexEntry[]): EditorialSet {
  const topicSlugs: Record<string, string[]> = {};
  for (const t of topics) {
    topicSlugs[t.slug] = entries
      .filter((e) => e.topicPositions?.[t.slug] !== undefined)
      .sort((a, b) => a.topicPositions![t.slug] - b.topicPositions![t.slug])
      .map((e) => e.slug);
  }
  return { list: entries, bySlug: bySlugOf(entries), topicSlugs };
}

const indexFromDatabase = unstable_cache(readIndex, ['editorials-source-index'], { tags: ['editorials'], revalidate: WEEK });
const fromDatabase = cache(async () => expand(await indexFromDatabase()));

async function readOne(slug: string): Promise<EditorialEntry | null> {
  const { data, error } = await client().from('editorials').select(COLUMNS).eq('slug', slug).eq('unpublished', false).maybeSingle();
  if (error) throw new Error(`editorials source: ${error.message}`);
  return data ? fromRow(data as unknown as Row) : null;
}

// One piece in any state, uncached, for the owner's private preview only (lib/draft-preview.ts). Never use it on a public page.
export async function readEditorialAnyState(slug: string): Promise<(EditorialEntry & { unpublished: boolean }) | null> {
  const { data, error } = await client().from('editorials').select(`${COLUMNS}, unpublished`).eq('slug', slug).maybeSingle();
  if (error) throw new Error(`editorials source: ${error.message}`);
  return data ? { ...fromRow(data as unknown as Row), unpublished: (data as unknown as { unpublished: boolean }).unpublished } : null;
}

const oneFromDatabase = cache((slug: string) =>
  cachedOrDirect(() => readOne(slug), ['editorials-source-one', slug], { tags: [`editorial:${slug}`, PIECES_TAG], revalidate: WEEK })());

// ENTRY 974 (Cowork, 3 Dec 2026): a published piece's last change (updated_at) as whole epoch seconds, or null, for the share
// image address (?v=), so Reddit, X and others fetch the card again after a correction or a new headline. Cached under the same
// tags as the piece itself, so a publish refreshes both together. Only this one column is read.
async function readVersion(slug: string): Promise<number | null> {
  const { data, error } = await client().from('editorials').select('updated_at').eq('slug', slug).eq('unpublished', false).maybeSingle();
  if (error) throw new Error(`editorials source: ${error.message}`);
  const t = data ? Date.parse((data as { updated_at: string | null }).updated_at ?? '') : NaN;
  return Number.isFinite(t) ? Math.floor(t / 1000) : null;
}
export const editorialVersion = cache((slug: string) =>
  cachedOrDirect(() => readVersion(slug), ['editorials-source-version', slug], { tags: [`editorial:${slug}`, PIECES_TAG], revalidate: WEEK })());

// Every published piece (index entries, no body), its lookup by slug, and the topics' lists.
export async function editorialSet(): Promise<EditorialSet> {
  return fromDatabase();
}

// The /reports search index (Cowork ENTRY 304): each published piece's article text as its distinct words (lib/search/words.ts),
// so a search can find words in the body without the body in the page. One cached read for every piece, refreshed with
// the editorials tag; distinct words keep it small (about 4 KB a piece), well under the 2 MB Vercel caches.
async function readSearchWords(): Promise<Record<string, string>> {
  const { data, error } = await client().from('editorials').select('slug, kind, body_text').eq('unpublished', false).range(0, 4999);
  if (error) throw new Error(`editorials source (search words): ${error.message}`);
  const out: Record<string, string> = {};
  for (const r of (data ?? []) as { slug: string; kind: string | null; body_text: string | null }[]) {
    out[`/${r.kind === 'briefing' ? 'briefings' : 'editorials'}/${r.slug}`] = [...new Set(wordsOf(r.body_text ?? ''))].join(' ');
  }
  return out;
}
// ENTRY 1080: the words of every body; also refreshed on its own tag when a body changes and the lists do not.
const searchWordsFromDatabase = unstable_cache(readSearchWords, ['editorials-source-search-words'], { tags: ['editorials', 'editorials-search-words'], revalidate: WEEK });
export async function editorialSearchWords(): Promise<Record<string, string>> {
  return searchWordsFromDatabase();
}

export async function allEditorials(): Promise<EditorialListEntry[]> {
  return (await editorialSet()).list;
}

export async function editorialsBySlug(): Promise<Record<string, EditorialListEntry>> {
  return (await editorialSet()).bySlug;
}

// One piece by slug (undefined if there is none or it is unpublished); `kind` narrows it.
export async function getEditorial(slug: string, kind?: 'briefing' | 'investigation'): Promise<EditorialEntry | undefined> {
  const piece = (await oneFromDatabase(slug)) ?? undefined;
  if (!piece || !kind) return piece;
  return (kind === 'briefing') === (piece.kind === 'briefing') ? piece : undefined;
}

// Slugs for generateStaticParams: investigations, briefings or all.
export async function editorialSlugsFor(kind?: 'briefing' | 'investigation'): Promise<string[]> {
  return (await allEditorials()).filter((e) => !kind || (kind === 'briefing') === (e.kind === 'briefing')).map((e) => e.slug);
}

// A topic's editorial slugs in its order.
export async function topicEditorialSlugs(topicSlug: string): Promise<string[]> {
  return (await editorialSet()).topicSlugs[topicSlug] ?? [];
}

// The slugs of the topics a piece belongs to, in topic order.
export function topicsOfIn(set: EditorialSet, slug: string): string[] {
  return topics.filter((t) => (set.topicSlugs[t.slug] ?? []).includes(slug)).map((t) => t.slug);
}

// The pieces linked to one MP or bill, in registry order, read on their own so the MP and bill pages do not carry the
// 'editorials' tag. Tag: 'editorial-links:<mp|bill>:<id>', refreshed by scripts/publish-editorial.ts for every MP and
// bill a piece names before or after the change.
const LINK_COLUMN = { mp: 'related_member_ids', bill: 'related_bill_ids' } as const;

async function readLinked(kind: 'mp' | 'bill', id: number): Promise<EditorialEntry[]> {
  const { data, error } = await client().from('editorials').select(COLUMNS).contains(LINK_COLUMN[kind], [id]).eq('unpublished', false)
    .order('registry_order', { ascending: true, nullsFirst: false });
  if (error) throw new Error(`editorials source (${kind} ${id}): ${error.message}`);
  return ((data ?? []) as unknown as Row[]).map(fromRow);
}

export const editorialLinksTag = (kind: 'mp' | 'bill', id: number) => `editorial-links:${kind}:${id}`;

const linkedFromDatabase = cache((kind: 'mp' | 'bill', id: number) =>
  cachedOrDirect(() => readLinked(kind, id), ['editorials-source-links', kind, String(id)], { tags: [editorialLinksTag(kind, id)], revalidate: WEEK })());

export async function editorialsForMember(memberId: number): Promise<EditorialEntry[]> {
  return linkedFromDatabase('mp', memberId);
}

export async function editorialsForDepartment(deptSlug: string): Promise<EditorialListEntry[]> {
  return (await allEditorials()).filter((e) => (e.relatedDeptSlugs ?? []).includes(deptSlug));
}

export async function editorialsForBill(billId: number): Promise<EditorialEntry[]> {
  return linkedFromDatabase('bill', billId);
}

// The newest n pieces by publishedAt, ties in registry order (a stable sort), optionally filtered.
export async function newestEditorials(n: number, filter: (e: EditorialListEntry) => boolean = () => true): Promise<EditorialListEntry[]> {
  return (await allEditorials()).filter(filter).sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime()).slice(0, n);
}
