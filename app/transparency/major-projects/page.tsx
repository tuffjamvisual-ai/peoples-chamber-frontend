// /transparency/major-projects — every project in the Government Major Projects Portfolio since March 2024, from
// the IPA and NISTA annual reports. Reads major_projects (migration 2026-10-20d), loaded by
// scripts/import-major-projects.js. Grouped by the department code in each project's latest report; each project
// links to its own page with the department's commentary.
// Read through major_projects_list() (migration 2026-10-21a), only what the list shows.
// One line per project (owner's decision, 20 Oct 2026): name, latest rating, latest end date, and "Last reported"
// for projects that have left; the history tables are on the project pages and the department tabs.

import { noVercelSave } from '@/lib/vercel-no-save';
import PageSources from '@/app/components/PageSources';
import type { Metadata } from 'next';
import Link from 'next/link';
import { SubFold } from '@/app/components/PhoneFolds';
import OpenGovShell from '../../components/OpenGovShell';
import BackLink from '../../components/BackLink';
import { departments } from '@/lib/departments';
import { fetchMajorProjectList, DEPT_FULL_NAMES, deptLabel, ratingText, dateText, lastReported, projectHref, REPORT_PAGES } from '@/lib/major-projects';
import MajorProjectsBrowser, { type ProjectLine } from './MajorProjectsBrowser';

export const revalidate = false; // A16: rebuilt only when its data changes (tags on every read), or on a deploy

const INK = '#14100d';
const INK_HAIRLINE = 'rgba(20,16,13,0.25)';
const ACCENT = '#7a1612';
const MONO = 'var(--font-special-elite), monospace';

export const metadata: Metadata = {
  title: { absolute: "Major projects: the government's biggest, year by year" },
  description: 'Every project in the Government Major Projects Portfolio since March 2024, with its delivery confidence rating, end date and whole life cost in each report.',
  alternates: { canonical: '/transparency/major-projects' },
};

export default async function MajorProjectsPage() {
  await noVercelSave();
  const { projects, latestYear } = await fetchMajorProjectList();
  const deptName = new Map(departments.map((d) => [d.slug, d.name]));
  // What the list shows for each project, worked out here so the browser only filters (MajorProjectsBrowser).
  const lines: ProjectLine[] = projects.map((p) => {
    const code = p.latest.department_code.toUpperCase();
    return {
      key: p.key,
      href: projectHref(p.key),
      name: p.name,
      deptCode: code,
      deptLabel: deptLabel(code),
      deptSlug: p.latest.dept_slug,
      deptName: (p.latest.dept_slug ? deptName.get(p.latest.dept_slug) : null) ?? DEPT_FULL_NAMES[code] ?? null,
      rating: p.latest.rating,
      ratingText: ratingText(p.latest),
      endText: dateText(p.latest.end_date, p.latest.end_text),
      reportYear: p.latest.report_year,
      lastReported: lastReported(p, latestYear),
      dataAsAt: p.latest.data_as_at,
      assessment: !p.latest.rating ? null : p.latest.rating_column === 'IPA' ? 'independent' : 'departmental',
      noPlan2025: p.noPlan2025,
    };
  });
  const current = projects.filter((p) => p.latest.report_year === latestYear).length;
  // Projects whose March 2025 entry was "No" to "Does the project have an evaluation plan? (self reported)".
  const noPlan = projects.filter((p) => p.noPlan2025)
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <OpenGovShell pageStamp="Transparency">
      <BackLink fallbackHref="/transparency" label="← Back" className="no-hover-scale" style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', marginTop: '-6%', marginBottom: '12px', color: INK, textDecoration: 'none', fontSize: 'clamp(18px, 2.2vw, 28px)', transform: 'rotate(-0.2deg)' }} />

      <header style={{ borderBottom: `1px solid ${INK_HAIRLINE}`, paddingBottom: '20px', marginBottom: '28px' }}>
        {/* T1-DECLUT item 2 (owner, 12 Nov 2026): no eyebrow line repeating the section under the folder stamp. */}
        <h1 style={{ fontFamily: MONO, fontSize: 'clamp(28px, 4vw, 46px)', fontWeight: 'bold', letterSpacing: '-0.02em', marginBottom: '14px', lineHeight: 1.15 }}>
          The government&rsquo;s biggest projects, year by year
        </h1>
        <p style={{ fontSize: '15px', lineHeight: 1.7, maxWidth: '62ch' }}>
          The Government Major Projects Portfolio is the list of the largest and riskiest projects departments run. Each March the
          departments report every project&rsquo;s whole life cost, its end date and a delivery confidence rating of Red, Amber or Green,
          and the government&rsquo;s projects authority (the IPA until 2025, now NISTA) publishes them.
        </p>
        {/* Phones (T1-GUARD, owner approved 13 Nov 2026: 2,500px at 320): the note on prices in a fold, nothing cut. */}
        <SubFold label="About the costs">
        <p style={{ fontSize: '15px', lineHeight: 1.7, maxWidth: '62ch', marginTop: '10px' }}>
          From March 2026 costs are in 2024/25 prices. The reports for March 2024 and March 2025 do not say what price basis their
          costs use, and some departments used their own (HS2&rsquo;s costs were in 2019 prices), so each year&rsquo;s cost is shown with
          its basis and costs are not compared between years.
        </p>
        </SubFold>
        <p style={{ marginTop: '14px', fontFamily: MONO, fontSize: '15px', letterSpacing: '0.18em', textTransform: 'uppercase', color: ACCENT }}>
          {projects.length} projects since March 2024 · {current} in the March {latestYear} report
        </p>
      </header>

      {noPlan.length > 0 && (
        <p style={{ fontSize: '15px', lineHeight: 1.6, margin: '-12px 0 24px' }}>
          <Link href="/transparency/major-projects?evaluation=no" style={{ color: INK, textDecoration: 'underline', textUnderlineOffset: '3px' }}>
            In March 2025, {noPlan.length} projects said they had no evaluation plan.
          </Link>
        </p>
      )}

      <MajorProjectsBrowser projects={lines} latestYear={latestYear} noPlanCount={noPlan.length} />

      {/* Phones (T1-GUARD): this note in a fold, nothing cut. */}
      <SubFold label="About these figures">
      <p style={{ fontFamily: MONO, fontSize: '15px', lineHeight: 1.6 }}>
        Sources: {Object.values(REPORT_PAGES).map((r) => r.title).join('; ')} (in Sources at the end of the page).
        Names, figures, dates and ratings are as the departments reported them. Where a rating, cost or date is withheld, the file&rsquo;s wording is shown.
      </p>
      </SubFold>
      {/* EL1 (owner, 10 and 11 Nov 2026): only sources link outside, in the page's one Sources fold. */}
      <PageSources sources={Object.values(REPORT_PAGES).map((r) => ({ label: r.title, href: r.url }))} />
    </OpenGovShell>
  );
}
