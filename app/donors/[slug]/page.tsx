// Donor profile — inverts the Electoral Commission register so a
// reader can see, from the donor side, every MP / party / association
// they have given to plus every APPG they fund. The EC search UI lets
// you search by recipient. It does NOT let you navigate from the donor
// out. This page does.

import { onePerLot, panelLine, panelPlacesText, PANEL_NOT_ADDED } from '@/lib/panel-lots';
import NoJsPager from '@/app/components/NoJsPager';
import { skipDataCache } from '@/lib/data-cache-skip';
import { namedTitle } from '@/lib/seo-title';
import type { Metadata } from 'next';
import Link from 'next/link';
import PageSources from '@/app/components/PageSources';
import { cache } from 'react';
import { supabase } from '@/lib/supabase';
import { notFound } from 'next/navigation';
import OpenGovShell from '../../components/OpenGovShell';
import BackLink from '../../components/BackLink';
import { sectorForDonor } from '@/lib/donor-sectors';
import { departments } from '@/lib/departments';
import { normaliseCompanyNumber, FIND_TENDER_HOME, ocidsWithContractPages } from '@/lib/organisations';
import { companiesHouseUrl, companyNumberAsFiled } from '@/lib/companies-house';
import { donorNameToSlug, narrowTokens } from '@/lib/donor-slug';
import { ecDonationSearchUrl } from '@/lib/ec-links';
import { relatedDonorNames, mainSpellingFor } from '@/lib/donor-related';
import { donorRegistry } from '@/lib/donor-registry';
import { getDonorProfile, LABEL_ORDER } from '@/lib/donor-profile';
import { getDonorWhatFollowed, WHAT_FOLLOWED_CAP } from '@/lib/donor-what-followed';
import PhoneTable from '../../components/PhoneTable';
import { SubFold } from '../../components/PhoneFolds';
import JsonLd, { buildDonorEntity } from '@/lib/JsonLd';
import FollowButton from '../../components/FollowButton';
import { tagged } from '@/lib/tagged-read';
import { tableTags } from '@/lib/source-tags';
import { cachedQuery } from '@/lib/tagged-read';
import { splitKept, donationNotKept, notKeptStatus, notKeptHeading } from '@/lib/donation-kept';
import { fmtMoneyWhole, exactPounds } from '@/lib/donation-money';
import { donorDisplayName } from '@/lib/donor-display-overrides';
import { isGoneDonorSlug } from '@/lib/donor-display-overrides';
import { loadDonorDisplayOverrides } from '@/lib/donor-display-overrides-load';

export const dynamic = 'force-dynamic'; // ENTRY 487 (owner approved 21 Nov 2026): no saved copy (no ISR write); rendered on demand and held by Vercel's CDN for a day (next.config.ts headers)

const INK = '#14100d';
const INK_SOFT = '#14100d';
const INK_HAIRLINE = 'rgba(20,16,13,0.25)';
const CREAM = '#ebe5d8';
const ACCENT = '#7a1612';
const WARN = '#7a4a16';
const DANGER = '#a64030';

// Exact under £10,000, pence only when there are some (ENTRY 1425); whole pounds from £10,000 (lib/donation-money.ts).
const fmtMoney = fmtMoneyWhole;

// The slug rule and its search words live in lib/donor-slug.ts (24 Oct 2026); donorNameToSlug is still exported here
// for the pages that import it from this file.
export { donorNameToSlug };

// '2026-03-04' -> '4 March 2026' (day month year, en-GB), for "What followed".
function fmtLongDay(iso: string): string {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  return isNaN(d.getTime()) ? iso : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}

// '2026-03-04' -> '4 Mar 2026'.
function fmtDay(iso: string | null | undefined): string {
  if (!iso) return 'n/a';
  const d = new Date(iso);
  return isNaN(d.getTime()) ? 'n/a' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/London' });
}


// No donor pages are rendered at build (John's approval, 19 Oct 2026): each one renders on its first visit and
// is cached from then on, refreshed after 24h (revalidate above). An empty list still makes the route
// statically cached (ISR); dynamicParams is left at its default (true), so any donor slug renders on demand.
// Pre-rendering 20 donor pages at build added full-table name lookups to the build's database load, and builds
// failed on the 3s statement timeout.

type DonationRow = {
  id: number;
  donor_name: string | null;
  donor_type: string | null;
  donor_status: string | null;
  amount: number | string | null;
  accepted_date: string | null;
  received_date: string | null;
  reported_date: string | null;
  nature: string | null;
  recipient_name: string | null;
  recipient_type: string | null;
  accounting_unit_name: string | null;
  is_anonymous: boolean | null;
  is_reported_pre_poll: boolean | null;
  returned_date: string | null;
  impermissibility_reason: string | null;
  attempted_concealment: boolean | null;
  trust_name: string | null;
  trust_creator_name: string | null;
  company_registration_number: string | null;
  addr_line1: string | null;
  addr_town: string | null;
  addr_country: string | null;
  ec_ref: string | null;
  is_bequest: boolean | null;
  donation_action: string | null;
};

interface PageProps {
  params: Promise<{ slug: string }>;
}

// The word search used before 24 Oct 2026, kept only as a fallback for a slug the exact registry does not hold, so no
// old address breaks (resolveDonor below).
const findDonorByMatchingSlug = cache((slug: string): Promise<string | null> => tagged(['donor-find-by-slug-v1', slug], tableTags('political_donations'), async () => {
  // We don't store slugs in the DB; resolve by paging through donor_name
  // values and computing the slug client-side. Cheap because we can use
  // a relevant ILIKE narrowing first.
  // Split slug into significant tokens and require each to be a substring.
  const ranked = narrowTokens(slug);
  if (ranked.length === 0) return null;
  let q = supabase.from('political_donations').select('donor_name').limit(5000);
  for (const t of ranked) {
    q = q.ilike('donor_name', `%${t}%`);
  }
  const { data, error } = await q;
  if (error) throw new Error(`donor lookup: ${error.message}`);
  if (!data) return null;
  const candidates = new Set<string>();
  for (const r of data as Array<{ donor_name: string | null }>) {
    const name = (r.donor_name || '').trim();
    if (!name) continue;
    if (donorNameToSlug(name) === slug) candidates.add(name);
  }
  // Return the most-common variant
  if (candidates.size === 0) return null;
  // Fetch counts to pick canonical form
  const names = Array.from(candidates);
  const { data: ranked2 } = await cachedQuery(['q:app/donors/[slug]/page.tsx:42bc9c7cf1', JSON.stringify([names])], tableTags('political_donations'), () => supabase
    .from('political_donations')
    .select('donor_name')
    .in('donor_name', names)
    .limit(2000));
  const counts = new Map<string, number>();
  for (const r of (ranked2 || []) as Array<{ donor_name: string | null }>) {
    const n = (r.donor_name || '').trim();
    counts.set(n, (counts.get(n) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? names[0];
}));

// A16 (owner rule 15 Nov 2026, COWORK-TO-T1 ENTRY 129): the donor's records, kept in the shared data cache under the
// political-donations tag (refreshed by the donations sync and sweep only when they wrote rows); no timer.
const loadDonations = (names: string[] | null, ranked: string[], slug: string, DONATION_COLS: string): Promise<DonationRow[]> =>
  tagged(['donor-donations-v1', JSON.stringify(names), JSON.stringify(ranked), slug, DONATION_COLS], tableTags('political_donations'), async () => {
    let donations: DonationRow[] = [];
    if (names) {
      for (let i = 0; i < names.length; i += 100) {
        const chunk = names.slice(i, i + 100);
        for (let from = 0; ; from += 1000) {
          // Every name quoted: supabase-js's .in() quotes a value only when it holds a comma or a bracket, and PostgREST
          // trims an unquoted one, so a name stored with a leading space (" Christopher Harborne") would match nothing.
          const list = `(${chunk.map((n: string) => `"${n.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`).join(',')})`;
          const { data, error } = await cachedQuery(['q:app/donors/[slug]/page.tsx:8c863871e3', JSON.stringify([DONATION_COLS, list, from])], tableTags('political_donations'), () => supabase.from('political_donations').select(DONATION_COLS)
            .filter('donor_name', 'in', list).order('accepted_date', { ascending: false }).order('id', { ascending: true }).range(from, from + 999));
          if (error) throw new Error(`donor donations: ${error.message}`);
          donations.push(...((data ?? []) as unknown as DonationRow[]));
          if (!data || data.length < 1000) break;
        }
      }
      // Newest first across all spellings (no date first, as the database orders them).
      donations.sort((a, b) => (a.accepted_date === b.accepted_date ? a.id - b.id : !a.accepted_date ? -1 : !b.accepted_date ? 1 : a.accepted_date < b.accepted_date ? 1 : -1));
    } else {
      let dq = supabase
        .from('political_donations')
        .select(DONATION_COLS)
        .order('accepted_date', { ascending: false })
        .limit(2000);
      for (const t of ranked) {
        dq = dq.ilike('donor_name', `%${t}%`);
      }
      const { data: rawDonations, error: donErr } = await dq;
      if (donErr) throw new Error(`donor donations: ${donErr.message}`);
      donations = ((rawDonations || []) as unknown as DonationRow[]).filter((d) => d.donor_name && donorNameToSlug(d.donor_name) === slug);
    }
    return donations;
  });

type ResolvedDonor = { name: string; names: string[] | null; others: { slug: string; label: string }[] };

// cache(): generateMetadata and the page both resolve the slug; the lookup runs once per request.
// Exact first (24 Oct 2026): the slug is looked up among every registered donor name (lib/donor-registry.ts) and the
// page reads that donor's records by exact name. Only a slug the registry does not hold falls back to the old word
// search, and that is logged.
const resolveDonor = cache(async (slug: string): Promise<ResolvedDonor | null> => {
  // A removed donor address (ENTRY 1425 Task B) has no page here; proxy.ts answers 410 before this runs.
  if (isGoneDonorSlug(slug)) return null;
  const entry = (await donorRegistry()).bySlug.get(slug);
  // Each stored spelling and its trimmed form (25 Oct 2026, report 41): the registry is kept in memory for a day, so after
  // a clean up of stored names (report 39 trimmed 13,626) a cached " Christopher Harborne" would otherwise match no
  // record and the page would 404. A trimmed form has the same letters, so it never belongs to another donor's page.
  if (entry) return { name: entry.label, names: [...new Set(entry.names.flatMap((n) => [n, n.trim()]))], others: entry.others };
  const name = await findDonorByMatchingSlug(slug);
  if (name) console.warn(`/donors/${slug}: not an exact donor name; found by the word search fallback`);
  return name ? { name, names: null, others: [] } : null;
});

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  await loadDonorDisplayOverrides(); // ENTRY 1425a: private donor display list
  skipDataCache(); // ENTRY 487: this request's per record reads are not written to the data cache
  const { slug } = await params;
  const name = (await resolveDonor(slug))?.name;
  if (!name) return { title: 'Donor' };
  // A minor spelling of a much larger donor page is not indexed (lib/donor-related.ts); it links to that page.
  const main = await mainSpellingFor(slug);
  return {
    ...(main ? { robots: { index: false, follow: true } } : {}),
    title: namedTitle(name, (n) => [`${n}: every UK political donation recorded`, `${n}: UK political donations`, `${n}: donations`, n]),
    description: `Where ${name}'s money goes in UK politics: every party, MP, constituency association and All-Party Parliamentary Group they have given to or funded, with totals.`,
    alternates: { canonical: `/donors/${slug}` },
  };
}

export default async function DonorPage({ params }: PageProps) {
  await loadDonorDisplayOverrides(); // ENTRY 1425a: private donor display list
  skipDataCache(); // ENTRY 487: this request's per record reads are not written to the data cache
  const { slug } = await params;
  const resolved = await resolveDonor(slug);
  if (!resolved) notFound();
  const canonicalName = resolved.name;

  // Every donation under this donor's registered name(s). Exact names when the registry holds the slug (every record,
  // newest first); otherwise the old word search, filtered to names whose slug matches.
  const ranked = narrowTokens(slug);
  const DONATION_COLS = 'id, donor_name, donor_type, donor_status, amount, accepted_date, received_date, reported_date, nature, recipient_name, recipient_type, accounting_unit_name, is_anonymous, is_reported_pre_poll, returned_date, impermissibility_reason, attempted_concealment, trust_name, trust_creator_name, company_registration_number, addr_line1, addr_town, addr_country, ec_ref, is_bequest, donation_action';
  const donations: DonationRow[] = await loadDonations(resolved.names, ranked, slug, DONATION_COLS);

  if (donations.length === 0) notFound();

  // Other donor pages with a similar name (lib/donor-related.ts): a name similarity only, nothing is combined.
  // The donor's background ("Who they are", lib/donor-profile.ts) is read alongside, so it adds no wait; null when there
  // is none or the read fails (the page then renders without the section).
  // The donor's Companies House numbers, from its own donations that are not from individuals (used for contracts and
  // for "What followed"; never a match by name).
  const numberedDonations = donations.filter((d) => (d.donor_type ?? '') !== 'Individual' && d.company_registration_number);
  const donorNumbers = [...new Set(numberedDonations
    .map((d) => normaliseCompanyNumber(d.company_registration_number as string))
    .filter((n): n is string => !!n))];
  // "What followed" (owner, 1 Nov 2026): grants, and meetings and lobbying through an organisation_index row with the
  // same number, read alongside (lib/donor-what-followed.ts); null for individuals or on a read error.
  const [relatedFound, main, background, registry, followed] = await Promise.all([relatedDonorNames(canonicalName, slug), mainSpellingFor(slug), getDonorProfile(slug), donorRegistry(),
    getDonorWhatFollowed(donorNumbers, [...new Set(numberedDonations.map((d) => (d.company_registration_number as string).trim()))])]);
  // Every record here is public money (Short Money, Policy Development Grants and the like), not a private donation.
  const publicFunds = donations.every((d) => d.donor_status === 'Public Fund');
  // A name the background confirms as the same donor (its other slugs) is not listed as possibly related (owner, 31 Oct
  // 2026); pages without a background are unchanged.
  const confirmed = new Set(background?.otherSlugs ?? []);
  // Donations the Electoral Commission flags as bequests (is_bequest), across every record of this donor.
  const bequestCount = donations.filter((d) => d.is_bequest).length;
  const relatedNames = (main && !relatedFound.some((r) => r.slug === main.slug)
    ? [...relatedFound, main].sort((a, b) => a.name.localeCompare(b.name, 'en-GB'))
    : relatedFound).filter((r) => !confirmed.has(r.slug));

  // Donations the recipient did not keep (ENTRY 1425, lib/donation-kept.ts): left out of every total and count below and
  // shown on their own. When none was kept, the headline is the total reported, not given.
  const { kept, notKept } = splitKept(donations);
  const allNotKept = kept.length === 0;
  const notKeptTotal = notKept.reduce((s, d) => s + (Number(d.amount) || 0), 0);
  const notKeptByParty = notKept.length > 0 && notKept.every((d) => (d.recipient_type ?? '').trim() === 'Political Party');
  // The list's date column: 'Date' when a row has no accepted date and shows the received date (EC ReceivedDate).
  const listDateLabel = donations.slice(0, 100).some((d) => !d.accepted_date) ? 'Date' : 'Accepted';

  // Roll-ups (kept donations only)
  const total = kept.reduce((s, d) => s + (Number(d.amount) || 0), 0);
  const byType = new Map<string, { count: number; total: number }>();
  for (const d of kept) {
    const t = d.recipient_type || '(unknown)';
    const ex = byType.get(t) ?? { count: 0, total: 0 };
    ex.count += 1;
    ex.total += Number(d.amount) || 0;
    byType.set(t, ex);
  }
  const typeRows = Array.from(byType.entries())
    .map(([type, v]) => ({ type, ...v }))
    .sort((a, b) => b.total - a.total);

  // Per-recipient roll-up
  const byRecipient = new Map<string, { name: string; type: string | null; count: number; total: number; first: string | null; last: string | null }>();
  for (const d of kept) {
    const key = d.recipient_name || '(unspecified)';
    const ex = byRecipient.get(key) ?? { name: key, type: d.recipient_type, count: 0, total: 0, first: null, last: null };
    ex.count += 1;
    ex.total += Number(d.amount) || 0;
    const dateStr = d.accepted_date || d.received_date;
    if (dateStr) {
      if (!ex.first || dateStr < ex.first) ex.first = dateStr;
      if (!ex.last || dateStr > ex.last) ex.last = dateStr;
    }
    byRecipient.set(key, ex);
  }
  const recipientRows = Array.from(byRecipient.values()).sort((a, b) => b.total - a.total);

  // Cross-link: APPGs this donor funds (using their canonical name)
  const { data: appgFunderHits, error: appgFunderHitsErr } = await cachedQuery(['q:app/donors/[slug]/page.tsx:f8e77b0e7d', JSON.stringify([ranked, canonicalName])], tableTags('appg_funders'), () => supabase
    .from('appg_funders')
    .select('appg_slug, value_band, description, received_date, source')
    .ilike('source', `%${ranked[0] ?? canonicalName}%`)
    .limit(200));
  if (appgFunderHitsErr && appgFunderHitsErr.code !== 'PGRST116') throw new Error(`/donors/[slug] appg_funders: ${appgFunderHitsErr.message}`);
  const matchedAppgFunderRows = (appgFunderHits || []).filter(
    (f: { source: string }) => donorNameToSlug(f.source) === slug,
  );

  // Cross-link: government contracts held by this donor, matched by Companies House number only (owner's rule, job 71
  // Part 1; day job 27 Oct 2026 Part 2), never by name and never for individual donors. The donor's numbers come from
  // its own donations that are not from individuals; their contracts come from organisation_contracts (migration
  // 2026-10-27c): each counted contract (government_contracts_counted, one per notice, superseded change notices left
  // out) whose Find a Tender notice gives the supplier exactly that one number, the same rows as /organisations and
  // /donations/government-contractors. Frameworks are kept apart (potential value, never added up).
  type ContractRow = { id: number; dept_slug: string; title: string | null; value: number | null; awarded_date: string | null; supplier: string | null; ocid: string | null; is_framework: boolean; panel_lot: boolean; lot_suppliers: number | null; lot_value: number | null };
  let numberMatched: ContractRow[] = [];
  if (donorNumbers.length) {
    const { data: contractHits, error: contractHitsErr } = await cachedQuery(['q:app/donors/[slug]/page.tsx:546b2e5bae', JSON.stringify([donorNumbers])], tableTags('organisation_contracts'), () => supabase
      .from('organisation_contracts')
      .select('id, dept_slug, title, value, awarded_date, supplier, ocid, is_framework, panel_lot, lot_suppliers, lot_value')
      .in('company_number', donorNumbers)
      .eq('superseded', false)
      .order('awarded_date', { ascending: false, nullsFirst: false })
      .limit(2000));
    if (contractHitsErr) throw new Error(`/donors/[slug] organisation_contracts: ${contractHitsErr.message}`);
    numberMatched = (contractHits || []) as ContractRow[];
  }
  // ENTRY 1318: per-supplier panel lots are listed (one line a lot) and not added to the contract totals (lib/panel-lots.ts).
  const matchedContracts = numberMatched.filter((c) => !c.is_framework && !c.panel_lot);
  const matchedFrameworks = numberMatched.filter((c) => c.is_framework && !c.panel_lot);
  const matchedPanels = onePerLot(numberMatched.filter((c) => c.panel_lot));
  // The buyer on a contract is often not a government department (academy trusts, councils,
  // NHS bodies), so only a buyer we have a department page for is linked; others are shown by
  // name. Linking every buyer to /departments/<buyer> gave 404s (ChatGPT audit, 15 Oct 2026).
  // A value the buyer did not publish is counted as unpublished, never as £0.
  const deptBySlug = new Map(departments.map((d) => [d.slug, d.name]));
  const buyerName = (slug: string) => deptBySlug.get(slug) ?? slug.split('-').map((w) => (w.length > 3 || /^(nhs|uk|hm)$/i.test(w) ? w.charAt(0).toUpperCase() + w.slice(1) : w)).join(' ').replace(/^./, (c) => c.toUpperCase())
    // Initials stay in capitals as whole words (owner, 1 Nov 2026).
    .replace(/\b(nhs|ccg|icb|hmrc|mod|dwp|bbc|uk|gp)\b/gi, (w) => w.toUpperCase());
  const contractsByDept = new Map<string, { dept: string; name: string; isDept: boolean; count: number; total: number; unpublished: number }>();
  for (const c of matchedContracts) {
    const ex = contractsByDept.get(c.dept_slug) ?? { dept: c.dept_slug, name: buyerName(c.dept_slug), isDept: deptBySlug.has(c.dept_slug), count: 0, total: 0, unpublished: 0 };
    ex.count += 1;
    if (c.value == null) ex.unpublished += 1; else ex.total += Number(c.value);
    contractsByDept.set(c.dept_slug, ex);
  }
  const unpublishedValues = matchedContracts.filter((c) => c.value == null).length;
  const contractDeptRows = Array.from(contractsByDept.values()).sort((a, b) => b.total - a.total);
  // Record-level list (audit reassessment, 16 Oct 2026): each contract, newest first, linked to our own contract history
  // page where we have one (ENTRY 412 (2)), else with its procurement id as text; Find a Tender itself is
  // linked only in the Sources fold (owner, Cowork ENTRY 410, 412, 423).
  const contractRecords = [...matchedContracts, ...matchedFrameworks, ...matchedPanels].sort((a, b) => (b.awarded_date || '').localeCompare(a.awarded_date || ''));
  const contractPages = await ocidsWithContractPages(contractRecords.slice(0, 50).map((c) => c.ocid));
  const totalContractValue = matchedContracts.reduce((s, c) => s + Number(c.value || 0), 0);
  // "What followed": one list, newest first, of this donor's donations and the records for the same Companies House
  // number. Each list is capped at the newest WHAT_FOLLOWED_CAP. Shown only when there is at least one record besides
  // the donations.
  type FollowedRow = { key: string; date: string | null; tag: 'Donation' | 'Contract' | 'Grant' | 'Meeting' | 'Lobbying'; line: string };
  const followedRows: FollowedRow[] = [];
  const followedCaps: string[] = [];
  const showFollowed = !!followed && donorNumbers.length > 0 && (contractRecords.length + followed.grants.length + followed.meetings.length + followed.lobbying.length) > 0;
  if (followed && showFollowed) {
    const cap = WHAT_FOLLOWED_CAP;
    const capNote = (shown: number, total: number, what: string) => { if (total > shown) followedCaps.push(`Newest ${shown} of ${total.toLocaleString('en-GB')} ${what} shown.`); };
    const newestDonations = [...donations].sort((a, b) => (b.accepted_date || b.received_date || '').localeCompare(a.accepted_date || a.received_date || '')).slice(0, cap);
    for (const d of newestDonations) followedRows.push({ key: `d${d.id}`, date: d.accepted_date || d.received_date, tag: 'Donation', line: `${fmtMoney(d.amount)} to ${d.recipient_name?.trim() || 'a recipient not recorded'}${donationNotKept(d) ? ` (${notKeptStatus(d).toLowerCase()}, not kept)` : ''}` });
    capNote(newestDonations.length, donations.length, 'donations');
    for (const c of contractRecords.slice(0, cap)) {
      const value = c.panel_lot ? panelLine(fmtMoney(Number(c.lot_value ?? c.value ?? 0)), c.lot_suppliers ?? 0) : c.value == null ? 'value not published' : c.is_framework ? `framework maximum ${fmtMoney(c.value)}` : fmtMoney(c.value);
      followedRows.push({ key: `c${c.id}`, date: c.awarded_date, tag: 'Contract', line: `${buyerName(c.dept_slug)}: ${c.title?.trim() || 'title not published'}, ${value}` });
    }
    capNote(Math.min(cap, contractRecords.length), contractRecords.length, 'contracts');
    for (const g of followed.grants) followedRows.push({ key: `g${g.identifier}`, date: g.award_date, tag: 'Grant', line: `${g.funder_name?.trim() || 'Funder not published'}: ${g.title?.trim() || g.scheme_title?.trim() || 'title not published'}, ${g.amount == null ? 'amount not published' : fmtMoney(g.amount)}` });
    capNote(followed.grants.length, followed.grantsTotal, 'grants');
    for (const m of followed.meetings) followedRows.push({ key: `m${m.meeting_key}`, date: m.date_flag ? null : m.meeting_date, tag: 'Meeting', line: `${m.minister_name}: ${m.purpose?.trim() || 'purpose not published'}` });
    capNote(followed.meetings.length, followed.meetingsTotal, 'meetings');
    for (const l of followed.lobbying) followedRows.push({ key: `l${l.firm}${l.start}`, date: l.start, tag: 'Lobbying', line: `${l.firm}, ${l.label}` });
    capNote(followed.lobbying.length, followed.lobbyingTotal, 'lobbying quarters');
    followedRows.sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''));
  }
  const followedDated = followedRows.filter((r) => r.date);
  const followedUndated = followedRows.filter((r) => !r.date);
  const followedCounts = (['Donation', 'Contract', 'Grant', 'Meeting', 'Lobbying'] as const).map((t) => [t, followedRows.filter((r) => r.tag === t).length] as const);
  // Bequests shown in "Each donation" (the newest 100): when some fall outside it, the bequest line says so.
  const bequestsShown = donations.slice(0, 100).filter((d) => d.is_bequest).length;
  let appgsFunded: Array<{ slug: string; title: string; category: string | null }> = [];
  if (matchedAppgFunderRows.length > 0) {
    const slugs = Array.from(new Set(matchedAppgFunderRows.map((f) => f.appg_slug)));
    const { data: appgRows, error: appgRowsErr } = await cachedQuery(['q:app/donors/[slug]/page.tsx:ecc607f774', JSON.stringify([slugs])], tableTags('appgs'), () => supabase
      .from('appgs')
      .select('slug, title, category')
      .in('slug', slugs));
    if (appgRowsErr && appgRowsErr.code !== 'PGRST116') throw new Error(`/donors/[slug] appgs: ${appgRowsErr.message}`);
    appgsFunded = (appgRows || []) as Array<{ slug: string; title: string; category: string | null }>;
  }

  // Look up member_ids for any MP recipients — to link rows to /mps/[id].
  const mpRecipientNames = donations
    .filter((d) => d.recipient_type && /\bMP\b|Regulated Donee/i.test(d.recipient_type))
    .map((d) => (d.recipient_name || '').trim())
    .filter((n) => n);
  const uniqueMpNames = Array.from(new Set(mpRecipientNames));
  type MpRow = { member_id: number; display_name: string | null; name: string | null };
  const mpByName = new Map<string, MpRow>();
  if (uniqueMpNames.length > 0) {
    // For each unique recipient name, try to find a current MP that matches.
    // We just need first-word + last-word substring match.
    const { data: mps, error: mpsErr } = await cachedQuery(['q:app/donors/[slug]/page.tsx:fda0ab2a36'], tableTags('mps'), () => supabase.from('mps').select('member_id, display_name, name').eq('current_member', true));
    if (mpsErr && mpsErr.code !== 'PGRST116') throw new Error(`/donors/[slug] mps: ${mpsErr.message}`);
    if (mps) {
      for (const rn of uniqueMpNames) {
        const lower = rn.toLowerCase();
        const tokens = lower.split(/[\s,.\-]+/).filter(Boolean);
        for (const m of mps as MpRow[]) {
          const candidate = (m.display_name || m.name || '').toLowerCase();
          if (!candidate) continue;
          const candTokens = candidate.split(/[\s,.\-]+/).filter(Boolean);
          if (candTokens.every((c: string) => tokens.some((t: string) => t === c || t.startsWith(c)))) {
            mpByName.set(rn, m);
            break;
          }
        }
      }
    }
  }

  const sector = sectorForDonor(canonicalName);
  const firstDate = donations.reduce<string | null>((min, d) => {
    const x = d.accepted_date || d.received_date;
    return x && (!min || x < min) ? x : min;
  }, null);
  const lastDate = donations.reduce<string | null>((max, d) => {
    const x = d.accepted_date || d.received_date;
    return x && (!max || x > max) ? x : max;
  }, null);

  // Aggregate flags across this donor's record
  const flaggedReturned = donations.filter((d) => d.returned_date).length;
  const flaggedImpermissible = donations.filter((d) => d.impermissibility_reason).length;
  const flaggedConcealment = donations.filter((d) => d.attempted_concealment === true).length;
  const crn = (donations[0].company_registration_number || '').trim();
  const sampleAddress = [donations[0].addr_line1, donations[0].addr_town, donations[0].addr_country].filter(Boolean).join(', ');

  return (
    <OpenGovShell pageStamp="Donors">
      {/* Structured data (owner, 1 Nov 2026): the donor as the header shows it (donor_type of its records). */}
      <JsonLd data={buildDonorEntity({ slug, name: canonicalName.trim(), individual: (donations[0].donor_type ?? '') === 'Individual' })} />
      <BackLink fallbackHref="/donors" label="← Back" className="no-hover-scale" style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', marginTop: '-6%', marginBottom: '12px', color: INK, textDecoration: 'none', fontSize: 'clamp(18px, 2.2vw, 28px)', transform: 'rotate(-0.2deg)' }} />

      <header style={{ borderBottom: `1px solid ${INK_HAIRLINE}`, paddingBottom: '20px', marginBottom: '24px' }}>
        <p style={{ fontSize: '15px', textTransform: 'uppercase', letterSpacing: '0.3em', marginBottom: '12px' }}>
          Donor · Electoral Commission record
        </p>
        <h1 style={{ fontFamily: 'var(--font-special-elite), monospace', fontSize: 'clamp(28px, 4vw, 46px)', fontWeight: 'bold', letterSpacing: '-0.02em', marginBottom: '8px', lineHeight: 1.15 }}>
          {canonicalName}
        </h1>
        {resolved.others.length > 0 && (
          <p style={{ fontSize: '15px', lineHeight: 1.6, margin: '0 0 8px' }}>
            A different registered name has the same web address; its records are on their own page:{' '}
            {resolved.others.map((o, k) => (
              <span key={o.slug}>{k > 0 && ', '}<Link href={`/donors/${o.slug}`} style={{ color: ACCENT, textDecoration: 'underline' }}>{o.label}</Link></span>
            ))}
          </p>
        )}
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
          {donations[0].donor_type && (
            <span style={{ fontSize: '15px', padding: '3px 8px', border: `1px solid ${INK_HAIRLINE}`, color: INK_SOFT }}>{donations[0].donor_type}</span>
          )}
          {sector && sector.label.toLowerCase() !== (donations[0].donor_type ?? '').toLowerCase() && (
            <span style={{ fontSize: '15px', padding: '3px 8px', border: `1px solid ${sector.colour}`, color: sector.colour }}>{sector.label}</span>
          )}
          {crn && (
            <span style={{ fontSize: '15px', padding: '3px 8px', border: `1px solid ${INK_HAIRLINE}`, color: INK_SOFT }}>Companies House {crn}</span>
          )}
        </div>
        {sampleAddress && <p style={{ fontSize: '15px', marginTop: '8px' }}>{sampleAddress}</p>}
        {/* Follow this donor (job 74): a weekly email when the Electoral Commission publishes a new donation. */}
        <div style={{ marginTop: '14px' }}>
          <FollowButton kind="donor" targetKey={slug} label={canonicalName} />
        </div>
      </header>

      {/* ENTRY 1425: a donor none of whose donations was kept. */}
      {allNotKept && (
        <p style={{ marginBottom: '24px', padding: '12px 14px', background: CREAM, fontSize: '15px', lineHeight: 1.6 }}>
          <strong>Every donation listed here was returned by the recipient</strong>
        </p>
      )}

      {publicFunds && (
        <div style={{ marginBottom: '24px', padding: '12px 14px', background: CREAM, fontSize: '15px', lineHeight: 1.6 }}>
          <strong>Public money, not a private donation.</strong> The Electoral Commission records public funds paid to political parties alongside donations. They include Short Money from the House of Commons and Cranborne Money from the House of Lords, which support opposition parties in Parliament, Policy Development Grants from the Electoral Commission, support from the devolved parliaments and assemblies, and other payments from public bodies such as government grants.
        </div>
      )}

      <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '14px', marginBottom: '28px' }}>
        {allNotKept ? (
          <Tile label="Total reported under this registered name" value={fmtMoney(notKeptTotal)} sub={`${notKept.length.toLocaleString('en-GB')} ${notKept.length === 1 ? 'donation' : 'donations'}, none kept`} accent={ACCENT} />
        ) : (
          <Tile label="Total given under this registered name" value={fmtMoney(total)} sub={`${kept.length.toLocaleString('en-GB')} ${kept.length === 1 ? 'donation' : 'donations'}`} accent={ACCENT} />
        )}
        {recipientRows.length > 0 && <Tile label="Recipients" value={recipientRows.length.toLocaleString('en-GB')} sub="distinct entities" accent={INK_SOFT} />}
        <Tile label="Period" value={firstDate && lastDate ? (new Date(firstDate).getFullYear() === new Date(lastDate).getFullYear() ? String(new Date(firstDate).getFullYear()) : `${new Date(firstDate).getFullYear()} to ${new Date(lastDate).getFullYear()}`) : ''} sub={allNotKept ? 'first to last received' : 'first to last accepted'} accent={INK_SOFT} />
        {flaggedReturned + flaggedImpermissible + flaggedConcealment > 0 && (
          <Tile label="Flagged" value={String(flaggedReturned + flaggedImpermissible + flaggedConcealment)} sub={`${flaggedReturned} returned · ${flaggedImpermissible} impermissible · ${flaggedConcealment} concealment`} accent={DANGER} />
        )}
      </section>

      {/* ENTRY 1425 (owner approved): donations the recipient gave back or did not accept, left out of the totals above and
          listed here with their count and exact total (lib/donation-kept.ts). */}
      {notKept.length > 0 && (
        <section aria-labelledby="not-kept" style={{ marginBottom: '28px' }}>
          <h2 id="not-kept" style={sectionH2}>{notKeptHeading(notKeptByParty)}</h2>
          <p style={{ fontSize: '15px', lineHeight: 1.6, margin: '0 0 10px', maxWidth: '70ch' }}>
            {notKept.length.toLocaleString('en-GB')} {notKept.length === 1 ? 'donation' : 'donations'}, {exactPounds(notKeptTotal)} in all{allNotKept ? '.' : ', not counted in the totals on this page.'}
          </p>
          <NoJsPager id="donor-not-kept" count={notKept.length} rows="> tbody > tr" size={10} cards={[null, 'Recipient', 'Amount', 'Status', 'Source']} title={1}>
          <table style={tableStyle}>
            <thead>
              <tr style={headerRow}>
                <th style={th}>Date</th>
                <th style={{ ...th, textAlign: 'left' }}>Recipient</th>
                <th style={{ ...th, textAlign: 'right' }}>Amount</th>
                <th style={{ ...th, textAlign: 'left' }}>Status</th>
                <th style={th}>Source</th>
              </tr>
            </thead>
            <tbody>
              {notKept.map((d) => (
                <tr key={d.id} style={{ borderBottom: `1px solid ${INK_HAIRLINE}` }}>
                  <td style={{ ...td, whiteSpace: 'nowrap' }}>{fmtDay(d.accepted_date || d.received_date)}</td>
                  <td style={{ ...td, textAlign: 'left', overflowWrap: 'anywhere' }}>{d.recipient_name || 'Not recorded'}</td>
                  <td style={{ ...td, textAlign: 'right', fontFamily: 'monospace', fontWeight: 'bold' }}>{exactPounds(Number(d.amount) || 0)}</td>
                  <td style={{ ...td, textAlign: 'left' }}>{notKeptStatus(d)}</td>
                  <td style={{ ...td, whiteSpace: 'nowrap' }}>
                    {d.ec_ref ? (
                      <a data-og-row-source="" href={ecDonationSearchUrl(d.ec_ref)} target="_blank" rel="noopener noreferrer" aria-label={`Electoral Commission record of this donation, ${fmtDay(d.accepted_date || d.received_date)}`} style={{ color: ACCENT, textDecoration: 'underline' }}>Electoral Commission&nbsp;↗</a>
                    ) : 'n/a'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </NoJsPager>
        </section>
      )}

      {/* Registered names (24 Oct 2026): these totals cover this name only. Similar names are listed as possibly
          related, never combined. */}
      <section aria-label="About these totals" style={{ marginTop: '-14px', marginBottom: '28px', fontSize: '15px', lineHeight: 1.6 }}>
        <p style={{ margin: 0, maxWidth: '70ch' }}>
          The Electoral Commission records donors by the name given on each report. The same person or company may appear under more than one name; these totals are not combined.
        </p>
        {/* T1-A3 (4) (owner approved): the spellings this page adds together (they differ only in case, spacing or
            punctuation), so a reader can see why the total covers more than one written form. Shown only when there
            are two or more. */}
        {(() => {
          const spellings = [...new Set(donations.map((d) => String(donorDisplayName((d.donor_name ?? '').trim()))).filter(Boolean))].sort((a, b) => a.localeCompare(b));
          return spellings.length > 1 ? (
            <p style={{ margin: '10px 0 0', maxWidth: '70ch' }}>
              Recorded under {spellings.length} spellings, added together here: {spellings.map((n, i) => <span key={n}>{i > 0 ? '; ' : ''}&ldquo;{n}&rdquo;</span>)}.
            </p>
          ) : null;
        })()}
        {/* Bequests (owner, 1 Nov 2026): political_donations.is_bequest is the Electoral Commission's IsBequest flag. Shown
            only when this donor has at least one; pages with none are unchanged. */}
        {bequestCount > 0 && (
          <p style={{ margin: '10px 0 0', maxWidth: '70ch', color: INK }}>
            {bequestCount === donations.length
              ? "The Electoral Commission records every donation on this page as a bequest: money left to the recipient in a will, paid from the donor's estate."
              : `The Electoral Commission records ${bequestCount} of these donations as bequests: money left to the recipient in a will, paid from the donor's estate. ${bequestsShown < bequestCount ? 'The newest 100 donations are listed below; bequests among them are marked.' : 'They are marked in the list below.'}`}{' '}
            <Link href="/donations/bequest" style={{ color: ACCENT, textDecoration: 'underline' }}>See every political donation left in a will</Link>
          </p>
        )}
        {relatedNames.length > 0 && (
          <div style={{ marginTop: '14px' }}>
            <h2 style={{ ...sectionH2, marginBottom: '4px' }}>Other donor names that may be related</h2>
            <p style={{ margin: '0 0 8px', maxWidth: '70ch' }}>
              A name similarity only, not a confirmed identity: these names share the first and last word with this one once titles and punctuation are set aside. Each has its own page and totals.
            </p>
            <ul style={{ margin: 0, paddingLeft: '1.2em' }}>
              {relatedNames.map((r) => (
                <li key={r.slug} style={{ marginBottom: '2px' }}>
                  <Link href={`/donors/${r.slug}`} style={{ color: ACCENT, textDecoration: 'underline' }}>{r.name}</Link>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {/* MP2f (9 Nov 2026): on phones each section below the totals is a fold of its own with its count (SubFold: native
          <details> under 640px, unchanged from 640px up), so the page opens short with JavaScript on or off. T1-GUARD (owner
          approved 13 Nov 2026): the same folds on tablets, up to 1,023px; desktop unchanged. */}
      {/* Who they are (owner, 31 Oct 2026): the donor's background from public records and published reporting, each fact
          with its source, shown as written (lib/donor-profile.ts). Only when a profile exists. */}
      {background && (
        <SubFold tablets label="Who they are" summary={`${background.profile.facts.length} facts`}>
        <section aria-labelledby="donor-background" style={{ marginBottom: '28px', fontSize: '15px', lineHeight: 1.6, color: INK }}>
          <h2 id="donor-background" style={sectionH2}>Who they are</h2>
          <p style={{ margin: '0 0 12px', maxWidth: '70ch' }}>
            Background from public records and published reporting, each with its source. It describes who the donor is. It does not suggest that any donation bought influence.
          </p>
          {LABEL_ORDER.filter((label) => background.profile.facts.some((f) => f.label === label)).map((label) => (
            <div key={label}>
              {/* The section heading already says "Who they are", so that group has no label of its own. */}
              {label !== 'Who they are' && <h3 style={{ ...sectionH2, fontSize: '17px', borderBottom: 'none', paddingBottom: 0, margin: '16px 0 6px' }}>{label}</h3>}
              {background.profile.facts.filter((f) => f.label === label).map((f, i) => (
                <p key={i} style={{ margin: '0 0 10px', maxWidth: '70ch', overflowWrap: 'anywhere' }}>
                  {f.text}{' '}
                  <span data-og-citations="" style={{ whiteSpace: 'normal' }}>
                    Source:{' '}
                    <a href={f.source.url} target="_blank" rel="noopener noreferrer" style={{ color: ACCENT, textDecoration: 'underline' }}>{f.source.title}</a>
                  </span>
                </p>
              ))}
            </div>
          ))}
          {background.otherSlugs.length > 0 && (
            <p style={{ margin: '14px 0 0', maxWidth: '70ch' }}>
              This background also covers donations recorded under:{' '}
              {background.otherSlugs.map((s, i) => (
                <span key={s}>
                  {i > 0 && ', '}
                  <Link href={`/donors/${s}`} style={{ color: ACCENT, textDecoration: 'underline' }}>{registry.bySlug.get(s)?.label ?? s}</Link>
                </span>
              ))}
            </p>
          )}
          <p style={{ margin: '14px 0 0' }}>
            Last checked {new Date(`${background.profile.last_checked}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })}
          </p>
        </section>
        </SubFold>
      )}

      {typeRows.length > 0 && (
      <SubFold tablets label="How the money was split" summary={`${typeRows.length} ${typeRows.length === 1 ? 'type' : 'types'}`}>
      <section style={{ marginBottom: '28px' }}>
        <h2 style={sectionH2}>How the money was split</h2>
        <NoJsPager id="slug-0" count={(typeRows).length} rows="> tbody > tr" size={10}>
        <table style={tableStyle}>
          <thead>
            <tr style={headerRow}>
              <th style={{ ...th, textAlign: 'left' }}>Recipient type</th>
              <th style={th}>Donations</th>
              <th style={{ ...th, textAlign: 'right' }}>Total</th>
            </tr>
          </thead>
          <tbody>
            {typeRows.map((r) => (
              <tr key={r.type} style={{ borderBottom: `1px solid ${INK_HAIRLINE}` }}>
                <td style={{ ...td, textAlign: 'left' }}>{r.type}</td>
                <td style={td}>{r.count.toLocaleString('en-GB')}</td>
                <td style={{ ...td, textAlign: 'right', fontFamily: 'monospace', fontWeight: 'bold' }}>{fmtMoney(r.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        </NoJsPager>
      </section>
      </SubFold>
      )}

      {/* What followed (owner, 1 Nov 2026): records only, matched by Companies House number; no commentary. */}
      {showFollowed && (
        <SubFold tablets label="What followed" summary={null}>
        <section aria-labelledby="what-followed" style={{ marginBottom: '28px', fontSize: '15px', lineHeight: 1.6, color: INK }}>
          <h2 id="what-followed" style={sectionH2}>What followed</h2>
          <p style={{ margin: '0 0 8px', maxWidth: '70ch' }}>
            Donations and other public records for the same organisation, matched by Companies House number, in date order. Records appearing together does not mean one caused the other.
          </p>
          {/* Which number the records are held under, and whose it is on the public record (owner, 1 Nov 2026). */}
          {donorNumbers.map((n) => {
            const owner = followed?.orgs.find((o) => o.company_number === n);
            return (
              <p key={n} style={{ margin: '0 0 8px', maxWidth: '70ch', color: INK }}>
                Records held under Companies House number {n}, the number given on this donor&apos;s donations.{owner ? ` On the public record this number belongs to: ${owner.name}.` : ''}
              </p>
            );
          })}
          <p style={{ margin: '0 0 8px' }}>{followedCounts.filter(([, n]) => n > 0).map(([t, n]) => `${t} ${n}`).join(' · ')}</p>
          {followedCaps.length > 0 && <p style={{ margin: '0 0 8px' }}>{followedCaps.join(' ')}</p>}
          {[{ label: null as string | null, rows: followedDated }, { label: 'Date not published', rows: followedUndated }].filter((g) => g.rows.length > 0).map((g) => (
            <div key={g.label ?? 'dated'}>
              {g.label && <h3 style={{ fontSize: '15px', fontWeight: 'bold', margin: '14px 0 4px' }}>{g.label}</h3>}
              <NoJsPager id={`followed-${g.label ? "undated" : "dated"}`} count={g.rows.length} rows="> li" size={10}>
<ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
                {g.rows.map((r) => (
                  <li key={r.key} style={{ padding: '6px 0', borderBottom: `1px solid ${INK_HAIRLINE}`, overflowWrap: 'anywhere' }}>
                    {r.date && <span style={{ fontFamily: 'monospace', whiteSpace: 'nowrap', marginRight: '8px' }}>{fmtLongDay(r.date)}</span>}
                    <span style={{ display: 'inline-block', fontSize: '15px', padding: '0 8px', marginRight: '8px', border: `1px solid ${INK_HAIRLINE}`, color: r.tag === 'Donation' ? INK : ACCENT, whiteSpace: 'nowrap' }}>{r.tag}</span>
                    <span>{r.line}</span>
                  </li>
                ))}
              </ul>
</NoJsPager>
            </div>
          ))}
          {followed && followed.orgs.length > 0 && (
            <p style={{ margin: '10px 0 0' }}>
              {followed.orgs.map((o, i) => (
                <span key={o.slug}>{i > 0 && ' · '}<Link href={`/organisations/${o.slug}`} className="og-tap" style={{ color: ACCENT, textDecoration: 'underline' }}>See the full organisation record{followed.orgs.length > 1 ? ` (${o.name})` : ''}</Link></span>
              ))}
            </p>
          )}
        </section>
        </SubFold>
      )}

      {appgsFunded.length > 0 && (
        <SubFold tablets label={`Also funds ${appgsFunded.length} APPG${appgsFunded.length === 1 ? '' : 's'}`} summary={null}>
        <section style={{ marginBottom: '28px', padding: '14px 16px', background: 'rgba(20,16,13,0.04)', borderLeft: `3px solid ${WARN}` }}>
          <h2 style={{ ...sectionH2, marginTop: 0, marginBottom: '8px' }}>Also funds {appgsFunded.length} APPG{appgsFunded.length === 1 ? '' : 's'}</h2>
          <p style={{ fontSize: '15px', marginBottom: '12px' }}>This donor pays the secretariat of these All-Party Parliamentary Groups. Officers of these groups are MPs running a lobby this donor underwrites.</p>
          <NoJsPager id="donor-appgs" count={(appgsFunded).length} rows="> li" size={10}>
          <ul style={{ listStyle: 'none', padding: 0, margin: 0, fontSize: '15px' }}>
            {appgsFunded.map((a) => (
              <li key={a.slug} style={{ padding: '4px 0' }}>
                <strong>{a.title}</strong>
                {a.category && <span style={{ fontSize: '15px' }}> · {a.category}</span>}
              </li>
            ))}
          </ul>
          </NoJsPager>
        </section>
        </SubFold>
      )}

      {contractRecords.length > 0 && (
        <SubFold tablets label="Public contracts" summary={`${contractRecords.length.toLocaleString('en-GB')} records`}>
        <section style={{ marginBottom: '28px', padding: '14px 16px', background: 'rgba(20,16,13,0.04)', borderLeft: `3px solid ${DANGER}` }}>
          <h2 style={{ ...sectionH2, marginTop: 0, marginBottom: '8px' }}>{matchedContracts.length === 0 && matchedFrameworks.length === 0 ? panelPlacesText(matchedPanels.length) : matchedContracts.length === 0 ? `On ${matchedFrameworks.length} UK public framework${matchedFrameworks.length === 1 ? '' : 's'}` : `Also holds ${matchedContracts.length} UK public contract${matchedContracts.length === 1 ? '' : 's'}`}{matchedContracts.length === 0 ? '' : unpublishedValues === matchedContracts.length ? ' · values not published' : ` · ${fmtMoney(totalContractValue)}${unpublishedValues ? ` (value not published for ${unpublishedValues})` : ''}`}{matchedFrameworks.length && matchedContracts.length ? ` · on ${matchedFrameworks.length} framework${matchedFrameworks.length === 1 ? '' : 's'}` : ''}</h2>
          <p style={{ fontSize: '15px', marginBottom: '12px' }}>This donor&rsquo;s Companies House number also appears for a supplier on Find a Tender, the government&rsquo;s register of public contracts. Contracts are matched by that number only, never by name; no causal link is implied between the donations on this page and the contracts below.{matchedContracts.length > 0 ? ' Public bodies awarding the work:' : ''}</p>
          {matchedContracts.length > 0 && (
          <NoJsPager id="slug-1" count={(contractDeptRows).length} rows="> tbody > tr" size={10} cards={[null, 'Contracts', 'Total value']} title={1}>
          <table style={{ ...tableStyle, marginBottom: '8px' }}>
            <thead>
              <tr style={headerRow}>
                <th style={{ ...th, textAlign: 'left' }}>Contracting authority</th>
                <th style={th}>Contracts</th>
                <th style={{ ...th, textAlign: 'right' }}>Total value</th>
              </tr>
            </thead>
            <tbody>
              {contractDeptRows.map((r) => (
                <tr key={r.dept} style={{ borderBottom: `1px solid ${INK_HAIRLINE}` }}>
                  <td style={{ ...td, textAlign: 'left' }}>
                    {r.isDept
                      ? <Link href={`/departments/${r.dept}`} style={{ color: ACCENT, textDecoration: 'underline' }}>{r.name}</Link>
                      : r.name}
                  </td>
                  <td style={td}>{r.count.toLocaleString('en-GB')}</td>
                  <td style={{ ...td, textAlign: 'right', fontFamily: 'monospace', fontWeight: 'bold' }}>
                    {r.unpublished === r.count ? 'Not published' : `${fmtMoney(r.total)}${r.unpublished ? ` + ${r.unpublished} unpublished` : ''}`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </NoJsPager>
          )}
          {matchedPanels.length > 0 && <p style={{ fontSize: '15px', marginBottom: '8px' }}>{PANEL_NOT_ADDED}</p>}
          {matchedFrameworks.length > 0 && (
            <p style={{ fontSize: '15px', marginBottom: '8px' }}>A framework&rsquo;s value is the most that every supplier on it could be paid: potential value, not spending. Framework values are listed below but are not added to the contract value.</p>
          )}
          <h3 style={{ fontFamily: 'var(--font-special-elite), monospace', fontSize: '17px', fontWeight: 'bold', margin: '16px 0 8px' }}>Each contract{contractRecords.length > 50 ? ` · newest 50 of ${contractRecords.length}` : ''}</h3>
          <div style={{ overflowX: 'auto', marginBottom: '10px' }}>
            <NoJsPager id="slug-2" count={(contractRecords.slice(0, 50)).length} rows="> tbody > tr" size={10} cards={[null, 'Buyer', 'Awarded', 'Value']} title={1}>
            <table style={{ ...tableStyle, minWidth: '560px' }}>
              <thead>
                <tr style={headerRow}>
                  <th style={{ ...th, textAlign: 'left' }}>Contract</th>
                  <th style={{ ...th, textAlign: 'left' }}>Buyer</th>
                  <th style={th}>Awarded</th>
                  <th style={{ ...th, textAlign: 'right' }}>Value</th>
                </tr>
              </thead>
              <tbody>
                {contractRecords.slice(0, 50).map((c) => (
                  <tr key={c.id} style={{ borderBottom: `1px solid ${INK_HAIRLINE}` }}>
                    <td style={{ ...td, textAlign: 'left', overflowWrap: 'anywhere' }}>
                      {c.title || 'Untitled contract'}
                      {c.ocid && (
                        <>
                          <br />
                          {contractPages.has(c.ocid)
                            ? <Link href={`/contracts/${c.ocid}`} style={{ fontSize: '15px', color: ACCENT, textDecoration: 'underline' }}>Contract history</Link>
                            : <span style={{ fontSize: '15px' }}>Procurement {c.ocid}</span>}
                        </>
                      )}
                    </td>
                    <td style={{ ...td, textAlign: 'left' }}>
                      {deptBySlug.has(c.dept_slug)
                        ? <Link href={`/departments/${c.dept_slug}`} style={{ color: ACCENT, textDecoration: 'underline' }}>{buyerName(c.dept_slug)}</Link>
                        : buyerName(c.dept_slug)}
                    </td>
                    <td style={{ ...td, whiteSpace: 'nowrap' }}>{fmtDay(c.awarded_date)}</td>
                    <td style={{ ...td, textAlign: 'right', fontFamily: 'monospace', fontWeight: 'bold' }}>
                      {c.panel_lot ? <span style={{ fontWeight: 'normal' }}>{panelLine(fmtMoney(Number(c.lot_value ?? c.value ?? 0)), c.lot_suppliers ?? 0)}</span> : c.value == null ? 'Not published' : fmtMoney(c.value)}
                      {c.is_framework && <span style={{ display: 'block', fontWeight: 'normal', fontSize: '15px' }}>framework maximum: potential value, not spending</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </NoJsPager>
          </div>
          <Link href="/donations/government-contractors" style={{ fontSize: '15px', color: ACCENT, textDecoration: 'underline' }}>See every contractor that also donates &rarr;</Link>
        </section>
        </SubFold>
      )}

      {recipientRows.length > 0 && (
      <SubFold tablets label="Recipients" summary={`top ${Math.min(recipientRows.length, 50)}`}>
      <section style={{ marginBottom: '32px' }}>
        <h2 style={sectionH2}>Recipients · top {Math.min(recipientRows.length, 50)}</h2>
        <NoJsPager id="slug-3" count={(recipientRows.slice(0, 50)).length} rows="> tbody > tr" size={10} cards={[null, 'Type', 'Donations', 'Total']} title={1}>
        <table style={tableStyle}>
          <thead>
            <tr style={headerRow}>
              <th style={{ ...th, textAlign: 'left' }}>Recipient</th>
              <th style={{ ...th, textAlign: 'left' }}>Type</th>
              <th style={th}>Donations</th>
              <th style={{ ...th, textAlign: 'right' }}>Total</th>
            </tr>
          </thead>
          <tbody>
            {recipientRows.slice(0, 50).map((r) => {
              const mp = mpByName.get(r.name);
              return (
                <tr key={r.name} style={{ borderBottom: `1px solid ${INK_HAIRLINE}` }}>
                  <td style={{ ...td, textAlign: 'left' }}>
                    {mp ? (
                      <Link href={`/mps/${mp.member_id}`} style={{ color: ACCENT, textDecoration: 'underline' }}>{r.name}</Link>
                    ) : (
                      r.name
                    )}
                  </td>
                  <td style={{ ...td, textAlign: 'left', fontSize: '15px' }}>{r.type || ''}</td>
                  <td style={td}>{r.count.toLocaleString('en-GB')}</td>
                  <td style={{ ...td, textAlign: 'right', fontFamily: 'monospace', fontWeight: 'bold' }}>{fmtMoney(r.total)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        </NoJsPager>
        {recipientRows.length > 50 && (
          <p style={{ fontSize: '15px', marginTop: '8px' }}>Showing top 50 of {recipientRows.length.toLocaleString('en-GB')}.</p>
        )}
      </section>
      </SubFold>
      )}

      {/* Record-level list (audit reassessment, 16 Oct 2026): every donation, newest first, with
          its Electoral Commission reference, so a reader can check the original entry. */}
      <SubFold tablets label="Each donation" summary={donations.length.toLocaleString('en-GB')}>
      <section style={{ marginBottom: '32px' }}>
        <h2 style={sectionH2}>Each donation{donations.length > 100 ? ` · newest 100 of ${donations.length.toLocaleString('en-GB')}` : ''}</h2>
        {/* Phones (report 47): the date column stays put while the other columns scroll, with a hint when more are out of view. */}
        <PhoneTable sticky={1}>
<NoJsPager id="donor-each" count={(donations.slice(0, 100)).length} rows="> tbody > tr" size={10} cards={[null, 'Recipient', 'Type', 'Amount', 'EC reference']} title={1}>
          <table style={{ ...tableStyle, minWidth: '600px' }}>
            <thead>
              <tr style={headerRow}>
                <th style={th}>{listDateLabel}</th>
                <th style={{ ...th, textAlign: 'left' }}>Recipient</th>
                <th style={{ ...th, textAlign: 'left' }}>Type</th>
                <th style={{ ...th, textAlign: 'right' }}>Amount</th>
                <th style={th}>Source</th>
              </tr>
            </thead>
            <tbody>
              {donations.slice(0, 100).map((d) => {
                const mp = d.recipient_name ? mpByName.get(d.recipient_name.trim()) : undefined;
                const notes = donationNotKept(d) ? `${notKeptStatus(d)}, not kept` : d.impermissibility_reason ? 'Impermissible' : '';
                return (
                  <tr key={d.id} style={{ borderBottom: `1px solid ${INK_HAIRLINE}` }}>
                    <td style={{ ...td, whiteSpace: 'nowrap' }}>{fmtDay(d.accepted_date || d.received_date)}</td>
                    <td style={{ ...td, textAlign: 'left', overflowWrap: 'anywhere' }}>
                      {mp ? <Link href={`/mps/${mp.member_id}`} style={{ color: ACCENT, textDecoration: 'underline' }}>{d.recipient_name}</Link> : (d.recipient_name || 'Not recorded')}
                      {d.is_bequest && <span style={{ display: 'inline-block', marginLeft: '8px', fontSize: '15px', padding: '3px 8px', border: `1px solid ${INK_HAIRLINE}`, color: INK_SOFT, whiteSpace: 'nowrap' }}>Bequest</span>}
                      {d.accounting_unit_name && d.accounting_unit_name !== d.recipient_name && <span style={{ display: 'block', fontSize: '15px' }}>{d.accounting_unit_name}</span>}
                    </td>
                    <td style={{ ...td, textAlign: 'left' }}>
                      {d.nature || 'n/a'}
                      {notes && <span style={{ display: 'block', fontSize: '15px', color: ACCENT }}>{notes}</span>}
                    </td>
                    <td style={{ ...td, textAlign: 'right', fontFamily: 'monospace', fontWeight: 'bold' }}>{fmtMoney(d.amount)}</td>
                    <td style={{ ...td, whiteSpace: 'nowrap' }}>
                      {d.ec_ref ? (
                        // The same record, named by its source instead of its reference (T1-NOCODE, owner approved 13 Nov 2026).
                        <a data-og-row-source="" href={ecDonationSearchUrl(d.ec_ref)} target="_blank" rel="noopener noreferrer" aria-label={`Electoral Commission record of this donation, ${fmtDay(d.accepted_date || d.received_date)}`} style={{ color: ACCENT, textDecoration: 'underline' }}>Electoral Commission&nbsp;↗</a>
                      ) : 'n/a'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </NoJsPager>
        </PhoneTable>
      </section>
      </SubFold>

      {/* EL1 (owner, 10 and 11 Nov 2026): only sources link outside. The company's Companies House record is in this one
          Sources fold; each donation's Electoral Commission reference stays on its row. Find a Tender is one entry for
          the contracts (owner, Cowork ENTRY 412 (2) and 423); each row links its contract history page, or gives its procurement id as text. */}
      <PageSources sources={[
        crn && { label: `Companies House record for ${canonicalName} (company ${companyNumberAsFiled(crn)})`, href: companiesHouseUrl(crn) },
        contractRecords.length > 0 && { label: 'Contracts: Find a Tender', href: FIND_TENDER_HOME },
      ]} />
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
const headerRow: React.CSSProperties = { borderBottom: `2px solid ${INK}`, textAlign: 'center' };
const th: React.CSSProperties = { padding: '8px 6px', fontSize: '15px', letterSpacing: '0.08em', textTransform: 'uppercase', fontWeight: 'bold' };
const td: React.CSSProperties = { padding: '8px 6px', textAlign: 'center', fontSize: '15px', verticalAlign: 'top' };

function Tile({ label, value, sub, accent }: { label: string; value: string; sub: string; accent: string }) {
  return (
    <div style={{ border: `1px solid ${INK_HAIRLINE}`, padding: '12px 14px', background: CREAM }}>
      <div style={{ fontSize: '15px', textTransform: 'uppercase', letterSpacing: '0.18em', marginBottom: '4px' }}>{label}</div>
      <div style={{ fontFamily: 'var(--font-special-elite), monospace', fontSize: '22px', fontWeight: 'bold', color: '#14100d', borderLeft: `3px solid ${accent}`, paddingLeft: '8px' }}>{value}</div>
      <div style={{ fontSize: '15px', marginTop: '4px' }}>{sub}</div>
    </div>
  );
}
