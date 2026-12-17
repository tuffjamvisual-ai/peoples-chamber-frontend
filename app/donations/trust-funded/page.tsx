// /donations/trust-funded — political donations declared as coming
// from a trust rather than a named individual.
//
// Hidden-in-plain-sight: every EC record carries trust_name and
// trust_creator_name columns, populated only when the donor is a
// trust. The EC's own search interface doesn't pivot by these. The
// political point: a trust separates the named donor on the public
// register from the beneficial source of the money. Some are
// historic bequests (a Victorian benefactor leaving money to a
// Liberal Club); others are modern opaque vehicles. The page makes
// no editorial claim about which is which — it just surfaces them.

import { noVercelSave } from '@/lib/vercel-no-save';
import NoJsPager, { NoJsFold } from '@/app/components/NoJsPager';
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
  title: 'UK political donations routed through trusts',
  description:
    'Political donations to UK parties and parliamentary recipients made through a trust, not a named person, grouped by trust with its creator and recipient.',
  alternates: { canonical: '/donations/trust-funded' },
};

const INK = '#14100d';
const INK_HAIRLINE = 'rgba(20,16,13,0.25)';
const CREAM = '#ebe5d8';
const ACCENT = '#7a1612';

type Row = {
  id: number;
  donor_name: string | null;
  recipient_name: string | null;
  recipient_type: string | null;
  trust_name: string | null;
  trust_creator_name: string | null;
  trust_creator_status: string | null;
  trust_created_date: string | null;
  amount: number | null;
  accepted_date: string | null;
};

export default async function TrustFundedPage() {
  await loadDonorDisplayOverrides(); // ENTRY 1425e: names and donor links use the private display list (fails closed)
  await noVercelSave();
  // Every row in a stable order, failing loudly (24 Oct 2026, report 36): lib/read-all.ts. The loop it replaces stopped
  // quietly on an error (showing partial figures) and was ordered only by a column with ties.
  const rows = await tagged(['ra:app/donations/trust-funded/page.tsx:a15c6ec40f-kept'], tableTags('political_donations'), () => readAll<Row>(() => supabase.from('political_donations'), {
    columns: 'id, donor_name, recipient_name, recipient_type, trust_name, trust_creator_name, trust_creator_status, trust_created_date, amount, accepted_date',
    filter: (q) => keptOnly(q.not('trust_name', 'is', null)),
    orderBy: [{ column: 'amount', ascending: false }, { column: 'id' }],
    label: '/donations/trust-funded',
  }));

  type Agg = { name: string; total: number; count: number; creator: string; recipients: Set<string>; earliest: string | null; latest: string | null };
  const byTrust = new Map<string, Agg>();
  for (const r of rows) {
    const n = (r.trust_name || '').trim();
    if (!n) continue;
    const ex = byTrust.get(n) ?? {
      name: n, total: 0, count: 0, creator: r.trust_creator_name || '', recipients: new Set<string>(),
      earliest: r.accepted_date, latest: r.accepted_date,
    };
    ex.total += Number(r.amount || 0);
    ex.count += 1;
    if (r.recipient_name) ex.recipients.add(r.recipient_name);
    if (r.accepted_date) {
      if (!ex.earliest || r.accepted_date < ex.earliest) ex.earliest = r.accepted_date;
      if (!ex.latest || r.accepted_date > ex.latest) ex.latest = r.accepted_date;
    }
    byTrust.set(n, ex);
  }
  const ranked = Array.from(byTrust.values()).sort((a, b) => b.total - a.total);
  const totalAll = rows.reduce((s, r) => s + Number(r.amount || 0), 0);

  // Recent activity — most recent 30 trust donations
  const recent = [...rows]
    .filter((r) => r.accepted_date)
    .sort((a, b) => (a.accepted_date! < b.accepted_date! ? 1 : -1))
    .slice(0, 30);

  // Each donor page linked once on the page, the first time the donor appears (T1-5x, owner 10 Nov 2026).
  const linkedDonors = new Set<string>();
  const linkOnce = (slug: string | null | undefined) => !!slug && !linkedDonors.has(slug) && !!linkedDonors.add(slug);
  return (
    <OpenGovShell>
      <BackLink fallbackHref="/transparency/donations" label="← Back" className="no-hover-scale" style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', marginTop: '-6%', marginBottom: '12px', color: INK, textDecoration: 'none', fontSize: 'clamp(18px, 2.2vw, 28px)', transform: 'rotate(-0.2deg)' }} />

      <header style={{ borderBottom: `1px solid ${INK_HAIRLINE}`, paddingBottom: '20px', marginBottom: '24px' }}>
        {/* T1-5x S8 (owner, 10 Nov 2026): no kicker repeating the title. */}
        <h1 style={{ fontFamily: 'var(--font-special-elite), monospace', fontSize: 'clamp(28px, 4vw, 46px)', fontWeight: 'bold', letterSpacing: '-0.02em', marginBottom: '12px', lineHeight: 1.15 }}>
          UK political donations routed through a trust
        </h1>
        {/* The main action (UX3a, A6): the headline result. */}
        <p data-main-action style={{ fontSize: '15px', lineHeight: 1.7, marginTop: '8px', maxWidth: '60ch' }}>
          {rows.length} declared donations totalling &pound;{Math.round(totalAll).toLocaleString()} list a trust as the donor rather than a named individual or company.
        </p>
      </header>

      <section style={{ marginBottom: '32px' }}>
        <h2 style={sectionH2}>Trusts by lifetime giving · {ranked.length}</h2>
        <NoJsPager id="trustf-0" count={(ranked).length} rows="> tbody > tr" size={25} cards={[null, null, 'Creator', 'Recipient(s)', 'Donations', 'Lifetime total']} title={2}>
        <table style={tableStyle}>
          <thead>
            <tr style={{ borderBottom: `2px solid ${INK}`, textAlign: 'left' }}>
              <th style={{ padding: '8px 6px' }}>#</th>
              <th style={{ padding: '8px 6px' }}>Trust</th>
              <th style={{ padding: '8px 6px' }}>Creator</th>
              <th style={{ padding: '8px 6px' }}>Recipient(s)</th>
              <th style={{ padding: '8px 6px', textAlign: 'right' }}>Donations</th>
              <th style={{ padding: '8px 6px', textAlign: 'right' }}>Lifetime total</th>
            </tr>
          </thead>
          <tbody>
            {ranked.map((t, i) => {
              const recipientList = Array.from(t.recipients);
              const recipientLabel = recipientList.length <= 2
                ? recipientList.join(', ')
                : `${recipientList[0]} +${recipientList.length - 1}`;
              return (
                <tr key={t.name} style={{ borderBottom: `1px solid ${INK_HAIRLINE}` }}>
                  <td style={{ padding: '6px' }}>{i + 1}</td>
                  <td style={{ padding: '6px' }}><strong>{t.name}</strong></td>
                  <td style={{ padding: '6px', fontSize: '15px' }}>{t.creator || <span ></span>}</td>
                  <td style={{ padding: '6px', fontSize: '15px' }}>{recipientLabel}</td>
                  <td style={{ padding: '6px', textAlign: 'right', fontFamily: 'monospace' }}>{t.count}</td>
                  <td style={{ padding: '6px', textAlign: 'right', fontFamily: 'monospace', fontWeight: 'bold' }}>£{Math.round(t.total).toLocaleString()}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        </NoJsPager>
      </section>

      <section>
        <h2 style={sectionH2}>Most recent trust donations</h2>
        <NoJsFold id="trustf-recent" always label="Show the most recent donations">
        <NoJsPager id="trustf-1" count={(recent).length} rows="> tbody > tr" size={25} cards={[null, 'Recipient', 'Accepted', 'Amount']} title={1}>
        <table style={tableStyle}>
          <thead>
            <tr style={{ borderBottom: `2px solid ${INK}`, textAlign: 'left' }}>
              <th style={{ padding: '8px 6px' }}>Trust</th>
              <th style={{ padding: '8px 6px' }}>Recipient</th>
              <th style={{ padding: '8px 6px' }}>Accepted</th>
              <th style={{ padding: '8px 6px', textAlign: 'right' }}>Amount</th>
            </tr>
          </thead>
          <tbody>
            {recent.map((r) => (
              <tr key={r.id} style={{ borderBottom: `1px solid ${INK_HAIRLINE}` }}>
                <td style={{ padding: '6px', fontSize: '15px' }}>
                  {r.donor_name ? (
                    linkOnce(donorPageSlug(r.donor_name)) ? <Link href={`/donors/${donorPageSlug(r.donor_name)}`} style={{ color: ACCENT, textDecoration: 'underline' }}>{r.trust_name}</Link> : <>{r.trust_name}</>
                  ) : <strong>{r.trust_name}</strong>}
                </td>
                <td style={{ padding: '6px', fontSize: '15px' }}>{r.recipient_name || ''}</td>
                <td style={{ padding: '6px', fontFamily: 'monospace', fontSize: '15px' }}>{r.accepted_date}</td>
                <td style={{ padding: '6px', textAlign: 'right', fontFamily: 'monospace', fontWeight: 'bold' }}>£{Math.round(Number(r.amount || 0)).toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
        </NoJsPager>
        </NoJsFold>
      </section>

      {/* T1-5x S10 (owner, 10 Nov 2026): the intro is one line; the rest is here. */}
      <AboutThisData><p>The Electoral Commission requires the trust creator&rsquo;s name and status to be recorded, but the working capital and the active beneficial chain stay one step removed from the public register. The list runs from the late Victorian Liberal Club bequests still paying out today to modern opaque vehicles.</p></AboutThisData>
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
