// /donations/government-contractors — companies that both donate to
// UK political parties AND hold public-sector contracts.
//
// The Electoral Commission register and the government contracts records are published
// separately; this joins them by Companies House number (view contractor_donor_matches).
//
// Match rule (migration 2026-10-25b, report 71): the supplier's Companies House number on Find a Tender equals the
// donor's on the Electoral Commission register, both normalised by normalise_company_number(). Individual donors are
// left out. Never by name: two companies, or a company and a person, with the same name are not linked.

import { noVercelSave } from '@/lib/vercel-no-save';
import type { Metadata } from 'next';
import LastUpdated from '../../components/LastUpdated';
import PageSources from '../../components/PageSources';
import { EC_DONATIONS_SEARCH } from '@/lib/ec-links';
import { unstable_cache } from 'next/cache';
import Link from 'next/link';
import { SubFold } from '@/app/components/PhoneFolds';
import { supabase } from '@/lib/supabase';
import OpenGovShell from '../../components/OpenGovShell';
import BackLink from '../../components/BackLink';
import { donorPageSlug } from '@/lib/donor-slug';
import { donorDisplayName } from '@/lib/donor-display-overrides'; // ENTRY 1425e: private donor display list
import { loadDonorDisplayOverrides } from '@/lib/donor-display-overrides-load';
import { ShowAll } from '@/app/components/NoJsPager';
import { tableTags } from '@/lib/source-tags';
import { readNotKeptRows } from '@/lib/donation-not-kept-rows';

export const revalidate = false; // A16: rebuilt only when its data changes (tags on every read), or on a deploy

export const metadata: Metadata = {
  title: { absolute: 'UK government contractors who donate to UK political parties' },
  description:
    'Companies that appear in both the UK government contracts records and the Electoral Commission donations register, ranked by total political donations.',
  alternates: { canonical: '/donations/government-contractors' },
};

const INK = '#14100d';
const INK_HAIRLINE = 'rgba(20,16,13,0.25)';
const CREAM = '#ebe5d8';
const ACCENT = '#7a1612';

type Cross = { displayName: string; norm: string; contracts: number; contractValue: number; donations: number; donated: number; frameworkPlaces: number };

// The cross-reference is done in the database (view contractor_donor_matches, migration
// 2026-10-16j): the page used to page ~30k contracts and every donation through the API and
// join them here, which took 17 seconds on a first load (audit X11). Cached for a day.
// Since migration 2026-10-21j the view counts each contract once (not each notice), leaves out change notices a
// newer notice supersedes, and counts frameworks as places without adding their value (potential value, not
// spending). The page reads the stored copy (migration 2026-10-21l, refreshed by the daily contracts sync): the
// view itself takes up to 3 s. Since migration 2026-10-25b it matches by Companies House number only.
const loadMatched = unstable_cache(
  async () => {
    const matched: Cross[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase
        .from('contractor_donor_matches_stored')
        .select('display_name, norm, contracts, contract_value, donations, donated, framework_places')
        .order('norm')
        .range(from, from + 999);
      if (error) throw new Error(`contractor_donor_matches_stored: ${error.message}`);
      for (const r of data || []) {
        matched.push({ displayName: r.display_name, norm: r.norm, contracts: Number(r.contracts), contractValue: Number(r.contract_value), donations: Number(r.donations), donated: Number(r.donated), frameworkPlaces: Number(r.framework_places) });
      }
      if (!data || data.length < 1000) break;
    }
    // ENTRY 1425 (owner approved): the stored table adds up every donation, including those the recipient did not keep
    // (lib/donation-kept.ts). The table is left as it is; those rows (a small read) are taken off each name here, by the
    // table's own name key (upper case, spaces trimmed and single).
    const notKeptByNorm = new Map<string, { total: number; count: number }>();
    for (const r of await readNotKeptRows()) {
      const norm = (r.donor_name ?? '').trim().replace(/\s+/g, ' ').toUpperCase();
      if (!norm) continue;
      const ex = notKeptByNorm.get(norm) ?? { total: 0, count: 0 };
      ex.total += Number(r.amount) || 0;
      ex.count += 1;
      notKeptByNorm.set(norm, ex);
    }
    for (let i = matched.length - 1; i >= 0; i--) {
      const off = notKeptByNorm.get(matched[i].norm);
      if (!off) continue;
      matched[i].donated -= off.total;
      matched[i].donations -= off.count;
      if (matched[i].donations <= 0) matched.splice(i, 1);
    }
    matched.sort((a, b) => b.donated - a.donated);
    const totalDonated = matched.reduce((s, m) => s + m.donated, 0);
    const totalContractValue = matched.reduce((s, m) => s + m.contractValue, 0);
    const totalContracts = matched.reduce((s, m) => s + m.contracts, 0);
    const totalFrameworkPlaces = matched.reduce((s, m) => s + m.frameworkPlaces, 0);
    return { matched, totalDonated, totalContractValue, totalContracts, totalFrameworkPlaces };
  },
  ['gov-contractors-matched-v6'], // v6: kept donations only (ENTRY 1425)
  { revalidate: false, tags: tableTags('contractor_donor_matches_stored', 'political_donations') }, // A16: refreshed when refresh-contractor-matches changed it
);

export default async function ContractorsWhoDonatePage() {
  await loadDonorDisplayOverrides(); // ENTRY 1425e: names and donor links use the private display list (fails closed)
  await noVercelSave();
  const { matched, totalDonated, totalContractValue, totalContracts, totalFrameworkPlaces } = await loadMatched();

  return (
    <OpenGovShell pageStamp="Donations">
      <BackLink fallbackHref="/transparency/donations" label="← Back" className="no-hover-scale" style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', marginTop: '-6%', marginBottom: '12px', color: INK, textDecoration: 'none', fontSize: 'clamp(18px, 2.2vw, 28px)', transform: 'rotate(-0.2deg)' }} />

      <header style={{ borderBottom: `1px solid ${INK_HAIRLINE}`, paddingBottom: '20px', marginBottom: '24px' }}>
        <p style={{ fontSize: '15px', textTransform: 'uppercase', letterSpacing: '0.3em', marginBottom: '12px' }}>
          Cross reference · Contractors who fund the parties choosing them
        </p>
        <h1 style={{ fontFamily: 'var(--font-special-elite), monospace', fontSize: 'clamp(28px, 4vw, 46px)', fontWeight: 'bold', letterSpacing: '-0.02em', marginBottom: '12px', lineHeight: 1.15 }}>
          UK government contractors who donate to UK political parties
        </h1>
        {/* T1-MOB batch 1 (Cowork 13 Nov 2026, ENTRY 8): on phones the introduction after its first sentence folds; from 768px
            the fold is not there and it reads as one paragraph, as before. A div, not a p, as the fold is a details element. */}
        <div style={{ fontSize: '15px', lineHeight: 1.7, marginTop: '8px', maxWidth: '60ch' }}>
          {matched.length} companies appear on both the government contracts records (Find a Tender) and the Electoral Commission donations register with the same Companies House number.{' '}
          <SubFold label="Their totals and how they are matched">
          Between them they hold {totalContracts.toLocaleString()} public sector contracts worth &pound;{Math.round(totalContractValue).toLocaleString()} where a value is published{totalFrameworkPlaces ? <>, and {totalFrameworkPlaces} framework place{totalFrameworkPlaces === 1 ? '' : 's'} (not added in: a framework&rsquo;s value is potential value, not spending)</> : null}, and have given &pound;{Math.round(totalDonated).toLocaleString()} in declared political donations. The largest donors among them are listed first. Records are matched by Companies House number only, never by name, and donations from individuals are left out. A company is missed when either register gives no number for it, and subsidiaries are listed under their own numbers.
          </SubFold>
        </div>
      </header>

      <section style={{ marginBottom: '32px' }}>
        <h2 style={sectionH2}>Matched companies · ranked by political donations</h2>
        {/* T1-MOB batch 1 (Cowork 13 Nov 2026, ENTRY 8): on tablets (768 to 1,023px) the seven columns did not fit (the ranking
            column showed only "Dor"); each company is a card with every figure labelled, so nothing is cut off or scrolls
            sideways. Phones and desktop as before. */}
        <style dangerouslySetInnerHTML={{ __html: `@media (min-width: 768px) and (max-width: 1023.98px) { .gc-t thead { display: none; } .gc-t, .gc-t > tbody { display: block; width: 100%; } .gc-t > tbody > tr { display: block; padding: 10px 8px; } .gc-t > tbody > tr > td:empty { display: none; } .gc-t > tbody > tr > td { display: block; padding: 2px 0 !important; text-align: left !important; white-space: normal !important; border-left: none; } .gc-t > tbody > tr > td:nth-child(1)::before { content: '#'; font-weight: bold; } .gc-t > tbody > tr > td:nth-child(3)::before { content: 'Contracts: '; font-weight: bold; } .gc-t > tbody > tr > td:nth-child(4)::before { content: 'Contract value: '; font-weight: bold; } .gc-t > tbody > tr > td:nth-child(5)::before { content: 'Frameworks: '; font-weight: bold; } .gc-t > tbody > tr > td:nth-child(6)::before { content: 'Donations: '; font-weight: bold; } .gc-t > tbody > tr > td:nth-child(7)::before { content: 'Political giving: '; font-weight: bold; } }` }} />
        <div>
        <ShowAll id="contractors-matched" first={3} count={(matched).length}>
        <table className="gc-t" style={tableStyle}>
          <thead>
            <tr style={{ borderBottom: `2px solid ${INK}`, textAlign: 'left' }}>
              <th style={{ padding: '8px 6px' }}>#</th>
              <th style={{ padding: '8px 6px' }}>Company</th>
              <th style={{ padding: '8px 6px', textAlign: 'right' }}>Contracts</th>
              <th style={{ padding: '8px 6px', textAlign: 'right' }}>Contract value</th>
              <th style={{ padding: '8px 6px', textAlign: 'right' }}>Frameworks</th>
              <th style={{ padding: '8px 6px', textAlign: 'right' }}>Donations</th>
              <th style={{ padding: '8px 6px', textAlign: 'right' }}>Political giving</th>
            </tr>
          </thead>
          <tbody>
            {matched.map((m, i) => (
              <tr key={m.norm} style={{ borderBottom: `1px solid ${INK_HAIRLINE}` }}>
                <td style={{ padding: '6px' }}>{i + 1}</td>
                <td style={{ padding: '6px' }}>
                  {donorPageSlug(m.displayName) ? <Link href={`/donors/${donorPageSlug(m.displayName)}`} style={{ color: ACCENT, textDecoration: 'underline', fontWeight: 'bold' }}>{donorDisplayName(m.displayName)}</Link> : <>{donorDisplayName(m.displayName)}</>}
                </td>
                <td style={{ padding: '6px', textAlign: 'right', fontFamily: 'monospace' }}>{m.contracts}</td>
                <td style={{ padding: '6px', textAlign: 'right', fontFamily: 'monospace' }}>£{Math.round(m.contractValue).toLocaleString()}</td>
                <td style={{ padding: '6px', textAlign: 'right', fontFamily: 'monospace' }}>{m.frameworkPlaces || ''}</td>
                <td style={{ padding: '6px', textAlign: 'right', fontFamily: 'monospace' }}>{m.donations}</td>
                <td style={{ padding: '6px', textAlign: 'right', fontFamily: 'monospace', fontWeight: 'bold' }}>£{Math.round(m.donated).toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
        </ShowAll>
        </div>
      </section>

      <section style={{ background: CREAM, padding: '12px 14px', fontSize: '15px', lineHeight: 1.6, marginBottom: '24px' }}>
        {/* T1-MOB batch 1: on phones the caveat folds under its own title; from 768px as before. */}
        <SubFold label="What this list isn’t">
        <strong>What this list isn&rsquo;t.</strong> A company appearing on both registers does not mean its contracts were obtained as a result of its donations. What the list does show is the firms that both supply the public sector and give to political parties, with the totals from each register, so the overlap can be seen in one place.
        </SubFold>
      </section>

      {/* Phones: 3 companies first and the sources folded (step 5, 10 Nov 2026: page length). */}
      <SubFold label="How companies are matched">
      <p style={{ fontSize: '15px', color: '#14100d', opacity: 1 }}>
        Match rule: the supplier&rsquo;s Companies House number on Find a Tender equals the donor&rsquo;s on the Electoral Commission register; a contract counts only when its notices give one number for that supplier. Counting: Find a Tender publishes several notices for one contract (an award, its contract details, later changes); each contract is counted once at its latest value. Frameworks are counted as places, not added to the contract value: a framework&rsquo;s value is the most that every supplier on it could be paid, potential value, not spending.
      </p>
      </SubFold>
      {/* Cowork ENTRY 410 (owner, 20 Nov 2026) and the ENTRY 423 follow up: the sources the date line and the matching
          note named, only in the Sources fold. */}
      <PageSources sources={[
        { label: 'Find a Tender (OCDS)', href: 'https://www.find-tender.service.gov.uk/' },
        { label: 'Donations: the Electoral Commission\u2019s register of donations', href: EC_DONATIONS_SEARCH },
      ]} />
      <LastUpdated sourceKey="government_contracts" />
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
