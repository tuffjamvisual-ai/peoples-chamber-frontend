// Per article photo share cards (owner, Cowork ENTRY 934, 2 Dec 2026, trial on one article). An article listed here
// gets its own finished 1200 x 630 card (JPEG) as og:image (Facebook, Reddit, LinkedIn, WhatsApp); every other article keeps
// the generated card from app/editorials/[slug]/opengraph-image.tsx exactly as before. twitter:card and twitter:image
// are not touched (X keeps the small square, lib/og/x-card.ts).
// The cards are static files in public/og/editorials/<slug>.jpg, served as /og/... like public/og/x-square.png: a
// fixed picture needs no render, no database field and no migration, and adding one later is a file plus a line here.

export type ArticleShareImage = { url: string; width: number; height: number; type: 'image/jpeg' | 'image/png' };

const SITE_URL = 'https://www.opengovt.uk';

// slug to file under public/og/editorials/ (a JPEG 1200 x 630 unless the entry says otherwise).
type Card = string | { path: string; width: number; height: number; type: 'image/jpeg' | 'image/png' };
const CARDS: Record<string, Card> = {
  ehzh5wwuff: '/og/editorials/ehzh5wwuff.jpg',
  '9wmh3qzk3i': '/og/editorials/9wmh3qzk3i.jpg',   // ENTRY 975 (owner, 3 Dec 2026): asylum contracts piece, card with the 972 headline
  // ENTRY 1272 / 1272b (owner, 9 Dec 2026 19:01 and 19:12): the NESO piece's SMALL square card, PNG 600 x 600.
  grnvmmsnf8: { path: '/og/editorials/grnvmmsnf8.png', width: 600, height: 600, type: 'image/png' },
};

export function articleShareImage(slug: string): ArticleShareImage | null {
  const card = Object.prototype.hasOwnProperty.call(CARDS, slug) ? CARDS[slug] : undefined;
  if (!card) return null;
  const c = typeof card === 'string' ? { path: card, width: 1200, height: 630, type: 'image/jpeg' as const } : card;
  return { url: `${SITE_URL}${c.path}`, width: c.width, height: c.height, type: c.type };
}
