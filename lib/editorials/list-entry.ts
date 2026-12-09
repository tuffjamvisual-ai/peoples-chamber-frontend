// The editorials index entry, made from a stored row (ENTRY 1080, T1, 5 Dec 2026): moved here from lib/editorials-source.ts
// unchanged, with no Next or server-only import, so scripts/publish-editorial.ts can work out whether a write changes any
// piece's index entry (and so whether the lists' tag 'editorials' needs refreshing at all).
import type { EditorialEntry } from '@/lib/editorials/types';
import { stripInternalLinks } from './inline-links';
import { entryWords } from '@/lib/reading-time';
import { releaseKeysOf } from '@/lib/editorial-release-keys';
import { councilSlugsOf } from '@/lib/editorials/council-slugs';

export type Row = Record<string, unknown>;

// The editorials index (owner, 31 Oct 2026, editorials cache fix). Lists (home, reports, topics, departments, read
// next, feed, sitemap, the "examined by" links on /news) read one small entry per piece, never the body: the whole set
// with every body was 2.57 MB, over the 2 MB Vercel will cache, so every render read the whole table. What a list
// derives from the body or the evidence is worked out when the index is built and stored as a short field. The full
// text of a piece comes only from getEditorial (one piece, 'editorials-source-one').
export type EditorialListEntry = Pick<EditorialEntry, 'slug' | 'headline' | 'standfirst' | 'summary' | 'publishedAt' | 'kind' | 'kicker' | 'opinion' | 'relatedDeptSlugs'> & {
  words: number;              // headline and body words (lib/reading-time.ts entryWords), for "N min read"
  lede?: string;              // the first body block's text when it is a paragraph (the front page's lead piece)
  updateNote?: EditorialEntry['updateNote'];   // update_note, the stored updates (the sitemap's lastModified, T1-UPDATED)
  releasePaths?: string[];    // the GOV.UK releases the piece examines (lib/editorial-release-keys.ts)
  releaseTitles?: string[];
  councilSlugs?: string[];    // relatedCouncilSlugs and the councils its text links to (lib/editorials/council-slugs.ts), for council pages' Related links
};
// What the cache stores: the entries once each, with the topic positions the topic lists are built from.
export type IndexEntry = EditorialListEntry & { topicPositions?: Record<string, number> };

// A row back into an EditorialEntry: NULL is an absent field; the older related_* arrays and related_council_slugs store
// absent as empty.
export function fromRow(r: Row): EditorialEntry {
  const e: Record<string, unknown> = {
    slug: r.slug, headline: r.headline, standfirst: r.standfirst, publishedAt: r.published_at, authorByline: r.author_byline, body: r.body_json,
  };
  const optional: [string, string][] = [
    ['summary', 'summary'], ['publishedTime', 'published_time'], ['kind', 'kind'], ['kicker', 'kicker'], ['opinion', 'opinion'], ['heroImage', 'hero_image'], ['heroAlt', 'hero_alt'],
    ['evidence', 'evidence'], ['updateNote', 'update_note'], ['relatedProgrammeSlugs', 'related_programme_slugs'], ['explore', 'explore'], ['readNext', 'read_next'],
  ];
  for (const [field, col] of optional) if (r[col] !== null && r[col] !== undefined) e[field] = r[col];
  for (const [field, col] of [['relatedDeptSlugs', 'related_dept_slugs'], ['relatedMemberIds', 'related_member_ids'], ['relatedBillIds', 'related_bill_ids'], ['relatedCouncilSlugs', 'related_council_slugs']]) {
    if (Array.isArray(r[col]) && (r[col] as unknown[]).length > 0) e[field] = r[col];
  }
  // Keys in a fixed order, so serialised output (JSON-LD) stays the same.
  return e as unknown as EditorialEntry;
}

// A full piece into its index entry; fields a piece does not have stay absent.
export function toListEntry(e: EditorialEntry): EditorialListEntry {
  const out: Record<string, unknown> = { slug: e.slug, headline: e.headline, standfirst: e.standfirst, publishedAt: e.publishedAt, words: entryWords(e) };
  for (const k of ['summary', 'kind', 'kicker', 'opinion', 'relatedDeptSlugs'] as const) if (e[k] !== undefined) out[k] = e[k];
  const b0 = e.body?.[0];
  // ENTRY 1259m: a link to another of our articles shows as its words in the lede (the front page draws it as plain text).
  if (b0 && b0.type === 'paragraph') out.lede = stripInternalLinks(b0.text);
  if (e.updateNote?.length) out.updateNote = e.updateNote.map((u) => ({ date: u.date, text: '' }));   // dates only: the index stays small
  const keys = releaseKeysOf(e);
  if (keys.paths.length) out.releasePaths = keys.paths;
  if (keys.titles.length) out.releaseTitles = keys.titles;
  // The councils it names (related_council_slugs) and the ones its text links to, once each (3 Nov 2026).
  const councils = [...new Set([...(e.relatedCouncilSlugs ?? []), ...councilSlugsOf(e)])];
  if (councils.length) out.councilSlugs = councils;
  return out as EditorialListEntry;
}

// One stored row into what the index keeps for it (readIndex in lib/editorials-source.ts).
export function indexEntryOf(r: Row): IndexEntry {
  const e: IndexEntry = toListEntry(fromRow(r));
  const positions = r.topic_positions as Record<string, number> | null;
  if (positions && Object.keys(positions).length) e.topicPositions = positions;
  return e;
}
