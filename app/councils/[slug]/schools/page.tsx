// /councils/[slug]/schools: every state-funded school in a council's area with its latest Ofsted inspection, moved off
// the council page's Schools tab, which now shows the summary and links here (owner's approval, 21 Oct 2026).
import { namedTitle } from '@/lib/seo-title';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import OpenGovShell from '../../../components/OpenGovShell';
import BackLink from '../../../components/BackLink';
import CouncilSchoolInspectionsSection from '../../../components/CouncilSchoolInspectionsSection';
import PageSources from '../../../components/PageSources';
import FoldNotes from '../../../components/FoldNotes';
import { panelNotes, panelSources } from '@/lib/panel-sources';
import { getSubpageCouncil } from '@/lib/council-subpage';

import { noVercelSave, macOnlyParams } from '@/lib/vercel-no-save';
export const revalidate = false; // A16: rebuilt only when council data changes (council-data and table tags), or on a deploy  // a week (owner, 30 Oct 2026, cache Stage 2a part 4): the council syncs refresh the council routes on a real new release
function staticParams() { return []; }

const INK = '#14100d';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  await noVercelSave();
  const { slug } = await params;
  const d = await getSubpageCouncil(slug);
  if (!d) return { title: 'Schools' };
  return {
    title: namedTitle(d.c.name, (n) => [`Schools in ${n}: every Ofsted inspection`, `Schools in ${n}: Ofsted`, `Schools in ${n}`, `${n}: schools`]),
    description: `Every state funded school in ${d.c.name} with its latest Ofsted inspection, report card grades and any school in a category of concern.`,
    alternates: { canonical: `/councils/${slug}/schools` },
  };
}

export default async function CouncilSchoolsPage({ params }: { params: Promise<{ slug: string }> }) {
  await noVercelSave();
  const { slug } = await params;
  const d = await getSubpageCouncil(slug);
  // Ofsted figures are for education authorities in England; a district's schools are on its county's page.
  if (!d || !d.c.gss_code?.startsWith('E') || d.c.type === 'district') notFound();
  // The section adds its sources and licence lines while it renders (lib/panel-sources.ts); it is called first so the
  // page's Sources fold (Cowork ENTRY 410) lists them.
  const section = await CouncilSchoolInspectionsSection({ gssCode: d.c.gss_code, isDistrict: false, countyName: d.parent?.name ?? null, countySlug: d.parent?.slug ?? null });
  const sources = [...panelSources()];
  const notes = [...panelNotes()];
  return (
    <OpenGovShell pageStamp="Councils">
      <BackLink fallbackHref={`/councils/${slug}#schools`} label="← Back" className="no-hover-scale" style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', marginTop: '-6%', marginBottom: '12px', color: INK, textDecoration: 'none', fontSize: 'clamp(18px, 2.2vw, 28px)', transform: 'rotate(-0.2deg)' }} />
      <h1 style={{ fontSize: 'clamp(28px, 4vw, 46px)', fontWeight: 'bold', letterSpacing: '-0.02em', margin: '0 0 8px' }}>Schools in {d.c.short_name || d.c.name}</h1>
      <p style={{ fontSize: '16px', lineHeight: 1.7, margin: '0 0 20px' }}>
        <a href={`/councils/${slug}#schools`} style={{ color: INK, textDecoration: 'underline', textUnderlineOffset: '3px' }}>{d.c.name}</a>: every state funded school and its latest Ofsted inspection.
      </p>
      {section}
      <PageSources sources={sources}><FoldNotes notes={notes} /></PageSources>
    </OpenGovShell>
  );
}

// ENTRY 1084 C5: no generateStaticParams on Vercel (lib/vercel-no-save.ts macOnlyParams), so the page renders per request there.
export const generateStaticParams = macOnlyParams(staticParams);
