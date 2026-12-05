// /councils/[slug]/sewage: every storm overflow in a council's area with its spills, moved off the council page's
// Sewage tab, which now shows the summary and the 15 longest-spilling overflows and links here (owner's approval,
// 21 Oct 2026).
import { namedTitle } from '@/lib/seo-title';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import OpenGovShell from '../../../components/OpenGovShell';
import BackLink from '../../../components/BackLink';
import CouncilSewageSection from '../../../components/CouncilSewageSection';
import PageSources from '../../../components/PageSources';
import FoldNotes from '../../../components/FoldNotes';
import { panelNotes, panelSources } from '@/lib/panel-sources';
import { getSubpageCouncil } from '@/lib/council-subpage';
import { isCoveredCode } from '@/lib/sewage';

import { noVercelSave, macOnlyParams } from '@/lib/vercel-no-save';
export const revalidate = false; // A16: rebuilt only when council data changes (council-data and table tags), or on a deploy  // a week (owner, 30 Oct 2026, cache Stage 2a part 4): the council syncs refresh the council routes on a real new release
function staticParams() { return []; }

const INK = '#14100d';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  await noVercelSave();
  const { slug } = await params;
  const d = await getSubpageCouncil(slug);
  if (!d) return { title: 'Sewage spills' };
  return {
    title: namedTitle(d.c.name, (n) => [`Sewage spills in ${n}: every storm overflow`, `Sewage spills in ${n}`, `${n}: sewage`]),
    description: `Every storm overflow in ${d.c.name}: how many times and for how many hours it spilled sewage, which water company runs it and whether its monitor was working.`,
    alternates: { canonical: `/councils/${slug}/sewage` },
  };
}

export default async function CouncilSewagePage({ params }: { params: Promise<{ slug: string }> }) {
  await noVercelSave();
  const { slug } = await params;
  const d = await getSubpageCouncil(slug);
  if (!d || !isCoveredCode(d.c.gss_code)) notFound();
  // The section adds its sources and licence lines while it renders (lib/panel-sources.ts); it is called first so the
  // page's Sources fold (Cowork ENTRY 410) lists them.
  const section = await CouncilSewageSection({ gssCode: d.c.gss_code, isCounty: d.c.type === 'county', districtCodes: d.children.map((x) => x.gss_code).filter((g): g is string => !!g) });
  const sources = [...panelSources()];
  const notes = [...panelNotes()];
  return (
    <OpenGovShell pageStamp="Councils">
      <BackLink fallbackHref={`/councils/${slug}#sewage`} label="← Back" className="no-hover-scale" style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', marginTop: '-6%', marginBottom: '12px', color: INK, textDecoration: 'none', fontSize: 'clamp(18px, 2.2vw, 28px)', transform: 'rotate(-0.2deg)' }} />
      <h1 style={{ fontSize: 'clamp(28px, 4vw, 46px)', fontWeight: 'bold', letterSpacing: '-0.02em', margin: '0 0 8px' }}>Sewage spills in {d.c.short_name || d.c.name}</h1>
      <p style={{ fontSize: '16px', lineHeight: 1.7, margin: '0 0 20px' }}>
        <a href={`/councils/${slug}#sewage`} style={{ color: INK, textDecoration: 'underline', textUnderlineOffset: '3px' }}>{d.c.name}</a>: every storm overflow in the area and how much it spilled.
      </p>
      {section}
      <PageSources sources={sources}><FoldNotes notes={notes} /></PageSources>
    </OpenGovShell>
  );
}

// ENTRY 1084 C5: no generateStaticParams on Vercel (lib/vercel-no-save.ts macOnlyParams), so the page renders per request there.
export const generateStaticParams = macOnlyParams(staticParams);
