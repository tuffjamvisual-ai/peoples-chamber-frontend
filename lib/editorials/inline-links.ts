// Links inside an article's text (owner, 9 Dec 2026, Cowork ENTRY 1259m, narrowing the 18 Nov rule of ENTRY 288/289):
// the ONLY link allowed in article text is to one of our own published articles, written [words](/editorials/<slug>).
// Every other link stays banned (scripts/body-links.ts); sources still go in the evidence list.
// The article page draws the link (app/components/EditorialArticle.tsx withLinks); everywhere the text is shown or
// stored as plain words (the front page's lede, the search text) it reads as its words only.
export const INTERNAL_LINK = /\[([^\]]+)\]\(\/editorials\/([a-z0-9]+(?:-[a-z0-9]+)*)\)/g;

// The text with each allowed link turned into its words.
export function stripInternalLinks(text: string): string {
  return text.includes('](/editorials/') ? text.replace(INTERNAL_LINK, '$1') : text;
}

// The article slugs one piece of text links to, in order.
export function internalLinkSlugs(text: string): string[] {
  return [...text.matchAll(INTERNAL_LINK)].map((m) => m[2]);
}
