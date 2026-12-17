// /donations/leadership-contests — donations declared to candidates
// while they were standing for a UK party leadership position.
//
// Hidden-in-plain-sight: every EC record carries a position_standing_for
// column. Leadership races are won partly on money, and the donations
// log records exactly who wrote which cheque into which contest. The
// official EC search interface doesn't pivot by this column. This
// page assembles each contest into a single league table.

import { noVercelSave } from '@/lib/vercel-no-save';
import NoJsPager, { NoJsFold } from '@/app/components/NoJsPager';
import { phoneUpTo } from '@/lib/breakpoints';
import type { Metadata } from 'next';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import OpenGovShell from '../../components/OpenGovShell';
import BackLink from '../../components/BackLink';
import { donorPageSlug } from '@/lib/donor-slug';
import { donorDisplayName } from '@/lib/donor-display-overrides'; // ENTRY 1425e: private donor display list
import { loadDonorDisplayOverrides } from '@/lib/donor-display-overrides-load';
import { readAll } from '@/lib/read-all';
import { keptOnly } from '@/lib/donation-kept'; // ENTRY 1425: donations the recipient did not keep are not counted
import AboutThisData from '@/app/components/AboutThisData';
import { tagged } from '@/lib/tagged-read';
import { tableTags } from '@/lib/source-tags';

export const revalidate = false; // A16: rebuilt only when its data changes (tags on every read), or on a deploy

export const metadata: Metadata = {
  title: 'UK party leadership contest donations: who paid',
  description:
    'Every declared donation to a UK political party leadership candidate while they were standing for the leadership. Grouped by contest and ranked by donor.',
  alternates: { canonical: '/donations/leadership-contests' },
};

const INK = '#14100d';
const INK_HAIRLINE = 'rgba(20,16,13,0.25)';
const CREAM = '#ebe5d8';
const ACCENT = '#7a1612';

// Normalise the free-text position field into clean contest buckets.
// The EC dataset spells "Labour Leadership", "Leadership of the
// Labour Party", "Labour Party Leadership" etc as separate values.
function bucketContest(raw: string | null): string {
  if (!raw) return 'Other';
  const t = raw.toLowerCase();
  if (t.includes('labour')) {
    if (t.includes('deputy')) return 'Labour deputy leadership';
    if (t.includes('scottish')) return 'Scottish Labour leadership';
    return 'Labour leadership';
  }
  if (t.includes('conservative') || t.includes('tory')) {
    return 'Conservative leadership';
  }
  if (t.includes('liberal democrat') || t.includes('lib dem')) {
    return 'Liberal Democrat leadership';
  }
  if (t.includes('mayor')) return 'Mayoralty';
  if (t.includes('parliament') || t.includes('ppc')) return 'Parliamentary candidacy';
  if (t.includes('european parliament') || t.includes('mep')) return 'MEP candidacy';
  return 'Other';
}

type Row = {
  id: number;
  donor_name: string | null;
  recipient_name: string | null;
  amount: number | null;
  accepted_date: string | null;
  position_standing_for: string | null;
};

export default async function LeadershipContestsPage() {
  await loadDonorDisplayOverrides(); // ENTRY 1425e: names and donor links use the private display list (fails closed)
  await noVercelSave();
  // Every row in a stable order, failing loudly (24 Oct 2026, report 36): lib/read-all.ts. The loop it replaces stopped
  // quietly on an error (showing partial figures) and was ordered only by a column with ties.
  const rows = await tagged(['ra:app/donations/leadership-contests/page.tsx:2438bd9b18-kept'], tableTags('political_donations'), () => readAll<Row>(() => supabase.from('political_donations'), {
    columns: 'id, donor_name, recipient_name, amount, accepted_date, position_standing_for',
    filter: (q) => keptOnly(q.not('position_standing_for', 'is', null).neq('position_standing_for', '')),
    orderBy: [{ column: 'accepted_date', ascending: false }, { column: 'id' }],
    label: '/donations/leadership-contests',
  }));

  // Bucket by normalised contest, then by candidate inside that bucket
  type CandidateAgg = { candidate: string; total: number; count: number; topDonor: string; topAmount: number; year: string };
  type ContestAgg = { contest: string; total: number; count: number; candidates: Map<string, CandidateAgg> };
  const byContest = new Map<string, ContestAgg>();
  for (const r of rows) {
    const bucket = bucketContest(r.position_standing_for);
    const c = byContest.get(bucket) ?? { contest: bucket, total: 0, count: 0, candidates: new Map() };
    const amt = Number(r.amount || 0);
    c.total += amt;
    c.count += 1;
    const cand = (r.recipient_name || '(unknown)').trim();
    const year = (r.accepted_date || '').slice(0, 4) || '';
    const ex = c.candidates.get(cand) ?? { candidate: cand, total: 0, count: 0, topDonor: '', topAmount: 0, year };
    ex.total += amt;
    ex.count += 1;
    if (amt > ex.topAmount && r.donor_name) {
      ex.topAmount = amt;
      ex.topDonor = r.donor_name;
    }
    // Track latest year per candidate for context
    if (year > ex.year) ex.year = year;
    c.candidates.set(cand, ex);
    byContest.set(bucket, c);
  }

  const orderedContests = Array.from(byContest.values())
    .filter((c) => c.contest !== 'Other')
    .sort((a, b) => b.total - a.total);

  // Top 30 individual leadership donations across all contests
  const top30 = [...rows]
    .filter((r) => bucketContest(r.position_standing_for).match(/leadership|mayor/i))
    .sort((a, b) => Number(b.amount || 0) - Number(a.amount || 0))
    .slice(0, 30);

  const totalAll = rows.reduce((s, r) => s + Number(r.amount || 0), 0);

  // Each donor page linked once on the page, the first time the donor appears (T1-5x, owner 10 Nov 2026).
  const linkedDonors = new Set<string>();
  const linkOnce = (slug: string | null | undefined) => !!slug && !linkedDonors.has(slug) && !!linkedDonors.add(slug);
  return (
    <OpenGovShell>
      <BackLink fallbackHref="/transparency/donations" label="← Back" className="no-hover-scale" style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', marginTop: '-6%', marginBottom: '12px', color: INK, textDecoration: 'none', fontSize: 'clamp(18px, 2.2vw, 28px)', transform: 'rotate(-0.2deg)' }} />

      <header style={{ borderBottom: `1px solid ${INK_HAIRLINE}`, paddingBottom: '20px', marginBottom: '24px' }}>
        {/* T1-5x S8 (owner, 10 Nov 2026): no kicker repeating the title. */}
        <h1 style={{ fontFamily: 'var(--font-special-elite), monospace', fontSize: 'clamp(28px, 4vw, 46px)', fontWeight: 'bold', letterSpacing: '-0.02em', marginBottom: '12px', lineHeight: 1.15 }}>
          Donations to UK party leadership candidates
        </h1>
        {/* The main action (UX3a, A6): the headline result. */}
        <p data-main-action style={{ fontSize: '15px', lineHeight: 1.7, marginTop: '8px', maxWidth: '60ch' }}>
          {rows.length} declared donations totalling &pound;{Math.round(totalAll).toLocaleString()} were given for a specific position the recipient was standing for.
        </p>
      </header>

      {/* T1-GUARD (owner approved 13 Nov 2026): up to 1,023px, where each contest is a fold, its donations and total are in
          the fold's label instead of beside the heading, so each heading takes one line less. Desktop unchanged. */}
      <style dangerouslySetInnerHTML={{ __html: `@media ${phoneUpTo(1023.98)} { .lc-count { display: none; } }` }} />
      {orderedContests.map((c, contestIndex) => {
        const candidates = Array.from(c.candidates.values()).sort((a, b) => b.total - a.total);
        return (
          <section key={c.contest} style={{ marginBottom: '32px' }}>
            <h2 style={sectionH2}>
              {c.contest} <span className="lc-count" style={{ fontSize: '15px', marginLeft: '8px' }}>{c.count} donations · &pound;{Math.round(c.total).toLocaleString()}</span>
            </h2>
            <NoJsFold id={`lcf-${contestIndex}`} always tablets label={`${candidates.length.toLocaleString('en-GB')} candidates · ${c.count} donations · £${Math.round(c.total).toLocaleString()}`}>
            <NoJsPager id={`lc-${c.contest}`.replace(/[^a-zA-Z0-9-]+/g, "-")} count={(candidates).length} rows="> tbody > tr" cards={[null, 'Year', 'Donations', 'Total raised', 'Largest donor']} title={1} size={15}>
            <table style={tableStyle}>
              <thead>
                <tr style={{ borderBottom: `2px solid ${INK}`, textAlign: 'left' }}>
                  <th style={{ padding: '8px 6px' }}>Candidate</th>
                  <th style={{ padding: '8px 6px' }}>Year</th>
                  <th style={{ padding: '8px 6px', textAlign: 'right' }}>Donations</th>
                  <th style={{ padding: '8px 6px', textAlign: 'right' }}>Total raised</th>
                  <th style={{ padding: '8px 6px' }}>Largest donor</th>
                </tr>
              </thead>
              <tbody>
                {candidates.map((cand) => (
                  <tr key={cand.candidate} style={{ borderBottom: `1px solid ${INK_HAIRLINE}` }}>
                    <td style={{ padding: '6px' }}><strong>{cand.candidate}</strong></td>
                    <td style={{ padding: '6px', fontFamily: 'monospace' }}>{cand.year}</td>
                    <td style={{ padding: '6px', textAlign: 'right', fontFamily: 'monospace' }}>{cand.count}</td>
                    <td style={{ padding: '6px', textAlign: 'right', fontFamily: 'monospace', fontWeight: 'bold' }}>£{Math.round(cand.total).toLocaleString()}</td>
                    <td style={{ padding: '6px', fontSize: '15px' }}>
                      {cand.topDonor ? (
                        linkOnce(donorPageSlug(cand.topDonor)) ? <Link href={`/donors/${donorPageSlug(cand.topDonor)}`} style={{ color: ACCENT, textDecoration: 'underline' }}>{donorDisplayName(cand.topDonor)}</Link> : <>{donorDisplayName(cand.topDonor)}</>
                      ) : <span ></span>}
                      {cand.topAmount > 0 && <span style={{ fontFamily: 'monospace', marginLeft: '6px' }}>£{Math.round(cand.topAmount).toLocaleString()}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </NoJsPager>
            </NoJsFold>
          </section>
        );
      })}

      <section>
        <h2 style={sectionH2}>Largest single leadership / mayoral donations</h2>
        {/* Folded on phones like each contest above (step 5, 10 Nov 2026). */}
        <NoJsFold id="lcf-top" always tablets label={`The ${top30.length.toLocaleString('en-GB')} largest`}>
        <NoJsPager id="leader-0" count={(top30).length} rows="> tbody > tr" size={15} cards={[null, 'To', 'For', 'Accepted', 'Amount']} title={1}>
        <table style={tableStyle}>
          <thead>
            <tr style={{ borderBottom: `2px solid ${INK}`, textAlign: 'left' }}>
              <th style={{ padding: '8px 6px' }}>Donor</th>
              <th style={{ padding: '8px 6px' }}>To</th>
              <th style={{ padding: '8px 6px' }}>For</th>
              <th style={{ padding: '8px 6px' }}>Accepted</th>
              <th style={{ padding: '8px 6px', textAlign: 'right' }}>Amount</th>
            </tr>
          </thead>
          <tbody>
            {top30.map((r) => (
              <tr key={r.id} style={{ borderBottom: `1px solid ${INK_HAIRLINE}` }}>
                <td style={{ padding: '6px', fontSize: '15px' }}>
                  {r.donor_name ? (
                    linkOnce(donorPageSlug(r.donor_name)) ? <Link href={`/donors/${donorPageSlug(r.donor_name)}`} style={{ color: ACCENT, textDecoration: 'underline' }}>{donorDisplayName(r.donor_name)}</Link> : <>{donorDisplayName(r.donor_name)}</>
                  ) : <span >(unknown)</span>}
                </td>
                <td style={{ padding: '6px', fontSize: '15px' }}>{r.recipient_name || ''}</td>
                <td style={{ padding: '6px', fontSize: '15px' }}>{r.position_standing_for}</td>
                <td style={{ padding: '6px', fontFamily: 'monospace', fontSize: '15px' }}>{r.accepted_date || ''}</td>
                <td style={{ padding: '6px', textAlign: 'right', fontFamily: 'monospace', fontWeight: 'bold' }}>£{Math.round(Number(r.amount || 0)).toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
        </NoJsPager>
        </NoJsFold>
      </section>

      {/* T1-5x S10 (owner, 10 Nov 2026): the intro is one line; the rest is here. */}
      <AboutThisData><p>Leadership contests in the two main parties dominate the total: the 2016 Owen Smith challenge to Jeremy Corbyn raised &pound;400k+ from a clearly identified donor list; the 2022 Conservative race after Boris Johnson&rsquo;s resignation funnelled a similar sum into the Truss and Sunak camps. These are the gifts the donor wrote into the contest itself, not generic party support.</p></AboutThisData>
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
