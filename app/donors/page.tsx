// /donors index — biggest UK political donors by lifetime giving.
// Inverted view of the Electoral Commission register; navigates by
// donor instead of by recipient.

import { noVercelSave } from '@/lib/vercel-no-save';
import NoJsPager from '@/app/components/NoJsPager';
import type { Metadata } from 'next';
import Link from 'next/link';
import { unstable_cache } from 'next/cache';
import { supabase } from '@/lib/supabase';
import { DONATIONS_TAG } from '@/lib/page-reads';
import OpenGovShell from '../components/OpenGovShell';
import BackLink from '../components/BackLink';
import { donorPageSlug } from '@/lib/donor-slug';
import { keptOnly } from '@/lib/donation-kept';
import { fmtMoneyWhole } from '@/lib/donation-money';
import { donorDisplayName } from '@/lib/donor-display-overrides';
import DonorSearch from './DonorSearch';
import PhoneMore from '../components/PhoneMore';
import '../components/phone-table.css';
import { SubFold } from '../components/PhoneFolds';
import { phoneUpTo } from '@/lib/breakpoints';
import { loadDonorDisplayOverrides } from '@/lib/donor-display-overrides-load';

export const revalidate = false; // A16: rebuilt only when its data changes (tags on every read), or on a deploy

export const metadata: Metadata = {
  title: "UK Political Donors: Who Funds Westminster",
  description:
    "Every named donor in the Electoral Commission's register, ranked by total given, with the parties, MPs and constituencies each one funded.",
  alternates: { canonical: '/donors' },
};

const INK = '#14100d';
const INK_HAIRLINE = 'rgba(20,16,13,0.25)';
const ACCENT = '#7a1612';

// Exact under £10,000 (ENTRY 1425, lib/donation-money.ts); whole pounds from £10,000.
const fmtMoney = fmtMoneyWhole;

type DonorAgg = { donor_name: string; total: number; count: number; recipients: number };
// A row the Electoral Commission marks as public money. Newer rows carry it only in donor_type (donor_status is empty).
// "Public Funds" is accepted as well as "Public Fund" (T1-A3 (4), owner approved).
const PUBLIC = /^public funds?$/i;
const isPublicFund = (r: { donor_status: string | null; donor_type: string | null }) => PUBLIC.test((r.donor_status ?? '').trim()) || PUBLIC.test((r.donor_type ?? '').trim());

type Ranked = { donor_name: string; total: number; count: number; recipients: number; isPublic: boolean };

// The ranking, read once and kept in the shared data cache (T1-READALL, owner approved 14 Nov 2026, COWORK-TO-T1
// ENTRY 51): refreshed when the donations sync or sweep writes (tag political-donations) and at most daily, so a page
// rebuild or a deploy's build no longer reads all 94,000 donation rows. Only the ranked lists are cached (a few hundred
// rows), well under Vercel's 2 MB item limit. Before this, each rebuild read 94 OFFSET pages: 10,998 reads and 1,823 s
// of database time in pg_stat_statements over 2.8 days (14 Nov 2026).
const rankDonors = unstable_cache(async (): Promise<{ top: Ranked[]; publicListed: Ranked[]; publicOthers: number }> => {
  // Pull top donors. Postgrest doesn't have a SUM aggregate via the rest
  // surface but we can fetch raw rows and roll up in JS (about 94,000 rows, read once a day at most).
  // Every row is read (24 Oct 2026): the loop used to stop at 60,000 rows, unordered, while the register held 70,961,
  // so later donations were left out of the ranking. The rows are counted first and read in id order, and a failed
  // read throws so the last good version stays up. Keyset paging (id > last id, 1,000 rows a read, T1-READALL): each
  // read uses the primary key and reads only its own rows; the OFFSET pages it replaces re-scanned every earlier row.
  const PAGE = 1000;
  type Row = { id: number; donor_name: string | null; donor_status: string | null; donor_type: string | null; amount: number | string | null; recipient_name: string | null };
  // ENTRY 1425: donations the recipient did not keep are not counted in any donor's total (lib/donation-kept.ts keptOnly).
  const { count, error: countErr } = await keptOnly(supabase
    .from('political_donations')
    .select('id', { count: 'exact', head: true })
    .not('donor_name', 'is', null));
  if (countErr) throw new Error(`/donors donation count: ${countErr.message}`);
  const rows: Row[] = [];
  for (let last = 0; ; ) {
    const { data, error } = await keptOnly(supabase
      .from('political_donations')
      .select('id, donor_name, donor_status, donor_type, amount, recipient_name')
      .not('donor_name', 'is', null))
      .gt('id', last)
      .order('id', { ascending: true })
      .limit(PAGE);
    if (error) throw new Error(`/donors donations: ${error.message}`);
    const page = (data ?? []) as Row[];
    rows.push(...page);
    if (page.length < PAGE) break;
    last = page[page.length - 1].id;
  }
  if (rows.length < (count ?? 0)) throw new Error(`/donors read ${rows.length} of ${count} donation rows`);

  // One row per donor page (T1-A3 (4), owner approved): spellings that differ only in case, spacing or punctuation
  // ("Unite the Union", "UNITE the union") share a donor page (lib/donor-registry.ts) and are added together here, so
  // the ranking matches the totals on the donor's page; they were ranked separately (Unite the Union three times). The
  // name shown is the spelling with the most money. Names that differ in their letters ("Mr Christopher Harborne",
  // "Christopher Harborne") are different registered names with their own pages, and stay apart.
  const agg = new Map<string, DonorAgg & { recipients_set: Set<string>; publicRows: number; spellings: Map<string, number> }>();
  for (const r of rows) {
    const name = (r.donor_name || '').trim();
    if (!name || /^anonymous$/i.test(name)) continue;
    const key = donorPageSlug(name) ?? name;
    const ex = agg.get(key) ?? { donor_name: name, total: 0, count: 0, recipients: 0, recipients_set: new Set<string>(), publicRows: 0, spellings: new Map<string, number>() };
    const amount = Number(r.amount) || 0;
    ex.total += amount;
    ex.count += 1;
    ex.spellings.set(name, (ex.spellings.get(name) ?? 0) + amount);
    if (isPublicFund(r)) ex.publicRows += 1;
    if (r.recipient_name) ex.recipients_set.add(r.recipient_name);
    agg.set(key, ex);
  }
  // A donor shown in a shorter form (lib/donor-display-overrides.ts, ENTRY 1425) is listed under that form.
  for (const a of agg.values()) a.donor_name = String(donorDisplayName([...a.spellings.entries()].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0]))[0][0]));
  // Public funds are not private donors (owner, 5 Nov 2026): a name most of whose records are Public Fund leaves the
  // ranking, so one mistyped record cannot move a private donor. The section lists those big enough to have ranked.
  const everyone = Array.from(agg.values())
    .map((a) => ({ donor_name: a.donor_name, total: a.total, count: a.count, recipients: a.recipients_set.size, isPublic: a.publicRows * 2 > a.count }))
    .sort((a, b) => b.total - a.total);
  const top = everyone.filter((d) => !d.isPublic).slice(0, 200);
  const publicListed = everyone.slice(0, 200).filter((d) => d.isPublic);
  const publicOthers = everyone.filter((d) => d.isPublic).length - publicListed.length;
  return { top, publicListed, publicOthers };
}, ['donors-ranking-v2'], { tags: [DONATIONS_TAG], revalidate: false });

export default async function DonorsIndex() {
  await loadDonorDisplayOverrides(); // ENTRY 1425a: private donor display list
  await noVercelSave();
  const { top, publicListed, publicOthers } = await rankDonors();

  return (
    <OpenGovShell pageStamp="Donors">
      <BackLink fallbackHref="/" label="← Back" className="no-hover-scale" style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', marginTop: '-6%', marginBottom: '12px', color: INK, textDecoration: 'none', fontSize: 'clamp(18px, 2.2vw, 28px)', transform: 'rotate(-0.2deg)' }} />

      <header style={{ borderBottom: `1px solid ${INK_HAIRLINE}`, paddingBottom: '20px', marginBottom: '24px' }}>
        <p style={{ fontSize: '15px', textTransform: 'uppercase', letterSpacing: '0.3em', marginBottom: '12px' }}>
          Electoral Commission · Donor index
        </p>
        <h1 style={{ fontFamily: 'var(--font-special-elite), monospace', fontSize: 'clamp(28px, 4vw, 46px)', fontWeight: 'bold', letterSpacing: '-0.02em', marginBottom: '12px', lineHeight: 1.15 }}>
          Who funds Westminster
        </h1>
        {/* Phones (UX3b, 10 Nov 2026): in a closed native fold, so the page's main action starts on the first screen (A6). From 640px up, as before. */}
        <SubFold label="About this list">
        <p style={{ fontSize: '15px', lineHeight: 1.7, marginTop: '8px', maxWidth: '60ch' }}>
          The 200 biggest UK political donors by lifetime giving. The Electoral Commission&rsquo;s own search lets you filter by recipient. It does not let you ask: who has this donor backed? This page does. Click any donor to see every party, MP, constituency association and APPG they have funded.
        </p>
        </SubFold>
      </header>

      <DonorSearch />

      {/* Phones (under 768px, report 47): one card per donor (phone-table.css .pt-cards), five columns did not fit. */}
      <NoJsPager id="donors-rows" ownMore count={(top).length} rows="> tbody > tr" size={25}>
      <table className="pt-cards" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '15px', fontFamily: 'var(--font-special-elite), monospace' }}>
        <thead>
          <tr style={{ borderBottom: `2px solid ${INK}`, textAlign: 'left' }}>
            <th style={{ padding: '8px 6px' }}>#</th>
            <th style={{ padding: '8px 6px' }}>Donor</th>
            <th style={{ padding: '8px 6px', textAlign: 'center' }}>Donations</th>
            <th style={{ padding: '8px 6px', textAlign: 'center' }}>Recipients</th>
            <th style={{ padding: '8px 6px', textAlign: 'right' }}>Lifetime total</th>
          </tr>
        </thead>
        <tbody id="donors-list" data-own-more>
          {top.map((d, i) => (
            <tr key={d.donor_name} style={{ borderBottom: `1px solid ${INK_HAIRLINE}` }}>
              <td data-label="#" style={{ padding: '6px' }}>{i + 1}</td>
              <td data-label="" className="pt-card-title" style={{ padding: '6px' }}>
                {donorPageSlug(d.donor_name) ? <Link href={`/donors/${donorPageSlug(d.donor_name)}`} style={{ color: ACCENT, textDecoration: 'underline', fontWeight: 'bold' }}>
                  {d.donor_name}
                </Link> : <>
                  {d.donor_name}
                </>}
              </td>
              <td data-label="Donations" style={{ padding: '6px', textAlign: 'center' }}>{d.count.toLocaleString()}</td>
              <td data-label="Recipients" style={{ padding: '6px', textAlign: 'center' }}>{d.recipients}</td>
              <td data-label="Lifetime total" style={{ padding: '6px', textAlign: 'right', fontWeight: 'bold', fontFamily: 'monospace' }}>{fmtMoney(d.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      </NoJsPager>
      <PhoneMore selector="#donors-list" total={top.length} first={5} />

<section aria-labelledby="public-funding" style={{ marginTop: '32px', borderTop: `2px solid ${INK}`, paddingTop: '16px', fontFamily: 'var(--font-special-elite), monospace' }}>
        {/* UX5 (T1-6, 11 Nov 2026): on phones a closed fold named by this heading, which is hidden there (a link to
            #public-funding opens it); from 640px up, as before. */}
        <SubFold label="Public funding (not private donors)">
        <h2 id="public-funding" className="dn-fold-h" style={{ fontSize: '20px', fontWeight: 'bold', margin: '0 0 8px' }}>Public funding (not private donors)</h2>
        <p style={{ fontSize: '15px', lineHeight: 1.6, margin: '0 0 12px' }}>
          Money from public bodies, recorded by the Electoral Commission alongside donations: parliamentary funding for opposition parties (Short Money and its equivalents in the Lords and devolved parliaments), Electoral Commission policy development grants, and other public payments such as HMRC and council payments. These are not private donors.
        </p>
        <NoJsPager id="donors-other" count={(publicListed).length} rows="> li" size={25}>
        <ul data-own-more style={{ listStyle: 'none', margin: 0, padding: 0, fontSize: '15px' }}>
          {publicListed.map((d) => (
            <li key={d.donor_name} style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', columnGap: '12px', padding: '4px 0', borderBottom: `1px solid ${INK_HAIRLINE}` }}>
              {donorPageSlug(d.donor_name)
                ? <Link href={`/donors/${donorPageSlug(d.donor_name)}`} style={{ color: ACCENT, textDecoration: 'underline' }}>{d.donor_name}</Link>
                : <span>{d.donor_name}</span>}
              <span style={{ marginLeft: 'auto' }}>{fmtMoney(d.total)}</span>
            </li>
          ))}
        </ul>
        </NoJsPager>
        {publicOthers > 0 && <p style={{ fontSize: '15px', margin: '12px 0 0' }}>Plus {publicOthers} smaller entries under other names.</p>}
        </SubFold>
        <style>{`@media ${phoneUpTo(767.98)} { .dn-fold-h { display: none; } }`}</style>
      </section>
    </OpenGovShell>
  );
}
