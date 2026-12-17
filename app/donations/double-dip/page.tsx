// /donations/double-dip — MPs paid by an entity that ALSO donates
// to them politically.
//
// This is the sharpest hidden-in-plain-sight pattern on the site:
// the same body shows up on both the MP's Register of Interests
// (personal employment income) AND the Electoral Commission
// donations register (gift to the MP, their local association, or
// their leadership bid). Both legal, both declared, both filed in
// completely separate places. Reading them side-by-side requires a
// custom join nobody performs. This page does that join.
//
// Match rule: extract the payer name from the Register of
// Interests entry (everything before the first comma or opening
// parenthesis; that's the bare entity name without address or
// description) and compare exact case-insensitive against the EC
// donations register donor name. Deliberately conservative — misses
// trading-name variations, subsidiary chains and rebrands.

import { noVercelSave } from '@/lib/vercel-no-save';
import type { Metadata } from 'next';
import { DONATIONS_TAG } from '@/lib/page-reads';
import { unstable_cache } from 'next/cache';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import OpenGovShell from '../../components/OpenGovShell';
import BackLink from '../../components/BackLink';
import { donorPageSlug } from '@/lib/donor-slug';
import { donorDisplayName } from '@/lib/donor-display-overrides'; // ENTRY 1425e: private donor display list
import { loadDonorDisplayOverrides } from '@/lib/donor-display-overrides-load';
import { displayMpName } from '@/lib/mp-name';
import { readAll, readAllById } from '@/lib/read-all';
import { keptOnly } from '@/lib/donation-kept'; // ENTRY 1425: donations the recipient did not keep are not counted
import { recipientIsMp, stripHonorific } from '@/lib/mp-recipient-match';
import { tableTags } from '@/lib/source-tags';
import { SubFold } from '../../components/PhoneFolds';

// T1-MEM A2 (owner approved 15 Nov 2026, COWORK-TO-T1 ENTRY 116 and 126): served from Vercel's cache for a day (it
// was force-dynamic: rendered on every visit). The heavy read below stays in the shared data cache for a day, now also
// tagged political-donations so the donations sync and sweep refresh it when they write; builds reuse that cached copy.
export const revalidate = false; // A16: rebuilt only when its data changes (tags on every read), or on a deploy

export const metadata: Metadata = {
  title: { absolute: 'Double dip: UK MPs paid as income and as donations' },
  description:
    'Every UK MP whose Register of Interests employment entry names a payer that is also on the Electoral Commission register as a donor to the same MP.',
  alternates: { canonical: '/donations/double-dip' },
};

const INK = '#14100d';
const INK_HAIRLINE = 'rgba(20,16,13,0.25)';
const CREAM = '#ebe5d8';
const ACCENT = '#7a1612';

// Pull the entity name out of a free-text Register of Interests
// "Payer: X" string. Strip anything from the first opening
// parenthesis or comma onwards — that's the address or descriptor
// the EC donor field doesn't have.
function extractPayerName(s: string): string | null {
  const m = s.match(/Payer:\s*([^\r\n]+)/);
  if (!m) return null;
  return m[1].split(/\s+\(/)[0].split(',')[0].trim();
}
function norm(s: string): string {
  return s.toUpperCase().replace(/\s+/g, ' ').trim();
}

type InterestRow = { member_id: number; interest_text: string };
type DonationRow = { id: number; donor_name: string | null; recipient_name: string | null; amount: number | null };

async function fetchEmploymentPayers(): Promise<Map<number, Map<string, { display: string; appearances: number }>>> {
  // Every row in a stable order, failing loudly (24 Oct 2026, report 36): lib/read-all.ts. The loop it replaces paged
  // with no order and stopped quietly on an error.
  const out = new Map<number, Map<string, { display: string; appearances: number }>>();
  const interests = await readAll<InterestRow>(() => supabase.from('mp_registered_interests'), {
    columns: 'id, member_id, interest_text',
    filter: (q) => q.eq('category_name', '1. Employment and earnings'),
    orderBy: 'id',
    label: '/donations/double-dip interests',
  });
  for (const r of interests) {
    const payer = extractPayerName(r.interest_text || '');
    if (!payer || payer.length < 3) continue;
    const n = norm(payer);
    if (!out.has(r.member_id)) out.set(r.member_id, new Map());
    const inner = out.get(r.member_id)!;
    const ex = inner.get(n) ?? { display: payer, appearances: 0 };
    ex.appearances += 1;
    inner.set(n, ex);
  }
  return out;
}

async function fetchAllDonations(): Promise<DonationRow[]> {
  // Every row in a stable order, failing loudly (24 Oct 2026, report 36): lib/read-all.ts. The loop it replaces paged
  // with no order and stopped quietly on an error.
  // Keyset paging (ENTRY 166): the same rows in the same order (id), each page reading only its own rows.
  return readAllById<DonationRow>(() => supabase.from('political_donations'), {
    columns: 'id, donor_name, recipient_name, amount',
    filter: (q) => keptOnly(q.not('donor_name', 'is', null)),
    label: '/donations/double-dip donations',
  });
}

// The join pages the donations register and the interests table and matches in
// JS. The confirmed pairings are few, so cache the result for a day rather than
// recompute on every request.
const loadMatches = unstable_cache(
  async () => {
  const [payerByMp, allDonations, mpsRes] = await Promise.all([
    fetchEmploymentPayers(),
    fetchAllDonations(),
    supabase.from('mps').select('member_id, display_name').eq('current_member', true),
  ]);
  // F01: a failed MP read throws, so the cache keeps its last good version instead of storing no pairings.
  if (mpsRes.error) throw new Error(`/donations/double-dip mps: ${mpsRes.error.message}`);
  const mpById = new Map<number, { member_id: number; display_name: string | null }>();
  for (const m of (mpsRes.data || []) as Array<{ member_id: number; display_name: string | null }>) {
    mpById.set(m.member_id, m);
  }

  // Build a normalised-donor → donation list index from the single
  // donations fetch. Avoids per-MP-per-payer round trips.
  const donationsByNormDonor = new Map<string, DonationRow[]>();
  for (const d of allDonations) {
    if (!d.donor_name) continue;
    const n = norm(d.donor_name);
    if (!donationsByNormDonor.has(n)) donationsByNormDonor.set(n, []);
    donationsByNormDonor.get(n)!.push(d);
  }

  // Confirmed pairings: MP names payer X on Register of Interests AND
  // EC register shows donor with same normalised name giving to a
  // recipient that contains both MP's first AND last names.
  type Match = { memberId: number; mpName: string; payerDisplay: string; donorName: string; donorSlug: string | null; donationCount: number; donatedTotal: number; payerAppearances: number };
  const matches: Match[] = [];
  for (const [memberId, payerMap] of payerByMp) {
    const mp = mpById.get(memberId);
    if (!mp || !mp.display_name) continue;
    // F01 (ENTRY 134, owner approved 15 Nov 2026): the MP's name and the recipient test are the Donations tab's
    // (app/api/mps/[id]/donations/route.ts): honorifics off, then lib/mp-recipient-match.ts recipientIsMp (whole words,
    // the last name exactly, a first name or a longer form of it). The old test kept "Rt Hon" or "Dr" as the first name and
    // matched substrings ("dan" in "Jordan").
    const mpKey = stripHonorific(mp.display_name);
    const mpFirst = mpKey.split(/\s+/)[0]?.toLowerCase() ?? '';
    const mpLast = mpKey.split(/\s+/).slice(-1)[0]?.toLowerCase() ?? '';
    for (const [normPayer, payerInfo] of payerMap) {
      const donations = donationsByNormDonor.get(normPayer);
      if (!donations || donations.length === 0) continue;
      const matched = donations.filter((d) => recipientIsMp(d.recipient_name, mpFirst, mpLast));
      if (matched.length === 0) continue;
      const matchedTotal = matched.reduce((s, d) => s + Number(d.amount || 0), 0);
      matches.push({
        memberId,
        mpName: displayMpName(mp.display_name),
        payerDisplay: payerInfo.display,
        donorName: donations[0].donor_name!,
        // The donor's page, only when /donors/<slug> can find this donor (lib/donor-slug.ts); otherwise plain text.
        donorSlug: donorPageSlug(donations[0].donor_name!),
        donationCount: matched.length,
        donatedTotal: matchedTotal,
        payerAppearances: payerInfo.appearances,
      });
    }
  }
  matches.sort((a, b) => b.donatedTotal - a.donatedTotal);
    return { matches };
  },
  ['double-dip-matches-v3'], // v2: F01's matching (ENTRY 134), so the old result is not served; v3: kept donations only (ENTRY 1425)
  { revalidate: false, tags: [DONATIONS_TAG, ...tableTags('mp_registered_interests', 'mps')] },
);

export default async function DoubleDipPage() {
  await loadDonorDisplayOverrides(); // ENTRY 1425e: names and donor links use the private display list (fails closed)
  await noVercelSave();
  const { matches } = await loadMatches();

  return (
    <OpenGovShell pageStamp="Donations">
      <BackLink fallbackHref="/transparency/donations" label="← Back" className="no-hover-scale" style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', marginTop: '-6%', marginBottom: '12px', color: INK, textDecoration: 'none', fontSize: 'clamp(18px, 2.2vw, 28px)', transform: 'rotate(-0.2deg)' }} />

      <header style={{ borderBottom: `1px solid ${INK_HAIRLINE}`, paddingBottom: '20px', marginBottom: '24px' }}>
        <p style={{ fontSize: '15px', textTransform: 'uppercase', letterSpacing: '0.3em', marginBottom: '12px' }}>
          Pattern across registers · MPs paid twice from the same source
        </p>
        <h1 style={{ fontFamily: 'var(--font-special-elite), monospace', fontSize: 'clamp(28px, 4vw, 46px)', fontWeight: 'bold', letterSpacing: '-0.02em', marginBottom: '12px', lineHeight: 1.15 }}>
          Double dipping: MPs paid both as employees and as donors
        </h1>
        <p style={{ fontSize: '15px', lineHeight: 1.7, marginTop: '8px', maxWidth: '60ch' }}>
          {matches.length} confirmed pairings where an MP names an entity on their Register of Interests employment and earnings entry that also appears on the Electoral Commission donations register as a donor to that same MP. Both registers are public. Reading them side by side was not possible before this list. The match rule is deliberately conservative (an exact entity name, ignoring case), so the list misses subsidiary chains and trading variants. Every pairing below is a direct overlap with the same entity.
        </p>
      </header>

      <section style={{ marginBottom: '32px' }}>
        <h2 style={sectionH2}>Confirmed pairings</h2>
        <table style={tableStyle}>
          <thead>
            <tr style={{ borderBottom: `2px solid ${INK}`, textAlign: 'left' }}>
              <th style={{ padding: '8px 6px' }}>#</th>
              <th style={{ padding: '8px 6px' }}>MP</th>
              <th style={{ padding: '8px 6px' }}>Entity (paying twice)</th>
              <th style={{ padding: '8px 6px', textAlign: 'right' }}>Donations to MP</th>
              <th style={{ padding: '8px 6px', textAlign: 'right' }}>Total donated</th>
            </tr>
          </thead>
          <tbody>
            {matches.map((m, i) => (
              <tr key={`${m.memberId}-${m.donorName}`} style={{ borderBottom: `1px solid ${INK_HAIRLINE}` }}>
                <td style={{ padding: '6px' }}>{i + 1}</td>
                <td style={{ padding: '6px' }}>
                  <Link href={`/mps/${m.memberId}`} style={{ color: ACCENT, textDecoration: 'underline', fontWeight: 'bold' }}>{m.mpName}</Link>
                </td>
                <td style={{ padding: '6px' }}>
                  {m.donorSlug ? <Link href={`/donors/${m.donorSlug}`} style={{ color: ACCENT, textDecoration: 'underline' }}>{donorDisplayName(m.donorName)}</Link> : donorDisplayName(m.donorName)}
                  {m.payerAppearances > 1 && <span style={{ fontSize: '15px', marginLeft: '6px' }}>· {m.payerAppearances} entries</span>}
                </td>
                <td style={{ padding: '6px', textAlign: 'right', fontFamily: 'monospace' }}>{m.donationCount}</td>
                <td style={{ padding: '6px', textAlign: 'right', fontFamily: 'monospace', fontWeight: 'bold', color: INK }}>£{Math.round(m.donatedTotal).toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {/* On phones this note folds (ENTRY 141 N5: the page was 2,565px at 320); from 768px up as before. */}
      <SubFold label="What this list isn’t">
      <section style={{ background: CREAM, padding: '12px 14px', fontSize: '15px', lineHeight: 1.6, marginBottom: '24px' }}>
        <strong>What this list isn&rsquo;t.</strong> A pairing of this kind is not in itself a rule breach. UK MPs are legally allowed to take outside employment income and accept political donations from the same body provided both are declared on their respective registers. What the list shows is the small number of cases where the public has been told the same fact twice in two different places without ever being shown the overlap. The interpretation belongs to the reader.
      </section>
      </SubFold>

      <p style={{ fontSize: '15px' }}>
        Sources: parliament.uk Register of Members&rsquo; Financial Interests (category 1. Employment and earnings) matched against the Electoral Commission donations register. Payer name extracted from the Register entry by taking everything before the first comma or opening parenthesis. Matching a donation to an MP requires the EC recipient_name to include both the MP&rsquo;s first and last name.
      </p>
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
