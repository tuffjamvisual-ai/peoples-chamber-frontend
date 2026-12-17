import { noVercelSave, macOnlyParams } from '@/lib/vercel-no-save';
import { goneDebateGuids } from '@/lib/gone-debates';
import { pmqsSet } from '@/lib/pmqs';
import { memberArchiveCounts } from '@/lib/pmqs-archive';
import { pmqsLinks, type PmqsCounts } from '@/lib/pmqs-counts';
import { updatedDate, updatedDateOf } from '@/lib/record-dates';
import { cache } from 'react';
import { metaDescription, wholeSentences } from '@/lib/meta-description';
import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import { lastSeatLine, lookupMember, memberRecord } from '@/lib/former-mps';
import FormerMpProfile from './FormerMpProfile';
import { VotingArchiveMerged, EarlierRegisters } from './HistoricRecord';
import { memberVoteSummary, registerHistory } from '@/lib/historic-archive';
import { supabase } from '@/lib/supabase';
import { getMpBiography } from '@/lib/mp-biography';
import { getMpCareer } from '@/lib/mp-career';
import { withDeliveryPreview } from '@/lib/mp-delivery';
import { getPeer } from '@/lib/lords';
import { peerHasPage } from '@/lib/peers';
import { questionsSummary, type QuestionsSummary } from '@/lib/mp-written-questions';
import { getHiddenBillIds } from '@/lib/hidden-bills';
import { sumDeclaredDonations } from '@/lib/mpDonationsTotal';
import MpDossier from './MpDossier';
import { mpPay } from '@/lib/ministerial-salaries';
import { normaliseParty, isCoop, partyColourForMember } from '@/lib/party-helpers';
import JsonLd, { buildMpPerson, buildBreadcrumbs } from '@/lib/JsonLd';
import { newestTimestamps } from '@/lib/data-freshness';
import { latestSpadRelease, voteCounts as readVoteCounts } from '@/lib/mp-page-cache';
import { mpCached, mpCachedCount, mpTag, MP_PAGES_TAG, mpVotesTag, mpActivityTag } from '@/lib/mp-cache';
import { DONATIONS_TAG } from '@/lib/page-reads';
import { createHash } from 'node:crypto';
import { mpReportItems } from '@/lib/mp-reports';
import type { MinisterMeeting, MinisterHospitality } from './MagazineProfileSections';
import { fitTitle, titleWithin } from '@/lib/seo-title';
import { displayMpName } from '@/lib/mp-name';
import { readAll, inList } from '@/lib/read-all';
import { keptOnly } from '@/lib/donation-kept';
import { recipientIsMp, lastNamePrefilter } from '@/lib/mp-recipient-match';
import { storedSpellings } from '@/lib/donor-registry';
import type { SpadRow, SpadReleaseRow } from '@/lib/spad-display';
import { topPetitionsInConstituency, type MpPetitionsTop } from '@/lib/petition-pages';
import { loadArea as loadFsmArea, summarise as summariseFsm, censusLabel, count as fsmCount, pctText as fsmPctText, tookShare as fsmTook } from '@/lib/free-school-meals';
import type { ConstituencyFsm } from './MagazineProfileSections';
import { councilForConstituency } from '@/lib/related-links';
import { handled, orNull } from '@/lib/settle';
import { cachedQuery, tagged } from '@/lib/tagged-read';
import { londonDay } from '@/lib/london-date';
import { tableTags } from '@/lib/source-tags';
import { bareName as matchBareName } from '@/lib/name-titles';
import { attendanceSince } from '@/lib/mp-attendance';
import { loadDonorDisplayOverrides } from '@/lib/donor-display-overrides-load';


// Shared MP-row fetch. generateMetadata and the page component run as
// separate executions within the same request; React cache() dedupes the
// `mps` lookup so the row is fetched once, not twice, per render. select('*')
// is a superset of the few columns metadata needs.
const getMp = cache(async (memberId: number) => {
  // A database error must not become a cached 404 (see councils page); throw instead.
  const { data, error } = await cachedQuery(['q:app/mps/[id]/page.tsx:b38ec14519', JSON.stringify([memberId])], [mpTag(memberId), MP_PAGES_TAG], () => supabase.from('mps').select('*').eq('member_id', memberId).maybeSingle());
  if (error) throw new Error(`mp ${memberId}: ${error.message}`);
  return data;
});

// 6-hour ISR. All MP pages render on first request and cache at the edge
// for 6 hours before background revalidation. Prerendering at build was
// disabled after concurrent cabinet-page builds saturated Supabase —
// a single slow MP could time out and fail the entire build. On-demand
// ISR is equivalent for users after the first hit.
export const revalidate = false // A16: rebuilt only when this MP's data changes (mp:<id>, mp-pages), or on a deploy;  // a week (owner, 30 Oct 2026, cache Stage 2a part 3): the syncs refresh an MP's page when its data changes (lib/mp-refresh.ts)

interface PageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ vp?: string; section?: string; vq?: string }>;
}

const VOTES_PER_PAGE = 20;
// Start of the current Parliament (general election, 4 July 2024).
const PARL_START = '2024-07-04';

// Treat the query as a plain literal — escape PostgREST ILIKE wildcards.
function escapeIlike(s: string): string {
  return s.replace(/[\\%_]/g, (m) => `\\${m}`);
}

// Early Day Motions: how many of each list the server sends to the tab
// (20 show open, the rest sit behind a "Show all" fold).
const EDMS_FETCHED = 500;

type EdmJoined = {
  title: string;
  uin_with_suffix: string | null;
  date_tabled: string;
  signature_count: number;
  status: string;
  is_prayer: boolean;
  amendment_to_motion_id: number | null;
};

// Reads started early and awaited later use handled() and orNull() (lib/settle.ts, 10 Nov 2026): on 8 Nov 16:08 GMT one
// slow "vote years" read rejected before its await and ended the whole Node.js process.

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error(`Query timed out after ${ms}ms`)), ms),
    ),
  ]);
}

// No build-time prerendering. generateStaticParams returns [] so the build
// never touches an MP's data. dynamicParams = true (default) means any
// /mps/[id] URL still resolves on-demand and is then edge-cached via
// revalidate above. Prerendering was disabled because concurrent cabinet
// builds repeatedly saturated Supabase connections — one slow MP failed
// the entire build.
async function staticParams() {
  return [];
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  await loadDonorDisplayOverrides(); // ENTRY 1425a: private donor display list
  await noVercelSave();
  const { id } = await params;
  const memberId = parseInt(id, 10);
  // An address with no record: a real 404, noindex and 'Page not found' (T1-DONOR404, owner approved 12 Nov 2026).
  if (Number.isNaN(memberId)) notFound();

  // Previously this shipped a boilerplate template ("Voting record, registered
  // interests, sponsored bills and contact details.") across all 650 MPs. That
  // string was a Duplicate-without-canonical / Soft 404 contributor in GSC.
  // Now we assemble 3-4 specific facts per MP: party + constituency + first
  // elected + vote count + interests count + most recent vote. Four small
  // queries in parallel — each is index-hit and head-only, so the per-MP
  // metadata fetch stays well inside the page's render budget. GSC fix
  // 2026-06-04.
  const [mp, votesCountRes, interestsCountRes, expensesCountRes, activityRes] = await Promise.all([
    getMp(memberId),
    // Vote counts in one index-only read (mp_vote_counts, migration 2026-10-21b).
    readVoteCounts(memberId),
    // Head counts, which the fetch cache does not keep: per member for an hour (lib/mp-cache.ts, W2).
    mpCachedCount('interests-count', memberId, () => supabase.from('mp_registered_interests').select('id', { count: 'exact', head: true }).eq('member_id', memberId).eq('is_current', true)),
    mpCachedCount('expenses-count', memberId, () => supabase.from('mp_expenses_summary').select('id', { count: 'exact', head: true }).eq('member_id', memberId)),
    // The attendance figure the page's headline shows (mp_activity_metrics), for the description (L4).
    cachedQuery(['q:app/mps/[id]/page.tsx:5a28a9492f', JSON.stringify([memberId])], [mpTag(memberId), mpActivityTag(memberId), MP_PAGES_TAG], () => supabase.from('mp_activity_metrics').select('attendance_pct, divisions_total').eq('member_id', memberId).maybeSingle()),
  ]);

  if (!mp) {
    // A former MP not in our table (lib/former-mps.ts): a basic page from Parliament's record.
    const m = await lookupMember(memberId);
    if (m.kind === 'lords_only') {
      const record = await memberRecord(memberId);
      if (record) return { title: titleWithin(`${record.name}: record and interests`), description: metaDescription(`${record.name}: their record at Prime Minister's Questions, from Hansard and UK Parliament's record.`), alternates: { canonical: `/mps/${memberId}` } };
    }
    // A Lords-only member is redirected by the page; anyone else with this number has no page (404).
    if (m.kind !== 'former_mp') { if (m.kind === 'lords_only') return { title: 'MP profile' }; notFound(); }
    const seat = m.mp.seats[m.mp.seats.length - 1]?.constituency;
    const years = m.mp.firstYear && m.mp.lastYear ? ` (${m.mp.firstYear} to ${m.mp.lastYear})` : '';
    return {
      // Owner's brief, 3 Nov 2026: "<Name>: record and interests" for former MPs.
      title: titleWithin(`${m.mp.name}: record and interests`),
      description: metaDescription(m.mp.lastSeatOnly ? `${m.mp.name}, former MP${m.mp.party ? `, ${m.mp.party}` : ''}. ${lastSeatLine(m.mp)}` : `${m.mp.name}${m.mp.party ? `, ${m.mp.party}` : ''}, former MP${seat ? ` for ${seat}` : ''}${years}: seats held, dates served and any Standards findings, from UK Parliament's record.`),
      alternates: { canonical: `/mps/${memberId}` },
    };
  }

  const name = displayMpName(mp.display_name || mp.name);
  const party = normaliseParty(mp.party) || mp.party || '';
  const sinceYear = mp.start_date ? new Date(mp.start_date).getFullYear() : null;
  const untilYear = mp.end_date ? new Date(mp.end_date).getFullYear() : null;
  const isFormer = mp.current_member === false;

  // One plain sentence from the data (owner's brief, 3 Nov 2026): who the MP is, then what the page lists, with counts.
  // The party goes last, in brackets (owner approved 17 Nov 2026, COWORK-TO-T1 ENTRY 217 item 1): "<name>, MP for <seat> since
  // <year> (<party>)", so the snippet never says one party held the seat for the whole time (up to 41 MPs changed party).
  const who = `${name}${mp.constituency ? `, ${isFormer ? 'former ' : ''}MP for ${mp.constituency}` : ''}`
    + (isFormer ? (sinceYear && untilYear ? ` from ${sinceYear} to ${untilYear}` : '') : (sinceYear ? ` since ${sinceYear}` : ''))
    + (party ? ` (${party})` : '');
  const lists: string[] = [];
  const vc = Number((votesCountRes.data as { aye_no?: number } | null)?.aye_no) || 0;
  if (vc > 0) lists.push(`voting record (${vc.toLocaleString('en-GB')} votes)`);
  const ic = interestsCountRes.count ?? 0;
  if (ic > 0) lists.push(`${ic} registered interest${ic === 1 ? '' : 's'}`);
  if ((expensesCountRes.count ?? 0) > 0) lists.push('expenses');
  lists.push('contributions in Parliament');
  const listed = lists.length > 1 ? `${lists.slice(0, -1).join(', ')} and ${lists[lists.length - 1]}` : lists[0];
  // No salary in the description (owner, 7 Nov 2026, M1): the ministerial figures held did not match GOV.UK's September 2026
  // table, and the MP salary is a constant in code, not dated data. The L2 salary sentence is withdrawn until both are current.
  // Whole sentences within 160 characters, never cut (owner, 7 Nov 2026, L4): who the MP is, the attendance figure exactly as
  // the page's headline labels it ("Votes attended since July 2024", rounded, per cent; for an MP who took their seat later,
  // "since taking their seat on <date>", ENTRY 364), then what the page lists.
  const act = activityRes.data as { attendance_pct: number | string | null; divisions_total: number | null } | null;
  const allVotes = Number((votesCountRes.data as { all_votes?: number } | null)?.all_votes) || 0;
  const attendance = !isFormer && act?.attendance_pct != null && (act.divisions_total ?? 0) > 0 && allVotes > 0
    ? `Votes attended ${attendanceSince(mp.start_date as string | null)}: ${Math.round(Number(act.attendance_pct))} per cent.` : null;
  const description = wholeSentences([`${who}.`, attendance, `${listed.charAt(0).toUpperCase()}${listed.slice(1)}.`]);

  // Title (owner's brief, 3 Nov 2026; ENTRY 217 item 2, 17 Nov 2026): "<Name> MP: expenses, votes and biography", or
  // "<Name>: record and interests" for a former MP; with the " | opengovt" suffix when it fits in 60 characters, else on its
  // own; a name too long for 60 drops "biography" ("<Name> MP: expenses and votes") on that page only (lib/seo-title.ts).
  const title: Metadata['title'] = isFormer ? titleWithin(`${name}: record and interests`) : fitTitle(`${name} MP: expenses, votes and biography`, `${name} MP: expenses and votes`);

  return {
    title,
    description,
    alternates: { canonical: `/mps/${memberId}` },
  };
}

// Someone's part at PMQs, current sessions and the archive: questions asked, answers as Prime Minister and answers standing in for one, counted apart. A failed
// read counts as none.
async function pmqsContributions(memberId: number): Promise<PmqsCounts> {
  const [current, archive] = await Promise.all([
    withTimeout(pmqsSet(), 7000).then((set) => {
      const answered = set.sessions.filter((s) => s.answeredBy.id === memberId);
      const sum = (rows: typeof answered) => rows.reduce((n, s) => n + s.questions, 0);
      return { asked: set.byMember[memberId]?.length ?? 0, prime_minister: sum(answered.filter((s) => !s.deputisingFor)), standing_in: sum(answered.filter((s) => s.deputisingFor)) };
    }).catch(() => ({ asked: 0, prime_minister: 0, standing_in: 0 })),
    withTimeout(mpCached('pmqs-archive-counts', memberId, () => memberArchiveCounts(memberId), ['pmqs']), 7000).catch(() => ({ asked: 0, prime_minister: 0, standing_in: 0 })),
  ]);
  return { asked: current.asked + archive.asked, prime_minister: current.prime_minister + archive.prime_minister, standing_in: current.standing_in + archive.standing_in };
}

export default async function MPMagazineProfile({ params }: PageProps) {
  await loadDonorDisplayOverrides(); // ENTRY 1425a: private donor display list
  await noVercelSave();
  const { id } = await params;
  const memberId = parseInt(id, 10);
  if (Number.isNaN(memberId)) notFound();

  // Voting record: the server renders only page 1, unfiltered — this is what
  // keeps /mps/[id] free of searchParams and therefore statically ISR-cached
  // (previously reading ?vp/?vq/?section forced dynamic rendering on every
  // request). Page 2+ and search are fetched client-side from
  // /api/mps/[id]/votes; the server-rendered page 1 stays for SEO / no-JS.
  const votePage = 1;
  const voteStart = 0;
  const voteEnd = VOTES_PER_PAGE - 1;
  const initialSection = null;
  const voteQuery = '';

  // All fetches in one parallel round-trip. The mp lookup was previously
  // awaited before this block, costing an extra serial round-trip on every
  // cold render. The notFound() check happens after — for valid member_ids
  // we save ~200-400ms; for invalid ones, the wasted concurrent queries
  // are negligible (notFound() short-circuits the render).
  const [
    mp,
    contactRes,
    bioRes,
    sponsoredBillsRes,
    votesRes,
    voteCountsRes,
    interestsRes,
    expensesRes,
    pay,
    outsideRowRes,
    committeeMembershipsRes,
    formerInterestsRes,
  ] = await withTimeout(Promise.all([
    getMp(memberId),
    cachedQuery(['q:app/mps/[id]/page.tsx:183a6a1541', JSON.stringify([memberId])], [mpTag(memberId), MP_PAGES_TAG], () => supabase.from('mp_contact').select('*').eq('member_id', memberId).single()),
    // The written biography, its sources and background text only when bio_visible is true (lib/mp-biography.ts).
    getMpBiography(supabase, memberId).then((r) => withDeliveryPreview(r, memberId)),
    cachedQuery(['q:app/mps/[id]/page.tsx:09e6439c6c', JSON.stringify([memberId])], [mpTag(memberId), MP_PAGES_TAG], () => supabase
      .from('bill')
      .select('id, title, status, current_stage, description, long_title, is_act, last_update')
      .eq('sponsor_member_id', memberId)
      .is('hidden_reason', null)
      .order('created_at', { ascending: false })),
    // 20-per-page paginated voting record. ParlParse backfill (2026-06-05)
    // means some MPs now have hundreds of votes — Abbott alone has 308 —
    // so the previous bulk 999-row fetch became a heavy cold payload.
    // When ?vq= is set the same filter is applied to both the list query
    // and the count query so totalPages reflects the matches, not all
    // votes.
    cachedQuery(['mp-votes-page-v1', memberId, voteQuery ?? '', voteStart, voteEnd], [mpTag(memberId), mpVotesTag(memberId), MP_PAGES_TAG], () => {
      let q = supabase
        .from('mp_division_votes')
        .select('id, division_title, division_date, vote_type, is_rebellion, bill_id, division_id, division_date_only, division_number')
        .eq('member_id', memberId);
      if (voteQuery) q = q.ilike('division_title', `%${escapeIlike(voteQuery)}%`);
      return q.order('division_date', { ascending: false }).range(voteStart, voteEnd);
    }),
    // Every vote count the page shows, in one index-only read (mp_vote_counts, migration 2026-10-21b; owner's
    // approval, 21 Oct 2026): the total for the pagination footer and "N divisions recorded", and the votes against
    // the party below. It replaces four exact counts over mp_division_votes (up to 1.4 s each when not cached).
    readVoteCounts(memberId),
    // Current register only (is_current). Historical rows added by the backfill
    // are retained but excluded from the profile's primary interests list.
    // Named columns, not '*': the nightly last_seen_date stamp (and the search vector) stay out of the page (owner, 30 Oct
    // 2026, cache Stage 2a part 3).
    cachedQuery(['q:app/mps/[id]/page.tsx:be0db3e1d4', JSON.stringify([memberId])], [mpTag(memberId), MP_PAGES_TAG], () => supabase.from('mp_registered_interests').select('id, member_id, category_id, category_name, category_sort_order, interest_id, interest_text, created_when, last_amended_when, is_correction, child_interests, created_at, is_current, first_seen_date, source, donor_name, donor_amount, payment_type, received_date, accepted_date').eq('member_id', memberId).eq('is_current', true).order('category_sort_order', { ascending: true })),
    cachedQuery(['q:app/mps/[id]/page.tsx:1345cf0f50', JSON.stringify([memberId])], [mpTag(memberId), MP_PAGES_TAG], () => supabase.from('mp_expenses_summary').select('*').eq('member_id', memberId).order('year', { ascending: false })),
    // Individual expense claims are fetched by the Expenses tab when it opens (app/api/mps/[id]/expenses).
    // MP and ministerial pay from ministerial_salary_rates (lib/ministerial-salaries.ts, N1).
    mpPay(memberId),
    cachedQuery(['q:app/mps/[id]/page.tsx:9ee4a9fe95', JSON.stringify([memberId])], [mpTag(memberId), MP_PAGES_TAG], () => supabase.from('mp_outside_earnings_summary').select('total_extracted, claim_count, source_count').eq('member_id', memberId).maybeSingle()),
    // Select committee memberships — current (end_date null) first, former newest-first.
    // Folded into this batch rather than awaited separately to avoid a serial round-trip.
    cachedQuery(['q:app/mps/[id]/page.tsx:03fd38afa9', JSON.stringify([memberId])], [mpTag(memberId), MP_PAGES_TAG], () => supabase
      .from('mp_committee_memberships')
      .select('committee_id, committee_name, role, start_date, end_date')
      .eq('member_id', memberId)
      .order('end_date', { ascending: false, nullsFirst: true })
      // Ties in a fixed order (committee name, then start date), so the page is the same on every render.
      .order('committee_name', { ascending: true })
      .order('start_date', { ascending: true })),
    // Entries no longer on the register (owner, 3 Nov 2026): shown collapsed below the current interests, newest last
    // listing first. Never counted in the headline figures, which stay current only.
    cachedQuery(['q:app/mps/[id]/page.tsx:546067822c', JSON.stringify([memberId])], [mpTag(memberId), MP_PAGES_TAG], () => supabase
      .from('mp_registered_interests')
      .select('category_name, interest_text, last_seen_date')
      .eq('member_id', memberId)
      .eq('is_current', false)
      .order('last_seen_date', { ascending: false, nullsFirst: false })
      .order('interest_id', { ascending: false })),
  ]), 9000);
  if (!mp) {
    // Not in our mps table: a former MP gets a basic page from Parliament's record; a member who only sat in the Lords
    // goes to their Parliament page; anyone else is not found (owner's decision, 28 Oct 2026).
    const m = await lookupMember(memberId);
    if (m.kind === 'former_mp') {
      // Their Standards findings too (owner's brief, 3 Nov 2026); a failed read shows the page without them.
      const { data: findings } = await cachedQuery(['q:app/mps/[id]/page.tsx:f53559a47b', JSON.stringify([memberId])], [mpTag(memberId), MP_PAGES_TAG], () => supabase
        .from('mp_conduct_findings')
        .select('id, mp_name_at_time, closed_date, outcome, rule_breached, summary, penalty, url, source')
        .eq('member_id', memberId)
        .order('closed_date', { ascending: false }));
      const [formerReports, peer] = await Promise.all([mpReportItems(memberId).catch(() => []), getPeer(supabase, memberId).catch(() => null)]);
      const related = formerReports.length ? [{ href: `/mps/${memberId}/reports`, label: `Reports on ${m.mp.name} (${formerReports.length})` }] : [];
      // A former MP now in the Lords, or once in it, links to their peer page, which links back (owner, 3 Nov 2026; every
      // former peer has a page since Cowork ENTRY 369).
      if (peer) related.unshift({ href: `/lords/${memberId}`, label: `${peer.name_display} in the House of Lords` });
      related.push(...pmqsLinks(memberId, await pmqsContributions(memberId)));
      return <FormerMpProfile mp={m.mp} conductFindings={findings ?? []} related={related} />;
    }
    // A member who only sat in the Lords: their peer page (owner, 3 Nov 2026). Never Parliament's profile (Cowork ENTRY 369:
    // only sources go off site): an earlier former peer has a basic page too, and a member with no peers row is not found.
    if (m.kind === 'lords_only') {
      const peer = await getPeer(supabase, memberId).catch(() => null);
      if (peer && peerHasPage(peer)) permanentRedirect(`/lords/${memberId}`);
      // Parliament records them only in the Lords, but Hansard has them at PMQs (Harold Macmillan): a basic profile (owner, 6 Nov 2026). A failed count is an error, not a redirect that would be kept.
      const counts = await memberArchiveCounts(memberId);
      const record = counts.asked + counts.prime_minister + counts.standing_in > 0 ? await memberRecord(memberId) : null;
      if (record) return <FormerMpProfile mp={record} related={pmqsLinks(memberId, counts)} />;
      if (peer) permanentRedirect(`/lords/${memberId}`);
    }
    notFound();
  }
  // A failed count read throws, like the page's other timeouts, rather than showing zero votes.
  if (voteCountsRes.error || !voteCountsRes.data) throw new Error(`mp_vote_counts(${memberId}): ${voteCountsRes.error?.message ?? 'no data'}`);
  const voteCounts = voteCountsRes.data as { all_votes: number; aye_no: number; aye_no_since: number; rebellions_since: number; rebellions_all: number };

  // Compute mpNameKey/firstWord/lastWord up front — donations,
  // meetings, and hospitality all do the same name-based fuzzy match.
  const mpNameTop = (mp.display_name as string | null) || (mp.name as string | null) || '';
  // Titles and letters after the name left out by the shared rule (lib/name-titles.js, ENTRY 361).
  const mpNameKey = matchBareName(mpNameTop);
  const firstWord = mpNameKey.split(/\s+/)[0]?.toLowerCase() ?? '';
  const lastWord = mpNameKey.split(/\s+/).slice(-1)[0]?.toLowerCase() ?? '';

  // ── Concurrency: launch every independent per-MP query chain at once ──
  // Each block further down depends only on the identity resolved above
  // (member_id, name key), not on the others, but they were previously
  // awaited in source order — a query waterfall that dominated the cold
  // render. Supabase builders are lazy (they fire on await/.then), so we
  // kick the primary query of each chain off HERE (Promise.all / Promise.
  // resolve both start them immediately); each block still awaits its own
  // promise at its original position, so the surrounding processing is
  // unchanged. Net effect: wall-clock ~= slowest chain, not their sum.
  // Special advisers this minister appointed, from the Cabinet Office's latest named list (owner, 28 Oct 2026).
  // Shown in the Roles tab; an error or a slow answer leaves the block out rather than failing the page.
  const pSpad = withTimeout((async () => {
    const rel = await latestSpadRelease();
    if (!rel) return null;
    const { data } = await cachedQuery(['q:app/mps/[id]/page.tsx:7881923738', JSON.stringify([rel.release_slug, memberId])], [mpTag(memberId), MP_PAGES_TAG], () => supabase.from('spad_appointments')
      .select('adviser_name, minister_title, minister_name, minister_member_id, pay_band, salary_band_text, salary_band_min, notes')
      .eq('release_slug', rel.release_slug).eq('minister_member_id', memberId).order('id', { ascending: true }));
    if (!data || !data.length) return null;
    // How many declared interests (and recusals) each adviser has, for a short note per adviser.
    const { data: ints } = await cachedQuery(['q:app/mps/[id]/page.tsx:b770138a14', JSON.stringify([data])], [mpTag(memberId), MP_PAGES_TAG], () => supabase.from('spad_interests').select('adviser_name, is_recusal').in('adviser_name', [...new Set(data.map((r) => r.adviser_name))]));
    const interests: Record<string, { total: number; recusals: number }> = {};
    for (const i of ints ?? []) { const c = (interests[i.adviser_name] ??= { total: 0, recusals: 0 }); c.total++; if (i.is_recusal) c.recusals++; }
    // Whether the minister still holds each listed post (Members API, weekly).
    const { data: st } = await cachedQuery(['q:app/mps/[id]/page.tsx:1881c6798a', JSON.stringify([memberId])], [mpTag(memberId), MP_PAGES_TAG], () => supabase.from('spad_minister_status').select('minister_title, still_in_post, left_on').eq('kind', 'listed').eq('member_id', memberId));
    const leftOn: Record<string, string | null> = {};
    for (const s of st ?? []) leftOn[s.minister_title] = s.still_in_post ? null : s.left_on;
    return { release: rel as SpadReleaseRow, rows: data as SpadRow[], interests, leftOn };
  })(), 5000).catch(() => null);
  // Ministers' diaries (owner, 31 Oct 2026): every row whose minister_name is this MP by lib/mp-recipient-match.ts
  // (the rule the Donations tab uses), read in full. The database prefilter is the longest hyphen part of the last name,
  // so "Davies-Jones" and "Davies Jones" both reach the rule. It replaced a full-name ILIKE capped at 500 rows, which
  // missed "Edward Miliband", "Catherine Smith" and the like, and cut off the oldest meetings of Sarah Jones, Rachel
  // Reeves and Peter Kyle.
  const diaryPart = lastNamePrefilter(lastWord).replace(/[%_,]/g, '');
  // Kept per member for an hour (lib/mp-cache.ts, W2): readAll starts with a head count the fetch cache does not keep.
  const pMeetingsHosp = handled(withTimeout(mpCached('ministers-diary-v2', memberId, () => Promise.all([
    readAll<MinisterMeeting>(() => supabase.from('ministers_meetings'), {
      columns: 'id, minister_name, minister_dept, meeting_date, organisation, purpose, quarter, enriched_description, source_publication_slug',
      // Every meeting; one dated after today (a source typo) is hidden in the browser (F07, MagazineProfileSections).
      filter: (q) => q.ilike('minister_name', `%${diaryPart}%`).is('gone_at', null), // ENTRY 1358f: marked-gone rows not shown
      orderBy: [{ column: 'meeting_date', ascending: false }, { column: 'id', ascending: false }],
      label: `/mps/${memberId} ministers_meetings`,
    }),
    readAll<MinisterHospitality>(() => supabase.from('ministers_hospitality'), {
      columns: 'id, minister_name, minister_dept, hospitality_date, donor, description, value, quarter, source_publication_slug',
      filter: (q) => q.ilike('minister_name', `%${diaryPart}%`).is('gone_at', null), // ENTRY 1358f: marked-gone rows not shown
      orderBy: [{ column: 'hospitality_date', ascending: false }, { column: 'id', ascending: false }],
      label: `/mps/${memberId} ministers_hospitality`,
    }),
  ])), 7000)); // F03: no timer; the meetings and hospitality syncs refresh the changed MPs (refreshMps, mp:<id>), so no table tag
  // here (the meetings sync expires its table tag on every run, which would mark every MP page stale).
  const pContribs = handled(Promise.resolve(
    cachedQuery(['q:app/mps/[id]/page.tsx:79a6d9f4cd', JSON.stringify([memberId])], [mpTag(memberId), MP_PAGES_TAG], () => supabase
      .from('mp_contributions')
      .select('debate_title, sitting_date, section, house, speech_count, question_count, intervention_count, answer_count, statement_count, total_contributions, hansard_url')
      .eq('member_id', memberId)
      .order('sitting_date', { ascending: false })
      .limit(25)),
  ));
  // Written questions (owner, 3 Nov 2026): the count, first date and newest five, read alongside the contributions. A
  // failed or slow read shows the tab without them rather than holding up the page.
  const pQuestions: Promise<QuestionsSummary | null> = withTimeout(mpCached('written-questions', memberId, () => questionsSummary(supabase, memberId)), 7000).catch((e) => {
    console.error(`/mps/${memberId} written questions:`, e instanceof Error ? e.message : e);
    return null;
  });
  const pOfficers = handled(Promise.resolve(
    cachedQuery(['q:app/mps/[id]/page.tsx:8cf5e6b713', JSON.stringify([memberId])], [mpTag(memberId), MP_PAGES_TAG], () => supabase
      .from('appg_officers')
      .select('appg_slug, role, party, removed')
      .eq('member_id', memberId)
      .eq('removed', false)),
  ));
  const pActivity = handled(Promise.resolve(
    cachedQuery(['q:app/mps/[id]/page.tsx:424dfa4957', JSON.stringify([memberId])], [mpTag(memberId), mpActivityTag(memberId), MP_PAGES_TAG], () => supabase
      .from('mp_activity_metrics')
      .select('divisions_voted, divisions_total, attendance_pct, rebellions_total, rebellion_rate_pct, speeches_year, questions_year')
      .eq('member_id', memberId)
      .maybeSingle()),
  ));
  // The stored career records (PC1; lib/mp-career.ts): post dates and lost elections in Roles since CH1. Its own read, so
  // the page never depends on it.
  const pCareer = handled(getMpCareer(supabase, memberId));
  // MP1 (owner, 7 Nov 2026): the archive's votes and register history are parts of Voting record and Registered interests, and
  // the votes by year count both sources, so the current votes' years are read too (only their dates).
  const pArchiveVotes = orNull(memberVoteSummary(memberId), `/mps/${memberId} archive votes`);
  const pRegisterHistory = orNull(registerHistory(memberId), `/mps/${memberId} earlier registers`);
  // PERF1 (10 Nov 2026): the date and division number only, in the order of the natural key index
  // (member_id, division_date_only, division_number), so Postgres answers from the index without reading the table:
  // about 20 disk pages and 3 to 11 ms instead of one page per vote (up to 1,800 pages, 924 ms, and timeouts when many
  // MP pages render at once). division_date_only is division_date's day; no row has either column null.
  const pCurrentYears = orNull(tagged(['mp-vote-years-v1', memberId], [mpTag(memberId), mpVotesTag(memberId), MP_PAGES_TAG], () => readAll<{ division_date_only: string }>(() => supabase.from('mp_division_votes'), {
    columns: 'division_date_only, division_number',
    filter: (q) => q.eq('member_id', memberId).not('division_date_only', 'is', null).not('division_number', 'is', null),
    orderBy: [{ column: 'division_date_only' }, { column: 'division_number' }], label: `/mps/${memberId} vote years`,
  }).then((rows) => {
    const per = new Map<number, number>();
    for (const r of rows) { const y = Number(String(r.division_date_only).slice(0, 4)); if (y) per.set(y, (per.get(y) ?? 0) + 1); }
    return [...per.entries()].map(([year, count]) => ({ year, count }));
  })), `/mps/${memberId} vote years`);
  const pConduct = handled(Promise.resolve(
    cachedQuery(['q:app/mps/[id]/page.tsx:f53559a47b', JSON.stringify([memberId])], [mpTag(memberId), MP_PAGES_TAG], () => supabase
      .from('mp_conduct_findings')
      .select('id, mp_name_at_time, closed_date, outcome, rule_breached, summary, penalty, url, source')
      .eq('member_id', memberId)
      .order('closed_date', { ascending: false })),
  ));

  // Petitions most signed in this MP's constituency (petition.parliament.uk,
  // petitions with 10,000+ signatures only — threshold stated to readers on
  // the Petitions tab). Joined on the 2024-boundary ONS code stored on mps.
  // Plus the newest synced_at for the tab's "last updated" line. Failures
  // or a slow response degrade to an empty tab (hidden) rather than
  // breaking the whole profile.
  const constituencyGss = (mp.constituency_gss_code as string | null) ?? null;
  // Only whether the constituency has any (owner, 30 Oct 2026, cache Stage 2a part 4): the counts change daily, so the
  // tab loads them from /api/mps/[id]/petitions when opened, and this page (kept for a week) holds none.
  const pPetitions: Promise<boolean> = constituencyGss
    ? withTimeout(
        Promise.resolve(cachedQuery(['q:app/mps/[id]/page.tsx:b8aaf1a16f', JSON.stringify([constituencyGss])], [mpTag(memberId), MP_PAGES_TAG, 'mp-petitions'], () => supabase.from('petition_constituency_signatures').select('petition_id').is('gone_at', null).eq('constituency_gss_code', constituencyGss).limit(1))),
        5000,
      ).then((r) => (r.data ?? []).length > 0).catch(() => false)
    : Promise.resolve(false);

  // "Petitions in this constituency", in the page's HTML so it shows with JavaScript off: the top 5, dated, because the page
  // keeps for a week (owner, 6 Nov 2026). A failed read leaves the section out.
  const pPetitionsTop: Promise<MpPetitionsTop | null> = constituencyGss
    ? withTimeout(topPetitionsInConstituency(constituencyGss), 5000).catch(() => null)
    : Promise.resolve(null);

  // Their seat's page, for the link in the page heading (owner, 6 Nov 2026), and the latest motions, in the HTML for JavaScript off.
  const pSeatSlug: Promise<string | null> = constituencyGss && mp.current_member !== false
    ? withTimeout(Promise.resolve(cachedQuery(['q:app/mps/[id]/page.tsx:1257d9aa84', JSON.stringify([constituencyGss])], [mpTag(memberId), MP_PAGES_TAG], () => supabase.from('constituencies').select('slug').eq('ons_code', constituencyGss).maybeSingle())), 5000).then((r) => (r.data?.slug as string | undefined) ?? null).catch(() => null)
    : Promise.resolve(null);

  // The constituency's local council, for Contact's "Local council" line (HT1, owner, 8 Nov 2026; it was in the Related
  // line MP1 removed). Only when the seat lies in exactly one council; a failed read leaves the line out.
  const pCouncil = constituencyGss && mp.current_member !== false
    ? withTimeout(councilForConstituency(constituencyGss), 5000).catch((e) => { console.error(`/mps/${memberId} council:`, e instanceof Error ? e.message : String(e)); return null; })
    : Promise.resolve(null);

  // Early Day Motions this MP started (primary sponsor) and signed
  // (sponsoring_order > 1, i.e. every signature except the primary
  // sponsor's own; withdrawn signatures excluded). Counts come from
  // head-only queries so they're exact even past the EDMS_FETCHED cap.
  // Failures or a slow response degrade to an empty tab (hidden).
  type EdmTabData = {
    started: Array<{ id: number } & EdmJoined>;
    signed: Array<{ edm_id: number; sponsoring_order: number | null; signed_at: string | null; early_day_motions: EdmJoined | null }>;
    startedCount: number;
    signedCount: number;
    lastUpdated: string | null;
  };
  const pEdms: Promise<EdmTabData> = withTimeout(
    Promise.all([
      cachedQuery(['q:app/mps/[id]/page.tsx:d4760d4c22:tie', JSON.stringify([memberId, EDMS_FETCHED])], [mpTag(memberId), MP_PAGES_TAG], () => supabase
        .from('early_day_motions')
        .select('id, title, uin_with_suffix, date_tabled, signature_count, status, is_prayer, amendment_to_motion_id', { count: 'exact' })
        .eq('primary_sponsor_id', memberId)
        .order('date_tabled', { ascending: false }).order('id', { ascending: false })
        .limit(EDMS_FETCHED)),
      cachedQuery(['q:app/mps/[id]/page.tsx:7434e89171:tie', JSON.stringify([memberId, EDMS_FETCHED])], [mpTag(memberId), MP_PAGES_TAG], () => supabase
        .from('early_day_motion_signatures')
        .select('edm_id, sponsoring_order, signed_at, early_day_motions(title, uin_with_suffix, date_tabled, signature_count, status, is_prayer, amendment_to_motion_id)', { count: 'exact' }).is('gone_at', null)
        .eq('member_id', memberId)
        .eq('is_withdrawn', false)
        .gt('sponsoring_order', 1)
        .order('signed_at', { ascending: false }).order('edm_id', { ascending: false }) // equal days keep one order (ENTRY 645)
        .limit(EDMS_FETCHED)),
    ]),
    5000,
  )
    .then(([startedRes, signedRes]) => {
      const started = (startedRes.data as unknown as EdmTabData['started'] | null) ?? [];
      const signed = (signedRes.data as unknown as EdmTabData['signed'] | null) ?? [];
      // This MP's own newest motion (owner, 30 Oct 2026), not the table wide sync time: the newest motion they tabled
      // or signed (both lists are newest first).
      const dates = [started[0]?.date_tabled, signed[0]?.signed_at].filter((d): d is string => !!d).sort();
      return { started, signed, startedCount: startedRes.count ?? 0, signedCount: signedRes.count ?? 0, lastUpdated: dates.length ? dates[dates.length - 1] : null };
    })
    .catch(() => ({ started: [], signed: [], startedCount: 0, signedCount: 0, lastUpdated: null }));

  // Ministerial diary — meetings + hospitality recorded by gov.uk.
  // Only ministers have entries; backbenchers fall through with empty
  // arrays. minister_name is text (display-name format, no honorifics).
  // Both reads run in parallel and are read in full; a failed read throws, so the last good page stays up.
  const [meetingsRows, hospitalityRows] = await pMeetingsHosp;
  const spadAdvisers = await pSpad;
  // Keep only rows that are this MP by the shared rule (lib/mp-recipient-match.ts), same as donations.
  const meetings = meetingsRows.filter((m) => recipientIsMp(m.minister_name, firstWord, lastWord));
  const hospitality = hospitalityRows.filter((h) => recipientIsMp(h.minister_name, firstWord, lastWord));

  // Recent Hansard chamber contributions (mp_contributions), keyed by member_id.
  const { data: contributionsData } = await pContribs;
  // A debate Hansard no longer holds answers 404 on its page: its title is shown without a link (ENTRY 1362, 14 Dec 2026).
  const goneGuids = new Set(await goneDebateGuids());
  const contributions = (contributionsData || []).map((c) => {
    const guid = c.hansard_url?.match(/Debate\/([0-9A-Fa-f-]+)\.json/i)?.[1];
    return guid && goneGuids.has(guid.toUpperCase()) ? { ...c, hansard_url: null } : c;
  });
  const writtenQuestions = await pQuestions;
  // Questions at PMQs (owner, 5 Nov 2026), current and archive; on a read error that part counts as none.
  const pmqsQuestions = await pmqsContributions(memberId);

  const edmsRes = await pEdms;
  // "Last updated" under each profile section whose table lib/data-freshness.ts tracks (owner, 1 Nov 2026): the newest
  // update time of each table, read together once, from the same source as the site's freshness lines. Cached with the
  // page like its other reads. On a read error or timeout no dates are shown and the page still renders.
  // ENTRY 893: only the sections whose tracked stamp moves when the data changes stay on this shared read (bills: the Bills
  // API's own last update; votes: the insert time of a new vote; petitions: written only when a petition changes). House, EDMs,
  // interests and expenses read their rows' own dates below, so a feed run that changes nothing leaves the page's text the
  // same. lib/data-freshness.ts itself is unchanged: the freshness monitor still reads run times.
  const SECTION_SOURCES = { bills: 'bills', voting: 'division_votes', petitions: 'petitions' } as const;
  const sectionUpdated: Partial<Record<keyof typeof SECTION_SOURCES, string>> = {};
  try {
    const newest = await withTimeout(newestTimestamps(Object.values(SECTION_SOURCES)), 9000);
    for (const [section, key] of Object.entries(SECTION_SOURCES) as [keyof typeof SECTION_SOURCES, string][]) {
      const d = newest[key];
      if (d) sectionUpdated[section] = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/London' });
    }
  } catch (e) {
    console.error(`/mps/${memberId} section dates:`, e instanceof Error ? e.message : e);
  }
  // The other sections' tables, each read about four times a day across all pages (lib/record-dates.ts). The contact
  // details table holds no update date, so Contact has no line.
  // ENTRY 893: content dates where the table's stamp is a run time: the sitting date (house), the date tabled (EDMs),
  // Parliament's own received or accepted date (interests), a membership's start or end date (roles) and the government's
  // publication date of the meetings return (diary), and when each expenses claim first appeared (first_seen_at: the IPSA
  // yearly reload deletes and reloads a year, so its updated_at is the reload time, while first_seen_at is kept per claim). Earnings keeps its hand-load time until Cowork decides (plan M9);
  // donations keep updated_at, which lib/ec-donations.ts sets only on a changed row.
  const [houseUpdated, edmsUpdated, interestsUpdated, expensesUpdated, rolesUpdated, earningsUpdated, donationsUpdated, diaryUpdated] = await Promise.all([
    updatedDate('mp_contributions', 'sitting_date'),
    updatedDate('early_day_motions', 'date_tabled'),
    updatedDateOf('mp_registered_interests', ['received_date', 'accepted_date']),
    updatedDate('mp_expenses_detail', 'first_seen_at'),
    updatedDateOf('mp_committee_memberships', ['start_date', 'end_date']),
    updatedDate('mp_outside_earnings_summary', 'updated_at'),
    updatedDate('political_donations', 'updated_at'),
    updatedDate('ministers_meetings', 'source_published_on'),
  ]);
  const allSectionDates = { ...sectionUpdated, ...(houseUpdated && { house: houseUpdated }), ...(edmsUpdated && { edms: edmsUpdated }), ...(interestsUpdated && { interests: interestsUpdated }), ...(expensesUpdated && { expenses: expensesUpdated }), ...(rolesUpdated && { roles: rolesUpdated }), ...(earningsUpdated && { earnings: earningsUpdated }), ...(donationsUpdated && { donations: donationsUpdated }), ...(diaryUpdated && { diary: diaryUpdated }) };
  const edmEntry = (id: number, e: EdmJoined) => ({
    id,
    title: e.title,
    uin: e.uin_with_suffix,
    dateTabled: e.date_tabled,
    signatureCount: e.signature_count,
    withdrawn: e.status === 'withdrawn',
    isPrayer: e.is_prayer,
    isAmendment: e.amendment_to_motion_id != null,
  });
  const mpEdms = {
    startedCount: edmsRes.startedCount,
    signedCount: edmsRes.signedCount,
    started: edmsRes.started.map((e) => ({ ...edmEntry(e.id, e), signedAt: null as string | null, role: 'started' as const })),
    signed: edmsRes.signed
      .filter((s) => s.early_day_motions)
      .map((s) => ({
        ...edmEntry(s.edm_id, s.early_day_motions!),
        signedAt: s.signed_at,
        role: (s.sponsoring_order != null && s.sponsoring_order <= 6 ? 'sponsor' : 'signed') as 'sponsor' | 'signed',
      })),
    lastUpdated: edmsRes.lastUpdated,
  };

  const petitionsAvailable = await pPetitions;
  const petitionsTop = await pPetitionsTop;
  // Free school meals in the constituency (owner approved 18 Nov 2026, Cowork ENTRY 303): the latest January census, with
  // England beside it; constituencies have figures for 2024/25 and 2025/26 only. A failed read leaves the block out.
  const fsm: ConstituencyFsm | null = constituencyGss && mp.current_member !== false
    ? await withTimeout(loadFsmArea(constituencyGss), 5000).then((rows) => {
        const s = summariseFsm(rows, constituencyGss);
        if (!s || s.cur.fsm_eligible == null) return null;
        return { constituency: mp.constituency ?? null, when: censusLabel(s.cur.academic_year), eligible: fsmCount(s.cur.fsm_eligible), pupils: fsmCount(s.cur.pupils),
          share: fsmPctText(s.cur), england: s.eng ? fsmPctText(s.eng) : null, took: fsmTook(s.cur), prev: s.prev ? { when: censusLabel(s.prev.academic_year), share: fsmPctText(s.prev) } : null };
      }).catch(() => null)
    : null;
  const seatSlug = await pSeatSlug;
  const council = await pCouncil;

  // APPGs (All-Party Parliamentary Groups) this MP is officer of, with
  // each group's registered funders. Sourced from mySociety/appg-
  // membership, sync'd into appgs + appg_officers + appg_funders. The
  // bridge between MP and lobbying interest: an MP runs the All-Party
  // Group on X, whose secretariat is paid by industry Y. Both sides of
  // that bridge are public, the join is not.
  const appgOfficersRes = await pOfficers;
  type AppgOfficerRow = { appg_slug: string; role: string | null };
  const officerSlugs = ((appgOfficersRes.data || []) as AppgOfficerRow[]).map((r) => r.appg_slug);
  const officerRoleBySlug = new Map<string, string | null>(
    ((appgOfficersRes.data || []) as AppgOfficerRow[]).map((r) => [r.appg_slug, r.role]),
  );
  type AppgRow = {
    slug: string;
    title: string;
    purpose: string | null;
    category: string | null;
    secretariat: string | null;
    secretariat_url: string | null;
    registrable_benefits: string | null;
    website_url: string | null;
  };
  type AppgFunderRow = {
    appg_slug: string;
    source: string;
    description: string | null;
    value_band: string | null;
    value_exact: number | string | null;
  };
  let mpAppgs: Array<AppgRow & { role: string | null; funders: AppgFunderRow[] }> = [];
  let appgDonorCheckFailed = false;
  if (officerSlugs.length > 0) {
    const [appgsRes, fundersRes] = await Promise.all([
      cachedQuery(['q:app/mps/[id]/page.tsx:9ef9a07c07', JSON.stringify([officerSlugs])], [mpTag(memberId), MP_PAGES_TAG], () => supabase
        .from('appgs')
        .select('slug, title, purpose, category, secretariat, secretariat_url, registrable_benefits, website_url')
        .in('slug', officerSlugs)),
      cachedQuery(['q:app/mps/[id]/page.tsx:55961f173a', JSON.stringify([officerSlugs])], [mpTag(memberId), MP_PAGES_TAG], () => supabase
        .from('appg_funders')
        .select('appg_slug, source, description, value_band, value_exact')
        .in('appg_slug', officerSlugs)
        .limit(2000)),
    ]);
    const funderBySlug = new Map<string, AppgFunderRow[]>();
    for (const f of (fundersRes.data || []) as AppgFunderRow[]) {
      if (!funderBySlug.has(f.appg_slug)) funderBySlug.set(f.appg_slug, []);
      funderBySlug.get(f.appg_slug)!.push(f);
    }
    // Cross-reference: APPG funders that ALSO appear as donors in
    // political_donations. Hidden link — same entity pays for the
    // APPG secretariat AND gives to MPs / parties. We flag each
    // funder with their EC donation total when matched.
    const funderNames = Array.from(new Set(((fundersRes.data || []) as AppgFunderRow[]).map((f) => f.source.trim()).filter((s) => s && s !== '(unspecified)')));
    const funderDonationByName = new Map<string, { totalAmount: number; donationCount: number }>();
    // A failure of this cross check alone is logged and the page renders without the donation figures, with one line
    // saying so, instead of the whole page failing (29 Oct 2026).
    // Kept per member for an hour under the MP's tag and the donations tag (W2): the match reads, and the stored spellings
    // behind them (the full donor name list, about 95 reads, loaded once per server instance), ran on every render.
    if (funderNames.length > 0) try {
      // The key carries the funder names, so a change in the MP's APPG funders reads afresh.
      const namesKey = createHash('sha1').update(funderNames.slice().sort().join('|')).digest('hex').slice(0, 16);
      const totals = await mpCached(`appg-funder-donations-kept:${namesKey}`, memberId, async () => {
        const out: [string, { totalAmount: number; donationCount: number }][] = [];
        const byName = new Map<string, { totalAmount: number; donationCount: number }>();
        // Chunk the IN clause — PostgREST gets unhappy past ~200 names.
        // Every stored spelling of each name, quoted, so donor names saved with leading or trailing spaces match, and
        // every row via lib/read-all.ts (the old .limit(5000) still stopped at the API's 1,000 rows). 24 Oct 2026, report 37.
        const chunkSize = 100;
        for (let i = 0; i < funderNames.length; i += chunkSize) {
          const spellings = await storedSpellings(funderNames.slice(i, i + chunkSize));
          const matches = await readAll<{ donor_name: string | null; amount: number | string | null }>(() => supabase.from('political_donations'), {
            columns: 'id, donor_name, amount',
            // ENTRY 1425: donations the recipient did not keep are not counted (lib/donation-kept.ts).
            filter: (q) => keptOnly(q.filter('donor_name', 'in', inList(spellings))),
            orderBy: 'id',
            label: '/mps/[id] APPG funder donations',
          });
          for (const m of matches) {
            const name = (m.donor_name || '').trim();
            if (!name) continue;
            const ex = byName.get(name) ?? { totalAmount: 0, donationCount: 0 };
            ex.totalAmount += Number(m.amount) || 0;
            ex.donationCount += 1;
            byName.set(name, ex);
          }
        }
        for (const e of byName) out.push(e);
        return out;
      }, [DONATIONS_TAG]);
      for (const [name, t] of totals) funderDonationByName.set(name, t);
    } catch (e) {
      console.error(`/mps/${memberId} APPG funder donations cross check failed:`, e instanceof Error ? e.message : String(e));
      funderDonationByName.clear();
      appgDonorCheckFailed = true;
    }

    mpAppgs = ((appgsRes.data || []) as AppgRow[]).map((a) => ({
      ...a,
      role: officerRoleBySlug.get(a.slug) ?? null,
      funders: (funderBySlug.get(a.slug) ?? []).map((f) => ({
        ...f,
        ecMatch: funderDonationByName.get(f.source.trim()) ?? null,
      })),
    })).sort((a, b) => {
      // Chairs first, then by funder count desc, then alphabetical
      const aChair = /chair/i.test(a.role || '') ? 0 : 1;
      const bChair = /chair/i.test(b.role || '') ? 0 : 1;
      if (aChair !== bChair) return aChair - bChair;
      if (a.funders.length !== b.funders.length) return b.funders.length - a.funders.length;
      return a.title.localeCompare(b.title);
    });
  }

  // Activity metrics — precomputed in mp_activity_metrics via
  // scripts/recompute-activity-metrics.js (weekly cron). Cold render
  // does one indexed lookup instead of aggregating mp_division_votes.
  const activityRes = await pActivity;

  // Standards Committee findings against this MP — sourced from
  // committees-api.parliament.uk via app/api/sync-standards-committee (and scripts/sync-standards-committee.js).
  // Resolved findings (member_id matched) only; a name the sync could not match to one member stays unattached.
  const conductRes = await pConduct;




  // Tag each vote whose division is a statutory instrument so the render can
  // pick the SI deep-link branch over the external Commons Votes fallback.
  const siPageDivisionIds = (votesRes.data || [])
    .map((v: { division_id: number | null }) => v.division_id)
    .filter((d): d is number => d != null);
  let siDivisionIds = new Set<number>();
  if (siPageDivisionIds.length) {
    const { data: siRows, error: siRowsErr } = await cachedQuery(['q:app/mps/[id]/page.tsx:959307a8ce', JSON.stringify([siPageDivisionIds])], [mpTag(memberId), MP_PAGES_TAG], () => supabase
      .from('statutory_instrument')
      .select('division_id')
      .in('division_id', siPageDivisionIds));
    if (siRowsErr && siRowsErr.code !== 'PGRST116') throw new Error(`/mps/[id] statutory_instrument: ${siRowsErr.message}`);
    siDivisionIds = new Set((siRows || []).map((r: { division_id: number }) => r.division_id));
  }
  // A vote on a hidden bill (bill.hidden_reason) keeps its row but loses the bill link: that page is a 404.
  const hiddenBills = (votesRes.data || []).some((v: { bill_id: number | null }) => v.bill_id != null) ? await getHiddenBillIds() : new Set<number>();
  const votesWithSi = (votesRes.data || []).map((v) => ({
    ...v,
    bill_id: v.bill_id != null && hiddenBills.has(v.bill_id) ? null : v.bill_id,
    is_si: v.division_id != null && siDivisionIds.has(v.division_id),
  }));

  const outsideAmount = outsideRowRes.data?.total_extracted ? Number(outsideRowRes.data.total_extracted) : 0;
  const latestExpense = (expensesRes.data && expensesRes.data[0]) || null;
  const earnings = {
    base: pay.base,
    base_source: pay.baseSource,
    ministerial: pay.ministerial,
    ministerial_text: pay.ministerialText,
    ministerial_pending: pay.ministerialPending,
    ministerial_label: pay.ministerialLabel,
    outside: outsideAmount,
    outside_claim_count: outsideRowRes.data?.claim_count || 0,
    outside_source_count: outsideRowRes.data?.source_count || 0,
    personal_total: pay.base + pay.ministerial + outsideAmount,
    public_spend: latestExpense?.total_spend ? Number(latestExpense.total_spend) : 0,
    public_spend_year: latestExpense?.year || null,
  };

  const fullName = displayMpName(mp.display_name || mp.name || '');
  const partyColour = partyColourForMember(mp.party, mp.party_colour);
  const partyDisplay = normaliseParty(mp.party);
  const partyIsCoop = isCoop(mp.party);
  // Map the MP's party to its /parties/<slug>/whip page for the
  // full-rebellion-analysis link. Keyed by mp_party_string (= normalised
  // mps.party); parties without a meaningful whip page (Independent,
  // Speaker) intentionally fall through to null.
  const PARTY_WHIP_SLUG: Record<string, string> = {
    'Labour': 'labour', 'Conservative': 'conservative', 'Liberal Democrat': 'liberal-democrats',
    'Reform UK': 'reform-uk', 'Green Party': 'green', 'Scottish National Party': 'snp',
    'Sinn Féin': 'sinn-fein', 'Democratic Unionist Party': 'dup', 'Plaid Cymru': 'plaid-cymru',
    'Social Democratic & Labour Party': 'sdlp', 'Alliance': 'alliance', 'Ulster Unionist Party': 'uup',
    'Traditional Unionist Voice': 'tuv', 'Restore Britain': 'restore-britain', 'Your Party': 'your-party',
  };
  const partyWhipSlug = PARTY_WHIP_SLUG[partyDisplay] ?? PARTY_WHIP_SLUG[mp.party ?? ''] ?? null;


  return (
    <>
      <JsonLd data={buildMpPerson({
        memberId,
        fullName,
        party: partyDisplay || mp.party,
        photoUrl: mp.photo_url,
        former: mp.current_member === false,
      })} />
      <JsonLd data={buildBreadcrumbs([{ name: 'Home', path: '/' }, { name: 'MPs', path: '/mps' }, { name: fullName, path: `/mps/${memberId}` }])} />
    <MpDossier
      memberId={memberId}
      fullName={fullName}
      constituency={mp.constituency ?? null}
      constituencySlug={seatSlug}
      formerMember={mp.current_member === false}
      servedFromYear={mp.start_date ? new Date(mp.start_date).getFullYear() : null}
      servedToYear={mp.end_date ? new Date(mp.end_date).getFullYear() : null}
      partyDisplay={partyDisplay}
      partyExpand={partyDisplay || mp.party || ''}
      partyColour={partyColour}
      partyIsCoop={partyIsCoop}
      photoUrl={mp.photo_url ?? null}
      sections={{
        memberId,
        paragraphs: (bioRes.data?.bio_visible === true ? bioRes.data.political_bio ?? '' : '').split(/\n\n+/).map((p: string) => p.trim()).filter((p: string) => p.length > 0),
        contact: {
          // Prefer mp_contact, fall back to fields on the mps row.
          phone:         contactRes.data?.phone         ?? mp.phone         ?? null,
          email:         contactRes.data?.email         ?? mp.email         ?? null,
          website:       contactRes.data?.website       ?? mp.website       ?? null,
          twitter:       contactRes.data?.twitter       ?? mp.twitter       ?? null,
          address_line1: contactRes.data?.address_line1 ?? null,
          postcode:      contactRes.data?.postcode      ?? null,
          council,
        },
        votes: votesWithSi,
        donations: [],
        donorOtherRecipients: [],
        sectorCrossRef: [],
        constituencyDonations: [],
        appgs: mpAppgs,
        appgDonorCheckFailed,
        ministerMeetings: meetings,
        renderedOn: londonDay(),
        ministerHospitality: hospitality,
        spadAdvisers: spadAdvisers ? { ...spadAdvisers, ministerName: fullName, gender: mp.gender ?? null } : null,
        contributions,
        writtenQuestions,
        pmqsQuestions,
        conductFindings: conductRes.data || [],
        career: await pCareer,
        ...(await (async () => {
          const [archiveVotes, register, currentYears] = await Promise.all([pArchiveVotes, pRegisterHistory, pCurrentYears]);
          const currentTotal = Number(voteCounts.all_votes ?? votesWithSi.length) || 0;
          return {
            votingAll: currentTotal + (archiveVotes?.total ?? 0),
            // Without the current votes' years the merged by year counts would be wrong, so the archive part is left out.
            votingArchive: archiveVotes && currentYears ? <VotingArchiveMerged memberId={memberId} votes={archiveVotes} currentTotal={currentTotal} currentYears={currentYears} /> : null,
            earlierRegisters: register ? <EarlierRegisters register={register} /> : null,
            earlierRegistersCount: register?.entries ?? 0,
          };
        })()),
        constituencyPetitions: petitionsTop && petitionsTop.petitions.length > 0 && constituencyGss ? { top: petitionsTop, gss: constituencyGss, constituency: mp.constituency ?? null } : null,
        constituencyFsm: fsm,
        activity: activityRes.data || null,
        // Votes against most of their party (is_rebellion, set from the MP's party on the day of the vote; see the
        // 2026-10-15c migration): since the July 2024 election with the votes cast in that time, and across all the
        // votes we hold. Same rule and counts as the party whip page.
        rebellions: { sinceElection: voteCounts.rebellions_since, votesSinceElection: voteCounts.aye_no_since, allVotes: voteCounts.rebellions_all },
        partyWhipSlug,
        totalVotes: voteCounts.all_votes ?? votesWithSi.length,
        votePage,
        votesPerPage: VOTES_PER_PAGE,
        initialSection,
        voteQuery,
        sponsoredBills: sponsoredBillsRes.data || [],
        interests: interestsRes.data || [],
        bio: bioRes.data,
        earnings,
        // Headline figure = current register only (is_current). Historical rows
        // added by the cumulative backfill are retained in the table but excluded
        // from this primary number. (is_current !== false treats today's rows,
        // which have no explicit false, as current.)
        declaredDonations: sumDeclaredDonations(
          (interestsRes.data || []).filter(
            (r) => (r as { is_current?: boolean }).is_current !== false,
          ),
          true,
        ),
        expenses: expensesRes.data || [],
        committeeMemberships: committeeMembershipsRes.data ?? [],
        formerInterests: formerInterestsRes.data ?? [],
        petitionsAvailable,
        edms: mpEdms,
        lastUpdated: allSectionDates,
      }}
      // T1-5x (owner, 10 Nov 2026): no newsletter box in the profile; the site's newsletter strip is the one offer.
    />
    </>
  );
}

// ENTRY 874 (2): no generateStaticParams on Vercel (lib/vercel-no-save.ts macOnlyParams), so the page renders per request there.
export const generateStaticParams = macOnlyParams(staticParams);
