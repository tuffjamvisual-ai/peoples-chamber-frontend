// Quick read pages (owner go 18 Dec 2026, Cowork ENTRY 1432): a short version of a live investigation for readers who
// arrive from X or Bluesky, ending in a large button to the full article. The text is the approved file in
// content/quick/<slug>.txt, verbatim (lib/quick-reads.ts). Not a separate story for search: the canonical is the full
// article, there is no NewsArticle JSON-LD, and the page is in no sitemap and no listing (front page, /reports, topics,
// departments); robots may fetch it, so X and Bluesky can draw the card. Built at deploy from the file; nothing is saved
// per request. The share card is the full article's own card.
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import OpenGovShell from '../../components/OpenGovShell';
import { getQuickRead, quickReadSlugs } from '@/lib/quick-reads';
import { getEditorial, editorialVersion } from '@/lib/editorials-source';
import { bylineName, isOriginalInvestigation, publishedDateTimeLabel } from '@/lib/editorials/original';
import { articleShareImage } from '@/lib/og/article-share-images';
import { X_CARD, X_SQUARE_IMAGE } from '@/lib/og/x-card';
import { proseDescription } from '@/lib/meta-description';
import { titleWithin } from '@/lib/seo-title';

const SITE_URL = 'https://www.opengovt.uk';
// The editorial page's colours and type (app/components/EditorialArticle.tsx); no new fonts or colours.
const INK = '#14100d';
const HAIRLINE = 'rgba(20,16,13,0.25)';
const ACCENT = '#7a1612';
const FONT = 'var(--font-special-elite), monospace';

export const revalidate = false;
export const dynamicParams = false; // only the files in content/quick; any other /quick/... is a 404
export function generateStaticParams() {
  return quickReadSlugs().map((slug) => ({ slug }));
}

// The quick read and its full article; a quick read whose article is not published is a 404.
async function load(slug: string) {
  const quick = getQuickRead(slug);
  if (!quick) return null;
  const piece = await getEditorial(slug);
  if (!piece || piece.kind === 'briefing') return null;
  return { quick, piece };
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const got = await load(slug);
  if (!got) notFound();
  const { quick } = got;
  const description = proseDescription(quick.intro, quick.headline);
  const version = await editorialVersion(slug);
  const card = articleShareImage(slug) ?? { url: `${SITE_URL}/editorials/${slug}/opengraph-image${version ? `?v=${version}` : ''}`, width: 1200, height: 630, type: 'image/png' as const };
  return {
    title: titleWithin(quick.headline),
    description,
    alternates: { canonical: quick.fullArticle },
    openGraph: { type: 'article', siteName: 'opengovt', title: quick.headline, description, url: `${SITE_URL}/quick/${slug}`, locale: 'en_GB', images: [card] },
    twitter: { card: X_CARD, title: quick.headline, description, images: [X_SQUARE_IMAGE] },
  };
}

export default async function QuickReadPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const got = await load(slug);
  if (!got) notFound();
  const { quick, piece } = got;
  const byline = bylineName(piece);
  // The full article's publication date, as its own page shows it (EditorialArticle publishedLabel).
  const original = isOriginalInvestigation(piece);
  const publishedLabel = (original && publishedDateTimeLabel(piece.publishedTime)) || (piece.publishedAt ? new Date(piece.publishedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/London' }) : null);
  const meta = { fontSize: '15px', color: INK, fontFamily: FONT, letterSpacing: '0.12em', textTransform: 'uppercase' as const };
  const para = { fontSize: '17px', lineHeight: 1.55, margin: '0 0 12px', color: INK };
  return (
    <OpenGovShell pageStamp="Quick read">
      <style>{`@media (min-width: 1024px) { .qr-col { max-width: 70ch; margin: 0 auto; } }`}</style>
      <article className="qr-col" style={{ fontFamily: FONT, width: '100%' }}>
        <header style={{ borderBottom: `1px solid ${HAIRLINE}`, paddingBottom: '16px', marginBottom: '18px' }}>
          <h1 style={{ fontFamily: FONT, fontSize: 'clamp(24px, 3.4vw, 40px)', fontWeight: 'bold', letterSpacing: '0.01em', lineHeight: 1.1, margin: '0 0 14px' }}>{quick.headline}</h1>
          <p style={{ fontSize: '18px', lineHeight: 1.5, margin: '0 0 14px', color: INK }}>{quick.intro}</p>
          {byline && <div style={meta}>By {byline}</div>}
          {publishedLabel && (
            <div style={{ ...meta, marginTop: '6px' }}>
              {original && piece.publishedTime ? <time dateTime={new Date(piece.publishedTime).toISOString()}>{publishedLabel}</time> : publishedLabel}
            </div>
          )}
        </header>
        {quick.sections.map((s, i) => (
          <section key={i}>
            {s.heading && (
              <h2 style={{ fontFamily: FONT, fontSize: 'clamp(18px, calc(15.2px + 0.662vw), 22px)', lineHeight: 1.3, fontWeight: 'bold', letterSpacing: '0.01em', margin: '20px 0 8px' }}>{s.heading}</h2>
            )}
            {s.paragraphs.map((p, j) => <p key={j} style={para}>{p}</p>)}
          </section>
        ))}
        <p style={{ margin: '24px 0 8px' }}>
          <Link
            href={quick.fullArticle}
            className="no-hover-scale"
            style={{ display: 'block', width: '100%', boxSizing: 'border-box', textAlign: 'center', padding: '18px 16px', background: ACCENT, color: '#f4efe6', fontFamily: FONT, fontSize: '18px', fontWeight: 'bold', lineHeight: 1.3, textDecoration: 'none', border: `2px solid ${INK}` }}
          >
            {quick.button}
          </Link>
        </p>
      </article>
    </OpenGovShell>
  );
}
