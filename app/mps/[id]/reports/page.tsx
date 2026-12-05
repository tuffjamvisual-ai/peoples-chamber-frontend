import { titleWithin } from '@/lib/seo-title';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { supabase } from '@/lib/supabase';
import { mpReportItems } from '@/lib/mp-reports';
import JsonLd, { buildBreadcrumbs } from '@/lib/JsonLd';
import OpenGovShell from '../../../components/OpenGovShell';
import { MpReportList } from '../MagazineProfileSections';
import { displayMpName } from '@/lib/mp-name';

import BackLink from '@/app/components/BackLink';
import { cachedQuery } from '@/lib/tagged-read';
import { tableTags } from '@/lib/source-tags';
import { noVercelSave, macOnlyParams } from '@/lib/vercel-no-save';
// Every report that names an MP (owner's approval, 24 Oct 2026), the full list behind the profile's "Reports mentioning
// this MP", newest first, from the editorial registry at build time (lib/mp-reports.ts). Rendered on first request and
// cached like the profile; no searchParams. Not in the sitemap, and noindex, follow.
export const revalidate = false; // A16: rebuilt only when its data changes (tags on every read), or on a deploy  // a week (owner, 30 Oct 2026, cache Stage 2a part 3): the syncs refresh an MP's page when its data changes (lib/mp-refresh.ts)

function staticParams() {
  return [];
}

const INK = '#14100d';

const getMpName = cache(async (memberId: number): Promise<string | null> => {
  const { data, error } = await cachedQuery(['q:app/mps/[id]/reports/page.tsx:ab0fcc9d82', JSON.stringify([memberId])], tableTags('mps'), () => supabase.from('mps').select('display_name, name').eq('member_id', memberId).maybeSingle());
  if (error) throw new Error(`/mps/[id]/reports mps: ${error.message}`);
  if (!data) return null;
  return displayMpName((data.display_name || data.name || '').trim()) || null;
});

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  await noVercelSave();
  const { id } = await params;
  const memberId = Number(id);
  const name = Number.isInteger(memberId) ? await getMpName(memberId) : null;
  if (!name) return { title: 'Reports', robots: { index: false, follow: true } };
  return {
    title: titleWithin(`Reports mentioning ${name}`),
    description: `Every opengovt report that names ${name}, newest first.`,
    alternates: { canonical: `/mps/${memberId}/reports` },
    robots: { index: false, follow: true },
  };
}

export default async function MpReportsPage({ params }: { params: Promise<{ id: string }> }) {
  await noVercelSave();
  const { id } = await params;
  const memberId = Number(id);
  if (!Number.isInteger(memberId) || memberId <= 0) notFound();
  const name = await getMpName(memberId);
  if (!name) notFound();
  const items = await mpReportItems(memberId);
  if (items.length === 0) notFound();

  return (
    <OpenGovShell pageStamp="Reports">
      <JsonLd data={buildBreadcrumbs([{ name: 'Home', path: '/' }, { name: 'MPs', path: '/mps' }, { name, path: `/mps/${memberId}` }, { name: 'Reports', path: `/mps/${memberId}/reports` }])} />
      <BackLink fallbackHref={`/mps/${memberId}`} />
      <h1 style={{ fontSize: 'clamp(28px, 4vw, 46px)', fontWeight: 'bold', color: INK, margin: '0 0 6px' }}>Reports mentioning {name}</h1>
      <p style={{ fontSize: '15px', margin: '0 0 18px' }}>
        {items.length} report{items.length === 1 ? '' : 's'}, newest first.
      </p>
      <MpReportList items={items} />
    </OpenGovShell>
  );
}

// ENTRY 1084 C5: no generateStaticParams on Vercel (lib/vercel-no-save.ts macOnlyParams), so the page renders per request there.
export const generateStaticParams = macOnlyParams(staticParams);
