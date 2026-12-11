// ENTRY 1325 (owner, 11 Dec 2026 16:43: 'reports do not need to be headed investigation'). The label on a report card in a
// listing: the type, then the piece's own kicker when it says something the type does not; but neither the type
// 'Investigation' nor a kicker that is just 'Investigation' is shown. Other types (Briefing, Commentary) and real kickers
// (e.g. 'EXCLUSIVE INVESTIGATION') stay. The article page's own kicker is not affected (EditorialArticle).
const isInvestigation = (s: string | null | undefined) => (s ?? '').trim().toLowerCase() === 'investigation';
export function reportLabel(type: string, kicker: string | null | undefined): string {
  const parts: string[] = [];
  if (!isInvestigation(type)) parts.push(type);
  if (kicker && kicker.trim() && kicker.toLowerCase() !== type.toLowerCase() && !isInvestigation(kicker)) parts.push(kicker);
  return parts.join(' · ');
}
// A listing's kicker alone (search results): none when it is just 'Investigation'.
export const listingKicker = (kicker: string | null | undefined) => (kicker && !isInvestigation(kicker) ? kicker : undefined);
