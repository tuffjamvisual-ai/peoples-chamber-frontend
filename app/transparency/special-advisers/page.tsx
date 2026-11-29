// /transparency/special-advisers: who advises each minister, and what special advisers declared.
//
// Two sources:
//   - the Cabinet Office's yearly named list of special advisers with pay and salary bands and the cost totals
//     (spad_appointments and spad_releases, from /api/sync-spad-roster; owner, 28 Oct 2026), shown in full with
//     each appointing minister linked to their Open Govt page when we matched them;
//   - the departments' quarterly returns of gifts, hospitality and meetings with senior media figures (the four
//     quarterly tables, from /api/sync-spad-transparency, weekly). Every quarter is kept from April to June 2026
//     on; QuarterSections shows one at a time with a selector, the latest first.

import { noVercelSave } from '@/lib/vercel-no-save';
import PageSources from '@/app/components/PageSources';
import { NoJsFold } from '@/app/components/NoJsPager';
import MoreChain from '@/app/components/MoreChain';
import type { Metadata } from 'next';
import { supabase } from '@/lib/supabase';
import OpenGovShell from '../../components/OpenGovShell';
import ArchiveLink from '../../components/ArchiveLink';
import BackLink from '../../components/BackLink';
import AboutThisData from '../../components/AboutThisData';
import SeeAlso from '../../components/SeeAlso';
import { resolveOrgToDeptSlug } from '@/lib/govOrgSlug';
import SpadSource, { spadReleaseSource } from '../../components/SpadSource';
import { areaForPost } from '@/lib/spad-minister-status';
import { SPAD_LIST_ANCHOR, longDate, totalsLine, buildBackground, plainName, quarterEndDate, monthYearLabel, type SpadRow, type SpadReleaseRow, type SpadInterestRow, type SpadHistoryRow, type SpadPostRow, type SpadBackground, type SpadMinisterStatus, type SpadMinisterInfo } from '@/lib/spad-display';
import Link from 'next/link';
import SpadRosterTable from './SpadRosterTable';
import QuarterSections, { type RosterRow, type GiftRow, type HospRow, type MeetRow } from './QuarterSections';
import { cachedQuery, tagged } from '@/lib/tagged-read';
import { tableTags } from '@/lib/source-tags';

// The returns label departments by short name. Map them to department pages; anything
// not listed falls back to the GOV.UK name lookup, and unknown names get no link.
const AREA_DEPT: Record<string, string> = {
  'Cabinet Office': 'cabinet-office', DBT: 'business-trade', MHCLG: 'housing',
  DHSC: 'health', MoJ: 'justice', DESNZ: 'energy', Defra: 'environment', DfT: 'transport', DfE: 'education',
  'Home Office': 'home-office', 'Foreign Office': 'foreign-office', DWP: 'work-pensions', NIO: 'northern-ireland-office',
  'Lords Leader & Whips': 'lords-leader', 'Commons Leader & Whips': 'commons-leader', 'HM Treasury': 'treasury', DCMS: 'culture',
  MoD: 'defence', 'Scotland Office': 'scotland-office', 'Wales Office': 'wales-office',
};
const deptFor = (area: string): string | null => AREA_DEPT[area] ?? resolveOrgToDeptSlug(area);

export const revalidate = false; // A16: rebuilt only when its data changes (tags on every read), or on a deploy

const INK = '#14100d';
const INK_HAIRLINE = 'rgba(20,16,13,0.25)';
const ACCENT = '#7a1612';

export const metadata: Metadata = {
  // A plain title naming the data and its source (owner's brief, 3 Nov 2026).
  title: 'Special advisers: ministers, pay and declarations',
  description:
    "Every special adviser in the Cabinet Office's published list, with their minister and pay band, and the gifts, hospitality and media meetings they declared.",
  alternates: { canonical: '/transparency/special-advisers' },
};

// A16 (F04 batch 1, item 2.2): each table read whole into the shared data cache under its own tag, refreshed by
// /api/sync-spad-transparency when its rows change. It was read on every render with no cache and no tag.
const fetchAll = <T,>(table: string, columns: string) => tagged(['spad-all-v1', table, columns], tableTags(table), () => fetchAllRead<T>(table, columns));
async function fetchAllRead<T>(table: string, columns: string): Promise<T[]> {
  const PAGE = 1000;
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase.from(table).select(columns).order('id', { ascending: true }).range(from, from + PAGE - 1);
    // Throw rather than stop (24 Oct 2026, report 36), so a failed page keeps the last good version up.
    if (error) throw new Error(`/transparency/special-advisers ${table}: ${error.message}`);
    if (!data || data.length === 0) break;
    out.push(...(data as T[]));
    if (data.length < PAGE) break;
  }
  return out;
}

// "April to June 2026" → a number that sorts quarters in time order.
const QUARTER_START = ['january', 'april', 'july', 'october'];
const quarterOrder = (q: string) => {
  const m = q.match(/^(\w+)\s+to\s+\w+\s+(\d{4})$/);
  return m ? Number(m[2]) * 10 + QUARTER_START.indexOf(m[1].toLowerCase()) : 0;
};

export default async function SpecialAdvisersPage() {
  await noVercelSave();
  const [roster, gifts, hosps, meets, releaseRes] = await Promise.all([
    fetchAll<RosterRow>('special_advisers', 'name, area, quarter'),
    fetchAll<GiftRow>('spad_gifts', 'spad_name, area, quarter, gift_date, gift_descr, donor, value_gbp, outcome'),
    fetchAll<HospRow>('spad_hospitality', 'spad_name, area, quarter, hosp_date, hosp_descr, provider, purpose'),
    fetchAll<MeetRow>('spad_media_meetings', 'spad_name, area, quarter, meeting_date, media_org, individual, purpose'),
    cachedQuery(['q:app/transparency/special-advisers/page.tsx:8cc453ae29'], tableTags('spad_releases'), () => supabase.from('spad_releases').select('release_slug, as_at, headcount, fte, paybill, prior_paybill, source_url').order('as_at', { ascending: false }).limit(1).maybeSingle()),
  ]);
  if (releaseRes.error) throw new Error(`/transparency/special-advisers spad_releases: ${releaseRes.error.message}`);
  const release = releaseRes.data as SpadReleaseRow | null;
  let appointments: SpadRow[] = [];
  if (release) {
    const { data, error } = await cachedQuery(['q:app/transparency/special-advisers/page.tsx:fc1155d04d', JSON.stringify([release.release_slug])], tableTags('spad_appointments'), () => supabase.from('spad_appointments')
      .select('adviser_name, minister_title, minister_name, minister_member_id, pay_band, salary_band_text, salary_band_min, notes')
      .eq('release_slug', release.release_slug).order('id', { ascending: true }));
    if (error) throw new Error(`/transparency/special-advisers spad_appointments: ${error.message}`);
    appointments = (data ?? []) as SpadRow[];
  }

  // Official background for each adviser in the list (owner, 28 Oct 2026): declared interests, the ministers they
  // advised in every yearly list we hold, and ACOBA advice. Matched by exact name only.
  let background: Record<string, SpadBackground> = {};
  if (appointments.length) {
    const [ints, hist, posts, editions] = await Promise.all([
      fetchAll<SpadInterestRow>('spad_interests', 'adviser_name, department, period, entry_text, category, is_recusal, end_date_text, source_title, source_url, source_page'),
      fetchAll<SpadHistoryRow>('spad_appointments', 'adviser_name, minister_title, as_at, source_url'),
      fetchAll<SpadPostRow>('spad_post_appointments', 'adviser_name, former_department, new_employer, new_role, advice_date, conditions_text, source_url'),
      cachedQuery(['q:app/transparency/special-advisers/page.tsx:145aa012f6'], tableTags('spad_releases'), () => supabase.from('spad_releases').select('as_at')).then(({ data, error }) => { if (error) throw new Error(`/transparency/special-advisers spad_releases: ${error.message}`); return (data ?? []) as { as_at: string }[]; }),
    ]);
    background = buildBackground(appointments.map((a) => a.adviser_name), ints, hist, posts, editions.map((e) => e.as_at));
  }

  // Who holds the posts today (Members API, recomputed weekly; owner, 28 Oct 2026). The list is dated 31 March 2026.
  // Every Cabinet post is shown with TODAY's minister: where that is the person the list names for the post, their
  // advisers from the list; otherwise "Waiting for update" and any advisers named for the department in quarterly
  // declarations since the minister took office. Advisers of ministers who have since left are in a folded section.
  const { data: statusData, error: statusError } = await cachedQuery(['q:app/transparency/special-advisers/page.tsx:459ded7d24'], tableTags('spad_minister_status'), () => supabase.from('spad_minister_status')
    .select('kind, minister_title, minister_name, member_id, gender, post_id, post_name, started_on, left_on, still_in_post, area'));
  if (statusError) throw new Error(`/transparency/special-advisers spad_minister_status: ${statusError.message}`);
  const status = (statusData ?? []) as (SpadMinisterStatus & { post_id: number | null })[];
  const listedStatus = new Map(status.filter((s) => s.kind === 'listed').map((s) => [s.minister_title, s]));
  const current = status.filter((s) => s.kind === 'current');
  const known = current.length > 0;
  // The post today that each listed post became: the same post, or the post for the same department when it was
  // renamed or merged ("Culture, Media and Sport" → "Digital, Culture, Media and Sport").
  const todayFor = (l: SpadMinisterStatus & { post_id: number | null }) => {
    const same = current.find((c) => c.post_id != null && c.post_id === l.post_id);
    if (same) return same;
    const area = areaForPost(l.post_name);
    const byArea = area ? current.filter((c) => c.area === area && !status.some((x) => x.kind === 'listed' && x.post_id === c.post_id)) : [];
    return byArea.length === 1 ? byArea[0] : null;
  };
  const shownTitles = new Set<string>();
  const departments = current.map((c) => {
    const sameTitles = [...listedStatus.values()].filter((l) => todayFor(l) === c && l.member_id != null && l.member_id === c.member_id).map((l) => l.minister_title);
    sameTitles.forEach((x) => shownTitles.add(x));
    const rows = appointments.filter((a) => sameTitles.includes(a.minister_title));
    const advisersSince = [...new Set(roster.filter((r) => c.area && r.area === c.area && c.started_on && (quarterEndDate(r.quarter) ?? '') > c.started_on).map((r) => r.name))].sort();
    return { post: c, rows, advisersSince };
  });
  const formerRows = known ? appointments.filter((a) => !shownTitles.has(a.minister_title)) : [];
  // One address per adviser (owner, 7 Nov 2026, L2): their first row on the page, in the order the tables are shown, gets an
  // id from their name (#tim-bliss), so a search for a name can land on it. An adviser listed twice is anchored once.
  const anchored = new Set<string>();
  const anchorsFor = (rows: { adviser_name: string }[]) => rows.map((r) => r.adviser_name).filter((n) => !anchored.has(n) && !!anchored.add(n));
  const tableAnchors = {
    all: known ? [] : anchorsFor(appointments),
    posts: new Map(known ? departments.map((d) => [d.post.minister_title, anchorsFor(d.rows)] as const) : []),
    former: anchorsFor(formerRows),
  };
  const info: Record<string, SpadMinisterInfo> = {};
  for (const [title, s] of listedStatus) info[title] = { left_on: shownTitles.has(title) || s.still_in_post ? null : s.left_on, api_name: plainName(s.minister_name) };
  const stillTitles = new Set([...listedStatus.values()].filter((s) => s.still_in_post).map((s) => s.minister_title));
  // Link only to MP pages we have.
  const cIds = current.map((s) => s.member_id).filter((x): x is number => x != null);
  const { data: cMps } = cIds.length ? await cachedQuery(['q:app/transparency/special-advisers/page.tsx:dccc59ea53', JSON.stringify([cIds])], tableTags('mps'), () => supabase.from('mps').select('member_id').in('member_id', cIds)) : { data: [] };
  const mpPages = new Set((cMps ?? []).map((m: { member_id: number }) => m.member_id));
  const listedCount = listedStatus.size || new Set(appointments.map((a) => a.minister_title)).size;
  const pm = status.find((s) => s.kind === 'current' && /^prime minister/i.test(s.post_name ?? ''));
  const nextListDue = release ? `July ${Number(release.as_at.slice(0, 4)) + 1}` : '';

  const quarters = [...new Set([...roster, ...gifts, ...hosps, ...meets].map((r) => r.quarter))].sort((a, b) => quarterOrder(b) - quarterOrder(a));
  const deptSlugs: Record<string, string> = {};
  for (const area of new Set(roster.map((r) => r.area))) { const s = deptFor(area); if (s) deptSlugs[area] = s; }
  const totals = release ? totalsLine(release) : null;

  return (
    <OpenGovShell pageStamp="Transparency">
      <BackLink fallbackHref="/transparency" label="← Back" className="no-hover-scale" style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', marginTop: '-6%', marginBottom: '12px', color: INK, textDecoration: 'none', fontSize: 'clamp(18px, 2.2vw, 28px)', transform: 'rotate(-0.2deg)' }} />

      <header style={{ borderBottom: `1px solid ${INK_HAIRLINE}`, paddingBottom: '20px', marginBottom: '28px' }}>
        {/* T1-DECLUT item 2 (owner, 12 Nov 2026): no eyebrow line repeating the section under the folder stamp. */}
        <h1 style={{ fontFamily: 'var(--font-special-elite), monospace', fontSize: 'clamp(28px, 4vw, 46px)', fontWeight: 'bold', letterSpacing: '-0.02em', marginBottom: '14px', lineHeight: 1.15 }}>
          Who advises Whitehall, and what they declared
        </h1>
      </header>
      <ArchiveLink />

      {release && appointments.length > 0 && (
        <section data-main-action id={SPAD_LIST_ANCHOR} style={{ marginBottom: '40px', scrollMarginTop: '16px' }}>
          <h2 style={sectionH2}>All special advisers in post at {longDate(release.as_at)}</h2>
          {totals && <p style={{ fontSize: '17px', lineHeight: 1.6, fontWeight: 'bold', margin: '0 0 10px', maxWidth: '62ch' }}>{totals}</p>}
          <p style={{ fontSize: '15px', lineHeight: 1.7, maxWidth: '62ch', margin: '0 0 10px' }}>
            This is the latest list the Cabinet Office has published. Ministers have changed since{pm && pm.started_on && pm.started_on > release.as_at ? `: ${plainName(pm.minister_name)} became Prime Minister in ${monthYearLabel(pm.started_on)}` : ''}. The next list is due in {nextListDue}.
          </p>
          {known && <p style={{ fontSize: '15px', lineHeight: 1.7, fontWeight: 'bold', margin: '0 0 14px' }}>{stillTitles.size} of the {listedCount} appointing ministers are still in the same post.</p>}
          {/* Folded on phones with JavaScript on as well (step 5, 10 Nov 2026: the page was 8,214px with it on, 3,601px off). The notes on how
              the list is made are inside it. */}
          <NoJsFold id="spf-posts" always tablets label="Each Cabinet post and its advisers">
          {!known && <SpadRosterTable rows={appointments} background={background} ministerInfo={info} asAtLabel={longDate(release.as_at)} idPrefix="a" anchorNames={tableAnchors.all} />}
          {known && (
            <>
              <h3 style={groupH3}>Each Cabinet post, with today&rsquo;s minister</h3>
              {/* Phones and tablets (owner standing rule, Cowork ENTRY 539 and 542, 23 Nov 2026): the first 2 posts, then "Show 2
                  more" with the count, with or without JavaScript (a post is up to about 580px with JavaScript); every post stays in the page.
                  From 1,024px every post shows as before. */}
              <MoreChain phoneOnly counted step={2} style={{ listStyle: 'none', margin: 0, padding: 0 }} items={departments.map(({ post, rows, advisersSince }) => (
                <li key={post.minister_title} style={{ padding: '12px 0 14px', borderBottom: `1px solid ${INK_HAIRLINE}` }}>
                  <p style={{ fontSize: '17px', lineHeight: 1.5, margin: '0 0 4px' }}>
                    <span style={{ fontWeight: 'bold' }}>{post.post_name}: </span>
                    {post.member_id != null && mpPages.has(post.member_id)
                      ? <Link href={`/mps/${post.member_id}`} style={{ color: ACCENT, textDecoration: 'underline', textUnderlineOffset: '3px', fontWeight: 'bold' }}>{plainName(post.minister_name)}</Link>
                      : <strong>{plainName(post.minister_name)}</strong>}
                    {post.started_on ? <span>, since {longDate(post.started_on)}</span> : null}
                  </p>
                  {rows.length > 0 ? (
                    <>
                      <p style={{ fontSize: '15px', margin: '0 0 6px' }}>Their advisers as listed at {longDate(release.as_at)}:</p>
                      <SpadRosterTable rows={rows} background={background} ministerInfo={info} asAtLabel={longDate(release.as_at)} idPrefix={`p${post.post_id ?? 'x'}`} compact anchorNames={tableAnchors.posts.get(post.minister_title)} />
                    </>
                  ) : (
                    <>
                      <p style={{ fontSize: '15px', fontWeight: 'bold', margin: '0 0 2px' }}>Waiting for update</p>
                      <p style={{ fontSize: '15px', lineHeight: 1.6, margin: 0 }}>
                        The Cabinet Office has not yet published the special advisers for this minister. The next list is due in {nextListDue}. Advisers named in quarterly declarations since then: {advisersSince.length ? advisersSince.join(', ') : 'none yet'}.
                      </p>
                    </>
                  )}
                </li>
              ))} />
            </>
          )}
          </NoJsFold>

          {formerRows.length > 0 && (
            <details style={{ margin: '8px 0 0' }}>
              <summary style={{ ...groupH3, cursor: 'pointer' }}>Advisers listed at {longDate(release.as_at)} whose minister has since left ({formerRows.length})<span className="og-fold-mark" aria-hidden="true" /></summary>
              <p style={{ fontSize: '15px', lineHeight: 1.7, maxWidth: '62ch', margin: '6px 0 10px' }}>
                Special advisers&rsquo; appointments normally end when their minister leaves. Some may have been reappointed; the Cabinet Office has not yet published a new list.
              </p>
              <SpadRosterTable rows={formerRows} background={background} ministerInfo={info} asAtLabel={longDate(release.as_at)} idPrefix="c" anchorNames={tableAnchors.former} />
            </details>
          )}
          <SpadSource slug={release.release_slug} url={release.source_url} />
        </section>
      )}

      <h2 style={{ ...sectionH2, fontSize: '22px', color: ACCENT }}>Quarterly declarations</h2>
      <NoJsFold id="spf-quarters" always tablets label="Declared gifts, hospitality and media meetings, by quarter">
      <QuarterSections quarters={quarters} roster={roster} gifts={gifts} hosps={hosps} meets={meets} deptSlugs={deptSlugs} />
      </NoJsFold>

      {/* T1-5x S7 (owner, 10 Nov 2026): what special advisers are and how the list is read, in one closed block. */}
      <AboutThisData>
        <p>Special Advisers are political appointees paid out of public funds. They are not civil servants, not ministers and not elected. They write speeches, brief ministers, set tone, and often drive policy. Their conduct sits outside the MPs&rsquo; Register of Interests and outside the standard civil service rules.</p>
        <p>Once a year the Cabinet Office publishes every special adviser by name, with the minister who appointed them and their pay band. The Cabinet Office and the major Whitehall departments also publish a quarterly return of each Special Adviser&rsquo;s gifts, hospitality, and meetings with senior media figures. This page brings both together; every quarter is kept from April to June 2026 on.</p>
        <p>One row per appointment: an adviser who works for two ministers is listed under each. Salaries are published only from £81,000, in bands of £5,000. Ministers with an opengovt page are linked; members of the Lords have none.</p>
        <p>Declared interests are published by each department, not by the adviser. Every special adviser declares their interests to the permanent secretary of their department, who decides which are relevant enough to publish and how any conflict is managed, for example by a recusal: the adviser stays out of the matters named. The Cabinet Office publishes its advisers&rsquo; interests separately each year; most other departments print them inside their annual report and accounts. Each entry below is quoted word for word and linked to the document it comes from.</p>
        <p>Posts and dates: UK Parliament Members API (in Sources at the end of the page), checked every week.</p>
      </AboutThisData>

      {/* The one Related list, at most three (T1-5x, owner 10 Nov 2026). */}
      <SeeAlso heading="Related" links={[
        { href: '/transparency/revolving-door', label: 'Revolving Door', note: 'Former ministers and officials taking outside jobs, and the conditions attached' },
        { href: '/transparency/ministers-meetings', label: "Ministers' meetings", note: 'Every published meeting between ministers and outside organisations' },
        { href: '/transparency/hospitality', label: "Ministers' hospitality", note: 'Gifts, hospitality and travel accepted by ministers' },
      ]} />

      {/* EL1 (owner, 10 and 11 Nov 2026): only sources link outside; each adviser's own source stays on its row, in the page's one Sources fold. */}
      <PageSources sources={[
        release && spadReleaseSource(release.release_slug, release.source_url),
        { label: 'UK Parliament Members API (posts and dates)', href: 'https://members-api.parliament.uk/' },
      ]} />

    </OpenGovShell>
  );
}

const groupH3: React.CSSProperties = { fontFamily: 'var(--font-special-elite), monospace', fontSize: '18px', fontWeight: 'bold', margin: '26px 0 8px' };
const sectionH2: React.CSSProperties = {
  fontFamily: 'var(--font-special-elite), monospace',
  fontSize: '20px',
  fontWeight: 'bold',
  borderBottom: `1px solid ${INK_HAIRLINE}`,
  paddingBottom: '6px',
  marginBottom: '12px',
};
