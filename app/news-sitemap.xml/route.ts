// /news-sitemap.xml: the Google News sitemap (ENTRY 1011 (1); lib/sitemap/news.ts). Pieces published in the last two
// days, newest first, from the cached list of published pieces (lib/editorials-source.ts, 'editorials' tag) and each
// piece's own cached read for its stored publish time; no new database query. Named in robots.txt and the sitemap index.
import { allEditorials, getEditorial } from '@/lib/editorials-source';
import { inWindow, newsSitemapXml, type NewsItem } from '@/lib/sitemap/news';
import { xmlResponse } from '@/lib/sitemap/xml';

export const dynamic = 'force-dynamic';

export async function GET() {
  const now = new Date();
  // The list has the date only; a piece dated in the last three days is read for its stored time, then kept if inside the window.
  const recent = (await allEditorials()).filter((e) => now.getTime() - Date.parse(`${e.publishedAt.slice(0, 10)}T00:00:00Z`) <= 3 * 86_400_000);
  const items: NewsItem[] = [];
  for (const e of recent) {
    const piece = await getEditorial(e.slug);
    if (!piece) continue;
    const item: NewsItem = { path: `/${e.kind === 'briefing' ? 'briefings' : 'editorials'}/${e.slug}`, title: e.headline, publishedAt: e.publishedAt, publishedTime: piece.publishedTime ?? null };
    if (inWindow(item, now)) items.push(item);
  }
  items.sort((a, b) => (Date.parse(b.publishedTime ?? b.publishedAt) || 0) - (Date.parse(a.publishedTime ?? a.publishedAt) || 0));
  return xmlResponse(newsSitemapXml(items));
}
