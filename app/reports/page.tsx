import { noVercelSave } from '@/lib/vercel-no-save';
import { fitTitle } from '@/lib/seo-title';
import type { Metadata } from 'next';
import OpenGovShell from '../components/OpenGovShell';
import BackLink from '../components/BackLink';
import { editorialSet, type EditorialListEntry } from '@/lib/editorials-source';
import { listSummary } from '@/lib/editorials/list-summary';
import { listReadingLabel, textReadingLabel } from '@/lib/reading-time';
import { supabase } from '@/lib/supabase';
import ReportsArchive, { type ArchiveItem } from './ReportsArchive';
import { cachedQuery } from '@/lib/tagged-read';
import { tableTags } from '@/lib/source-tags';
import { newestFirst } from '@/lib/editorials/order';

// Reports (owner's approval, 23 Oct 2026): one list of every published investigation, file briefing and published
// database briefing, newest first. It replaces the /editorials and /briefings lists, which now redirect here; the
// articles keep their /editorials/<slug> and /briefings/<slug> addresses. Database briefings are read with the
// public key, which only returns published rows.

export const revalidate = false; // A16: rebuilt only when its data changes (tags on every read), or on a deploy

export const metadata: Metadata = {
  title: fitTitle('Reports: opengovt investigations and briefings', 'Reports'), // T1-A3 (6) (owner approved)
  description: 'Every opengovt investigation and briefing, newest first, with its date and summary. Each piece is checked against the public record.',
  alternates: { canonical: '/reports' },
};

const INK = '#14100d';

type ReportType = 'Investigation' | 'Briefing' | 'Commentary';

interface Item {
  href: string;
  type: ReportType;
  kicker: string | null;
  headline: string;
  standfirst: string; // searched by the search box (ENTRY 304)
  summary: string;
  date: string; // ISO date or timestamp
  readingLabel: string; // "6 min read" (lib/reading-time.ts)
}

function typeOf(e: EditorialListEntry): ReportType {
  if (e.opinion) return 'Commentary';
  return e.kind === 'briefing' ? 'Briefing' : 'Investigation';
}

export default async function ReportsPage() {
  await noVercelSave();
  // No topics or types to filter by (T1-RFILT, owner decision 12 Nov 2026: search only); the topic pages are unchanged.
  const set = await editorialSet();
  // ENTRY 1252: newest first within a day; the date sort below is stable, so this order holds on equal dates.
  const fileItems: Item[] = newestFirst(set.list).map((e) => ({
    href: `/${e.kind === 'briefing' ? 'briefings' : 'editorials'}/${e.slug}`,
    type: typeOf(e),
    kicker: e.kicker ?? null,
    headline: e.headline,
    standfirst: e.standfirst ?? '',
    summary: listSummary(e),
    date: e.publishedAt,
    readingLabel: listReadingLabel(e),
  }));

  const { data: dbRows, error: dbErr } = await cachedQuery(['q:app/reports/page.tsx:4463fe7d3a'], tableTags('briefings'), () => supabase
    .from('briefings')
    .select('slug, headline, summary, body, published_at, created_at')
    .eq('is_published', true)
    .not('published_at', 'is', null)
    .order('published_at', { ascending: false }));
  // A failed read throws, so the last good version of the page stays up.
  if (dbErr && dbErr.code !== 'PGRST116') throw new Error(`/reports briefings: ${dbErr.message}`);

  const dbItems: Item[] = (dbRows ?? []).map((r) => ({
    href: `/briefings/${r.slug as string}`,
    type: 'Briefing',
    kicker: 'Daily Briefing',
    headline: r.headline as string,
    standfirst: '',
    // The approved summary (migration 2026-10-23c), or the opening of the body when there is none.
    summary: (r.summary as string | null) || String(r.body || '').replace(/\s+/g, ' ').slice(0, 180).trim() + '…',
    date: (r.published_at as string) || (r.created_at as string),
    // Database briefings: words in the headline, summary and body, at the same rate as the file reports.
    readingLabel: textReadingLabel(r.headline as string, r.summary as string | null, r.body as string | null),
  }));

  const items = [...fileItems, ...dbItems].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));

  return (
    <OpenGovShell>
      <BackLink
        fallbackHref="/"
        label="← Back"
        className="no-hover-scale"
        style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', marginTop: '-6%', marginBottom: '12px', color: INK, textDecoration: 'none', fontSize: 'clamp(18px, 2.2vw, 28px)', transform: 'rotate(-0.2deg)' }}
      />

      <header style={{ marginBottom: '4%' }}>
        {/* The same title style as the other index pages (/councils, /lobbying), at every width (owner, 18 Nov 2026, Cowork ENTRY 314): it was 19px at 1280, smaller than its own headlines. */}
        <h1 style={{ fontFamily: 'var(--font-special-elite), monospace', fontSize: 'clamp(28px, 3.4vw, 44px)', fontWeight: 500, letterSpacing: '0.005em', lineHeight: 1.18, marginBottom: '14px' }}>
          Reports
        </h1>
      </header>

      <ReportsArchive
        items={items.map((e): ArchiveItem => {
          const d = new Date(e.date);
          return {
            href: e.href, type: e.type, kicker: e.kicker, headline: e.headline, standfirst: e.standfirst, summary: e.summary, readingLabel: e.readingLabel,
            dateLabel: d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }),
            // Month grouping (two-column archive): "2026-10" and "October 2026", in UTC like the date.
            monthKey: d.toISOString().slice(0, 7),
            monthLabel: d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }),
          };
        })}
      />
    </OpenGovShell>
  );
}
