import { noVercelSave, macOnlyParams } from '@/lib/vercel-no-save';
import { titleWithin } from '@/lib/seo-title';
import { notFound } from 'next/navigation';
import NoJsPager, { NoJsFold, ShowAll } from '@/app/components/NoJsPager';
// Per-party money dossier — /parties/[slug]/money
//
// The data layer the policy and critique pages never had: every
// declared donation to this party broken down by year, donor type,
// donor concentration, sector, and central-HQ vs constituency split.
// Same OpenGovShell convention as /parties/[slug] and /bio.
//
// Pulls from the political_donations table using the party's
// recipient_name. Trade-union donor flagging uses the donor name
// (memberships filed under "Trade Union" donor_type only catch
// some unions; the patterned matcher in lib/donor-sectors.ts is
// authoritative).

import type { Metadata } from 'next';
import Link from 'next/link';
import { DONATIONS_TAG, tagDb } from '@/lib/page-reads';
import OpenGovShell from '../../../components/OpenGovShell';
import PartySidebar from '../../../components/PartySidebar';
import { sectorForDonor } from '@/lib/donor-sectors';
import { donorPageSlug } from '@/lib/donor-slug';
import { readAllById } from '@/lib/read-all';
import { SubFold } from '../../../components/PhoneFolds';
import AboutThisData from '../../../components/AboutThisData';
import { phoneUpTo } from '@/lib/breakpoints';
import { splitKept, notKeptStatus, notKeptHeading } from '@/lib/donation-kept';
import { fmtMoneyShort, exactPounds, ROUNDED_NOTE } from '@/lib/donation-money';
import { donorDisplayName } from '@/lib/donor-display-overrides';

import BackLink from '@/app/components/BackLink';
import { loadDonorDisplayOverrides } from '@/lib/donor-display-overrides-load';
export const revalidate = false; // A16: rebuilt only when its data changes (tags on every read), or on a deploy
// Database reads on this page go through Next's data cache (25 Oct 2026, report 43). Every deploy empties the page
// cache, so the first visit after each deploy rendered the page from scratch; Supabase reads were never cached (754,130
// reads in 48 h, none from the cache). That cache survives deploys, so those renders read from it instead of the
// database. Corrected 30 Oct 2026: this line alone keeps a read with no timer of its own FOR EVER (Next sets
// INFINITE_CACHE), not for the page's revalidate period, so the hourly rebuild showed old rows. Every read here now
// has its own timer: setPageReadTimer(revalidate) below makes tagDb() reads (lib/page-reads.ts) last the page's
// period, under a tag where a sync refreshes one; other reads are tagged unstable_cache reads with their own timers.
// A stale entry is read again before the page is stored. Keep it that way: a new read on this page must use tagDb()
// or have its own timer, or it will never change.
export const fetchCache = 'default-cache';
function staticParams() { return []; }

const INK = '#14100d';
const CREAM = '#ebe5d8';
const ACCENT = '#7a1612';
const HAIRLINE = 'rgba(20,16,13,0.25)';

type Party = {
  slug: string;
  name: string;
  party_colour: string | null;
  recipient_name: string | null;
  mp_party_string: string | null;
};

type Donation = {
  id: number;
  donor_name: string | null;
  donor_type: string | null;
  amount: number | null;
  accepted_date: string | null;
  received_date: string | null;
  reported_date: string | null;
  accounting_unit_name: string | null;
  nature: string | null;
  donation_action: string | null;
  returned_date: string | null;
  impermissibility_reason: string | null;
  donor_id: number | null;
  ec_ref: string | null;
};

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  await loadDonorDisplayOverrides(); // ENTRY 1425a: private donor display list
  await noVercelSave();
  const { slug } = await params;
  const { data: party, error: partyErr } = await tagDb().from('parties').select('name').eq('slug', slug).maybeSingle();
  if (partyErr && partyErr.code !== 'PGRST116') throw new Error(`/parties/[slug]/money parties: ${partyErr.message}`);
  // No party has this address: a real 404 with noindex, as /mps/99999999 (T1-DONOR404, owner approved 12 Nov 2026).
  if (!party) notFound();
  const name = party.name || 'Party';
  return {
    title: titleWithin(`${name}, money map`),
    description: `Every declared donation to ${name}: by year, by donor type, by sector, by constituency vs HQ. The donor concentration nobody else calculates.`,
    alternates: { canonical: `/parties/${slug}/money` },
  };
}

export default async function PartyMoney({ params }: { params: Promise<{ slug: string }> }) {
  await loadDonorDisplayOverrides(); // ENTRY 1425a: private donor display list
  await noVercelSave();
  const { slug } = await params;
  const { data: partyRow, error: partyRowErr } = await tagDb()
    .from('parties')
    .select('slug, name, party_colour, recipient_name, mp_party_string')
    .eq('slug', slug)
    .maybeSingle();
  if (partyRowErr && partyRowErr.code !== 'PGRST116') throw new Error(`/parties/[slug]/money parties: ${partyRowErr.message}`);
  const party = partyRow as Party | null;

  // No party has this address: a real 404 with noindex, as /mps/99999999 (T1-DONOR404, owner approved 12 Nov 2026).
  if (!party) notFound();
  if (!party || !party.recipient_name) {
    return (
      <OpenGovShell pageStamp="Parties">
        <p style={{ fontSize: '18px', lineHeight: 1.7 }}>Party not found, or has no Electoral Commission record.</p>
      </OpenGovShell>
    );
  }

  // Pull everything declared against this party's EC recipient name.
  // Most major parties have 10-20k records; pagination handles it.
  // Every row in a stable order, failing loudly (24 Oct 2026, report 36): lib/read-all.ts. The loop it replaces paged
  // with no order and stopped quietly on an error.
  // F08 (ENTRY 134): keyset paging (id > last id), the same rows in the same order; each page reads only its own rows
  // (the OFFSET pages were 133 ms each, 3,221 calls in pg_stat_statements). Still through the tagged data cache.
  const allDonations = await readAllById<Donation>(() => tagDb([DONATIONS_TAG]).from('political_donations'), {
    columns: 'id, donor_name, donor_type, amount, accepted_date, received_date, reported_date, accounting_unit_name, nature, donation_action, returned_date, impermissibility_reason, donor_id, ec_ref',
    filter: (q) => q.eq('recipient_name', party.recipient_name),
    label: `/parties/${slug}/money`,
  });
  // ENTRY 1425 (owner approved): donations the party did not keep (returned, forfeited, or impermissible and not
  // accepted; lib/donation-kept.ts) are left out of every figure below and listed on their own.
  const { kept: donations, notKept } = splitKept(allDonations);
  const notKeptTotal = notKept.reduce((s, d) => s + Number(d.amount || 0), 0);
  const notKeptRows = [...notKept].sort((a, b) => (b.accepted_date || b.received_date || '').localeCompare(a.accepted_date || a.received_date || '') || a.id - b.id);

  const total = donations.reduce((s, d) => s + Number(d.amount || 0), 0);

  // Per-donor roll-up
  type DonorAgg = { name: string; donorType: string | null; count: number; total: number };
  const byDonor = new Map<string, DonorAgg>();
  for (const d of donations) {
    // A donor shown in a shorter form (lib/donor-display-overrides.ts, ENTRY 1425) is listed under that form.
    const n = String(donorDisplayName((d.donor_name || '(anonymous)').trim() || '(anonymous)', d.donor_id));
    const ex = byDonor.get(n) ?? { name: n, donorType: d.donor_type, count: 0, total: 0 };
    ex.count += 1;
    ex.total += Number(d.amount || 0);
    byDonor.set(n, ex);
  }
  const donorRanked = Array.from(byDonor.values()).sort((a, b) => b.total - a.total);
  const distinctDonors = donorRanked.length;
  const top10Share = total > 0 ? donorRanked.slice(0, 10).reduce((s, d) => s + d.total, 0) / total : 0;

  // Donor type mix
  const typeAgg = new Map<string, { type: string; total: number; count: number }>();
  for (const d of donations) {
    const t = (d.donor_type || 'Unknown').trim() || 'Unknown';
    const ex = typeAgg.get(t) ?? { type: t, total: 0, count: 0 };
    ex.total += Number(d.amount || 0);
    ex.count += 1;
    typeAgg.set(t, ex);
  }
  const typeRows = Array.from(typeAgg.values()).sort((a, b) => b.total - a.total);

  // Year-over-year (using accepted_date, fall back to received_date)
  const byYear = new Map<number, { year: number; total: number; count: number }>();
  for (const d of donations) {
    const dateStr = d.accepted_date || d.received_date || d.reported_date;
    if (!dateStr) continue;
    const yr = Number(dateStr.slice(0, 4));
    if (!Number.isFinite(yr) || yr < 2000) continue;
    const ex = byYear.get(yr) ?? { year: yr, total: 0, count: 0 };
    ex.total += Number(d.amount || 0);
    ex.count += 1;
    byYear.set(yr, ex);
  }
  const yearRows = Array.from(byYear.values()).sort((a, b) => b.year - a.year);
  const maxYearTotal = Math.max(...yearRows.map((y) => y.total), 1);

  // Central HQ vs constituency vs other
  type UnitBucket = 'Central HQ' | 'Constituency associations' | 'Parliamentary office' | 'Regional / liaison' | 'Other';
  function classifyUnit(name: string | null): UnitBucket {
    if (!name) return 'Other';
    const t = name.toLowerCase().trim();
    if (t === 'central party' || t.includes('central office')) return 'Central HQ';
    if (t.includes('parliamentary office') || t.includes('westminster parliament') || t.includes('mp grouping') || t.includes('westminster group')) return 'Parliamentary office';
    if (t.match(/^(scotland|london|wales|northern ireland|north west|north east|south east|south west|east of england|east midlands|west midlands|yorkshire)$/) || t.includes('liaison') || t.includes('trade union') || t.includes('regional')) return 'Regional / liaison';
    if (t.includes('limited') || t.includes(' ltd') || t.includes(' plc') || t.includes('national party') || t.includes('national executive')) return 'Other';
    return 'Constituency associations';
  }
  const unitAgg = new Map<string, { bucket: string; total: number; count: number }>();
  for (const d of donations) {
    const b = classifyUnit(d.accounting_unit_name);
    const ex = unitAgg.get(b) ?? { bucket: b, total: 0, count: 0 };
    ex.total += Number(d.amount || 0);
    ex.count += 1;
    unitAgg.set(b, ex);
  }
  const unitRows = Array.from(unitAgg.values()).sort((a, b) => b.total - a.total);

  // Top funding sectors
  const sectorAgg = new Map<string, { label: string; colour: string; total: number; donors: Set<string> }>();
  for (const d of donations) {
    if (!d.donor_name) continue;
    const s = sectorForDonor(d.donor_name);
    if (!s) continue;
    const ex = sectorAgg.get(s.label) ?? { label: s.label, colour: s.colour, total: 0, donors: new Set<string>() };
    ex.total += Number(d.amount || 0);
    ex.donors.add(d.donor_name);
    sectorAgg.set(s.label, ex);
  }
  const sectorRows = Array.from(sectorAgg.values()).sort((a, b) => b.total - a.total);

  const accent = party.party_colour || ACCENT;

  return (
    <OpenGovShell pageStamp="Parties">
      <BackLink fallbackHref={`/parties/${party.slug}`} />

      <header style={{ borderBottom: `1px solid ${HAIRLINE}`, paddingBottom: '20px', marginBottom: '24px' }}>
        <p style={{ fontSize: '15px', textTransform: 'uppercase', letterSpacing: '0.3em', marginBottom: '12px' }}>
          {party.name} · Money map
        </p>
        <h1 style={{ fontFamily: 'var(--font-special-elite), monospace', fontSize: 'clamp(28px, 4vw, 46px)', fontWeight: 'bold', letterSpacing: '-0.02em', marginBottom: '12px', lineHeight: 1.15 }}>
          Who actually funds the {party.name}
        </h1>
        <div style={{ height: '4px', background: accent, width: '80px', marginBottom: '12px' }} />
      </header>

      <PartySidebar party={party} active="money">

      <section data-main-action style={{ marginBottom: '32px' }}>
        <h2 style={sectionH2}>By donor type</h2>
        <NoJsPager id="pm-type" count={typeRows.length} rows="> tbody > tr" size={25} cards={[null, 'Donations', 'Total', 'Share of total']} title={1}>
        <table style={tableStyle}>
          <thead>
            <tr style={{ borderBottom: `2px solid ${INK}`, textAlign: 'left' }}>
              <th style={th}>Donor type</th>
              <th style={{ ...th, textAlign: 'right' }}>Donations</th>
              <th style={{ ...th, textAlign: 'right' }}>Total</th>
              <th style={{ ...th, textAlign: 'right' }}>Share of total</th>
            </tr>
          </thead>
          <tbody>
            {typeRows.map((r) => (
              <tr key={r.type} style={{ borderBottom: `1px solid ${HAIRLINE}` }}>
                <td style={td}>{r.type}</td>
                <td style={{ ...td, textAlign: 'right', fontFamily: 'monospace' }}>{r.count.toLocaleString()}</td>
                <td style={{ ...td, textAlign: 'right', fontFamily: 'monospace', fontWeight: 'bold' }}>{fmtMoney(r.total)}</td>
                <td style={{ ...td, textAlign: 'right', fontFamily: 'monospace' }}>{((r.total / total) * 100).toFixed(1)}%</td>
              </tr>
            ))}
          </tbody>
        </table>
        </NoJsPager>
      </section>

      <section style={{ marginBottom: '32px' }}>
        <h2 style={sectionH2}>Year by year</h2>
        <NoJsFold id="pm-years-fold" label="Show each year">
        {/* Folded on phones (step 5, 10 Nov 2026: the page was 4,509px), as are the accounting units and the top donors. */}
        <NoJsFold id="pm-years-f" always label={`The ${yearRows.length.toLocaleString('en-GB')} years`}>
        <NoJsPager id="pm-years" count={yearRows.length} rows="> tbody > tr" size={25}>
        <table style={tableStyle}>
          <thead>
            <tr style={{ borderBottom: `2px solid ${INK}`, textAlign: 'left' }}>
              <th style={th}>Year</th>
              <th style={{ ...th, textAlign: 'right' }}>Donations</th>
              <th style={{ ...th, textAlign: 'right' }}>Total</th>
              <th style={th}>Scale</th>
            </tr>
          </thead>
          <tbody>
            {yearRows.map((r) => (
              <tr key={r.year} style={{ borderBottom: `1px solid ${HAIRLINE}` }}>
                <td style={{ ...td, fontFamily: 'monospace' }}>{r.year}</td>
                <td style={{ ...td, textAlign: 'right', fontFamily: 'monospace' }}>{r.count.toLocaleString()}</td>
                <td style={{ ...td, textAlign: 'right', fontFamily: 'monospace', fontWeight: 'bold' }}>{fmtMoney(r.total)}</td>
                <td style={{ padding: '6px', width: '40%' }}>
                  <div style={{ background: accent, height: '8px', width: `${Math.round((r.total / maxYearTotal) * 100)}%`, minWidth: r.total > 0 ? '2px' : 0 }} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        </NoJsPager>
        </NoJsFold>
        </NoJsFold>
      </section>

      <section style={{ marginBottom: '32px' }}>
        <h2 style={sectionH2}>Where the money landed · accounting unit</h2>
        <NoJsFold id="pm-where-fold" label="Show each accounting unit">
        <NoJsFold id="pm-where-f" always label={`The ${unitRows.length.toLocaleString('en-GB')} units`}>
        <NoJsPager id="pm-where" count={unitRows.length} rows="> tbody > tr" size={25} cards={[null, 'Donations', 'Total', 'Share of total']} title={1}>
        <table style={tableStyle}>
          <thead>
            <tr style={{ borderBottom: `2px solid ${INK}`, textAlign: 'left' }}>
              <th style={th}>Where</th>
              <th style={{ ...th, textAlign: 'right' }}>Donations</th>
              <th style={{ ...th, textAlign: 'right' }}>Total</th>
              <th style={{ ...th, textAlign: 'right' }}>Share of total</th>
            </tr>
          </thead>
          <tbody>
            {unitRows.map((r) => (
              <tr key={r.bucket} style={{ borderBottom: `1px solid ${HAIRLINE}` }}>
                <td style={td}>{r.bucket}</td>
                <td style={{ ...td, textAlign: 'right', fontFamily: 'monospace' }}>{r.count.toLocaleString()}</td>
                <td style={{ ...td, textAlign: 'right', fontFamily: 'monospace', fontWeight: 'bold' }}>{fmtMoney(r.total)}</td>
                <td style={{ ...td, textAlign: 'right', fontFamily: 'monospace' }}>{((r.total / total) * 100).toFixed(1)}%</td>
              </tr>
            ))}
          </tbody>
        </table>
        </NoJsPager>
        </NoJsFold>
        </NoJsFold>
      </section>

      {sectorRows.length > 0 && (
        <section style={{ marginBottom: '32px' }}>
          {/* UX5 (T1-6, 11 Nov 2026): on phones a closed fold named by this heading, which is hidden there; from 640px up, as before. */}
          <SubFold label="Top funding sectors" summary={`${sectorRows.length}`}>
          <h2 className="pm-fold-h" style={sectionH2}>Top funding sectors</h2>
          <ShowAll id="party-money-sectors" count={(sectorRows).length}>
          <table style={tableStyle}>
            <thead>
              <tr style={{ borderBottom: `2px solid ${INK}`, textAlign: 'left' }}>
                <th style={th}>Sector</th>
                <th style={{ ...th, textAlign: 'right' }}>Distinct donors</th>
                <th style={{ ...th, textAlign: 'right' }}>Total</th>
              </tr>
            </thead>
            <tbody>
              {sectorRows.map((r) => (
                <tr key={r.label} style={{ borderBottom: `1px solid ${HAIRLINE}` }}>
                  <td style={td}><span style={{ padding: '2px 8px', border: `1px solid ${r.colour}`, color: r.colour, fontSize: '15px' }}>{r.label}</span></td>
                  <td style={{ ...td, textAlign: 'right', fontFamily: 'monospace' }}>{r.donors.size}</td>
                  <td style={{ ...td, textAlign: 'right', fontFamily: 'monospace', fontWeight: 'bold' }}>{fmtMoney(r.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </ShowAll>
          </SubFold>
          <style>{`@media ${phoneUpTo(767.98)} { .pm-fold-h { display: none; } }`}</style>
        </section>
      )}

      <section style={{ marginBottom: '32px' }}>
        <h2 style={sectionH2}>Top 30 donors · lifetime</h2>
        <NoJsFold id="pm-donors-f" always label={`The ${donorRanked.slice(0, 30).length.toLocaleString('en-GB')} donors`}>
        <NoJsPager id="pm-donors" count={donorRanked.slice(0, 30).length} rows="> tbody > tr" size={25} cards={[null, null, 'Type', 'Donations', 'Lifetime total']} title={2}>
        <table style={tableStyle}>
          <thead>
            <tr style={{ borderBottom: `2px solid ${INK}`, textAlign: 'left' }}>
              <th style={th}>#</th>
              <th style={th}>Donor</th>
              <th style={th}>Type</th>
              <th style={{ ...th, textAlign: 'right' }}>Donations</th>
              <th style={{ ...th, textAlign: 'right' }}>Lifetime total</th>
            </tr>
          </thead>
          <tbody>
            {donorRanked.slice(0, 30).map((d, i) => (
              <tr key={d.name} style={{ borderBottom: `1px solid ${HAIRLINE}` }}>
                <td style={{ ...td }}>{i + 1}</td>
                <td style={td}>
                  {donorPageSlug(d.name) ? <Link href={`/donors/${donorPageSlug(d.name)}`} style={{ color: ACCENT, textDecoration: 'underline', fontWeight: 'bold' }}>{d.name}</Link> : <>{d.name}</>}
                </td>
                <td style={{ ...td, fontSize: '15px' }}>{d.donorType || ''}</td>
                <td style={{ ...td, textAlign: 'right', fontFamily: 'monospace' }}>{d.count.toLocaleString('en-GB')}</td>
                <td style={{ ...td, textAlign: 'right', fontFamily: 'monospace', fontWeight: 'bold' }}>{fmtMoney(d.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        </NoJsPager>
        </NoJsFold>
      </section>

      {notKept.length > 0 && (
        <section aria-labelledby="pm-not-kept" style={{ marginBottom: '32px' }}>
          <h2 id="pm-not-kept" style={sectionH2}>{notKeptHeading(true)}</h2>
          <p style={{ fontSize: '15px', lineHeight: 1.6, margin: '0 0 10px' }}>
            {notKept.length.toLocaleString('en-GB')} {notKept.length === 1 ? 'donation' : 'donations'}, {exactPounds(notKeptTotal)} in all, that the party returned, forfeited or did not accept. They are not counted in any figure above.
          </p>
          <NoJsFold id="pm-not-kept-f" always label={`The ${notKept.length.toLocaleString('en-GB')} ${notKept.length === 1 ? 'donation' : 'donations'}`}>
          <NoJsPager id="pm-not-kept-p" count={notKeptRows.length} rows="> tbody > tr" size={25} cards={[null, 'Date', 'Amount', 'Status']} title={1}>
          <table style={tableStyle}>
            <thead>
              <tr style={{ borderBottom: `2px solid ${INK}`, textAlign: 'left' }}>
                <th style={th}>Donor</th>
                <th style={th}>Date</th>
                <th style={{ ...th, textAlign: 'right' }}>Amount</th>
                <th style={th}>Status</th>
              </tr>
            </thead>
            <tbody>
              {notKeptRows.map((d) => {
                const name = String(donorDisplayName((d.donor_name || '').trim(), d.donor_id) || '(anonymous)');
                const href = d.donor_name ? donorPageSlug(d.donor_name) : null;
                return (
                  <tr key={d.id} style={{ borderBottom: `1px solid ${HAIRLINE}` }}>
                    <td style={td}>{href ? <Link href={`/donors/${href}`} style={{ color: ACCENT, textDecoration: 'underline' }}>{name}</Link> : name}</td>
                    <td style={{ ...td, fontFamily: 'monospace', whiteSpace: 'nowrap' }}>{fmtDay(d.accepted_date || d.received_date)}</td>
                    <td style={{ ...td, textAlign: 'right', fontFamily: 'monospace', fontWeight: 'bold' }}>{exactPounds(Number(d.amount || 0))}</td>
                    <td style={td}>{notKeptStatus(d)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </NoJsPager>
          </NoJsFold>
        </section>
      )}

      <p style={{ fontSize: '15px', marginTop: '24px' }}>
        Every year on record, all accounting units. Includes both monetary donations and benefits in kind. Donations the party returned or did not accept are not counted. {ROUNDED_NOTE}
      </p>

      {/* T1-5x (owner, 10 Nov 2026): what the figures are and how they are read, in one closed block; helper lines cut. */}
      <AboutThisData>
        <p>Every declared donation to the {party.name} on the Electoral Commission register, aggregated by year, by donor type, by sector and by accounting unit. The headline number on the policy page is &pound;{Math.round(total).toLocaleString()} across {donations.length.toLocaleString()} declared donations from {distinctDonors.toLocaleString()} distinct donors. The figures below are the decomposition.</p>
        <p>Year by year: the declared total per calendar year; totals usually spike in election years and when the leader changes. Accounting unit: money at Central HQ funds the party machine, money at a constituency association funds a single seat.</p>
        <p>Sectors: Donor names matched against the site&rsquo;s sector classifier. Untagged donors (individuals, generic companies) are not included; this view shows which parts of the economy fund the party.</p>
      </AboutThisData>
      </PartySidebar>

    </OpenGovShell>
  );
}

// '£12k', '£1.5m'; exact under £10,000 (ENTRY 1425, lib/donation-money.ts).
const fmtMoney = fmtMoneyShort;

// '2026-09-06' -> '6 Sept 2026'.
function fmtDay(iso: string | null | undefined): string {
  if (!iso) return 'Not recorded';
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  return isNaN(d.getTime()) ? 'Not recorded' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

function Tile({ label, value, sub, small }: { label: string; value: string; sub: string; small?: boolean }) {
  return (
    <div style={{ border: `1px solid ${HAIRLINE}`, padding: '12px 14px', background: CREAM }}>
      <div style={{ fontSize: '15px', textTransform: 'uppercase', letterSpacing: '0.18em', marginBottom: '4px' }}>{label}</div>
      <div style={{ fontFamily: 'var(--font-special-elite), monospace', fontSize: small ? '14px' : '22px', fontWeight: 'bold', color: ACCENT, lineHeight: 1.2 }}>{value}</div>
      <div style={{ fontSize: '15px', marginTop: '4px' }}>{sub}</div>
    </div>
  );
}

const sectionH2: React.CSSProperties = {
  fontFamily: 'var(--font-special-elite), monospace',
  fontSize: '20px',
  fontWeight: 'bold',
  borderBottom: `1px solid ${HAIRLINE}`,
  paddingBottom: '6px',
  marginBottom: '12px',
};
const tableStyle: React.CSSProperties = { width: '100%', borderCollapse: 'collapse', fontSize: '15px', fontFamily: 'var(--font-special-elite), monospace' };
const th: React.CSSProperties = { padding: '8px 6px', fontSize: '15px', letterSpacing: '0.08em', textTransform: 'uppercase', fontWeight: 'bold' };
const td: React.CSSProperties = { padding: '8px 6px', fontSize: '15px', verticalAlign: 'top' };

// ENTRY 874 (2): no generateStaticParams on Vercel (lib/vercel-no-save.ts macOnlyParams), so the page renders per request there.
export const generateStaticParams = macOnlyParams(staticParams);
