// /sewage with another league table or sort order chosen, for phones with JavaScript off (UX2e, 10 Nov 2026): the phone
// selectors are a GET form (app/sewage/go). One cached page for each table and sort; the same page as /sewage, which is
// its canonical address, so it is not indexed.
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import SewageView from '../../../SewageView';
import { SEWAGE_TABLE_IDS, SORT_KEYS, type SortKey } from '../../../table-ids';

import { noVercelSave, macOnlyParams } from '@/lib/vercel-no-save';
export const revalidate = false; // A16: rebuilt only when its data changes (tags on every read), or on a deploy
// ENTRY 1084 C5 (T2): no dynamicParams = false: on Vercel macOnlyParams drops the list, which would make every address 404;
// an unknown address is refused by the notFound() guard in the page instead.

function staticParams() {
  return SEWAGE_TABLE_IDS.flatMap((table) => SORT_KEYS.map((sort) => ({ table, sort })));
}

export const metadata: Metadata = {
  title: { absolute: 'Sewage spills by council, constituency and water company' },
  description:
    'How long storm overflows spilled sewage in every council area and constituency in England, Scotland and Northern Ireland, from water industry monitoring.',
  alternates: { canonical: '/sewage' },
  robots: { index: false, follow: true },
};

export default async function SewageTablePage({ params }: { params: Promise<{ table: string; sort: string }> }) {
  await noVercelSave();
  const { table, sort } = await params;
  if (!SEWAGE_TABLE_IDS.includes(table) || !(SORT_KEYS as string[]).includes(sort)) notFound();
  return <SewageView initialTable={table} initialSort={sort as SortKey} />;
}

// ENTRY 1084 C5: no generateStaticParams on Vercel (lib/vercel-no-save.ts macOnlyParams), so the page renders per request there.
export const generateStaticParams = macOnlyParams(staticParams);
