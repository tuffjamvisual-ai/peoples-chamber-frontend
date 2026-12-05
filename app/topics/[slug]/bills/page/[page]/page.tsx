import { titleWithin } from '@/lib/seo-title';
import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import { getTopic } from '@/lib/topics';
import TopicBillsListing from '../../TopicBillsListing';

import { noVercelSave, macOnlyParams } from '@/lib/vercel-no-save';
// /topics/[slug]/bills/page/N: page 2 onwards, built on first visit and cached for a day. Page 1 is /topics/[slug]/bills.
export const revalidate = false; // A16: rebuilt only when its data changes (tags on every read), or on a deploy
function staticParams() { return []; }

export async function generateMetadata({ params }: { params: Promise<{ slug: string; page: string }> }): Promise<Metadata> {
  await noVercelSave();
  const { slug, page } = await params;
  const t = getTopic(slug);
  if (!t) return { title: 'Topic' };
  return {
    title: titleWithin(`${t.title}: Bills and Acts, page ${page}`),
    alternates: { canonical: `/topics/${slug}/bills/page/${page}` },
  };
}

export default async function TopicBillsPageN({ params }: { params: Promise<{ slug: string; page: string }> }) {
  await noVercelSave();
  const { slug, page: raw } = await params;
  if (!getTopic(slug) || !/^[1-9][0-9]{0,3}$/.test(raw)) notFound();
  const page = Number(raw);
  if (page === 1) permanentRedirect(`/topics/${slug}/bills`);
  return <TopicBillsListing slug={slug} page={page} />;
}

// ENTRY 1084 C5: no generateStaticParams on Vercel (lib/vercel-no-save.ts macOnlyParams), so the page renders per request there.
export const generateStaticParams = macOnlyParams(staticParams);
