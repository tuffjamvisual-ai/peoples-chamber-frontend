import { noVercelSave, macOnlyParams } from '@/lib/vercel-no-save';
import { titleWithin } from '@/lib/seo-title';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTopic, topics } from '@/lib/topics';
import TopicBillsListing from './TopicBillsListing';

// /topics/[slug]/bills: page 1 of a topic's full list of bills and Acts; page 2 onwards is /topics/[slug]/bills/page/N.
// Cached for a day, like the topic page.
export const revalidate = false; // A16: rebuilt only when its data changes (tags on every read), or on a deploy

function staticParams() {
  return topics.map((t) => ({ slug: t.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  await noVercelSave();
  const { slug } = await params;
  const t = getTopic(slug);
  if (!t) return { title: 'Topic' };
  return {
    title: titleWithin(`${t.title}: Bills and Acts`),
    description: `Every bill and Act on ${t.title.toLowerCase()} in the UK Parliament, most recently updated first.`,
    alternates: { canonical: `/topics/${slug}/bills` },
  };
}

export default async function TopicBillsPage({ params }: { params: Promise<{ slug: string }> }) {
  await noVercelSave();
  const { slug } = await params;
  if (!getTopic(slug)) notFound();
  return <TopicBillsListing slug={slug} page={1} />;
}

// ENTRY 874 (2): no generateStaticParams on Vercel (lib/vercel-no-save.ts macOnlyParams), so the page renders per request there.
export const generateStaticParams = macOnlyParams(staticParams);
