// Committee of Public Accounts recommendations tracker (owner's approval, 29 Oct 2026, "go stage 4"; fixes 30 Oct 2026).
// Reads the pac_* tables and the pac_recommendation_status view (migrations 2026-10-29d to f) with the server key,
// cached for a day under the 'pac' tag (scripts/pac/load-treasury-minutes.mjs refreshes it after a load).
//   RECOMMENDATIONS_PUBLIC=1    the /recommendations pages and the department tab exist (otherwise notFound()).
//   RECOMMENDATIONS_OVERDUE=1   any wording that calls a recommendation overdue (none yet), and the department tab's
//                               list of unchecked passed targets.
// Targets are always shown as the document writes them ("Summer 2025"); the months in the database (the month a
// period ends) are only used to sort and to decide whether a target has passed.
// Source: HM Treasury Treasury Minutes and Progress Reports on GOV.UK, Open Government Licence v3.0.
//
// 31 Oct 2026 (owner): detail pages read only their own recommendation. Every one of the 977 detail pages (and its
// generateMetadata) used to read the whole status view (about 0.75 s) through allStatus, once in recommendationDetail
// and again in wording(). When the day's cache ran out, many first visits read it at once and passed the site role's
// 8 s statement timeout ("canceling statement due to statement timeout", 164 errors 30 to 31 Oct). Now
// recommendationDetail finds the recommendation's id with two indexed reads (pac_reports by session and report number,
// pac_recommendations by report and rec number) and reads its one status row (about 12 ms), plus the rows of any
// recommendations it was split into; wording(rows) takes those rows instead of the whole list. effectiveStatus is
// applied exactly as in allStatus. List and summary pages still use allStatus (one cached whole-view read).
//
// 7 Nov 2026 (owner, K1): the one-row read was not 12 ms. The view works out every recommendation before it filters, so a
// read by id cost as much as the whole list: 2,443 by-id reads averaged 1.0 s (max 7.9 s, pg_stat_statements), and a
// build failed on the 8 s timeout. Detail pages now take their rows from the cached whole list (allStatus, one view read
// a day, shared through the data cache) and match the recommendation by session, report and number. Nothing visible
// changes. See recommendationDetail for why it is not itself wrapped in unstable_cache.
import 'server-only';
import { unstable_cache } from 'next/cache';
import { cacheUnlessSkipped } from '@/lib/data-cache-skip';
import { londonDay, monthPassed } from '@/lib/london-date';
import type { Dated } from '@/lib/pac-dated';
import { createClient } from '@supabase/supabase-js';
import { fetchWithoutEmDashes } from '@/lib/no-em-dash';

export { RECOMMENDATIONS_PUBLIC } from '@/lib/feature-flags';
export const RECOMMENDATIONS_OVERDUE = process.env.RECOMMENDATIONS_OVERDUE === '1';

const db = () => createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
  auth: { persistSession: false },
  global: { fetch: fetchWithoutEmDashes },
});

export type StatusKey = 'implemented' | 'delivered_elsewhere' | 'split' | 'rejected' | 'report_completed' | 'not_listed_in_later_update'
  | 'target_passed_checked' | 'target_passed_unchecked' | 'target_in_future' | 'no_dated_target';

export type StatusRow = {
  recommendation_id: number; session: string; report_number: number; report_title: string; department: string | null; rec_number: string;
  status: StatusKey; latest_response: string | null; times_target_moved: number; original_target_month: string | null;
  latest_target_month: string | null; latest_target_text: string | null; implemented_month: string | null; split_into: string[] | null;
  completed_in_cp_number: string | null; not_listed_in_cp_number: string | null; not_listed_in_published_on: string | null;
  latest_cp_number: string; latest_published_on: string; evidence_title: string | null; evidence_url: string | null;
  evidence_delivered_on: string | null; review_checked_on: string | null; review_outcome: string | null; review_note: string | null;
  review_url: string | null; review_publisher: string | null;
  // Set only when the current target comes from a later letter or other publication (pac_target_updates, 2026-10-30b).
  target_source_title: string | null; target_source_url: string | null; target_source_publisher: string | null;
  target_source_dated: string | null; target_source_published_on: string | null; target_source_quote: string | null;
};
export type SourceDocument = { id: number; kind: 'treasury_minute' | 'progress_report'; cp_number: string; title: string; published_on: string; url: string; pages: number | null };
export type EventRow = {
  id: number; recommendation_id: number; document_id: number; page: number | null; response: string | null; response_text: string | null;
  status: string | null; target_text: string | null; target_month: string | null; original_target_text: string | null; original_target_month: string | null;
  revised_target_text: string | null; revised_target_month: string | null; implemented_text: string | null; implemented_month: string | null; progress_text: string | null;
};
export type Evidence = { id: number; delivered_on: string | null; evidence_title: string; evidence_url: string; publisher: string | null; note: string | null };

async function readAll<T>(table: string, columns: string, order: string, filter?: (q: any) => any): Promise<T[]> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    let q = db().from(table).select(columns);
    if (filter) q = filter(q);
    const { data, error } = await q.order(order).range(from, from + 999);
    if (error) throw new Error(`pac: reading ${table}: ${error.message}`);
    out.push(...((data ?? []) as unknown as T[]));
    if (!data || data.length < 1000) return out;
  }
}

const STATUS_COLUMNS = 'recommendation_id, session, report_number, report_title, department, rec_number, status, latest_response, times_target_moved, original_target_month, latest_target_month, latest_target_text, implemented_month, split_into, completed_in_cp_number, not_listed_in_cp_number, not_listed_in_published_on, latest_cp_number, latest_published_on, evidence_title, evidence_url, evidence_delivered_on, review_checked_on, review_outcome, review_note, review_url, target_source_title, target_source_url, target_source_publisher, target_source_dated, target_source_published_on, target_source_quote, review_publisher';
const EVENT_COLUMNS = 'id, recommendation_id, document_id, page, response, response_text, status, target_text, target_month, original_target_text, original_target_month, revised_target_text, revised_target_month, implemented_text, implemented_month, progress_text';

// The whole view is one slow read (it works out every recommendation), and with an empty cache every page that needs it
// read it at once: /recommendations failed two production builds on 7 Nov 2026 with "canceling statement due to statement
// timeout" while other pages loaded the database (owner, AB1). As for written questions (lib/question-pages.ts, AA1):
// concurrent cache misses on one server share one read, a failed read is tried once more after 3 s, and if that fails
// too the last good rows this server read are used, if it has any.
let statusInFlight: Promise<StatusRow[]> | null = null;
let statusLastGood: StatusRow[] | null = null;
// PAC_TEST_FAIL_STATUS_READ=1 makes every read of the view fail, so a local test can check what a failed read does (AB4).
// Set only by that test; never in Vercel or .env.local.
const forcedFailure = () => process.env.PAC_TEST_FAIL_STATUS_READ === '1';
async function readStatus(): Promise<StatusRow[]> {
  for (let attempt = 0; ; attempt++) {
    try {
      if (forcedFailure()) throw new Error('pac: reading pac_recommendation_status_stored: forced failure (PAC_TEST_FAIL_STATUS_READ=1)');
      // The stored copy (PERF step 4, 10 Nov 2026): 977 rows in under 1 ms, instead of working the view out (1 to 8 s).
      // refresh_pac_status() refreshes it daily (/api/refresh-reader-stores) and after each PAC load.
      statusLastGood = await readAll<StatusRow>('pac_recommendation_status_stored', STATUS_COLUMNS, 'recommendation_id');
      return statusLastGood;
    } catch (e) {
      if (attempt >= 1) {
        if (statusLastGood) { console.error(`${e instanceof Error ? e.message : String(e)}; showing the last good recommendations`); return statusLastGood; }
        throw e;
      }
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
}
const cachedStatus = unstable_cache(() => {
  statusInFlight ??= readStatus().finally(() => { statusInFlight = null; });
  return statusInFlight;
}, ['pac-status-v3'], { tags: ['pac'], revalidate: false });
// The view works out "target passed" when it is read, and that read is kept until the pac tag is refreshed (A16). So the
// rule is applied again against today's date: at render here, and in the browser (datedStatus, lib/pac-dated.ts): a
// target whose period has ended moves out of "target in future" (an October 2026 target on 1 November 2026).
export function effectiveStatus(r: StatusRow, today = new Date()): StatusKey {
  if (r.status !== 'target_in_future' || !targetPassed(r.latest_target_month, today)) return r.status;
  const [y, m] = (r.latest_target_month ?? '').slice(0, 10).split('-').map(Number);
  const afterTarget = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10); // first day after the target month
  return r.review_outcome === 'no_later_evidence' && (r.review_checked_on ?? '') >= afterTarget ? 'target_passed_checked' : 'target_passed_unchecked';
}
// During `next build`, a page that could not read the view (after the shared read and its retry) is built without what
// needs it, and this shortens that page's revalidate to 10 minutes (owner, 7 Nov 2026, AB4): an unstable_cache entry with
// a shorter revalidate lowers the revalidate of the page being rendered, so the page is rendered again on a request after
// 10 minutes, with the section once a read succeeds. A page that read the view keeps its own period.
export const isBuildPhase = () => process.env.NEXT_PHASE === 'phase-production-build';
const RETRY_SOON = 600;
export async function retrySoon(): Promise<void> {
  await unstable_cache(async () => true, ['pac-retry-soon'], { revalidate: RETRY_SOON })();
}

// The rows as the view stored them (the status as of the read), for pages that send the date-dependent form to the
// browser (datedStatus).
export async function allStatusStored(): Promise<StatusRow[]> {
  return cachedStatus();
}
const FAR_FUTURE = new Date(Date.UTC(9999, 0, 1));
// A stored row's status in both forms (ENTRY 140): as stored, and, for a target still to come, as it will be once its
// month is over; make() turns a row into what the page shows (its words, its status key, ...).
export function datedStatus<T>(r: StatusRow, make: (row: StatusRow) => T): Dated<T> {
  const base = make(r);
  if (r.status !== 'target_in_future' || !r.latest_target_month) return { base };
  return { base, month: r.latest_target_month.slice(0, 10), passed: make({ ...r, status: effectiveStatus(r, FAR_FUTURE) }) };
}

export async function allStatus(): Promise<StatusRow[]> {
  const today = new Date();
  return (await cachedStatus()).map((r) => ({ ...r, status: effectiveStatus(r, today) }));
}
export const allDocuments = unstable_cache(() => readAll<SourceDocument>('pac_source_documents', 'id, kind, cp_number, title, published_on, url, pages', 'published_on'), ['pac-documents'], { tags: ['pac'], revalidate: false });
// Every event's targets (as written and as months), without the long texts: for the first target as written, and
// for the document each implemented recommendation was reported in.
type EventTargets = Pick<EventRow, 'recommendation_id' | 'document_id' | 'status' | 'target_text' | 'target_month' | 'original_target_text' | 'original_target_month' | 'revised_target_text' | 'revised_target_month'>;
const allEventTargets = unstable_cache(
  () => readAll<EventTargets>('pac_recommendation_events', 'recommendation_id, document_id, status, target_text, target_month, original_target_text, original_target_month, revised_target_text, revised_target_month', 'id'),
  ['pac-event-targets'], { tags: ['pac'], revalidate: false },
);

export type RecommendationDetail = {
  row: StatusRow; conclusion: string | null; recommendation: string | null; events: (EventRow & { document: SourceDocument })[]; evidence: Evidence[];
  parts: StatusRow[]; // the status rows of the recommendations this one was split into (for the wording), else none
};

// One recommendation's own records: its text, its events and the evidence of delivery, cached for a day by id.
type DetailRecords = Pick<RecommendationDetail, 'conclusion' | 'recommendation' | 'events' | 'evidence'>;
const detailRecords = cacheUnlessSkipped(async (id: number): Promise<DetailRecords> => {
  const docs = new Map((await allDocuments()).map((d) => [d.id, d]));
  const client = db();
  const [text, events, evidence] = await Promise.all([
    client.from('pac_recommendations').select('conclusion_text, recommendation_text').eq('id', id).maybeSingle(),
    client.from('pac_recommendation_events').select(EVENT_COLUMNS).eq('recommendation_id', id),
    client.from('pac_delivery_evidence').select('id, delivered_on, evidence_title, evidence_url, publisher, note').eq('recommendation_id', id).order('delivered_on'),
  ]);
  for (const r of [text, events, evidence]) if (r.error) throw new Error(`pac: reading recommendation ${id}: ${r.error.message}`);
  const t = text.data as { conclusion_text: string | null; recommendation_text: string | null } | null;
  return {
    conclusion: t?.conclusion_text ?? null,
    recommendation: t?.recommendation_text ?? null,
    events: ((events.data ?? []) as unknown as EventRow[]).map((e) => ({ ...e, document: docs.get(e.document_id)! })).filter((e) => e.document)
      .sort((a, b) => a.document.published_on.localeCompare(b.document.published_on)),
    evidence: (evidence.data ?? []) as Evidence[],
  };
}, ['pac-recommendation-records-v1'], { tags: ['pac'], revalidate: false });

// A recommendation page's data (7 Nov 2026, K1). Its status row, and the rows of any recommendations it was split into,
// come from the cached whole list (allStatus), matched by session, report and number. This function is deliberately not
// wrapped in unstable_cache: Next.js skips the cache for an unstable_cache called inside another one, so the whole list
// was read from the view afresh for every page. Only its own records are cached by id (detailRecords).
export async function recommendationDetail(session: string, report: number, rec: string): Promise<RecommendationDetail | null> {
  const rows = await allStatus();
  const sameReport = rows.filter((r) => r.session === session && r.report_number === report);
  // The view lists every recommendation; a row missing here means it is not shown, as before.
  const row = sameReport.find((r) => r.rec_number === rec);
  if (!row) return null;
  const parts = row.split_into?.length ? sameReport.filter((r) => row.split_into!.includes(r.rec_number)) : [];
  return { row, parts, ...(await detailRecords(row.recommendation_id)) };
}

// ---------- bodies: one canonical name per body named in pac_reports.department, and its department page (if any).
// A report can name several bodies. A body's current name is shown; a report filed under an earlier name also shows
// "(formerly ...)" (owner, 30 Oct 2026): the Department for Digital, Culture, Media and Sport (formerly Department for
// Culture, Media and Sport); the Department for Business, Innovation, Science and Trade (formed July 2026, formerly
// Department for Business and Trade or Department for Science, Innovation and Technology); the National
// Infrastructure and Service Transformation Authority (formerly the Infrastructure and Projects Authority); the
// Ministry of Housing, Communities and Local Government (formerly Department for Levelling Up, Housing and
// Communities). HM Revenue and Customs and NS&I are on the treasury page. Bodies with no department page, and the
// Operational Delivery Profession (a cross government profession, kept under its own name), are "Other bodies".
// "related" (owner, 30 Oct 2026) cross references a body to a department page without filing its recommendations
// there: the page shows "Also: <body> (<role>)" linking to the list filtered to that body, and the body's list and
// recommendation pages show the note. Its recommendations are not added to that department's counts.
export type Body = { key: string; name: string; page: string | null };
type Related = { page: string; role: string; note: string };
type BodyRule = Body & { re: RegExp; formerly?: { re: RegExp; label: string }[]; related?: Related };
const BODIES: BodyRule[] = [
  { key: 'hm-treasury', name: 'HM Treasury', page: 'treasury', re: /\bHM Treasury\b|\bHMT\b|\bthe Treasury\b|^Treasury\b/i },
  { key: 'hmrc', name: 'HM Revenue and Customs', page: 'treasury', re: /\bHM Revenue (and|&) Customs\b|\bHMRC\b/i },
  { key: 'nsi', name: 'NS&I', page: 'treasury', re: /\bNS&I\b/ },
  { key: 'home-office', name: 'Home Office', page: 'home-office', re: /\bHome Office\b/i },
  { key: 'dhsc', name: 'Department of Health and Social Care', page: 'health', re: /\bHealth and Social Care\b|\bDHSC\b/i },
  { key: 'desnz', name: 'Department for Energy Security and Net Zero', page: 'energy', re: /\bEnergy Security and Net Zero\b|\bDESNZ\b/i },
  { key: 'dfe', name: 'Department for Education', page: 'education', re: /\bDepartment for Education\b|\bDfE\b/ },
  { key: 'dwp', name: 'Department for Work and Pensions', page: 'work-pensions', re: /\bWork and Pensions\b|\bDWP\b/i },
  { key: 'dft', name: 'Department for Transport', page: 'transport', re: /\bDepartment for Transport\b|\bDfT\b/ },
  { key: 'defra', name: 'Department for Environment, Food and Rural Affairs', page: 'environment', re: /\bEnvironment, (Food|Farming) (and|&) Rural Affairs\b|\bDefra\b/i },
  { key: 'bist', name: 'Department for Business, Innovation, Science and Trade', page: 'business-trade',
    re: /\bBusiness, Innovation, Science and Trade\b|\bBIST\b|\bBusiness and Trade\b|\bDBT\b|\bScience, Innovation and Technology\b|\bDSIT\b/,
    formerly: [
      { re: /\bBusiness and Trade\b|\bDBT\b/, label: 'Department for Business and Trade' },
      { re: /\bScience, Innovation and Technology\b|\bDSIT\b/, label: 'Department for Science, Innovation and Technology' },
    ] },
  { key: 'beis', name: 'Department for Business, Energy and Industrial Strategy', page: null, re: /\bBusiness, Energy (and|&) Industrial Strategy\b|\bBEIS\b/i },
  { key: 'mhclg', name: 'Ministry of Housing, Communities and Local Government', page: 'housing', re: /\bHousing, Communities and Local Government\b|\bLevelling Up, Housing and Communities\b|\bMHCLG\b|\bDLUHC\b/i,
    formerly: [{ re: /\bLevelling Up, Housing and Communities\b|\bDLUHC\b/i, label: 'Department for Levelling Up, Housing and Communities' }] },
  { key: 'homes-england', name: 'Homes England', page: null, re: /\bHomes England\b/i },
  { key: 'moj', name: 'Ministry of Justice', page: 'justice', re: /\bMinistry of Justice\b|\bMoJ\b/ },
  { key: 'mod', name: 'Ministry of Defence', page: 'defence', re: /\bMinistry of Defence\b|\bMoD\b|\bMOD\b/ },
  { key: 'ddcms', name: 'Department for Digital, Culture, Media and Sport', page: 'culture', re: /\bCulture, Media and Sport\b|\bD?DCMS\b/i,
    formerly: [{ re: /^(?![\s\S]*Digital, Culture)[\s\S]*\bCulture, Media and Sport\b/i, label: 'Department for Culture, Media and Sport' }] },
  { key: 'cabinet-office', name: 'Cabinet Office', page: 'cabinet-office', re: /\bCabinet Office\b/i },
  { key: 'fcdo', name: 'Foreign, Commonwealth and Development Office', page: 'foreign-office', re: /\bForeign, Commonwealth\b|\bFCDO\b/i },
  { key: 'nista', name: 'National Infrastructure and Service Transformation Authority', page: null,
    re: /\bNational Infrastructure and Service Transformation Authority\b|\bNISTA\b|\bInfrastructure and Projects Authority\b|\bIPA\b/,
    formerly: [{ re: /\bInfrastructure and Projects Authority\b|\bIPA\b/, label: 'the Infrastructure and Projects Authority' }] },
  { key: 'ofcom', name: 'Ofcom', page: null, re: /\bOfcom\b/ },
  { key: 'bbc', name: 'BBC', page: null, re: /\bBBC\b/ },
  { key: 'odp', name: 'Operational Delivery Profession', page: null, re: /\bOperational Delivery Profession\b|\bODP\b/,
    // Treasury Minutes, December 2025 (CP 1469), the introduction to report 48 of the 2024 to 2026 session.
    related: { page: 'work-pensions', role: 'led by DWP’s Permanent Secretary',
      note: 'A cross government profession. Its Head of Profession is the Permanent Secretary for the Department for Work and Pensions.' } },
];
// Bodies cross referenced to a department page ("Also: ..."), and each body's note, from the "related" entries.
export const relatedBodies = (page: string) => BODIES.filter((b) => b.related?.page === page).map((b) => ({ key: b.key, name: b.name, role: b.related!.role }));
export const BODY_NOTES: Record<string, string> = Object.fromEntries(BODIES.filter((b) => b.related).map((b) => [b.key, b.related!.note]));
export const bodyNotes = (text: string | null) => bodiesFor(text).map((b) => BODY_NOTES[b.key]).filter((n): n is string => !!n);
export const BODY_LIST: Body[] = BODIES.map(({ key, name, page }) => ({ key, name, page }));
export function bodiesFor(text: string | null): Body[] {
  if (!text) return [];
  return BODIES.filter((b) => b.re.test(text)).map(({ key, name, page }) => ({ key, name, page }));
}
export const departmentSlugs = (text: string | null) => [...new Set(bodiesFor(text).map((b) => b.page).filter((p): p is string => !!p))];
// The report's bodies by their current names, each with "(formerly ...)" when the report uses an earlier name.
export function departmentWords(text: string | null): string {
  if (!text) return '';
  // In the order the report names them.
  const at = (b: BodyRule) => { const m = new RegExp(b.re.source, b.re.flags.replace('g', '')).exec(text); return m ? m.index : Infinity; };
  const names = BODIES.filter((b) => b.re.test(text)).sort((x, y) => at(x) - at(y)).map((b) => {
    const current = b.name.replace(/^the /, '');
    const usesCurrent = new RegExp(current.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i').test(text);
    const old = (b.formerly ?? []).filter((f) => f.re.test(text)).map((f) => f.label);
    return !usesCurrent && old.length ? `${b.name} (formerly ${old.join(' and ')})` : b.name;
  });
  return joinWords(names) || text;
}
const joinWords = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

// The body a recommendation is addressed to, when it is not (only) the report's own department: shown only when the
// recommendation opens with body names ("MoJ and DfE, working with HMCTS, Cafcass and Local Authorities, in
// consultation with the Judiciary, should ..." gives "MoJ and DfE"), each a department in BODIES or a named
// organisation below, followed by should, must or needs to (with at most one aside such as "working with ...").
// Anything else (an opening clause, a description, an unknown name) shows nothing, so the line is never a fragment
// (owner's Preview check, 30 Oct 2026: the old rule took the words after the last comma and could name the wrong body).
const OTHER_BODIES = ['NHS England', 'NHSE', 'NHSE&I', 'HS2 Ltd', 'APHA', 'UKHSA', 'HMPPS', 'HM Prison and Probation Service', 'Ofwat', 'Ofgem', 'OfS',
  'SLC', 'Environment Agency', 'Natural England', 'Sellafield Ltd', 'NDA', 'Nuclear Decommissioning Authority', 'UKRI', 'Companies House',
  'Insolvency Service', 'JCDU', 'BDUK', 'HMCTS', 'Cafcass', 'Electoral Commission', 'Office of Qualifications and Examinations Regulation',
  'Public Sector Fraud Authority', 'Treasury Officer of Accounts', 'Government Finance Function', 'Government People Function',
  'Government Commercial Function', 'Evaluation Task Force', 'DMO', 'Agency', 'Unit', 'Department'];
const DEPARTMENT_ONLY = /^(?:the\s+)?department$/i;
// A known name at the start of the text: a department in BODIES or a named organisation above, with an optional
// "The" and "Department of/for" or "Ministry of" before it and an optional bracketed short name after it ("The
// Home Office", "Department of Health and Social Care (DHSC)"), ending where the text ends or at a comma or "and".
const NAME_PATTERNS = [
  ...BODIES.map((b) => ({ source: b.re.source, flags: b.re.flags.replace('g', '') })),
  ...OTHER_BODIES.map((n) => ({ source: n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), flags: 'i' })),
].map(({ source, flags }) => new RegExp(`^(?:[Tt]he\\s+)?(?:(?:Department|Ministry)\\s+(?:of|for)\\s+)?(?:${source})(?:\\s+\\([A-Za-z&]+\\))?(?=$|,|\\s+and\\s)`, flags));
// The opening split into body names (the longest known name each time, joined by commas or "and"), or null when
// any part of it is not a known name.
function bodyNames(subject: string): string[] | null {
  const parts: string[] = [];
  let rest = subject.trim();
  while (rest) {
    const len = Math.max(0, ...NAME_PATTERNS.map((re) => re.exec(rest)?.[0].length ?? 0));
    if (!len) return null;
    parts.push(rest.slice(0, len));
    const after = rest.slice(len);
    rest = after.replace(/^(?:,\s*(?:and\s+)?|\s+and\s+)/, '');
    if (rest && rest === after) return null;
  }
  return parts;
}
export function recommendationFor(text: string | null, reportDepartment: string | null): string | null {
  if (!text) return null;
  const t = text.replace(/^\(?[a-z]\)\s*/, '').replace(/^[•\s]+/, '').trim();
  const m = t.match(/^([^,]{2,120}?)(?:,\s+(?:working with|together with|in consultation with|in collaboration with|with|led by)\b[^.]*?,)?\s+(?:should|must|needs? to)\b/);
  if (!m) return null;
  const subject = m[1].trim();
  const parts = bodyNames(subject);
  if (!parts) return null;
  // Not shown when it names only the report's own department.
  const mine = new Set(bodiesFor(reportDepartment).map((b) => b.key));
  if (parts.every((p) => DEPARTMENT_ONLY.test(p.trim()) || (bodiesFor(p).length > 0 && bodiesFor(p).every((b) => mine.has(b.key))))) return null;
  return subject.charAt(0).toUpperCase() + subject.slice(1);
}

// ---------- wording (house style: no hyphens or dashes in our words; quotations are as written)
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export function monthYear(iso: string | null): string {
  if (!iso) return '';
  const [y, m] = iso.slice(0, 10).split('-').map(Number);
  return `${MONTHS[m - 1]} ${y}`;
}
export function dayMonthYear(iso: string | null): string {
  if (!iso) return '';
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}
// "2024-26" -> "2024 to 2026 session"; "2019" -> "2019 session".
export function sessionWords(session: string): string {
  const m = session.match(/^(\d{4})-(\d{2})$/);
  return m ? `${m[1]} to ${m[1].slice(0, 2)}${m[2]} session` : `${session} session`;
}
// One form for every document: "<title> (CP nnnn), published <d Month yyyy>".
export const documentWords = (d: SourceDocument) => `${d.title} (${d.cp_number}), published ${dayMonthYear(d.published_on)}`;

// The latest Treasury Minutes the tracker has actually used: the highest Command Paper number with at least one event
// recorded from it. By number, not publication date: Minutes can come out of order (CP 1668, for August 2026, was
// published two days after CP 1681, for September 2026). Progress reports do not count.
export const latestMinutesUsed = unstable_cache(async (): Promise<SourceDocument | null> => {
  const docs = (await allDocuments()).filter((d) => d.kind === 'treasury_minute');
  const number = (d: SourceDocument) => Number(d.cp_number.replace(/\D/g, '')) || 0;
  for (const d of docs.sort((a, b) => number(b) - number(a))) {
    const { count, error } = await db().from('pac_recommendation_events').select('id', { count: 'exact', head: true }).eq('document_id', d.id);
    if (error) throw new Error(`pac_recommendation_events: ${error.message}`);
    if (count) return d;
  }
  return null;
}, ['pac-latest-minutes-used'], { tags: ['pac'], revalidate: false });
export const documentShort = (d: SourceDocument) => `${d.title} (${d.cp_number})`;
// Official text as published, with words the PDF broke across a line put back together ("semi- permanent"); a
// shared hyphen before and, or or to ("short- and long-term") is left as printed.
export const asPublished = (t: string | null) => (t ?? '').replace(/([a-z])- (?!and |or |to )([a-z])/g, '$1-$2');
// "end of Summer 2026"; a target already written as an end or a deadline ("end of March 2026", "by end March 2029",
// "Before the end of ...") is left as it is.
export function endOf(t: string | null): string {
  const w = asWritten(t);
  return /^(end|by|before)\b/i.test(w) ? w : `end of ${w}`;
}
// The date part of a target as written, for short lists ("Spring 2027" from "Spring 2027, future updates to be
// provided ..."); the first 40 characters and an ellipsis when no date part can be cut cleanly.
const DATE_PART = /^(?:(?:by\s+(?:the\s+)?end(?:\s+of)?|end\s+of|end|early|mid|late|during|tbc)\s+)?(?:(?:January|February|March|April|May|June|July|August|September|October|November|December|Spring|Summer|Autumn|Winter)\s+)?\d{4}\b/i;
export function datePart(t: string | null): string {
  const w = asWritten(t).replace(/^ongoing\s+(until\s+)?/i, '');
  const m = w.match(DATE_PART);
  if (m) return m[0].replace(/^by\s+/i, '');
  return w.length > 40 ? `${w.slice(0, 40).trimEnd()}…` : w;
}
// A target as the document writes it.
export const asWritten = (t: string | null) => asPublished(t).replace(/\.$/, '').trim();
// A target has passed once the month its period ends in is over (Summer 2026 passes on 1 September 2026; October 2026
// on 1 November 2026). The month is the first day of that month, as stored.
// By the calendar in London (ENTRY 140; lib/london-date.ts monthPassed). Pages show it as rendered and the browser
// checks it again (lib/pac-dated.ts).
export function targetPassed(month: string | null, today = new Date()): boolean {
  return monthPassed(month, londonDay(today));
}
export const recPath = (r: Pick<StatusRow, 'session' | 'report_number' | 'rec_number'>) => `/recommendations/${r.session}/${r.report_number}/${r.rec_number}`;

export type StatusLink = { text: string; href?: string };
export type Wording = {
  words: (r: StatusRow) => StatusLink[];
  text: (r: StatusRow) => string;
  firstTarget: (r: StatusRow) => string;          // the first target as written
  documents: SourceDocument[];
};

// Everything the wording needs, read once per render. rows: the status rows the wording may refer to (a split
// recommendation names its parts); a detail page passes its own row and its parts, so it never reads the whole view.
// Without rows, every recommendation (allStatus, one cached read), as the list pages need.
export async function wording(rows?: StatusRow[]): Promise<Wording> {
  const [allRows, docs, targets] = await Promise.all([rows ? Promise.resolve(rows) : allStatus(), allDocuments(), allEventTargets()]);
  rows = allRows;
  const byId = new Map(docs.map((d) => [d.id, d]));
  const byCp = new Map(docs.map((d) => [d.cp_number, d]));
  const implementedIn = new Map<number, SourceDocument>();
  const first = new Map<number, { on: string; text: string }>();
  for (const e of targets) {
    const d = byId.get(e.document_id);
    if (!d) continue;
    if (e.status === 'implemented') { const prev = implementedIn.get(e.recommendation_id); if (!prev || d.published_on < prev.published_on) implementedIn.set(e.recommendation_id, d); }
    // The first target in the sequence: the earliest document's original target if it gives one, else its current one.
    const text = e.original_target_text ?? e.target_text ?? e.revised_target_text;
    const prev = first.get(e.recommendation_id);
    if (text && (!prev || d.published_on < prev.on)) first.set(e.recommendation_id, { on: d.published_on, text });
  }
  const byRec = new Map(rows.map((r) => [`${r.session}/${r.report_number}/${r.rec_number}`, r]));
  const doc = (cp: string | null) => (cp ? byCp.get(cp) : undefined);
  const moved = (r: StatusRow) => (r.times_target_moved > 0 ? `, moved ${r.times_target_moved} time${r.times_target_moved === 1 ? '' : 's'}` : '');

  const words = (r: StatusRow, depth = 0): StatusLink[] => {
    switch (r.status) {
      case 'implemented': {
        const d = implementedIn.get(r.recommendation_id);
        const per = d ? documentShort(d) : 'Treasury Minute';
        return [{ text: r.implemented_month ? `Delivered (${monthYear(r.implemented_month)}), per ${per}` : `Delivered, per ${per}` }];
      }
      case 'delivered_elsewhere':
        return [{ text: 'Delivered, shown in ' }, { text: r.evidence_title ?? 'a later publication', href: r.evidence_url ?? undefined },
          ...(r.evidence_delivered_on ? [{ text: ` (${dayMonthYear(r.evidence_delivered_on)})` }] : [])];
      case 'split': {
        const parts = r.split_into ?? [];
        const out: StatusLink[] = [{ text: 'Split into ' }];
        parts.forEach((p, i) => {
          if (i > 0) out.push({ text: i === parts.length - 1 ? ' and ' : ', ' });
          const part = byRec.get(`${r.session}/${r.report_number}/${p}`);
          out.push({ text: p, href: recPath({ ...r, rec_number: p }) });
          if (part && depth === 0) out.push({ text: ` (${words(part, 1).map((x) => x.text).join('')})` });
        });
        return out;
      }
      case 'rejected':
        return [{ text: 'Rejected by the government' }];
      case 'report_completed': {
        const d = doc(r.completed_in_cp_number);
        return [{ text: `Report closed by the Treasury (${d ? documentWords(d) : 'progress report'})` }];
      }
      case 'not_listed_in_later_update': {
        const d = doc(r.not_listed_in_cp_number);
        return [{ text: `No longer listed as outstanding (${d ? documentWords(d) : 'progress report'})` }];
      }
      case 'target_in_future': {
        const source = targetSource(r, docs);
        return [{ text: `Target: ${asWritten(r.latest_target_text)}${moved(r)}${source ? '. ' : ''}` }, ...(source ? [{ text: source.text, href: source.href }] : [])];
      }
      case 'no_dated_target':
        return [{ text: r.latest_target_text ? `No dated target: “${asWritten(r.latest_target_text)}”` : 'No dated target given' }];
      case 'target_passed_checked':
        return [{ text: `Target passed (${asWritten(r.latest_target_text)}). No record of delivery found as of ${dayMonthYear(r.review_checked_on)}` }];
      case 'target_passed_unchecked': {
        const d = doc(r.latest_cp_number);
        const latest = docs[docs.length - 1];
        return [{ text: `Target passed (${endOf(r.latest_target_text)}). Last mentioned in ${d ? documentShort(d) : r.latest_cp_number}. Not recorded as delivered in any document up to ${latest ? documentShort(latest) : r.latest_cp_number}.` }];
      }
    }
  };
  return {
    words: (r) => words(r),
    text: (r) => words(r).map((p) => p.text).join(''),
    firstTarget: (r) => asWritten(first.get(r.recommendation_id)?.text ?? r.latest_target_text),
    documents: docs,
  };
}

// A target set in a later letter or other publication, not a Treasury Minute: "Revised in a letter from the Ministry
// of Justice, 23 July 2026", linking to it. One read from a Treasury document itself (its source_title names the CP
// number, 2026-10-30d) is "Revised in the Treasury Minutes progress report, June 2026 (CP 1593), paragraph 6.4".
export function targetSource(r: StatusRow, docs: SourceDocument[] = []): StatusLink | null {
  if (!r.target_source_url) return null;
  const doc = docs.find((d) => (r.target_source_title ?? '').includes(`(${d.cp_number})`));
  if (doc) {
    const rest = (r.target_source_title ?? '').split(`(${doc.cp_number})`)[1] ?? '';
    return { text: `Revised in the ${documentShort(doc)}${rest}`, href: r.target_source_url };
  }
  const from = r.target_source_publisher ? ` from ${/^the /i.test(r.target_source_publisher) ? '' : 'the '}${r.target_source_publisher}` : '';
  const kind = /^letter\b/i.test(r.target_source_title ?? '') ? 'a letter' : 'a publication';
  const on = r.target_source_dated ?? r.target_source_published_on;
  return { text: `Revised in ${kind}${from}${on ? `, ${dayMonthYear(on)}` : ''}`, href: r.target_source_url };
}

// Open Govt's check that found a recommendation partly delivered (pac_recommendation_review, outcome
// partly_delivered): "Later evidence (checked 30 October 2026): <note> Source: <publisher>", linking to the
// publication; the review's publisher (2026-10-30c) when it has one, otherwise the site name. Shown only while the target has passed and the recommendation is still open (not once it is delivered
// or closed). The short form, for the department tab's lists, cuts the note to about 200 characters.
const siteName = (url: string) => { try { const h = new URL(url).hostname.replace(/^www\./, ''); return h === 'gov.uk' ? 'GOV.UK' : h; } catch { return 'the publication'; } };
export function laterEvidence(r: StatusRow, short = false): StatusLink[] | null {
  if (r.review_outcome !== 'partly_delivered' || !r.review_note) return null;
  if (r.status !== 'target_passed_unchecked' && r.status !== 'target_passed_checked') return null;
  let note = r.review_note.trim();
  if (short && note.length > 200) note = `${note.slice(0, 200).replace(/\s+\S*$/, '').replace(/[,;:]$/, '')}…`;
  const out: StatusLink[] = [{ text: `Later evidence (checked ${dayMonthYear(r.review_checked_on)}): ${note}` }];
  if (r.review_url) out.push({ text: ' Source: ' }, { text: r.review_publisher ?? siteName(r.review_url), href: r.review_url });
  return out;
}

// Labels for the totals boxes and the status filter. Every status has a box, so the boxes add up to the total.
export const STATUS_LABELS: Record<StatusKey, string> = {
  implemented: 'Delivered, per Treasury Minute',
  delivered_elsewhere: 'Delivered, shown in another publication',
  split: 'Split into parts',
  rejected: 'Rejected by the government',
  report_completed: 'Report closed by the Treasury',
  not_listed_in_later_update: 'No longer listed as outstanding',
  target_in_future: 'Target still to come',
  no_dated_target: 'No dated target',
  target_passed_checked: 'Target passed, no record of delivery found',
  target_passed_unchecked: 'Target date passed, being checked against later evidence',
};
export const STATUS_ORDER = Object.keys(STATUS_LABELS) as StatusKey[];
