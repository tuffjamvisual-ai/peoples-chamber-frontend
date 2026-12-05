import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import NewsletterView, { MESSAGES } from '../../NewsletterView';

import { noVercelSave, macOnlyParams } from '@/lib/vercel-no-save';
// /newsletter/status/<confirmed|unsubscribed|invalid|error>: where the confirm email link and the unsubscribe form land (F04
// batch 2). Four static pages built with the site; any other value is a 404. Not indexed; the canonical is /newsletter.
export const revalidate = false;
// ENTRY 1084 C5 (T2): no dynamicParams = false: on Vercel macOnlyParams drops the list, which would make every address 404;
// an unknown address is refused by the notFound() guard in the page instead.
function staticParams() { return Object.keys(MESSAGES).map((status) => ({ status })); }

export const metadata: Metadata = { title: 'Newsletter', alternates: { canonical: '/newsletter' }, robots: { index: false, follow: true } };

export default async function NewsletterStatusPage({ params }: { params: Promise<{ status: string }> }) {
  await noVercelSave();
  const { status } = await params;
  if (!MESSAGES[status]) notFound();
  return <NewsletterView status={status} />;
}

// ENTRY 1084 C5: no generateStaticParams on Vercel (lib/vercel-no-save.ts macOnlyParams), so the page renders per request there.
export const generateStaticParams = macOnlyParams(staticParams);
