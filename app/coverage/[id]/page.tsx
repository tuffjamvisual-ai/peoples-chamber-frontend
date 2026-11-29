import { noVercelSave, macOnlyParams } from '@/lib/vercel-no-save';
import { namedTitle } from '@/lib/seo-title';
import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import OpenGovShell from '../../components/OpenGovShell'
import BackLink from '../../components/BackLink';
import PageSources from '../../components/PageSources';
import { cachedQuery } from '@/lib/tagged-read';
import { tableTags } from '@/lib/source-tags';

export const revalidate = false; // A16: rebuilt only when its data changes (tags on every read), or on a deploy

async function staticParams() {
  const { data, error } = await cachedQuery(['q:app/coverage/[id]/page.tsx:30d4852a7e'], tableTags('uk_political_news'), () => supabase
    .from('uk_political_news')
    .select('id')
    .eq('is_published', true)
    .limit(20))
  if (error || !data?.length) throw new Error(`generateStaticParams uk_political_news: ${error?.message || 'zero rows'}`)
  const ids = data.map((r) => String(r.id)).filter(Boolean)
  if (!ids.length) throw new Error('generateStaticParams coverage: zero usable values')
  return ids.map((id) => ({ id }))
}

const INK = '#14100d'
const ACCENT = '#7a1612'
const SERIF = 'var(--font-special-elite), monospace'

type CoverageRow = {
  id: number
  source_url: string
  source_outlet: string
  source_title: string
  source_excerpt: string | null
  published_at: string | null
  commentary: string | null
  related_link_href: string | null
  related_link_label: string | null
}

async function getRow(id: number): Promise<CoverageRow | null> {
  const { data, error: dataErr } = await cachedQuery(['q:app/coverage/[id]/page.tsx:6383350150', JSON.stringify([id])], tableTags('uk_political_news'), () => supabase
    .from('uk_political_news')
    .select('id, source_url, source_outlet, source_title, source_excerpt, published_at, commentary, related_link_href, related_link_label')
    .eq('id', id)
    .eq('is_published', true)
    .maybeSingle())
  if (dataErr && dataErr.code !== 'PGRST116') throw new Error(`/coverage/[id] uk_political_news: ${dataErr.message}`);
  return data
}

// The site's old name is still held in uk_political_news.source_outlet: it shows as opengovt (owner, 5 Nov 2026).
const outletName = (outlet: string) => (/^(the )?people['\u2019]?s chamber$/i.test(outlet.trim()) ? 'opengovt' : outlet);

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  await noVercelSave();
  const { id } = await params
  const n = parseInt(id, 10)
  // An address with no record: a real 404, noindex and 'Page not found' (T1-DONOR404, owner approved 12 Nov 2026).
  if (!Number.isFinite(n)) notFound()
  const row = await getRow(n)
  if (!row) notFound()
  return {
    // "via opengovt" already names the site, so the title then goes without the " | opengovt" suffix.
    title: (() => { const t = namedTitle(row.source_title, (n) => [`${n}, via ${outletName(row.source_outlet)}`, n]); return typeof t === 'string' && t.endsWith('via opengovt') ? { absolute: t } : t; })(),
    description: row.commentary || row.source_excerpt || `${outletName(row.source_outlet)} coverage with opengovt commentary.`,
    alternates: { canonical: `/coverage/${row.id}` },
  }
}

export default async function CoveragePage({ params }: { params: Promise<{ id: string }> }) {
  await noVercelSave();
  const { id } = await params
  const n = parseInt(id, 10)
  if (!Number.isFinite(n)) notFound()
  const row = await getRow(n)
  if (!row) notFound()
  const ownOldStory = /^https?:\/\/(www\.)?thepeopleschamber\.uk\//.test(row.source_url)

  const dateLabel = row.published_at
    ? new Date(row.published_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/London' })
    : ''

  return (
    <OpenGovShell pageStamp="Coverage">
      <BackLink
        fallbackHref="/"
        label="← Back"
        className="no-hover-scale"
        style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', marginTop: '-6%', marginBottom: '12px', color: INK, textDecoration: 'none', fontSize: 'clamp(18px, 2.2vw, 28px)', transform: 'rotate(-0.2deg)' }}
      />

      <article>
        <header className="mb-6 pb-6 border-b border-[#14100d]/20">
          <p className="text-[15px] uppercase tracking-[0.25em] mb-3 font-semibold text-[#14100d]">
            {outletName(row.source_outlet)}{dateLabel ? ` · ${dateLabel}` : ''}
          </p>
          <h1
            className="text-3xl sm:text-4xl font-bold leading-[1.1] tracking-tight text-[#14100d]"
            style={{ fontFamily: SERIF }}
          >
            {row.source_title}
          </h1>
        </header>

        {/* Source standfirst — short fair-dealing excerpt */}
        {row.source_excerpt && (
          <p className="text-[16px] sm:text-[18px] leading-[1.55] text-[#14100d]/90 mb-8" style={{ fontFamily: SERIF, fontStyle: 'italic' }}>
            {row.source_excerpt}
          </p>
        )}

        {/* opengovt commentary: our editorial */}
        {row.commentary && (
          <section
            className="my-8 p-6 border-l-4"
            style={{ borderLeftColor: ACCENT }}
            aria-label="opengovt commentary"
          >
            <p className="text-[15px] uppercase tracking-[0.25em] text-[#14100d]/70 mb-3 font-semibold">
              opengovt · Commentary
            </p>
            <p className="text-[16px] sm:text-[17px] leading-[1.6] text-[#14100d]" style={{ fontFamily: SERIF }}>
              {row.commentary}
            </p>
            {row.related_link_href && row.related_link_label && (
              <Link
                href={row.related_link_href}
                className="inline-block mt-4 text-[15px] uppercase tracking-[0.2em] text-[#14100d] hover:underline font-semibold"
              >
                {row.related_link_label} →
              </Link>
            )}
          </section>
        )}

        {/* EL1 (owner, 10 and 11 Nov 2026): only sources link outside. The story's own page is in the Sources fold below.
            Our own old stories (thepeopleschamber.uk) have no matching opengovt.uk page, so they are not linked (owner,
            11 Nov 2026: change to the matching page, or remove if there is none). */}
        {!ownOldStory && <PageSources marginTop="24px" sources={[{ label: `The full story at ${new URL(row.source_url).hostname.replace(/^www\./, '')}`, href: row.source_url }]} />}

        <footer
          className="mt-10 pt-5 text-[15px] uppercase tracking-[0.2em] text-[#14100d]/60"
          style={{ borderTop: `1px solid ${INK}33` }}
        >
          Headline and standfirst quoted under fair dealing for news reporting (CDPA s.30(2)). The full
          story remains the property of {outletName(row.source_outlet)}{ownOldStory ? '.' : '; it is linked in Sources above.'}
        </footer>
      </article>
    </OpenGovShell>
  )
}

// ENTRY 874 (2): no generateStaticParams on Vercel (lib/vercel-no-save.ts macOnlyParams), so the page renders per request there.
export const generateStaticParams = macOnlyParams(staticParams);
