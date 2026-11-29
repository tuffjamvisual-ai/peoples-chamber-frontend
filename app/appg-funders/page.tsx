// /appg-funders index — every organisation that pays for one or
// more All-Party Parliamentary Group secretariats, ranked by how
// many groups they fund. Completes the bidirectional reference:
// secretariat ↔ APPG ↔ funder all navigable.

import { noVercelSave } from '@/lib/vercel-no-save';
import type { Metadata } from 'next';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import OpenGovShell from '../components/OpenGovShell';
import BackLink from '../components/BackLink';
import AppgSource from '../components/AppgSource';
import { donorNameToSlug } from '../donors/[slug]/page';
import { donorPageSlug } from '@/lib/donor-slug';
import { readAll, inList } from '@/lib/read-all';
import { storedSpellings } from '@/lib/donor-registry';
import { ShowAll } from '@/app/components/NoJsPager';
import { cachedQuery, tagged } from '@/lib/tagged-read';
import { tableTags } from '@/lib/source-tags';

export const revalidate = false; // A16: rebuilt only when its data changes (tags on every read), or on a deploy

export const metadata: Metadata = {
  title: { absolute: 'APPG funders: who pays for All-Party Parliamentary Groups' },
  description:
    'Every organisation funding one or more UK All-Party Parliamentary Groups, ranked by the number of groups it funds.',
  alternates: { canonical: '/appg-funders' },
};

const INK = '#14100d';
const INK_HAIRLINE = 'rgba(20,16,13,0.25)';
const ACCENT = '#7a1612';

export default async function AppgFundersIndex() {
  await noVercelSave();
  // Pull every funder row with appg slug. ~520 rows total.
  const { data: funders, error: fundersErr } = await cachedQuery(['q:app/appg-funders/page.tsx:618db7d76e'], tableTags('appg_funders'), () => supabase
    .from('appg_funders')
    .select('source, appg_slug, value_band')
    .not('source', 'is', null)
    .limit(2000));
  if (fundersErr && fundersErr.code !== 'PGRST116') throw new Error(`/appg-funders appg_funders: ${fundersErr.message}`);

  type Agg = { name: string; appgs: Set<string>; paymentLines: number };
  const byFunder = new Map<string, Agg>();
  for (const f of (funders || []) as Array<{ source: string; appg_slug: string; value_band: string | null }>) {
    const n = (f.source || '').trim();
    if (!n || n === '(unspecified)') continue;
    const ex = byFunder.get(n) ?? { name: n, appgs: new Set<string>(), paymentLines: 0 };
    ex.appgs.add(f.appg_slug);
    ex.paymentLines += 1;
    byFunder.set(n, ex);
  }
  const ranked = Array.from(byFunder.values()).sort((a, b) => b.appgs.size - a.appgs.size || b.paymentLines - a.paymentLines);
  const multi = ranked.filter((r) => r.appgs.size >= 2);
  const single = ranked.filter((r) => r.appgs.size === 1);

  // Cross-check: which funders are also on the EC donations register
  // as direct donors? If yes, link the entry through to /donors/[slug].
  const candidateSlugs = new Set<string>();
  for (const r of multi) candidateSlugs.add(donorNameToSlug(r.name));
  // Single lookup against donor names via slug derivation. We can't
  // efficiently query for these — defer: only multi-APPG funders get
  // the cross-link probe to keep this single-query.
  const ecMatchedSlugs = new Set<string>();
  if (multi.length > 0) {
    // Every stored spelling of each name, quoted, so donor names saved with leading or trailing spaces match, and every
    // row via lib/read-all.ts (the old .limit(2000) stopped at the API's 1,000 rows). 24 Oct 2026, report 37.
    const spellings = await storedSpellings(multi.map((m) => m.name));
    const ec = await tagged(['ra:app/appg-funders/page.tsx:949bece289', JSON.stringify([spellings])], tableTags('political_donations'), () => readAll<{ donor_name: string | null }>(() => supabase.from('political_donations'), {
      columns: 'id, donor_name',
      filter: (q) => q.filter('donor_name', 'in', inList(spellings)),
      orderBy: 'id',
      label: '/appg-funders political_donations',
    }));
    for (const r of ec) {
      if (r.donor_name?.trim()) ecMatchedSlugs.add(donorNameToSlug(r.donor_name.trim()));
    }
  }

  return (
    <OpenGovShell pageStamp="APPG Funders">
      <BackLink fallbackHref="/secretariats" label="← Back" className="no-hover-scale" style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', marginTop: '-6%', marginBottom: '12px', color: INK, textDecoration: 'none', fontSize: 'clamp(18px, 2.2vw, 28px)', transform: 'rotate(-0.2deg)' }} />

      <header style={{ borderBottom: `1px solid ${INK_HAIRLINE}`, paddingBottom: '20px', marginBottom: '24px' }}>
        <p style={{ fontSize: '15px', textTransform: 'uppercase', letterSpacing: '0.3em', marginBottom: '12px' }}>
          Westminster lobbying · Funder index
        </p>
        <h1 style={{ fontFamily: 'var(--font-special-elite), monospace', fontSize: 'clamp(28px, 4vw, 46px)', fontWeight: 'bold', letterSpacing: '-0.02em', marginBottom: '12px', lineHeight: 1.15 }}>
          Who pays for Westminster&rsquo;s All-Party Groups
        </h1>
        <p style={{ fontSize: '15px', lineHeight: 1.7, marginTop: '8px', maxWidth: '60ch' }}>
          {ranked.length} different organisations declared funding to one or more APPGs in the most recent register cycle. {multi.length} of them fund two or more groups: when one company sits across multiple APPGs, that&rsquo;s a single corporate lobbying spend buying multiple channels into Parliament. The defence prime BAE Systems funds three. The Joseph Rowntree Charitable Trust funds two. The rest each fund a single group typically aligned to their cause or sector.
        </p>
      </header>

      <section style={{ marginBottom: '32px' }}>
        <h2 style={sectionH2}>Funders paying for two or more APPGs · {multi.length}</h2>
        <ShowAll id="appg-funders-multi" count={(multi).length}>
        <table style={tableStyle}>
          <thead>
            <tr style={{ borderBottom: `2px solid ${INK}`, textAlign: 'left' }}>
              <th style={{ padding: '8px 6px' }}>#</th>
              <th style={{ padding: '8px 6px' }}>Funder</th>
              <th style={{ padding: '8px 6px', textAlign: 'right' }}>APPGs funded</th>
              <th style={{ padding: '8px 6px', textAlign: 'right' }}>Payment lines</th>
              <th style={{ padding: '8px 6px' }}>EC donor record?</th>
            </tr>
          </thead>
          <tbody>
            {multi.map((r, i) => {
              const slug = donorNameToSlug(r.name);
              // Linked only when /donors/<slug> can find this donor (lib/donor-slug.ts), not just when the slug matches.
              const hasEcRecord = ecMatchedSlugs.has(slug) && donorPageSlug(r.name) === slug;
              return (
                <tr key={r.name} style={{ borderBottom: `1px solid ${INK_HAIRLINE}` }}>
                  <td style={{ padding: '6px' }}>{i + 1}</td>
                  <td style={{ padding: '6px' }}><strong>{r.name}</strong></td>
                  <td style={{ padding: '6px', textAlign: 'right', fontWeight: 'bold', fontFamily: 'monospace' }}>{r.appgs.size}</td>
                  <td style={{ padding: '6px', textAlign: 'right', fontFamily: 'monospace' }}>{r.paymentLines}</td>
                  <td style={{ padding: '6px', fontSize: '15px' }}>
                    {hasEcRecord ? (
                      <Link href={`/donors/${slug}`} style={{ color: ACCENT, textDecoration: 'underline' }}>Donor profile &rarr;</Link>
                    ) : (
                      <span ></span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        </ShowAll>
      </section>

      <details style={{ marginBottom: '32px' }}>
        <summary style={{ cursor: 'pointer', fontFamily: 'var(--font-special-elite), monospace', fontSize: '15px', fontWeight: 'bold', padding: '8px 0' }}>
          Funders of one APPG ({single.length})
        </summary>
        {/* Phones (owner standing rule, Cowork ENTRY 539 and 542, 23 Nov 2026): opened, the first 25, then a running count and
            "Show more" (25 a press without JavaScript, 10 with it); every name stays in the page. Wider, the whole list as before. */}
        <ShowAll id="appg-funders-single" count={single.length} rows="> li" first={25}>
        <ul style={{ listStyle: 'none', padding: '8px 0', columns: '2 280px', columnGap: '24px', fontSize: '15px' }}>
          {single.map((r) => (
            <li key={r.name} style={{ padding: '2px 0', breakInside: 'avoid' }}>{r.name}</li>
          ))}
        </ul>
        </ShowAll>
      </details>

      <p style={{ fontSize: '15px' }}>
        An entry on this list is the public sponsor / funder of an APPG&rsquo;s secretariat costs; it does not mean every member of the group endorses the funder.
      </p>
      <AppgSource />
    </OpenGovShell>
  );
}

const sectionH2: React.CSSProperties = {
  fontFamily: 'var(--font-special-elite), monospace',
  fontSize: '22px',
  fontWeight: 'bold',
  borderBottom: `1px solid ${INK_HAIRLINE}`,
  paddingBottom: '6px',
  marginBottom: '14px',
};
const tableStyle: React.CSSProperties = { width: '100%', borderCollapse: 'collapse', fontSize: '15px', fontFamily: 'var(--font-special-elite), monospace' };
