// ENTRY 1344/1344a (owner rule 12 Dec 2026 17:31, scope 17:35): original investigations carry a named byline, their original
// publication date and time, and a standard credit notice; their NewsArticle data names the author.
// Which pieces: those whose kicker is INVESTIGATION or EXCLUSIVE INVESTIGATION (any case), first published at or after the
// owner's rule (RULE_FROM, by the stored first publish time), or named in BACK_APPLIED; never briefings or commentary.
// Pieces published before the rule are unchanged until the owner approves a back-apply (ENTRY 1344a): add their slugs to
// BACK_APPLIED. (A per-piece override needs a new editorials column; proposed separately so no read runs ahead of it.)
import type { Block, EditorialEntry } from './types';

export const ORIGINAL_AUTHOR = 'John Sanders';
export const CREDIT_LABEL = 'Original opengovt investigation';
export const CREDIT_TEXT =
  'This investigation is based on original research and analysis by opengovt.uk. Media organisations reporting findings from this investigation are requested to credit and link to the original article.';

// The owner's rule, 12 Dec 2026 17:31 GMT (COWORK-STANDING-RULES.md).
export const RULE_FROM = '2026-12-12T17:31:00Z';
// Older pieces the owner has approved for the byline, time and credit notice (none yet).
export const BACK_APPLIED: ReadonlySet<string> = new Set<string>([]);

type Flaggable = Pick<EditorialEntry, 'kicker' | 'kind' | 'opinion'> & Partial<Pick<EditorialEntry, 'slug' | 'publishedTime'>>;

export function isOriginalInvestigation(p: Flaggable): boolean {
  if (p.kind === 'briefing' || p.opinion) return false;
  if (!/^(exclusive )?investigation$/i.test((p.kicker ?? '').trim())) return false;
  if (p.slug && BACK_APPLIED.has(p.slug)) return true;
  const t = p.publishedTime ? new Date(p.publishedTime).getTime() : NaN;
  return Number.isFinite(t) && t >= new Date(RULE_FROM).getTime();
}

// The byline name for a piece: a named author other than 'opengovt' is kept; an original investigation otherwise shows
// ORIGINAL_AUTHOR; anything else shows no byline (null), as before.
export function bylineName(p: Flaggable & Pick<EditorialEntry, 'authorByline'>): string | null {
  const named = p.authorByline?.trim();
  if (named && !/^opengovt$/i.test(named)) return named;
  return isOriginalInvestigation(p) ? ORIGINAL_AUTHOR : null;
}

// True when the text already carries the credit notice (the MoJ nationality article has it in its body, ENTRY 1343e/f),
// so the automatic notice is not shown twice.
export function hasCreditInText(body: Block[]): boolean {
  return body.some((b) => (b.type === 'bioLine' || b.type === 'paragraph') && b.text.trim() === CREDIT_LABEL);
}

// '12 December 2026, 19:03 GMT' (or BST in summer) from the stored first publication time (editorials.published_time,
// written once on insert and never updated); null when the piece has no stored time (pieces before 3 Dec 2026), so no
// time is ever guessed.
export function publishedDateTimeLabel(publishedTime?: string | null): string | null {
  if (!publishedTime) return null;
  const d = new Date(publishedTime);
  if (Number.isNaN(d.getTime())) return null;
  const date = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/London' });
  const parts = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Europe/London', timeZoneName: 'short' }).formatToParts(d);
  const get = (t: string) => parts.find((x) => x.type === t)?.value ?? '';
  return `${date}, ${get('hour')}:${get('minute')} ${get('timeZoneName')}`;
}
