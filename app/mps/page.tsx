import { noVercelSave } from '@/lib/vercel-no-save';
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { supabase } from '@/lib/supabase';
import MagazineMPsClient, { MagazineMPsStatic } from './MagazineMPsClient';
import OpenGovShell from '../components/OpenGovShell';
import BackLink from '../components/BackLink';
import { displayMpName } from '@/lib/mp-name';
import { cachedQuery } from '@/lib/tagged-read';
import { tableTags } from '@/lib/source-tags';

export const revalidate = false; // A16: rebuilt only when its data changes (tags on every read), or on a deploy

export const metadata: Metadata = {
  title: { absolute: 'UK MPs, Voting Records, Earnings & Registered Interests' },
  description:
    "Profiles of all 650 UK MPs: voting records, expenses, registered interests and contact details. Search by name, party or constituency.",
  alternates: { canonical: '/mps' },
};

// The list reads its filters from the address (MagazineMPsClient, useSearchParams), so it renders in the browser. Its
// Suspense fallback is the same list with no address (MagazineMPsStatic): the page stays prerendered (A16; Cowork ENTRY
// 169) with the full default list in its HTML, and nothing moves when the address-aware list replaces it. It was a 400px
// placeholder: a layout shift of 0.08 on tablets and no list without JavaScript (ENTRY 135 L6, Cowork ENTRY 148).
export default async function MPsPage() {
  await noVercelSave();
  const { data: rows, error } = await cachedQuery(['q:app/mps/page.tsx:9281e4b54b'], tableTags('mps'), () => supabase
    .from('mps')
    .select('member_id, name, display_name, party, party_colour, constituency, photo_url')
    .eq('current_member', true)
    .order('name', { ascending: true }));

  if (error) console.error('Error fetching MPs:', error);

  const mps = (rows || []).map((r) => ({
    member_id: r.member_id,
    // Shown without a courtesy title (lib/mp-name.ts); the name as Parliament writes it is kept for the search box,
    // so "Mrs Badenoch" still finds Kemi Badenoch.
    name: displayMpName(r.display_name || r.name || ''),
    search_name: r.display_name || r.name || '',
    party: r.party,
    party_colour: r.party_colour,
    constituency: r.constituency,
    photo_url: r.photo_url,
  }));

  return (
    <OpenGovShell pageStamp="MPs">
      <BackLink
        fallbackHref="/"
        label="← Back"
        className="no-hover-scale"
        style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', marginTop: '-9%', marginBottom: '14px', color: '#14100d', textDecoration: 'none', transform: 'rotate(-0.2deg)' }}
      />
      {/* Page heading (h1) for screen readers and search engines; the page had none
          (ChatGPT audit, 15 Oct 2026). */}
      <h1 style={{ fontFamily: 'var(--font-special-elite), monospace', fontSize: 'clamp(28px, 4vw, 44px)', fontWeight: 'bold', letterSpacing: '-0.02em', lineHeight: 1.15, margin: '0 0 8px', transform: 'rotate(-0.3deg)' }}>
        Members of Parliament
      </h1>
      <p style={{ fontSize: '16px', lineHeight: 1.6, margin: '0 0 18px', maxWidth: '60ch' }}>
        All {mps.length.toLocaleString('en-GB')} MPs. Search by name, party, constituency or postcode.
      </p>
      <Suspense fallback={
        <div id="mps-static" suppressHydrationWarning>
          {/* An address with a search (?q=) shows a different list: keep the placeholder's 400px, hidden, until the
              address-aware list arrives, as before, so the full list does not show and then shrink (?q= at 768: 0.14). */}
          <script dangerouslySetInnerHTML={{ __html: "if(/[?&]q=/.test(location.search)){var s=document.currentScript.parentElement.style;s.visibility='hidden';s.height='400px';s.overflow='hidden'}" }} />
          <MagazineMPsStatic mps={mps} />
        </div>
      }>
        <MagazineMPsClient mps={mps} />
      </Suspense>
    </OpenGovShell>
  );
}
