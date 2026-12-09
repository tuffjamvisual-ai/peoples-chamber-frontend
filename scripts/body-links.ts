// No links inside an article's text (owner rule, 18 Nov 2026, Cowork ENTRY 288 and 289): every source goes only in the
// Sources list folded at the end (evidence.recordsReviewed). scripts/publish-editorial.ts refuses a body in which any text
// holds a link: a [words](address) link, to another site or to an opengovt page, or a bare web address. Fields that are
// addresses by design (a cta button's href, a bioLine's photoHref and photo) are not text and are not checked.
// MP biographies too (owner approved 18 Nov 2026, Cowork ENTRY 295): political_bio holds no link; its sources are in
// bio_sources, folded at the end (scripts/background/delivery-migration.ts uses textLink).
// An address may hold balanced brackets (Hansard: ...Bill(Lords)(FirstSitting)).
import { stripInternalLinks } from '../lib/editorials/inline-links';

const LINK = /\[[^\]]+\]\((?:[^()\s]|\([^()\s]*\))+\)/;
const BARE = /\bhttps?:\/\/\S+|\bwww\.[a-z0-9-]+\.[a-z]\S*/i;
const NOT_TEXT = new Set(['href', 'photoHref', 'photo', 'photoAlt', 'type', 'level', 'url']); /* url: a fold line's source (ENTRY 705), as a Sources item's */

// The first link in one piece of text, or null.
export function textLink(s: string): string | null {
  const m = s.match(LINK) ?? s.match(BARE);
  return m ? m[0].slice(0, 80) : null;
}

// ENTRY 1259m (owner, 9 Dec 2026): in an ARTICLE's text a link to one of our own articles, [words](/editorials/<slug>), is
// allowed and set aside here; the caller checks each slug is a published article (internalLinkSlugs). Any other link
// is still refused. MP biographies (textLink above) are unchanged: no link at all.
export function bodyLinks(body: unknown[]): string[] {
  const out: string[] = [];
  const walk = (v: unknown, where: string) => {
    if (typeof v === 'string') {
      const hit = textLink(stripInternalLinks(v));
      if (hit) out.push(`${where}: "${hit}"`);
    } else if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${where}[${i}]`));
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) if (!NOT_TEXT.has(k)) walk(x, `${where}.${k}`);
  };
  body.forEach((block, i) => walk(block, `body[${i}]`));
  return out;
}

// ENTRY 1259m: each article an allowed text link points at must exist in editorials, be published, and not be the piece
// itself. found: the rows read for those slugs ({ slug, unpublished }).
export function internalLinkProblems(slugs: string[], found: { slug: string; unpublished: boolean | null }[], self: string): string[] {
  const out: string[] = [];
  for (const s of [...new Set(slugs)]) {
    const hit = found.find((l) => l.slug === s);
    if (s === self) out.push(`a link in the article text to itself (/editorials/${s})`);
    else if (!hit) out.push(`a link in the article text to /editorials/${s}, which is not in editorials`);
    else if (hit.unpublished === true) out.push(`a link in the article text to /editorials/${s}, which is unpublished`);
  }
  return out;
}
