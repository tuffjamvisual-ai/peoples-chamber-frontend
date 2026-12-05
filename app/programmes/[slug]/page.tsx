// Policy programme display page.
// Uses getProgramme/getTimeline from lib/programmes (supabaseAdmin — bypasses
// RLS). A row with is_live=false is a real 404 with nothing of it in the response (owner, 5 Nov 2026), as are drafts on
// app/briefings/[slug]/page.tsx.
//
// A16 (owner rule 15 Nov 2026, ENTRY 129): kept until the programme tables' tags are refreshed. After a programme goes
// live or is withdrawn with node scripts/site-content.js programme live|withdraw <slug>, which refreshes it.
//
// Current figure: deriveCurrentFigure() from lib/programmes — shared with the
// index page, no copy-paste.

import { namedTitle } from '@/lib/seo-title';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getProgramme, getTimeline, type ProgrammeRow, type TimelineRow } from '@/lib/programmes';
import ProgrammeArticle from './ProgrammeArticle';

import { noVercelSave } from '@/lib/vercel-no-save';
export const revalidate = false; // A16: rebuilt only when its data changes (tags on every read), or on a deploy




export async function generateMetadata(
  { params }: { params: Promise<{ slug: string }> },
): Promise<Metadata> {
  await noVercelSave();
  const { slug } = await params;
  const prog = await getProgramme(slug);
  // An address with no record: a real 404, noindex and 'Page not found' (T1-DONOR404, owner approved 12 Nov 2026).
  if (!prog || !prog.is_live) notFound();
  return {
    // T1-A3 (6) (owner approved): says it is a tracked government commitment; the name is never cut.
    title: namedTitle(prog.name, (n) => [`${n}: government programme progress`, `${n}: government programme`, n]),
    description: prog.summary?.slice(0, 155) ?? `Track progress on ${prog.name}.`,
    alternates: { canonical: `/programmes/${slug}` },
    // Hidden with /programmes until the tracker has content (owner, Cowork ENTRY 479, 21 Nov 2026).
    robots: { index: false, follow: true },
  };
}

export default async function ProgrammePage(
  { params }: { params: Promise<{ slug: string }> },
) {
  await noVercelSave();
  const { slug } = await params;
  const prog: ProgrammeRow | null = await getProgramme(slug);
  if (!prog || !prog.is_live) notFound();
  const timeline: TimelineRow[] = await getTimeline(prog.id, false);
  return <ProgrammeArticle prog={prog} timeline={timeline} />;
}
