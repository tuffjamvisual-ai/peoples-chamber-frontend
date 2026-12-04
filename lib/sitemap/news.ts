// ENTRY 1011 (1) (owner, 4 Dec 2026: Google News fixes from the ENTRY 1006 audit): the Google News sitemap, /news-sitemap.xml.
// Google News reads articles published in the last two days: each <url> carries <news:news> with the publication
// (name 'opengovt', language 'en'), the publication date and the title. The date is the stored publish time
// (editorials.published_time, ENTRY 898) when there is one, else the publish date alone (no guessed time).
// The existing /sitemaps/news.xml (GOV.UK press release pages) is a different thing and is not changed.
import { SITE } from '@/lib/sitemap/xml';

export const NEWS_WINDOW_MS = 2 * 86_400_000;
export const PUBLICATION = { name: 'opengovt', language: 'en' } as const;

export type NewsItem = { path: string; title: string; publishedAt: string; publishedTime?: string | null };

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

// The time Google News is given: the stored time as ISO 8601 with its zone, or the date alone.
export function newsDate(item: Pick<NewsItem, 'publishedAt' | 'publishedTime'>): string {
  if (item.publishedTime) { const t = new Date(item.publishedTime); if (!Number.isNaN(t.getTime())) return t.toISOString().replace('.000Z', 'Z'); }
  return item.publishedAt.slice(0, 10);
}

// Items published in the window before `now`: by the stored time when there is one, else by the date (a date counts
// from its start, so a piece dated yesterday stays in for two days).
export function inWindow(item: Pick<NewsItem, 'publishedAt' | 'publishedTime'>, now: Date): boolean {
  const t = item.publishedTime ? Date.parse(item.publishedTime) : Date.parse(`${item.publishedAt.slice(0, 10)}T00:00:00Z`);
  return Number.isFinite(t) && t <= now.getTime() && now.getTime() - t <= NEWS_WINDOW_MS + (item.publishedTime ? 0 : 86_400_000);
}

export function newsSitemapXml(items: NewsItem[]): string {
  const rows = items.map((i) => [
    '<url>',
    `<loc>${esc(`${SITE}${i.path}`)}</loc>`,
    '<news:news>',
    `<news:publication><news:name>${PUBLICATION.name}</news:name><news:language>${PUBLICATION.language}</news:language></news:publication>`,
    `<news:publication_date>${esc(newsDate(i))}</news:publication_date>`,
    `<news:title>${esc(i.title)}</news:title>`,
    '</news:news>',
    '</url>',
  ].join('\n'));
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">\n${rows.join('\n')}\n</urlset>\n`;
}
