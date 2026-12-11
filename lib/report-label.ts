// The label on a report card in a listing: the type, then the piece's own kicker when it says something the type does not,
// leaving out the labels the owner asked to remove:
//   ENTRY 1325 (owner, 11 Dec 2026 16:43: 'reports do not need to be headed investigation'): 'Investigation';
//   ENTRY 1328a (owner, 11 Dec 2026 19:39, scope corrected by Cowork 20:05): 'News' and 'EXCLUSIVE INVESTIGATION'.
// Whether as the type or as the kicker, compared without case. Other labels (Briefing, Commentary, other kickers) stay.
// The article page's own kicker is not affected (EditorialArticle).
const HIDDEN = new Set(['investigation', 'news', 'exclusive investigation']);
const hidden = (s: string | null | undefined) => HIDDEN.has((s ?? '').trim().replace(/\s+/g, ' ').toLowerCase());
export function reportLabel(type: string, kicker: string | null | undefined): string {
  const parts: string[] = [];
  if (!hidden(type)) parts.push(type);
  if (kicker && kicker.trim() && kicker.toLowerCase() !== type.toLowerCase() && !hidden(kicker)) parts.push(kicker);
  return parts.join(' · ');
}
// A listing's kicker alone (search results): none when it is one of the removed labels.
export const listingKicker = (kicker: string | null | undefined) => (kicker && !hidden(kicker) ? kicker : undefined);
