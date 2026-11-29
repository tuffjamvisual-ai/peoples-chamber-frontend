// /councils/[slug] — Per-council dossier page. Sparse on data for now
// (only the seed columns from the MapIt import); will fill out as
// political control, leadership and finance phases land.

import { noVercelSave, macOnlyParams } from '@/lib/vercel-no-save';
import type { Metadata } from 'next';
import { loadAudit, latestAudit, auditLine, sourceMonthText, yearText, AUDIT_STATUS_WORDS, BACKSTOP_NOTE } from '@/lib/council-audit';
import { BUDGET_LABEL_BY_NATION, spendingDiffersNote } from '@/lib/council-budget-label';
import { metaDescription } from '@/lib/meta-description';
import { namedTitle } from '@/lib/seo-title';
import RelatedLine from '../../components/RelatedLine';
import { SubFold } from '../../components/PhoneFolds';
import { NoJsFold } from '../../components/NoJsPager';
import { councilRelated } from '@/lib/related-links';
import { administrationLabel, seatsLine, seatName, type CouncilComposition } from '@/lib/council-composition';
import { shortParty, type ElectionSummary } from '@/lib/council-election-summary';
import { loadCouncilTax, type CouncilTax } from '@/lib/council-tax';
import { setPageReadTimer, tagDb, COUNCIL_DATA_TAG } from '@/lib/page-reads';
import { SHOW_COUNCIL_FOUNDED } from '@/lib/feature-flags';
import { notFound } from 'next/navigation';
import OpenGovShell from '../../components/OpenGovShell';
import BackLink from '../../components/BackLink';
import PageSources, { type PageSource } from '../../components/PageSources';
import { OMBUDSMAN_SOURCES, OMBUDSMAN_NOTE } from '../../components/CouncilOmbudsmanSection';
import FoldNotes from '../../components/FoldNotes';
import { OGL_NOTE, CC_BY_SA_4_URL, type FoldNote } from '@/lib/fold-notes';
import { MEASURE_SOURCE_URLS, getCouncilFinance } from '@/lib/council-league';
import niWelfare from '@/lib/data/ni-welfare.json';
import CouncilTabs from './CouncilTabs';
import WelfareLocalAuthorityDetail from '../../components/WelfareLocalAuthorityDetail';
import { Dated, recordText, showsWelfare, tabsWithContent, keyFor } from './panels';
import RecordDate from '../../components/RecordDate';
import { longDay } from '@/lib/record-dates';
import CouncilRatingsSection, { CouncilRatingsSourceNotes } from '../../components/CouncilRatingsSection';
import CouncilOmbudsmanSection from '../../components/CouncilOmbudsmanSection';
import { loadElectionSummary } from '@/lib/council-election-summary';
import { loadCouncilByelections, resultSentence, jointRunnersUp, contextSentence } from '@/lib/council-byelections';
import { parishByelectionsFor } from '@/lib/parish-byelections';
import JsonLd, { buildBreadcrumbs } from '@/lib/JsonLd';
import { phoneUpTo } from '@/lib/breakpoints';

export const revalidate = false; // A16: rebuilt only when council data changes (council-data and table tags), or on a deploy  // a week (owner, 30 Oct 2026, cache Stage 2a part 4): the council syncs refresh the council routes on a real new release
// Database reads on this page go through Next's data cache (25 Oct 2026, report 43). Every deploy empties the page
// cache, so the first visit after each deploy rendered the page from scratch; Supabase reads were never cached (754,130
// reads in 48 h, none from the cache). That cache survives deploys, so those renders read from it instead of the
// database. Corrected 30 Oct 2026: this line alone keeps a read with no timer of its own FOR EVER (Next sets
// INFINITE_CACHE), not for the page's revalidate period, so the hourly rebuild showed old rows. Every read here now
// had its own timer. Since 15 Nov 2026 (A16, owner rule: no rebuild unless the data changed) there are no timers: every
// read uses tagDb([COUNCIL_DATA_TAG]) (lib/page-reads.ts), kept until the council-data tag or its table's tag is refreshed
// by a council sync or a queued script refresh. A new read on this page must do the same, or it will never change.
export const fetchCache = 'default-cache';

// No council pages are built ahead (owner's approval, 21 Oct 2026: build reliability; each makes about 45 reads).
// generateStaticParams returning [] keeps the route cached: each council renders on its first visit and is kept for
// 6 hours (revalidate above).
function staticParams() { return []; }

const INK = '#14100d';
const INK_SOFT = '#14100d';
const INK_HAIRLINE = 'rgba(20,16,13,0.2)';
const ACCENT = '#7a1612';
const SERIF = 'var(--font-special-elite), monospace';
const MONO = 'var(--font-special-elite), monospace';

type CouncilFull = {
  slug: string;
  name: string;
  short_name: string | null;
  type: string;
  type_label: string;
  country: string;
  region: string | null;
  gss_code: string;
  parent_slug: string | null;
  population: number | null;
  population_year: string | null;       // e.g. 'mid-2025' (migration 2026-10-19r)
  population_source: string | null;
  population_source_url: string | null;
  political_control: string | null;
  political_control_status: string | null;
  leader_name: string | null;
  leader_party: string | null;
  leader_role: string | null;
  leader_since: string | null;
  leader_since_text: string | null;
  leader_source_url: string | null;
  leader_second_source_url: string | null;
  leader_checked_on: string | null;
  chief_exec: string | null;
  chief_exec_note: string | null;        // shown in place of a name, e.g. 'Post abolished in 2026' (migration 2026-10-20c)
  chief_exec_source_url: string | null;
  chief_exec_checked_on: string | null;
  council_tax_band_d_pounds: number | null;
  ni_district_rate_poundage: number | null;
  revenue_budget_mn: number | null;
  section_114_year: number | null;
  last_election_year: number | null;
  founded_year: number | null;
  website_url: string | null;
  description: string | null;
  wikipedia_url: string | null;
  updated_at: string | null;
};

type RelatedCouncil = { slug: string; name: string; short_name: string | null; political_control: string | null; gss_code?: string | null };

type PublicHealthMetricRow = {
  metric_key: string;
  value: number | null;
  unit: string | null;
  source: string;
  nation: string;
  period_label: string | null;
};

// Where each public health figure comes from, for the page's Sources fold (Cowork ENTRY 410: the source is not named on
// the row). Fingertips and ONS life expectancy are the league table's addresses (lib/council-league.ts); the Scottish
// Health Survey collection was checked on 20 Nov 2026. All OGL v3.0.
const PUBLIC_HEALTH_SOURCES: Record<string, { label: string; href: string }> = {
  fingertips: { label: 'Public health: Office for Health Improvement and Disparities, Fingertips', href: MEASURE_SOURCE_URLS.obesity },
  scottish_health_survey: { label: 'Public health: Scottish Government, Scottish Health Survey', href: 'https://www.gov.scot/collections/scottish-health-survey/' },
  ons_life_expectancy_gb: { label: 'Life expectancy: Office for National Statistics, life expectancy for local areas', href: MEASURE_SOURCE_URLS.life_exp_f },
  ons_life_expectancy_ni: { label: 'Life expectancy: Office for National Statistics, life expectancy for local areas', href: MEASURE_SOURCE_URLS.life_exp_f },
};

// Seats by party (Open Council Data UK, public domain): its downloads page, the one the composition import names
// (checked 20 Nov 2026). Listed in the page's Sources fold, not under the seats (Cowork ENTRY 410).
const OPEN_COUNCIL_DATA_URL = 'https://opencouncildata.co.uk/productsAndDownloads.php';

type ServiceSpendingRow = {
  service_category: string;
  value_pounds: number | null;
  source: string;
  period_label: string | null;
};

// Spending by service, each nation's outturn statistics, for the page's Sources fold (Cowork ENTRY 410: not on the row).
// England: MHCLG's revenue expenditure and financing collection; Scotland: the Scottish Local Government Finance
// Statistics 2024-25 workbooks the import reads; Wales: the StatsWales dataset the import reads (213aeb99...). All
// checked 20 Nov 2026; all OGL v3.0.
const SERVICE_SPENDING_SOURCES: Record<string, { label: string; href: string }> = {
  mhclg_rsx: { label: 'Ministry of Housing, Communities and Local Government, local authority revenue expenditure (outturn)', href: 'https://www.gov.uk/government/collections/local-authority-revenue-expenditure-and-financing' },
  scotland_lfr: { label: 'Scottish Government, Scottish Local Government Finance Statistics (outturn)', href: 'https://www.gov.scot/publications/scottish-local-government-finance-statistics-slgfs-2024-25-workbooks/' },
  statswales: { label: 'Welsh Government, StatsWales, revenue outturn expenditure by authority and service', href: 'https://stats.gov.wales/en-GB/213aeb99-18eb-42c9-b00e-e4b716e82cdf' },
};

// The single category in each nation's data that represents the whole
// council's spending, rather than one service — used to show a
// prominent total and excluded from the per-service breakdown list
// below it. Scotland's 8 LFR workbooks have no such aggregate category
// at all (confirmed live on 2026-10-09), so its total is computed by
// summing its 8 real service rows instead.
const SERVICE_SPENDING_AGGREGATE_CATEGORY: Record<string, string> = {
  England: 'Total Service Expenditure',
  Wales: 'Revenue expenditure',
};

// Nation-specific council tax composition, each confirmed against a
// primary source on 2026-10-09 rather than reused from the England
// wording: Scotland has no police/fire precept at all (Police Scotland
// and the Scottish Fire and Rescue Service are single national bodies
// funded directly by the Scottish Government — confirmed via Argyll &
// Bute's own "your council tax bill explained" page, which lists only
// council tax plus Scottish Water's water/sewerage charges); Wales has
// a police precept and town/community council precepts but NO fire
// precept (fire authorities are funded by a levy on their constituent
// councils, confirmed via North Wales Fire and Rescue's own budget
// booklet, so fire cost sits inside the council's own spending, not a
// separate bill line) and is single-tier throughout (no county/district
// split).
const COUNCIL_TAX_CAVEAT_BY_NATION: Record<string, string> = {
  England:
    'This is the council’s own share only. Police and fire precepts (and, in areas with two tiers of council, the county or district precept) are added separately for the final bill. See Council Spending by Service below for how this council itself spends.',
  Scotland:
    'This is the council’s own charge. Scottish Water’s water and sewerage charges are added on the same bill. Police Scotland and the Scottish Fire and Rescue Service are national bodies funded by the Scottish Government, not through council tax. See Council Spending by Service below for how this council itself spends.',
  Wales:
    'This is the council’s own share. The police precept, and any town or community council precept, are added separately for the final bill. Fire services in Wales are funded by a levy on the council itself, not shown as a separate precept here. See Council Spending by Service below for how this council itself spends.',
};

// Rounds to the nearest £m and formats negative values with a proper
// minus sign before the £ (not "£-7m") — flagged from a live browser
// check on 2026-10-09 (Birmingham's "Planning and development services"
// row).
function formatPoundsMillions(valuePounds: number): string {
  const millions = Math.round(valuePounds / 1000000);
  const abs = Math.abs(millions).toLocaleString();
  return millions < 0 ? `−£${abs}m` : `£${abs}m`;
}

// Barnsley and Sheffield: no translation needed. This used to translate
// councils.gss_code on the assumption it stored the new 2025
// boundary-reorganisation codes (E08000038 / E08000039) while the
// welfare tables used the old pre-2025 codes (E08000016 / E08000019).
// That assumption was never actually checked against the real table —
// confirmed directly on 2026-10-09 while building the full-UK public
// health metrics import that councils.gss_code stores the OLD codes
// for these two councils too, same as the welfare tables. This map was
// a harmless no-op in practice (the lookup below always fell through to
// its `?? c.gss_code` fallback), but it documented a wrong assumption
// that caused two real bugs elsewhere — see app/api/councils/lookup/
// route.ts and app/api/welfare/local-authority/[gss]/route.ts — so it's
// removed here rather than left as misleading dead code.

// The council's type as a phrase for the meta description, from councils.type_label (owner, 7 Nov 2026, L2): "Lewes
// District Council, a district council in England". Proper names keep their capital ("London borough"); the Northern Ireland label and
// the City of London's are worded for a sentence.
const TYPE_PHRASE: Record<string, string> = {
  'District Council': 'district council', 'Unitary Authority': 'unitary authority', 'Metropolitan Borough': 'metropolitan borough',
  'London Borough': 'London borough', 'County Council': 'county council', 'NI Council': 'council', 'Sui Generis': 'local authority',
};
const typePhrase = (label: string) => TYPE_PHRASE[label] ?? label.toLowerCase();

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  await noVercelSave();
  const { slug } = await params;
  const { data, error: dataErr } = await tagDb([COUNCIL_DATA_TAG]).from('councils').select('name, type_label, country, political_control, population, gss_code').eq('slug', slug).single();
  if (dataErr && dataErr.code !== 'PGRST116') throw new Error(`/councils/[slug] councils: ${dataErr.message}`);
  // An address with no record: a real 404, noindex and 'Page not found' (T1-DONOR404, owner approved 12 Nov 2026).
  if (!data) notFound();
  // A description that says what the page offers, not just the council's type (all 382
  // councils had a one-line description; search engine check, 16 Oct 2026).
  const who = data.political_control ? ` Run by ${data.political_control === 'No overall control' ? 'no single party (no overall control)' : data.political_control}.` : '';
  const pop = data.population ? ` Population ${Number(data.population).toLocaleString('en-GB')}.` : '';
  // HMOs where the council has figures (Cowork ENTRY 363 item 4, with ENTRY 362): one count read, no rows.
  const hmo = data.gss_code ? await tagDb([COUNCIL_DATA_TAG]).from('council_hmos').select('ons_code', { count: 'exact', head: true }).eq('ons_code', data.gss_code) : null;
  if (hmo?.error) throw new Error(`/councils/[slug] council_hmos: ${hmo.error.message}`);
  const offers = (hmo?.count ?? 0) > 0 ? 'Spending, services, HMOs and how the area compares.' : 'Spending, services and how the area compares.';
  return {
    // Owner's brief, 3 Nov 2026: "<Council name>: spending, services and ratings", shorter for a long name (5 Nov 2026).
    title: namedTitle(data.name, (n) => [`${n}: spending, services and ratings`, `${n}: spending and services`, `${n}: spending`, n]),
    // No official codes (T1-NOCODE, owner approved 13 Nov 2026: 'never use codes'; the ONS code led this from 7 Nov 2026).
    description: metaDescription(`${data.name}, a ${typePhrase(data.type_label)} in ${data.country}.${who}${pop} ${offers}`),
    alternates: { canonical: `/councils/${slug}` },
    // twitter:image comes from ./layout.tsx (AQ1), for this page and every page under it.
  };
}

export default async function CouncilPage({ params }: { params: Promise<{ slug: string }> }) {
  await noVercelSave();
  const { slug } = await params;
  // A database error must not become a 404: ISR would cache the 404 for hours (Hartlepool and
  // Knowsley were serving a cached 404 on 17 Oct 2026). Throwing keeps the last good page.
  const { data: council, error: councilErr } = await tagDb([COUNCIL_DATA_TAG])
    .from('councils')
    .select('*')
    .eq('slug', slug)
    .maybeSingle();
  if (councilErr) throw new Error(`council ${slug}: ${councilErr.message}`);
  if (!council) notFound();
  const c = council as CouncilFull;

  // Pull parent council (for districts) and child districts (for
  // counties) in a single round-trip — the parent_slug column makes
  // the relationship explicit. Counties have null parent_slug; child
  // districts are read by querying parent_slug = this slug.
  // These reads all depend only on the council row, so they run together (25 Oct 2026, report 43): one after another
  // they took about 0.5 s of every render. Public health and service spending are explained further down.
  const [
    { data: parentRow, error: parentRowErr }, { data: childRows, error: childRowsErr }, { data: compRow, error: compRowErr },
    electionSummary, councilTax, { data: publicHealthRows }, { data: serviceSpendingRows, error: serviceSpendingRowsErr },
    byelections,
  ] = await Promise.all([
    c.parent_slug
      ? tagDb([COUNCIL_DATA_TAG]).from('councils').select('slug, name, short_name, political_control').eq('slug', c.parent_slug).single()
      : Promise.resolve({ data: null, error: null }),
    c.type === 'county'
      ? tagDb([COUNCIL_DATA_TAG]).from('councils').select('slug, name, short_name, political_control, gss_code').eq('parent_slug', c.slug).order('name')
      : Promise.resolve({ data: [], error: null }),
    tagDb([COUNCIL_DATA_TAG]).from('council_composition').select('snapshot_year, total_seats, seats, majority_party, administration_code').eq('council_slug', c.slug).limit(1).maybeSingle(),
    // A failed read throws, so the last good page stays up (owner's approval, 21 Oct 2026); no data is null.
    loadElectionSummary(c.gss_code),
    loadCouncilTax(c.gss_code),
    c.type !== 'county'
      ? tagDb([COUNCIL_DATA_TAG]).from('council_public_health_metrics').select('metric_key, value, unit, source, nation, period_label').eq('council_gss_code', c.gss_code)
      : Promise.resolve({ data: [] }),
    tagDb([COUNCIL_DATA_TAG]).from('council_service_spending').select('service_category, value_pounds, source, period_label').eq('council_gss_code', c.gss_code),
    loadCouncilByelections(c.slug),
  ]);
  // A failed read throws (owner's approval, 21 Oct 2026), so the last good version stays up.
  for (const e of [parentRowErr, childRowsErr, compRowErr]) if (e && e.code !== 'PGRST116') throw new Error(`/councils/[slug] (councils, council_composition): ${e.message}`);
  const comp = (compRow as CouncilComposition | null) || null;
  const parent: RelatedCouncil | null = (parentRow as RelatedCouncil | null) || null;
  const children: RelatedCouncil[] = (childRows || []) as RelatedCouncil[];
  const lazyTabs = await tabsWithContent({ c, parent, children });
  // The date lines under each section (owner, 4 Nov 2026): this council's own row, its own periods, or the newest sync of
  // the table behind the section (lib/record-dates.ts).
  // Each from this council's own rows (Cowork ENTRY 755 item 3 (d)); a county's welfare figure is its districts' sum.
  const childCodes = children.map((d) => d.gss_code).filter((g): g is string => !!g);
  const ownCode = c.gss_code ? [c.gss_code] : [];
  const [publicHealthDate, welfareDate] = await Promise.all([
    recordText({ updated: ['council_public_health_metrics', 'updated_at'], key: keyFor('council_public_health_metrics', ownCode) }),
    recordText({ updated: ['welfare_local_authority_summary', 'updated_at'], key: keyFor('welfare_local_authority_summary', c.type === 'county' ? childCodes : ownCode) }),
  ]);
  const councilUpdated = c.updated_at ? `Updated ${longDay(c.updated_at)}` : null;
  // The summary box and 'Can you trust the accounts?' (Cowork ENTRY 755 items 1 and 2, ENTRY 756): England's own sources only.
  const english = !!c.gss_code && c.gss_code.startsWith('E');
  const [auditRows, finance, ombudsmanLatest] = await Promise.all([
    loadAudit(c.gss_code),
    english ? getCouncilFinance(c.gss_code!).catch(() => null) : Promise.resolve(null),
    english
      ? tagDb([COUNCIL_DATA_TAG]).from('council_ombudsman').select('year, upheld, not_upheld').eq('gss', c.gss_code!).order('year', { ascending: false }).limit(1).maybeSingle()
          .then(({ data }) => (data as { year: string; upheld: number; not_upheld: number } | null) ?? null)
      : Promise.resolve(null),
  ]);
  const audit = latestAudit(auditRows);
  const warnings = finance ? financeWarnings(finance.events) : [];

  const hasFinance = c.council_tax_band_d_pounds != null || c.revenue_budget_mn != null || c.ni_district_rate_poundage != null || councilTax != null;
  const hasLeadership = c.political_control != null || c.chief_exec != null || c.chief_exec_note != null || c.leader_source_url != null || byelections.length > 0;
  const hasOverview =
    c.population != null || (SHOW_COUNCIL_FOUNDED && c.founded_year != null);

  // Public health metrics: same county exclusion as welfare — upper-tier
  // counties have no row of their own in council_public_health_metrics
  // (every source publishes at district/unitary/council level, not
  // county level), so this section is skipped for them too, same
  // drill-down-via-districts reasoning as welfare above. (Read with the others above.)
  const publicHealthByKey = new Map(
    ((publicHealthRows || []) as PublicHealthMetricRow[]).map((r) => [r.metric_key, r]),
  );
  const showPublicHealth = publicHealthByKey.size > 0;

  // Service spending breakdown: unlike welfare/public health, English
  // county councils DO have their own real rows here (education, social
  // care, highways etc. are genuinely county-level services in a
  // two-tier area), so no county exclusion is applied. Northern Ireland
  // councils get zero rows by design — confirmed via the NI Audit
  // Office's own report that no comparable breakdown is published for
  // NI — and the section simply doesn't render for them. (Read with the others above.)
  if (serviceSpendingRowsErr && serviceSpendingRowsErr.code !== 'PGRST116') throw new Error(`/councils/[slug] council_service_spending: ${serviceSpendingRowsErr.message}`);
  const allSpendingRows = (serviceSpendingRows || []) as ServiceSpendingRow[];
  const aggregateCategory = SERVICE_SPENDING_AGGREGATE_CATEGORY[c.country];
  const spendingAggregateRow = aggregateCategory
    ? allSpendingRows.find((r) => r.service_category === aggregateCategory)
    : undefined;
  const spendingBreakdownRows = allSpendingRows
    .filter((r) => r.service_category !== aggregateCategory && r.value_pounds != null)
    .sort((a, b) => (b.value_pounds ?? 0) - (a.value_pounds ?? 0));
  const spendingTotalPounds =
    spendingAggregateRow?.value_pounds ??
    (spendingBreakdownRows.length > 0
      ? spendingBreakdownRows.reduce((sum, r) => sum + (r.value_pounds ?? 0), 0)
      : null);
  // Written 2025/26, as the other years on the page (house style: no hyphens in our wording; T2 26 Nov 23:49).
  const spendingPeriodLabel = ((spendingAggregateRow ?? spendingBreakdownRows[0])?.period_label ?? null)?.replace(/\b(\d{4})-(\d{2})\b/g, '$1/$2') ?? null;
  const spendingSource = (spendingAggregateRow ?? spendingBreakdownRows[0])?.source ?? null;
  const showServiceSpending = spendingBreakdownRows.length > 0;
  // Rows that round to £0m are hidden from the displayed list (not from
  // the total, which is still computed from every row) — flagged from a
  // live browser check on 2026-10-09: Birmingham showing "Police
  // services £0m" / "Fire and rescue services £0m" reads as "this
  // council spends nothing on policing," when the real reason is simply
  // that policing/fire aren't this council's own function and are
  // funded via a separate precept instead.
  const spendingDisplayRows = spendingBreakdownRows.filter(
    (r) => r.value_pounds != null && Math.round(r.value_pounds / 1000000) !== 0,
  );

  // The page's Sources fold (Cowork ENTRY 410): the licence and attribution lines, including sources with no address of
  // their own (the last election's results, a population estimate with no link) and each byelection's declaration of
  // result. The Ratings tab's financial health records are added in the fold by CouncilRatingsSourceNotes.
  const wikiUsed = !!c.wikipedia_url || /wikipedia\.org\//.test(c.leader_source_url ?? '') || !!c.chief_exec_source_url;
  const oglUsed = !!councilTax?.source_url || showServiceSpending || showPublicHealth || /^E/.test(c.gss_code ?? '') || !!c.population_source || !!c.gss_code?.startsWith('N09');
  const foldNotes: FoldNote[] = [
    ...(wikiUsed ? [{ text: 'Text from Wikipedia (the description of the council and, where the Sources list says so, the leader and chief executive) is used under the Creative Commons Attribution-ShareAlike 4.0 licence (CC BY-SA 4.0).', href: CC_BY_SA_4_URL }] : []),
    ...(oglUsed ? [OGL_NOTE] : []),
    ...(/^E/.test(c.gss_code ?? '') ? [OMBUDSMAN_NOTE] : []),
    ...(electionSummary ? [{ text: `Last election, ${longDate(electionSummary.date)}: ${electionSummary.source || `${c.name}\u2019s published results`}.` }] : []),
    ...(c.population_source && !c.population_source_url ? [{ text: `Population: ${c.population_source}.` }] : []),
    ...(byelections.length > 0 ? [{ text: `By-elections since May 2026, from ${c.name}\u2019s declarations of result:` }] : []),
    ...byelections.map((r) => ({ text: `${r.kind === 'by-election' ? 'By-election' : 'Postponed poll'}, ${r.ward_name}, ${longDate(r.poll_date)}: declaration of result`, href: r.declaration_url })),
    ...parishByelectionsFor(c.slug).map((p) => ({ text: `${p.body} by-election, ${p.ward}, ${longDate(p.pollDate)}: ${c.name}\u2019s declaration of result`, href: p.declarationUrl })),
  ];

  return (
    <OpenGovShell pageStamp="Councils">
      {/* Phones (owner, 30 Oct 2026): under 640px each label sits above its value at full width, as the two columns
          left the values a few letters wide at 320px. Nothing changes from 641px up. */}
      <style>{`@media ${phoneUpTo(640)} { .council-dl > div > dt, .council-dl > div > dd { grid-column: 1 / -1; } .council-dl > div > dt { border-bottom: 0 !important; padding-bottom: 0 !important; } }`}</style>
      <JsonLd data={buildBreadcrumbs([{ name: 'Home', path: '/' }, { name: 'Councils', path: '/councils' }, { name: c.name, path: `/councils/${c.slug}` }])} />
      <BackLink
        fallbackHref="/councils"
        label="← Back"
        className="no-hover-scale"
        style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', marginTop: '-6%', marginBottom: '14px', color: INK, textDecoration: 'none', fontFamily: MONO, fontSize: '15px', letterSpacing: '0.12em', textTransform: 'uppercase' }}
      />

      {/* No parchment card: content sits directly on the page, like the
          department and MP pages. */}
      <article
        style={{
          padding: 'clamp(15px, 2vw, 24px) 0',
          color: '#14100d',
          fontFamily: SERIF,
        }}
      >
        {/* Phones (UX2f): a smaller gap under the header, so political control starts on the first screen held sideways too. */}
        <style>{`@media ${phoneUpTo(767.98)} { .cp-head { margin-bottom: 12px !important; } }`}</style>
        <header
          className="cp-head"
          style={{
            borderTop: `1.5px solid ${INK}`,
            borderBottom: `1.5px solid ${INK}`,
            padding: '14px 12px',
            textAlign: 'center',
            marginBottom: '28px',
          }}
        >
          <div style={{ fontFamily: SERIF, fontSize: '15px', letterSpacing: '0.16em', fontVariant: 'small-caps', color: INK_SOFT, marginBottom: '4px' }}>
            {c.type_label} · {c.country}
            {parent && (
              <>
                {/* Phones (T1-DECLUT, owner 12 Nov 2026): 'Part of ...' wrapped to its own line and left the dot at the end of
                    the first ('District Council · England ·'), so on phones it is its own line with no dot. */}
                <style>{`@media ${phoneUpTo(639.98)} { .cn-sep { display: none; } .cn-parent { display: block; } }`}</style>
                <span className="cn-sep">{' · '}</span>
                <a className="cn-parent" href={`/councils/${parent.slug}`} style={{ color: INK_SOFT, textDecoration: 'underline' }}>
                  Part of {parent.short_name || parent.name}
                </a>
              </>
            )}
          </div>
          <h1 style={{ fontFamily: SERIF, fontSize: 'clamp(26px, 3.2vw, 40px)', fontWeight: 500, letterSpacing: '0.005em', lineHeight: 1.18, margin: 0 }}>
            {c.name}
          </h1>
          {/* The 'ONS code' line is removed (T1-NOCODE, owner approved 13 Nov 2026: no official codes shown to readers). */}
        </header>

        {/* Sections are grouped into tabs (same pattern as the department and MP pages). The summary tabs are in the page;
            the detail tabs load when opened (panels.tsx). CouncilTabs switches which one is visible and hides tabs with
            no figures. */}
        <CouncilTabs
          tabs={[
            { id: 'overview', label: 'Overview', rotate: '0.1deg' },
            { id: 'ratings', label: 'Ratings', rotate: '-0.06deg' },
            { id: 'money', label: 'Money', rotate: '-0.12deg' },
            { id: 'work', label: 'Work & benefits', rotate: '0.08deg' },
            { id: 'housing', label: 'Housing', rotate: '-0.05deg' },
            { id: 'crime', label: 'Crime & roads', rotate: '0.06deg' },
            { id: 'health', label: 'Health', rotate: '-0.1deg' },
            { id: 'schools', label: 'Schools', rotate: '0.05deg' },
            { id: 'broadband', label: 'Broadband & mobile', rotate: '-0.08deg' },
            { id: 'sewage', label: 'Sewage', rotate: '0.07deg' },
          ]}
          slots={{
            overview: <div data-main-action className="ov-flow">
              {/* Phones (UX2f, owner approved through Cowork, 10 Nov 2026): political control and the key figures first; the
                  Wikipedia background (a closed fold) after them; from 768px up as before. Rendered in both
                  places, each display: none at the other's widths, so the HTML order is the order shown (ENTRY 239 A2, MOB-ORDER;
                  it was CSS order). */}
              <style>{`.ov-narrow { display: none; } @media ${phoneUpTo(767.98)} { .ov-wide { display: none; } .ov-narrow { display: block; } }`}</style>
              <div className="ov-about ov-wide">
              {/* No generated opening sentence ("<Name> is a county council in England."): it repeated the heading (owner, Cowork
                  ENTRY 450, 21 Nov 2026); the page starts with the description. The meta description keeps its own wording. */}
              {/* The description and its credit folded on phones (step 5, 10 Nov 2026: page length). */}
              {c.description && (
                <SubFold tablets label="About the council">
                <p style={{ fontFamily: MONO, fontSize: 'clamp(15px, 1.15vw, 15px)', lineHeight: 1.75, margin: '0 auto 28px', maxWidth: '46em', color: INK }}>
                  {c.description}
                </p>
                {/* Descriptions are the lead of the council's Wikipedia article (CC BY-SA 4.0): credited in the Sources fold. */}
                </SubFold>
              )}
              </div>

              {(c.political_control || councilTax || audit.length > 0 || ombudsmanLatest) && (
                <Section title="At a glance">
                  {c.political_control && (
                    <DataRow label="Who runs it" value={[c.political_control, controlStatusText(c.political_control_status)].filter(Boolean).join('. ')}
                      sub={c.updated_at ? `Council records, updated ${longDay(c.updated_at)}` : 'Council records'} />
                  )}
                  {councilTax && (
                    <DataRow label={`Band D ${councilTax.year.replace('-', '/')}`} value={`£${councilTax.council_band_d.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}${bandDChange(councilTax)}`}
                      sub={`The council’s own share. Source: government council tax figures ${councilTax.year.replace('-', '/')} (link in Sources)`} />
                  )}
                  {audit.length > 0 && (
                    <DataRow label="Accounts audit" value={audit.map((r) => <span key={r.year} style={{ display: 'block' }}>{auditLine(r)}</span>)}
                      sub={`Source: PSAA monthly opinion data, ${sourceMonthText(audit[0].source_month)} (link in Sources)`} />
                  )}
                  {warnings.length > 0 && (
                    <DataRow label="Financial warnings" value={warnings.map((w) => <span key={w} style={{ display: 'block' }}>{w.replace(/\b(\d{4})-(\d{2})\b/g, '$1/$2')}</span>)} valueColour={ACCENT}
                      sub="Government records of section 114 notices, intervention and exceptional financial support" />
                  )}
                  {ombudsmanLatest && ombudsmanLatest.upheld + ombudsmanLatest.not_upheld > 0 && (
                    <DataRow label="Ombudsman" value={`Of ${ombudsmanLatest.upheld + ombudsmanLatest.not_upheld} investigated, ${ombudsmanLatest.upheld} upheld`}
                      sub={`Local Government and Social Care Ombudsman, ${ombudsmanLatest.year.replace('-', '/')}`} />
                  )}
                </Section>
              )}

              {hasLeadership && (
                <Section title="Political Control & Leadership" date={councilUpdated} source="councils.updated_at"
                  // NI2 (9 Nov 2026): as of when the seat figures are; where they come from is in the Sources fold (ENTRY 410).
                  sourceLine={comp && comp.total_seats > 0 ? { text: `Seats as of May ${comp.snapshot_year}`, source: 'council_composition.snapshot_year' } : undefined}
                  moreLabel="Seats, leader and elections" more={<>
                  {/* Who runs it and the seats (T1-GUARD headroom, Cowork 13 Nov 2026 ENTRY 2): in this fold on phones, so
                      the page has room under the 2,500px phone length as the byelections grow; from 640px (and on tablets)
                      the rows read in the same order as before, straight after political control. */}
                  {/* The publisher's administration label is left out when it contradicts the seats shown
                      below (e.g. "minority" while one named party holds more than half the seats). */}
                  {comp && !runByContradictsSeats(comp) && <DataRow label="Run by" value={administrationLabel(comp.administration_code)} />}
                  {/* Northern Ireland (NI2d): no administration line, and why. */}
                  {/^N09\d{6}$/.test(c.gss_code ?? '') && <DataRow label="Administration" value="Northern Ireland councils share senior posts between parties, so there is no single administration." />}
                  {comp && comp.total_seats > 0 && (
                    <DataRow
                      label="Seats"
                      value={`${seatsLine(comp)} (${comp.total_seats} seats)`}
                      sub={`As at May ${comp.snapshot_year}. "Independents and others" includes local parties.`}
                    />
                  )}

                  {/* By-elections since May 2026 (owner's approval, 30 Oct 2026; lib/council-byelections.ts), newest
                      first, each from the council's own declaration (listed in the Sources fold, Cowork ENTRY 410). The
                      seats above are left as at May 2026. */}
                  {byelections.length > 0 && (
                    <DataRow
                      label="By-elections since May 2026"
                      value={<>
                        {comp && comp.total_seats > 0 && (
                          <span style={{ display: 'block', marginBottom: '10px' }}>Seat totals are as at May 2026 and do not include the by-elections below.</span>
                        )}
                        <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
                          {byelections.map((r) => {
                            const context = contextSentence(r);
                            return (
                              <li key={`${r.poll_date} ${r.ward_name}`} style={{ margin: '0 0 12px' }}>
                                {resultSentence(r, c.gss_code.startsWith('S12'))}
                                {jointRunnersUp(r) && <> {jointRunnersUp(r)}</>}
                                {context && <span style={{ display: 'block' }}>{context}</span>}
                              </li>
                            );
                          })}
                        </ul>
                      </>}
                    />
                  )}
                  {/* Town and parish by-elections the council ran (owner asked, Cowork ENTRY 417): a note, from the
                      declaration (in the Sources fold). lib/parish-byelections.ts. */}
                  {parishByelectionsFor(c.slug).length > 0 && (
                    <DataRow
                      label="Town and parish by-elections"
                      value={<ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
                        {parishByelectionsFor(c.slug).map((p) => (
                          <li key={`${p.pollDate} ${p.body} ${p.ward}`} style={{ margin: '0 0 12px' }}>
                            {`${longDate(p.pollDate)}, ${p.body}, ${p.ward}: ${p.winnerName}${p.winnerParty ? ` (${p.winnerParty})` : ''} elected with ${p.winnerVotes.toLocaleString('en-GB')} votes; ${p.runnerUpName}${p.runnerUpParty ? ` (${p.runnerUpParty})` : ''} ${p.runnerUpVotes.toLocaleString('en-GB')}.${p.turnoutPct != null ? ` Turnout ${p.turnoutPct} per cent.` : ''}`}
                          </li>
                        ))}
                      </ul>}
                    />
                  )}
                  {/* Shown only when the leader was read from a source (scripts/import-council-leaders.js, owner's
                      decision, 19 Oct 2026); the old backfilled value was often the ceremonial mayor or chair. */}
                  {c.leader_source_url && c.leader_role && (
                    <DataRow label={c.leader_role} value={leaderValue(c)} />
                  )}
                  <DataRow label="Chief executive" value={c.chief_exec ?? c.chief_exec_note} />
                  {/* The council's own website (owner, Cowork ENTRY 412 answer 7): contact, not a source, so it sits here and
                      not in the Sources fold; data-og-contact exempts it from the sources-in-fold check. */}
                  {c.website_url && <DataRow label="Website" value={<a href={c.website_url} data-og-contact rel="noopener" style={{ color: 'inherit', textDecoration: 'underline', textUnderlineOffset: '3px' }}>{websiteHost(c.website_url)}</a>} />}
                  <DataRow label="Last election" value={lastElectionValue(c.last_election_year, comp, electionSummary, c.slug)} sub={lastElectionSub(c.last_election_year, comp, electionSummary, c)} />
                </>}>
                  <DataRow label="Political control" value={c.political_control} sub={controlStatusText(c.political_control_status)} />
                </Section>
              )}

              {hasOverview && (
                <Section title="Overview" fold="Population and more" date={c.population_year ? `Period ${c.population_year}` : councilUpdated} source={c.population_year ? undefined : 'councils.updated_at'}>
                  <DataRow
                    label={c.population_year ? `Population (${c.population_year} estimate)` : 'Population'}
                    value={c.population?.toLocaleString('en-GB') ?? null}
                  />
                  {/* Founded year: hidden (owner's decision, 20 Oct 2026; SHOW_COUNCIL_FOUNDED). */}
                  {SHOW_COUNCIL_FOUNDED && <DataRow label="Founded" value={c.founded_year?.toString() ?? null} />}
                </Section>
              )}

              {!hasLeadership && !hasFinance && !hasOverview && (
                <section style={{ borderTop: `1px solid ${INK_HAIRLINE}`, paddingTop: '20px', marginBottom: '28px' }}>
                  <p style={{ fontFamily: MONO, fontSize: '15px', fontStyle: 'italic', color: INK_SOFT, margin: 0, lineHeight: 1.7 }}>
                    Research pending. Political control, leadership, budget and council tax for {c.name} are
                    being added in stages alongside the other 381 principal authorities. The {c.type_label}{' '}
                    listing is the foundation; live data lands phase by phase.
                  </p>
                </section>
              )}

              {children.length > 0 && (
                <section style={{ borderTop: `1px solid ${INK_HAIRLINE}`, paddingTop: '20px', marginBottom: '28px' }}>
                  <h2 style={{ fontFamily: MONO, fontSize: '15px', letterSpacing: '0.22em', textTransform: 'uppercase', color: ACCENT, fontWeight: 'bold', margin: '0 0 14px' }}>
                    Districts under {c.short_name || c.name} · {children.length}
                  </h2>
                  <NoJsFold id="council-districts-f" always label={`The ${children.length} districts`}>
                  <ul
                    style={{
                      listStyle: 'none',
                      padding: 0,
                      margin: 0,
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
                      gap: '4px 16px',
                    }}
                  >
                    {children.map((d) => (
                      <li key={d.slug}>
                        <a
                          href={`/councils/${d.slug}`}
                          style={{
                            display: 'block',
                            padding: '6px 0',
                            color: INK,
                            textDecoration: 'none',
                            fontFamily: MONO,
                            fontSize: '15px',
                            lineHeight: 1.55,
                          }}
                        >
                          {d.short_name || d.name}
                          {d.political_control && (
                            <span style={{ display: 'block', fontSize: '15px', color: INK_SOFT, marginTop: '1px' }}>
                              {d.political_control}
                            </span>
                          )}
                        </a>
                      </li>
                    ))}
                  </ul>
                  </NoJsFold>
                </section>
              )}
              {/* Phones: the same background after the figures (in this place in the HTML, ENTRY 239 A2). */}
              <div className="ov-about ov-narrow">
              {/* The description and its credit folded on phones (step 5, 10 Nov 2026: page length). */}
              {c.description && (
                <SubFold tablets label="About the council">
                <p style={{ fontFamily: MONO, fontSize: 'clamp(15px, 1.15vw, 15px)', lineHeight: 1.75, margin: '0 auto 28px', maxWidth: '46em', color: INK }}>
                  {c.description}
                </p>
                {/* Descriptions are the lead of the council's Wikipedia article (CC BY-SA 4.0): credited in the Sources fold. */}
                </SubFold>
              )}
              </div>
            </div>,
            money: <>
              {hasFinance && (
                <Section title="Finance" date={councilTax ? `Period ${councilTax.year.replace('-', '/')}` : councilUpdated} source={councilTax ? undefined : 'councils.updated_at'}>
                  {c.revenue_budget_mn != null && BUDGET_LABEL_BY_NATION[c.country] && (
                    <DataRow label={BUDGET_LABEL_BY_NATION[c.country].label} value={`£${c.revenue_budget_mn.toLocaleString()}m`} sub={BUDGET_LABEL_BY_NATION[c.country].sub} />
                  )}
                  {councilTax ? (
                    <DataRow label={`Council tax ${councilTax.year.replace('-', '/')} (Band D)`} value={councilTaxValue(councilTax, c.name, c.type)} sub={councilTaxSub(councilTax)} />
                  ) : (
                    <DataRow
                      label="Council tax (Band D)"
                      value={c.council_tax_band_d_pounds != null ? `£${c.council_tax_band_d_pounds.toLocaleString()}` : null}
                      sub={
                        c.council_tax_band_d_pounds != null
                          ? COUNCIL_TAX_CAVEAT_BY_NATION[c.country] || null
                          : null
                      }
                    />
                  )}
                  {c.ni_district_rate_poundage != null && (
                    <DataRow
                      label="District rate (NI)"
                      value={`${(c.ni_district_rate_poundage * 100).toFixed(4)}p per £ of capital value`}
                      sub="Northern Ireland has no council tax. This is the portion of domestic rates set by the council; a regional rate set by Stormont (5.559p in 2026/27) is added on top to produce the final bill."
                    />
                  )}
                  {c.section_114_year && (
                    <DataRow label="Section 114 notice" value={`Issued ${c.section_114_year}`} valueColour={ACCENT} />
                  )}
                </Section>
              )}

              {auditRows.length > 0 && (
                <Section title="Can you trust the accounts?"
                  sourceLine={{ text: `PSAA monthly opinion data, ${sourceMonthText(auditRows[0].source_month)}`, source: 'council_audit_opinions.source_month' }}>
                  {auditRows.map((r) => (
                    <DataRow key={r.year} label={`${yearText(r.year)} accounts`} value={AUDIT_STATUS_WORDS[r.status] ?? r.status}
                      sub={r.status === 'Unsigned' ? null : <>{r.signed_date ? `Signed ${longDay(r.signed_date)} by ${r.firm}. ` : `${r.firm}. `}{r.status === 'Delivered by backstop' ? BACKSTOP_NOTE : null}</>} />
                  ))}
                  <DataRow label="Source" value="Public Sector Audit Appointments, monthly audit opinion data (link in Sources)"
                    sub="PSAA gives whether, when and by which firm each opinion was signed. It does not say what the auditor found." />
                </Section>
              )}

              {showServiceSpending && (
                <Section title="Council Spending by Service" date={spendingPeriodLabel ? `Period ${spendingPeriodLabel}` : null}>
                  <DataRow
                    label="Total"
                    value={spendingTotalPounds != null ? formatPoundsMillions(spendingTotalPounds) : null}
                    sub={
                      [
                        spendingPeriodLabel,
                        !spendingAggregateRow
                          ? `Sum of this council's ${spendingBreakdownRows.length} reported service categories. ${c.country} does not publish a single total figure in this source.`
                          : null,
                        c.revenue_budget_mn != null ? spendingDiffersNote(c.country, spendingPeriodLabel) : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')
                    }
                  />
                  {spendingDisplayRows.map((row) => (
                    <DataRow
                      key={row.service_category}
                      label={row.service_category}
                      value={row.value_pounds != null ? formatPoundsMillions(row.value_pounds) : null}
                      sub={
                        row.service_category === 'Council fund housing and housing benefit'
                          ? 'May overlap with the Housing Benefit figure shown under Welfare spending in the Work & benefits tab. StatsWales does not document how the two relate.'
                          : null
                      }
                    />
                  ))}
                </Section>
              )}
            </>,
            health: <>
              {/* Counties (Cowork ENTRY 755 item 3 (c)): the public health import loaded districts and unitaries only, though the
                  sources publish county figures; until those are loaded the county says so and points to its districts. */}
              {c.type === 'county' && children.length > 0 && (
                <Section title="Public Health">
                  <DataRow label="County figures" value={`Figures for smoking, physical activity, weight and life expectancy are on each district’s page in ${c.short_name || c.name}. This site has not yet loaded them for the county as a whole.`} />
                </Section>
              )}
              {showPublicHealth && (
                <Section title="Public Health" date={publicHealthDate} source="council_public_health_metrics.updated_at">
                  <PublicHealthRow label="Smoking (adults)" row={publicHealthByKey.get('smoking_prevalence')} nation={c.country} />
                  <PublicHealthRow label="Physically active (adults)" row={publicHealthByKey.get('physical_activity_prevalence')} nation={c.country} />
                  <PublicHealthRow label="Overweight or obese (adults)" row={publicHealthByKey.get('obesity_prevalence')} nation={c.country} />
                  <PublicHealthRow label="Life expectancy (male)" row={publicHealthByKey.get('life_expectancy_male')} nation={c.country} isYears />
                  <PublicHealthRow label="Life expectancy (female)" row={publicHealthByKey.get('life_expectancy_female')} nation={c.country} isYears />
                </Section>
              )}
            </>,
            ratings: <>
              {/* Area league table (England): area rating, council services score, financial health. */}
              <Dated
                C={CouncilRatingsSection}
                props={{ gssCode: c.gss_code, type: c.type, name: c.short_name || c.name, districtCodes: children.map((d) => d.gss_code).filter((g): g is string => !!g) }}
                source={{ updated: ['council_reserves', 'synced_at'], key: keyFor('council_reserves', ownCode) }}
              />
              {/* Ombudsman complaints (England, council_ombudsman): every council has its own figures. */}
              <Dated C={CouncilOmbudsmanSection} props={{ gssCode: c.gss_code }} source={{ updated: ['council_ombudsman', 'imported_at'], key: keyFor('council_ombudsman', ownCode) }} />
            </>,
          }}
          slug={c.slug}
          shortcuts={['overview', 'money', 'ratings']}
          lazyTabs={lazyTabs}
          welfare={showsWelfare(c.gss_code) ? (
            <section style={{ borderTop: `1px solid ${INK_HAIRLINE}`, paddingTop: '20px', marginBottom: '28px' }}>
              <h2 style={{ fontFamily: MONO, fontSize: '15px', letterSpacing: '0.22em', textTransform: 'uppercase', color: ACCENT, fontWeight: 'bold', margin: '0 0 14px' }}>
                Welfare spending
              </h2>
              <WelfareLocalAuthorityDetail gss={c.gss_code} embedded sourcesInFold />
              <RecordDate text={welfareDate} source="welfare_local_authority_summary.updated_at" />
            </section>
          ) : null}
        />

        {/* The compact Related line at the end of the main content (owner's brief, 3 Nov 2026): up to three reports
            that link to this council; nothing when there are none (lib/related-links.ts). */}
        <RelatedLine links={await councilRelated(c.slug)} />

        {/* EL1 (owner, 10 and 11 Nov 2026): only sources link outside. Cowork ENTRY 410 (owner, 20 Nov 2026): no source lines
            or source links in the page text; every source of the Overview, Money, Health and Ratings tabs and the welfare
            slot is in this one Sources fold, with the licence and attribution lines above its list. The detail tabs have
            their own fold each (lib/panel-sources.ts). The council's own website is not a source: it is the 'Website' row
            under the chief executive (owner, ENTRY 412). */}
        <PageSources sources={mergeSameAddress([
          comp && comp.total_seats > 0 && { label: `Seats as of May ${comp.snapshot_year}: Open Council Data UK (public domain)`, href: OPEN_COUNCIL_DATA_URL },
          c.leader_source_url && { label: `${c.leader_role ?? 'Leader'}: ${/^https:\/\/en\.wikipedia\.org\//.test(c.leader_source_url) ? 'Wikipedia' : c.name}${c.leader_checked_on ? `, checked ${longDate(c.leader_checked_on)}` : ''}`, href: c.leader_source_url },
          c.leader_second_source_url && { label: `${c.leader_role ?? 'Leader'}: ${c.name}`, href: c.leader_second_source_url },
          c.chief_exec_source_url && { label: `Chief executive: Wikipedia${c.chief_exec_checked_on ? `, checked ${longDate(c.chief_exec_checked_on)}` : ''}`, href: c.chief_exec_source_url },
          c.wikipedia_url && { label: `${c.name} on Wikipedia (the description of the council)`, href: c.wikipedia_url },
          c.population_source && c.population_source_url && { label: `Population: ${c.population_source}`, href: c.population_source_url },
          councilTax?.source_url && { label: `Council tax ${councilTax.year.replace('-', '/')}: ${councilTaxPublisher(councilTax)}, council tax levels`, href: councilTax.source_url },
          // The accounts audit (ENTRY 755, 756): links to other sites go in Sources only (QA1 A9).
          auditRows.length > 0 && { label: `Accounts audit: Public Sector Audit Appointments, monthly audit opinion data, ${sourceMonthText(auditRows[0].source_month)}`, href: auditRows[0].source_url },
          showServiceSpending && spendingSource && SERVICE_SPENDING_SOURCES[spendingSource] && { label: `Spending by service${spendingPeriodLabel ? ` ${spendingPeriodLabel}` : ''}: ${SERVICE_SPENDING_SOURCES[spendingSource].label}`, href: SERVICE_SPENDING_SOURCES[spendingSource].href },
          ...(showPublicHealth ? [...new Set([...publicHealthByKey.values()].filter((r) => r.value != null).map((r) => r.source))].map((k) => PUBLIC_HEALTH_SOURCES[k]).filter(Boolean) : []),
          ...(/^E/.test(c.gss_code ?? '') ? OMBUDSMAN_SOURCES : []),
          ...(c.gss_code?.startsWith('N09') ? niWelfare.sources.map((x) => ({ label: `Welfare: ${x.label}`, href: x.url })) : []),
        ])}>
          <FoldNotes notes={foldNotes} />
          <CouncilRatingsSourceNotes gssCode={c.gss_code} type={c.type} />
        </PageSources>
      </article>
    </OpenGovShell>
  );
}

// One entry per address, its labels joined (Cowork ENTRY 410): the leader, the chief executive and the description are
// often all from the same Wikipedia article, and PageSources keeps only the first entry for an address, so the chief
// executive's checked date was lost.
function mergeSameAddress(list: (PageSource | null | false | undefined | '' | 0)[]): PageSource[] {
  const byHref = new Map<string, PageSource>();
  for (const s of list) {
    if (!s || !s.href) continue;
    const had = byHref.get(s.href);
    if (had) had.label = `${had.label}; ${s.label}`;
    else byHref.set(s.href, { ...s });
  }
  return [...byHref.values()];
}

// Stored status values are short codes ("majority", "NOC (largest: Labour 48/99)").
// Show them in plain English.
function runByContradictsSeats(comp: { administration_code: string | null; seats: Record<string, number>; total_seats: number }): boolean {
  const code = (comp.administration_code || '').trim();
  if (!/\smin$/i.test(code) || !comp.total_seats) return false;
  return Object.entries(comp.seats).some(([party, n]) => party !== 'other' && n * 2 > comp.total_seats);
}

function controlStatusText(status: string | null): string | null {
  if (!status) return null;
  // A tie names every party with the most seats (NI2), never one picked silently.
  const tie = status.match(/^NOC \(largest tie: (.+) (\d+)\/(\d+)\)$/);
  if (tie) return `Largest parties: ${tie[1]}, ${tie[2]} seats each`;
  const noc = status.match(/^NOC \(largest: (.+) (\d+)\/(\d+)\)$/);
  if (noc) return `Largest party: ${noc[1]}, ${noc[2]} of ${noc[3]} seats`;
  if (/^noc$/i.test(status)) return null;
  if (/^majority$/i.test(status)) return 'Majority of seats';
  // A majority stored with its seats (NI2d): "majority (21/40)".
  const maj = status.match(/^majority \((\d+)\/(\d+)\)$/i);
  if (maj) return `Majority (${maj[1]} of ${maj[2]} seats)`;
  if (/^(largest|largest party)$/i.test(status)) return 'Largest party';
  const mayor = status.match(/^majority \(directly elected mayor: (.+)\)$/i);
  if (mayor) return `Directly elected mayor: ${mayor[1]}`;
  return status;
}

// Phones (step 5, 10 Nov 2026: council pages were 3,000 to 4,100px): `fold` folds the whole list under that label;
// `more` adds rows after the list, folded under `moreLabel`. From 640px up both read as one list, as before. Both fold on
// tablets too, up to 1,023px (T1-GUARD, owner approved 13 Nov 2026); desktop unchanged.
function Section({ title, children, date, source, fold, more, moreLabel, sourceLine }: { title: string; children?: React.ReactNode; date?: string | null; source?: string; fold?: string; more?: React.ReactNode; moreLabel?: string; sourceLine?: { text: string; source: string } }) {
  const dlStyle: React.CSSProperties = { margin: 0, display: 'grid', gridTemplateColumns: 'minmax(180px, 220px) 1fr', gap: '0', borderTop: `1px solid ${INK_HAIRLINE}` };
  const list = <dl className="council-dl" style={dlStyle}>{children}</dl>;
  return (
    <section style={{ borderTop: `1px solid ${INK_HAIRLINE}`, paddingTop: '20px', marginBottom: '28px' }}>
      <h2 style={{ fontFamily: MONO, fontSize: '15px', letterSpacing: '0.22em', textTransform: 'uppercase', color: ACCENT, fontWeight: 'bold', margin: '0 0 14px' }}>
        {title}
      </h2>
      {fold ? <SubFold tablets label={fold}>{list}</SubFold> : list}
      {more && <SubFold tablets label={moreLabel ?? 'More'}><dl className="council-dl" style={{ ...dlStyle, borderTop: 'none' }}>{more}</dl></SubFold>}
      <RecordDate text={date} source={source} />
      {sourceLine && <RecordDate text={sourceLine.text} source={sourceLine.source} />}
    </section>
  );
}

function PublicHealthRow({
  label,
  row,
  nation,
  isYears,
}: {
  label: string;
  row: PublicHealthMetricRow | undefined;
  nation: string;
  isYears?: boolean;
}) {
  // No row at all (shouldn't normally happen given showPublicHealth's
  // check, but covers a council missing just this one metric) — skip
  // rather than show a misleading "no data" for something never queried.
  if (!row) return null;

  if (row.value == null) {
    // Deliberately worded as "no data available" rather than "not
    // available" or "unsupported" — see the migration's note: this
    // reflects that no local-authority-level source currently exists
    // for this nation, not a permanent gap.
    return (
      <DataRow
        label={label}
        value="No data available"
        sub={`Not published at local authority level for ${nation}.`}
      />
    );
  }

  const formattedValue = isYears ? `${row.value.toFixed(1)} years` : `${row.value.toFixed(1)}%`;
  // The period only; the source is in the page's Sources fold (Cowork ENTRY 410).
  const sub = row.period_label;

  return <DataRow label={label} value={formattedValue} sub={sub} />;
}

// Council tax line: the whole Band D bill where it is known for the area, then each
// part of it, with this council's own rise on the previous year.
const gbp = (n: number) => `£${n.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
function councilTaxValue(t: CouncilTax, councilName: string, type: string): React.ReactNode {
  const parts: [string, number | null][] = [
    [councilName, t.council_band_d],
    [t.county_name || 'County council', t.county_band_d],
    [t.ca_name || 'Combined authority', t.ca_band_d],
    ['Greater London Authority', t.gla_band_d],
    [t.police_name || 'Police', t.police_band_d],
    [t.fire_name || 'Fire', t.fire_band_d],
    [t.nation === 'Wales' ? 'Community councils (average)' : 'Parish and town councils (average)', t.parish_avg_band_d],
  ];
  const shown = parts.filter((p): p is [string, number] => p[1] != null && p[1] > 0);
  const change = t.council_band_d_prev ? t.council_band_d - t.council_band_d_prev : null;
  const pct = change != null && t.council_band_d_prev ? (change / t.council_band_d_prev) * 100 : null;
  return (
    <>
      {t.area_band_d != null && type !== 'county' && <strong>{gbp(t.area_band_d)} in total</strong>}
      <span style={{ display: 'block', marginTop: t.area_band_d != null && type !== 'county' ? '4px' : 0 }}>
        {shown.map(([name, v], i) => (
          <span key={name} style={{ display: 'block' }}>
            {name}: {i === 0 ? <strong>{gbp(v)}</strong> : gbp(v)}
            {i === 0 && change != null && pct != null && (Math.round(change * 100) === 0
              ? ' (no change on last year)'
              : ` (${change >= 0 ? 'up' : 'down'} ${gbp(Math.abs(change))}, ${Math.abs(pct).toFixed(1)} per cent on the year before)`)}
            {i === 0 && t.asc_band_d ? `, including ${gbp(t.asc_band_d)} for adult social care` : ''}
          </span>
        ))}
      </span>
    </>
  );
}
// ' up £7.37 (3.0 per cent) on 2025/26' after the Band D figure in the summary box; nothing when there is no earlier year.
function bandDChange(t: CouncilTax): string {
  if (t.council_band_d_prev == null || t.council_band_d_prev <= 0) return '';
  const d = t.council_band_d - t.council_band_d_prev;
  const pc = (Math.abs(d) / t.council_band_d_prev) * 100;
  if (Math.abs(d) < 0.005) return ', the same as the year before';
  return `, ${d > 0 ? 'up' : 'down'} £${Math.abs(d).toFixed(2)} (${pc.toFixed(1)} per cent) on the year before`;
}

// The summary box's financial warnings, from the government's records of section 114 notices, intervention and exceptional
// financial support (council_finance_events), with their years; as the Ratings tab's warning flags word them.
function financeWarnings(events: { event_type: string; period: string; event_date: string | null }[]): string[] {
  const out: string[] = [];
  const s114 = [...new Set(events.filter((e) => e.event_type === 'section_114').map((e) => (e.event_date || e.period).slice(0, 4)))].sort();
  if (s114.length) out.push(`Section 114 notice: ${s114.join(', ')}`);
  const intv = events.filter((e) => e.event_type === 'intervention').map((e) => e.period).sort();
  if (intv.length) out.push(`Government intervention since ${intv[0]}`);
  const efs = events.filter((e) => e.event_type === 'exceptional_support').map((e) => e.period).sort();
  if (efs.length) out.push(`Exceptional financial support: ${efs.length === 1 ? efs[0] : `${efs.length} years, latest ${efs[efs.length - 1]}`}`);
  return out;
}

function councilTaxSub(t: CouncilTax): string {
  const base = 'Band D is the middle band that council tax is set from; most homes are in lower bands and pay less.';
  const nation = t.nation === 'Scotland'
    ? ' Scottish Water charges are added on the same bill; police and fire are funded nationally.'
    : t.nation === 'Wales' ? ' Fire services in Wales are funded by a levy on the council, not a separate charge.' : '';
  return `${base}${nation}`;
}
// The council tax figures' publisher, for the page's Sources fold (Cowork ENTRY 410: not on the row). OGL v3.0.
const councilTaxPublisher = (t: CouncilTax) => (t.nation === 'England' ? 'Ministry of Housing, Communities and Local Government' : t.nation === 'Wales' ? 'Welsh Government' : 'Scottish Government');

// "Last election" line: parties ranked 1st, 2nd, 3rd..., with each party's share of the
// vote where the council's full result is held (lib/council-election-summary.ts),
// otherwise seats only, from the May composition when that was the election year.
const ORD = (k: number) => { const s = ['th', 'st', 'nd', 'rd'], v = k % 100; return `${k}${s[(v - 20) % 10] || s[v] || s[0]}`; };
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
// Wards or divisions, as each council names them (Democracy Club's division types): county councils and these
// unitary councils elect by electoral division; Northern Ireland councils by district electoral area.
const DIVISION_UNITARIES = new Set(['cornwall', 'durham', 'northumberland', 'shropshire', 'wiltshire']);
function areaWord(c: { slug: string; type: string }): string {
  if (c.type === 'county' || DIVISION_UNITARIES.has(c.slug)) return 'divisions';
  if (c.type === 'ni-council') return 'district electoral areas';
  return 'wards';
}
// Council size for the seats-up note, where the composition's total counts members not chosen at that election:
// the City of London's 125 members are 100 Common Councillors, all elected at the full City-wide election, and 25
// Aldermen elected separately (cityoflondon.gov.uk/about-us/voting-elections, read 19 Oct 2026).
const SEATS_AT_ELECTION: Record<string, number> = { 'city-of-london-corporation': 100 };
const councilSeats = (slug: string, comp: CouncilComposition | null): number => SEATS_AT_ELECTION[slug] ?? comp?.total_seats ?? 0;
// Part of the council elected (by thirds or halves): seats on offer fewer than the council's seats. Party seats are
// then shown out of the seats on offer, with a note.
const partOf = (slug: string, comp: CouncilComposition | null, sum: ElectionSummary | null): boolean =>
  !!(sum && councilSeats(slug, comp) > 0 && sum.seatsUp < councilSeats(slug, comp));
function lastElectionValue(year: number | null | undefined, comp: CouncilComposition | null, sum: ElectionSummary | null, slug: string): React.ReactNode | null {
  if (sum) {
    const part = partOf(slug, comp, sum);
    const d = sum.date;
    const when = `${Number(d.slice(8, 10))} ${MONTH_NAMES[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}`;
    return (
      <>
        <strong>{when}</strong>
        {/* Phones (step 5, 10 Nov 2026: page length): the results by party folded under the date. */}
        <SubFold label="Results by party">
        <span style={{ display: 'block', marginTop: '4px' }}>
          {sum.parties.filter((p) => p.share >= 0.5 || p.seats > 0).map((p, i) => (
            <span key={p.party} style={{ display: 'block' }}>
              {ORD(i + 1)} {p.party}: {p.share.toFixed(1)} per cent of {sum.stv ? 'first preference votes' : 'the vote'}, {p.seats}{part ? ` of ${sum.seatsUp}` : ''} seat{(part ? sum.seatsUp : p.seats) === 1 ? '' : 's'}
            </span>
          ))}
        </span>
        </SubFold>
      </>
    );
  }
  if (!year) return null;
  if (comp && comp.snapshot_year === year && comp.total_seats > 0) {
    const ranked = Object.entries(comp.seats).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
    return (
      <>
        <strong>May {year}</strong>
        <span style={{ display: 'block', marginTop: '4px' }}>
          {ranked.map(([p, n], i) => (
            <span key={p} style={{ display: 'block' }}>{ORD(i + 1)} {seatName(p)}: {n} seat{n === 1 ? '' : 's'}</span>
          ))}
        </span>
      </>
    );
  }
  return year.toString();
}
function lastElectionSub(year: number | null | undefined, comp: CouncilComposition | null, sum: ElectionSummary | null, c: { slug: string; type: string }): string | null {
  const upNote = sum && partOf(c.slug, comp, sum) ? `${sum.seatsUp} of the council's ${councilSeats(c.slug, comp)} seats were up for election. ` : '';
  const unopposed = sum && sum.unopposedSeats > 0
    ? ` ${sum.unopposedSeats} seat${sum.unopposedSeats === 1 ? ' was' : 's were'} filled unopposed, without a vote; vote shares cover the contested wards only.`
    : '';
  // Turnout only where the council-wide figure is stored; a note for each extra poll counted in, with its reason.
  const fmt = (d: string) => `${Number(d.slice(8, 10))} ${MONTH_NAMES[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}`;
  const extra = sum
    ? (sum.turnout != null ? ` Turnout ${sum.turnout} per cent.` : '') +
      sum.extraPolls.map((p) => p.reason === 'postponed'
        ? ` Includes the ${p.ward} poll, postponed to ${fmt(p.date)}.`
        : ` Includes the ${p.ward} poll of ${fmt(p.date)}, held for seats left unfilled on ${fmt(sum.date)}.`).join('')
    : '';
  if (sum?.stv) return upNote + unopposed.trim() + (unopposed ? ' ' : '') + `Share of all first preference votes across the council's ${sum.wards} ${areaWord(c)} (councillors here are elected by single transferable vote, where voters rank candidates); seats won at that election.${sum.labourCoop ? ' Labour includes Labour and Co-operative candidates.' : ''}${extra}`;
  if (sum) return upNote + (unopposed ? unopposed.trim() + ' ' : '') + `Share of all votes cast across the council's ${sum.wards} ${areaWord(c)}; seats won at that election.${sum.labourCoop ? ' Labour includes Labour and Co-operative candidates.' : ''}${extra}`;
  // Only when the seats list is shown (the composition is from that election's year).
  if (comp && year && comp.snapshot_year === year && comp.total_seats > 0) return 'Seats on the council after that election (where a council elects a third of its seats at a time, this is the whole council). Vote shares are added once the full result is collected.';
  return null;
}

// "<name>, <party> (since <date>)"; co-leaders are stored as "A and B" with parties "P / Q", in the same order.
// A sourced row with no name is a post the council's own page confirms is vacant.
function leaderValue(c: CouncilFull): string {
  if (!c.leader_name) return 'vacant';
  const names = c.leader_role === 'Co-leaders' ? c.leader_name.split(' and ') : [c.leader_name];
  const parties = c.leader_party ? (names.length > 1 ? c.leader_party.split(' / ') : [c.leader_party]) : [];
  const people = names.map((n, i) => (parties[i] ? `${n}, ${shortParty(parties[i])}` : n));
  const who = people.length === 1 ? people[0]
    : people.length === 2 ? `${people[0]}, and ${people[1]}`
    : `${people.slice(0, -1).join('; ')}; and ${people[people.length - 1]}`;
  const since = c.leader_since
    ? new Date(`${c.leader_since}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
    : c.leader_since_text;
  return since ? `${who} (since ${since})` : who;
}
// 'https://www.leeds.gov.uk/home' -> 'leeds.gov.uk' (the address shown for the council's own website).
const websiteHost = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };
// '2026-10-20' -> '20 October 2026'.
const longDate = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

function DataRow({ label, value, sub, valueColour }: { label: string; value: React.ReactNode | null; sub?: React.ReactNode | null; valueColour?: string }) {
  if (value == null || value === '') return null;
  return (
    <div style={{ display: 'contents' }}>
      <dt style={{ fontFamily: MONO, fontSize: '15px', letterSpacing: '0.04em', padding: '12px 16px 12px 0', borderBottom: `1px solid ${INK_HAIRLINE}`, color: INK_SOFT }}>
        {label}
      </dt>
      <dd style={{ padding: '12px 0', borderBottom: `1px solid ${INK_HAIRLINE}`, margin: 0, fontFamily: MONO, fontSize: '15px', lineHeight: 1.55, color: valueColour || INK, minWidth: 0, overflowWrap: 'anywhere' }}>
        {value}
        {sub && <span style={{ display: 'block', fontSize: '15px', color: INK_SOFT, marginTop: '2px' }}>{sub}</span>}
      </dd>
    </div>
  );
}

// ENTRY 874 (2): no generateStaticParams on Vercel (lib/vercel-no-save.ts macOnlyParams), so the page renders per request there.
export const generateStaticParams = macOnlyParams(staticParams);
