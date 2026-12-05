import { redirect } from 'next/navigation';

import { noVercelSave } from '@/lib/vercel-no-save';
// The ten highest council tax bills now live in the Investigations section.
// Kept as a permanent redirect so old links, bookmarks and the sitemap entry
// continue to resolve.
export default async function CouncilTaxPage() {
  await noVercelSave();
  redirect('/editorials/cq4r8vn2mp');
}
