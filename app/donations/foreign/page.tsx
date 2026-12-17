// /donations/foreign — political donations declared from outside the
// United Kingdom, aggregated by donor country.
//
// Hidden-in-plain-sight: each EC record carries an addr_country, but
// nobody pivots that column. Searching by country requires reading the
// register one row at a time. UK political parties and parliamentary
// donees take material money from Qatar, Saudi Arabia, UAE, Bermuda,
// the US and elsewhere; this page assembles the picture in one view.
//
// "Foreign" here means address country recorded by the EC. The EC
// already filters out impermissible sources, so every entry below is
// legally permissible — most via UK-resident donors holding foreign
// addresses, or UK-registered companies whose registered office sits
// abroad. That is not the same as illegal foreign interference. The
// pattern remains politically interesting.

import { noVercelSave } from '@/lib/vercel-no-save';
import NoJsPager from '@/app/components/NoJsPager';
import type { Metadata } from 'next';
import { unstable_cache } from 'next/cache';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import OpenGovShell from '../../components/OpenGovShell';
import BackLink from '../../components/BackLink';
import { fmtDate } from '@/lib/lobbying';
import { donorPageSlug } from '@/lib/donor-slug';
import { donorDisplayName } from '@/lib/donor-display-overrides'; // ENTRY 1425e: private donor display list
import { loadDonorDisplayOverrides } from '@/lib/donor-display-overrides-load';
import { keptOnly } from '@/lib/donation-kept';
import { readNotKeptRows } from '@/lib/donation-not-kept-rows';
import { tableTags } from '@/lib/source-tags';

export const revalidate = false; // A16: rebuilt only when its data changes (tags on every read), or on a deploy

export const metadata: Metadata = {
  title: { absolute: 'Political donations from abroad: UK money map by country' },
  description:
    'Every UK political donation declared from outside the United Kingdom, grouped by donor country, with the parties and parliamentary recipients they funded.',
  alternates: { canonical: '/donations/foreign' },
};

const INK = '#14100d';
const INK_HAIRLINE = 'rgba(20,16,13,0.25)';
const CREAM = '#ebe5d8';
const ACCENT = '#7a1612';

const UK_EQUIVALENTS = new Set([
  'United Kingdom', 'UK', 'GB', 'Great Britain',
  'England', 'Scotland', 'Wales', 'Northern Ireland',
]);

type Row = {
  id: number;
  donor_name: string | null;
  donor_type: string | null;
  recipient_name: string | null;
  recipient_type: string | null;
  addr_country: string | null;
  amount: number | null;
  accepted_date: string | null;
};

const UK_LIST = Array.from(UK_EQUIVALENTS).map((c) => `"${c}"`).join(',');

// Country totals come from the view foreign_donations_by_country (migration 2026-10-16j); the
// page used to page every donation through the API, unordered, taking 12 seconds (audit X11).
const loadForeign = unstable_cache(
  async () => {
    const { data: cRows, error: cErr } = await supabase
      .from('foreign_donations_by_country')
      .select('country, total, donations, top_donor, top_amount')
      .order('total', { ascending: false })
      .limit(1000);
    if (cErr) throw new Error(`foreign_donations_by_country: ${cErr.message}`);
    // ENTRY 1425 (owner approved): the view adds up every row, including donations the recipient did not keep
    // (lib/donation-kept.ts). The view is left as it is; those rows (a small read) are taken off each country here.
    const notKeptByCountry = new Map<string, { total: number; count: number }>();
    for (const r of await readNotKeptRows()) {
      const c = (r.addr_country ?? '').trim();
      if (!c || UK_EQUIVALENTS.has(c)) continue;
      const ex = notKeptByCountry.get(c) ?? { total: 0, count: 0 };
      ex.total += Number(r.amount) || 0;
      ex.count += 1;
      notKeptByCountry.set(c, ex);
    }
    const countries = (cRows || []).map((r) => {
      const off = notKeptByCountry.get(r.country as string) ?? { total: 0, count: 0 };
      return { country: r.country as string, total: Number(r.total) - off.total, count: Number(r.donations) - off.count, topDonor: (r.top_donor as string) || '', topAmount: Number(r.top_amount || 0) };
    }).filter((c) => c.count > 0).sort((a, b) => b.total - a.total);
    const foreignCount = countries.reduce((s, c) => s + c.count, 0);
    const totalAll = countries.reduce((s, c) => s + c.total, 0);
    const { data: top, error: tErr } = await keptOnly(supabase
      .from('political_donations')
      .select('id, donor_name, donor_type, recipient_name, recipient_type, addr_country, amount, accepted_date')
      .not('addr_country', 'is', null)
      .neq('addr_country', '')
      .not('addr_country', 'in', `(${UK_LIST})`))
      .order('amount', { ascending: false, nullsFirst: false })
      .order('id')
      .limit(40);
    if (tErr) throw new Error(`political_donations: ${tErr.message}`);
    const topSingle = (top || []) as Row[];
    return { foreignCount, totalAll, countries, topSingle };
  },
  ['foreign-donations-v3'], // v3: kept donations only (ENTRY 1425)
  { revalidate: false, tags: tableTags('political_donations') }, // A16: refreshed when the donations sync changed rows
);

export default async function ForeignDonationsPage() {
  await loadDonorDisplayOverrides(); // ENTRY 1425e: names and donor links use the private display list (fails closed)
  await noVercelSave();
  const { foreignCount, totalAll, countries, topSingle } = await loadForeign();

  return (
    <OpenGovShell>
      <BackLink fallbackHref="/transparency/donations" label="← Back" className="no-hover-scale" style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', marginTop: '-6%', marginBottom: '12px', color: INK, textDecoration: 'none', fontSize: 'clamp(18px, 2.2vw, 28px)', transform: 'rotate(-0.2deg)' }} />

      <header style={{ borderBottom: `1px solid ${INK_HAIRLINE}`, paddingBottom: '20px', marginBottom: '24px' }}>
        <p style={{ fontSize: '15px', textTransform: 'uppercase', letterSpacing: '0.3em', marginBottom: '12px' }}>
          Money map · Donations from foreign addresses
        </p>
        <h1 style={{ fontFamily: 'var(--font-special-elite), monospace', fontSize: 'clamp(28px, 4vw, 46px)', fontWeight: 'bold', letterSpacing: '-0.02em', marginBottom: '12px', lineHeight: 1.15 }}>
          Donations to UK politics from abroad
        </h1>
        <p style={{ fontSize: '15px', lineHeight: 1.7, marginTop: '8px', maxWidth: '60ch' }}>
          The Electoral Commission records the address country of every donor. {foreignCount} declared donations carry a country outside the UK, totalling £{Math.round(totalAll).toLocaleString()} across {countries.length} different jurisdictions. An overseas address does not by itself make a donation impermissible: the Electoral Commission decides which donors are permissible. The table shows where declared donors' addresses are.
        </p>
      </header>

      <section style={{ marginBottom: '32px' }}>
        <h2 style={sectionH2}>By country · {countries.length}</h2>
        {/* Phones: the first 3 of each table (step 5, 10 Nov 2026: page length). */}
        <NoJsPager id="foreig-0" first={3} count={(countries).length} rows="> tbody > tr" size={25}>
        <table style={tableStyle}>
          <thead>
            <tr style={{ borderBottom: `2px solid ${INK}`, textAlign: 'left' }}>
              <th style={{ padding: '8px 6px' }}>#</th>
              <th style={{ padding: '8px 6px' }}>Country</th>
              <th style={{ padding: '8px 6px', textAlign: 'right' }}>Total</th>
              <th style={{ padding: '8px 6px', textAlign: 'right' }}>Donations</th>
              <th style={{ padding: '8px 6px' }}>Largest single donor</th>
            </tr>
          </thead>
          <tbody>
            {countries.map((c, i) => (
              <tr key={c.country} style={{ borderBottom: `1px solid ${INK_HAIRLINE}` }}>
                <td style={{ padding: '6px' }}>{i + 1}</td>
                <td style={{ padding: '6px' }}><strong>{c.country}</strong></td>
                <td style={{ padding: '6px', textAlign: 'right', fontWeight: 'bold', fontFamily: 'monospace' }}>£{Math.round(c.total).toLocaleString()}</td>
                <td style={{ padding: '6px', textAlign: 'right', fontFamily: 'monospace' }}>{c.count}</td>
                <td style={{ padding: '6px', fontSize: '15px' }}>
                  {c.topDonor ? (
                    donorPageSlug(c.topDonor) ? <Link href={`/donors/${donorPageSlug(c.topDonor)}`} style={{ color: ACCENT, textDecoration: 'underline' }}>{donorDisplayName(c.topDonor)}</Link> : <>{donorDisplayName(c.topDonor)}</>
                  ) : <span ></span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        </NoJsPager>
      </section>

      <section>
        <h2 style={sectionH2}>Largest single donations from foreign addresses</h2>
        <NoJsPager id="foreig-1" first={3} count={(topSingle).length} rows="> tbody > tr" size={25}>
        <table style={tableStyle}>
          <thead>
            <tr style={{ borderBottom: `2px solid ${INK}`, textAlign: 'left' }}>
              <th style={{ padding: '8px 6px' }}>Donor</th>
              <th style={{ padding: '8px 6px' }}>Country</th>
              <th style={{ padding: '8px 6px' }}>Recipient</th>
              <th style={{ padding: '8px 6px' }}>Accepted</th>
              <th style={{ padding: '8px 6px', textAlign: 'right' }}>Amount</th>
            </tr>
          </thead>
          <tbody>
            {topSingle.map((r) => (
              <tr key={r.id} style={{ borderBottom: `1px solid ${INK_HAIRLINE}` }}>
                <td style={{ padding: '6px' }}>
                  {r.donor_name ? (
                    donorPageSlug(r.donor_name) ? <Link href={`/donors/${donorPageSlug(r.donor_name)}`} style={{ color: ACCENT, textDecoration: 'underline' }}>{donorDisplayName(r.donor_name)}</Link> : <>{donorDisplayName(r.donor_name)}</>
                  ) : <span >(unknown)</span>}
                </td>
                <td style={{ padding: '6px', fontSize: '15px' }}>{r.addr_country}</td>
                <td style={{ padding: '6px', fontSize: '15px' }}>{r.recipient_name || ''}</td>
                <td style={{ padding: '6px', fontSize: '15px', fontFamily: 'monospace' }}>{fmtDate(r.accepted_date ?? null)}</td>
                <td style={{ padding: '6px', textAlign: 'right', fontFamily: 'monospace', fontWeight: 'bold' }}>£{Math.round(Number(r.amount || 0)).toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
        </NoJsPager>
      </section>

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
