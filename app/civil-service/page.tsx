import { noVercelSave } from '@/lib/vercel-no-save';
import type { Metadata } from 'next';
import LastUpdated from '../components/LastUpdated';
import PageSources from '../components/PageSources';
import Link from 'next/link';
import { departments } from '@/lib/departments';
import { supabase } from '@/lib/supabase';
import OpenGovShell from '../components/OpenGovShell';
import BackLink from '../components/BackLink';
import { fmtHeadcount } from '@/lib/department-civil-service';
import { ShowAll } from '@/app/components/NoJsPager';
import { SubFold } from '../components/PhoneFolds';
import { cachedQuery } from '@/lib/tagged-read';
import { tableTags } from '@/lib/source-tags';

export const metadata: Metadata = {
  title: 'UK Civil Service Headcount by Department',
  description:
    'Headcount and FTE for every UK government department, ranked.',
  alternates: { canonical: '/civil-service' },
};

export const revalidate = false; // A16: rebuilt only when its data changes (tags on every read), or on a deploy

const ink = '#14100d';
const ACCENT = '#7a1612';

type Row = {
  department_slug: string;
  period: string;
  period_end_date: string;
  headcount: number | null;
  fte: number | null;
  change_from_previous_percent: number | null;
  is_proxy: boolean;
  proxy_note: string | null;
};

export default async function CivilServicePage() {
  await noVercelSave();
  // Most-recent staffing row per department. ONS publishes one quarter
  // at a time so the latest period_end_date is shared across all rows
  // in any given sync — we still order by it defensively in case a sync
  // partially completes.
  const { data: rows, error: rowsErr } = await cachedQuery(['q:app/civil-service/page.tsx:f68f0e0e18'], tableTags('department_staffing'), () => supabase
    .from('department_staffing')
    .select('department_slug,period,period_end_date,headcount,fte,change_from_previous_percent,is_proxy,proxy_note')
    .order('period_end_date', { ascending: false }));
  if (rowsErr && rowsErr.code !== 'PGRST116') throw new Error(`/civil-service department_staffing: ${rowsErr.message}`);

  const byDept = new Map<string, Row>();
  ((rows || []) as Row[]).forEach((r) => {
    if (!byDept.has(r.department_slug)) byDept.set(r.department_slug, r);
  });

  const merged = departments.map((d) => ({
    slug: d.slug,
    name: d.name,
    row: byDept.get(d.slug) ?? null,
  }));

  // Split reported vs not-reported, then sort reported by headcount desc
  const reported = merged
    .filter((m) => m.row && m.row.headcount != null)
    .sort((a, b) => (b.row!.headcount || 0) - (a.row!.headcount || 0));
  const notReported = merged.filter((m) => !m.row || m.row.headcount == null);

  const topPeriod = reported[0]?.row?.period || 'latest published quarter';
  const totalReported = reported.reduce((s, r) => s + (r.row!.headcount || 0), 0);
  const topFive = reported.slice(0, 5).reduce((s, r) => s + (r.row!.headcount || 0), 0);
  const topFiveShare = totalReported > 0 ? Math.round((topFive / totalReported) * 100) : 0;
  // Largest headcount sets bar scale
  const maxHc = reported[0]?.row?.headcount || 1;

  return (
    <OpenGovShell>
      <BackLink
        fallbackHref="/transparency"
        label="← Back"
        style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', marginTop: '3%', marginBottom: '12px', color: ink, textDecoration: 'none', fontSize: 'clamp(15px, 1.1vw, 14px)', transform: 'rotate(-0.2deg)' }}
      />
      <h1 style={{ fontSize: 'clamp(24px, 3.4vw, 38px)', fontWeight: 'bold', letterSpacing: '-0.02em', marginBottom: '12px', transform: 'rotate(-0.3deg)', textShadow: '1px 1px 0px rgba(0,0,0,0.1)', lineHeight: 1.1 }}>
        The civil service, by department
      </h1>
      <div style={{ zoom: 1.18, fontFamily: 'var(--font-special-elite), monospace' }}>
        <p style={{ fontSize: '16px', lineHeight: 1.7, marginBottom: '8px', maxWidth: '720px' }}>
          {fmtHeadcount(totalReported)} civil servants across {reported.length} of the 24 ministerial
          departments, as at {topPeriod}. The five largest employers account for {topFiveShare} per cent of them.
        </p>
        {/* Phones (UX3b, 10 Nov 2026): in a closed native fold, so the page's main action starts on the first screen (A6). From 640px up, as before. */}
        <SubFold label="About these figures">
        <p style={{ fontSize: '15px', lineHeight: 1.6, marginBottom: '32px', maxWidth: '720px' }}>
          Figures are rounded to the nearest five. They count civil servants only. They do
          not include armed forces personnel (in MoD), NHS staff (in DHSC) or police officers
          (in the Home Office).
        </p>
        </SubFold>

        <ShowAll id="civil-service-reported" count={(reported).length} rows="> li">
        <ol data-main-action style={{ listStyle: 'none', padding: 0, margin: 0 }}>
          {reported.map((m, i) => {
            const hc = m.row!.headcount || 0;
            const pct = (hc / maxHc) * 100;
            const change = m.row!.change_from_previous_percent;
            return (
              <li key={m.slug} style={{ marginBottom: '14px' }}>
                <Link href={`/departments/${m.slug}`} style={{ display: 'block', color: ink, textDecoration: 'none' }}>
                  <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '12px', marginBottom: '4px' }}>
                    <span style={{ fontSize: '15px' }}>
                      <span style={{ marginRight: 8 }}>{(i + 1).toString().padStart(2, '0')}</span>
                      {m.name}
                    </span>
                    <span style={{ fontSize: '15px', whiteSpace: 'nowrap' }}>
                      <strong>{fmtHeadcount(hc)}</strong>
                      {change != null && (
                        <span style={{ marginLeft: 8, color: '#14100d', fontWeight: 600, fontSize: '15px' }}>
                          {change >= 0 ? '↑' : '↓'} {Math.abs(change).toFixed(1)}%
                        </span>
                      )}
                    </span>
                  </div>
                  <div style={{ background: '#e8e0cc', height: '8px', borderRadius: '0' }}>
                    <div style={{ background: ACCENT, height: '8px', width: `${pct}%` }} />
                  </div>
                </Link>
              </li>
            );
          })}
        </ol>
        </ShowAll>

        {notReported.length > 0 && (
          <section style={{ marginTop: '40px', paddingTop: '24px', borderTop: '1px solid rgba(0,0,0,0.15)' }}>
            <h2 style={{ fontSize: '15px', textTransform: 'uppercase', letterSpacing: '0.25em', color: ACCENT, marginBottom: '12px', fontWeight: 600 }}>
              Not separately reported
            </h2>
            <p style={{ fontSize: '15px', lineHeight: 1.6, marginBottom: '16px' }}>
              The following ministerial departments either roll up into a larger ONS
              aggregate (e.g. the Attorney General&apos;s family) or sit inside the
              Cabinet Office cluster and are not separately broken out in Table 8.
            </p>
            <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
              {notReported.map((m) => (
                <li key={m.slug} style={{ marginBottom: '8px', fontSize: '15px' }}>
                  <Link href={`/departments/${m.slug}`} style={{ color: ink, textDecoration: 'none' }}>
                    {m.name}
                  </Link>
                  {m.row?.proxy_note && (
                    <span style={{ display: 'block', fontSize: '15px', marginTop: '2px' }}>
                      {m.row.proxy_note}.
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
      {/* Cowork ENTRY 410 (owner, 20 Nov 2026): the source the date line named, in a Sources fold. */}
      <PageSources sources={[{ label: 'Office for National Statistics, Public sector employment reference table (civil service staffing by department)', href: 'https://www.ons.gov.uk/employmentandlabourmarket/peopleinwork/publicsectorpersonnel/datasets/publicsectoremploymentreferencetable' }]} />
      <LastUpdated sourceKey="department_staffing" />
    </OpenGovShell>
  );
}
