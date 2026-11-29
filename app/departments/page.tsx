import { noVercelSave } from '@/lib/vercel-no-save';
import type { Metadata } from 'next';
import { departments } from '@/lib/departments';
import { supabase } from '@/lib/supabase';
import Link from 'next/link';
import OpenGovShell from '../components/OpenGovShell';
import BackLink from '../components/BackLink';
import { ShowAll } from '@/app/components/NoJsPager';
import { cachedQuery } from '@/lib/tagged-read';
import { tableTags } from '@/lib/source-tags';

export const metadata: Metadata = {
  title: { absolute: 'UK Government Departments, Ministers, Budgets & Reports' },
  description:
    `All ${departments.length} UK government departments, Secretary of State, junior ministers, annual budget, and an institutional performance report. Treasury to Wales Office.`,
  alternates: { canonical: '/departments' },
};

// Cached and rebuilt at most hourly (25 Oct 2026, report 43). It used to be force-dynamic, which ignores revalidate and
// rendered the page for every visitor; the build-time database pressure that prompted that has gone (the build now
// uses 2 workers and the page's reads take well under a second).
export const revalidate = false; // A16: rebuilt only when its data changes (tags on every read), or on a deploy

const ink = '#14100d';

export default async function DepartmentsPage() {
  await noVercelSave();
  // Name-normalisation for fuzzy MP-by-name matching when dept_ministers
  // rows lack a populated member_id (mostly peers we can't link to mps).
  const normalize = (s: string | null | undefined): string => {
    if (!s) return '';
    return s
      .toLowerCase()
      .replace(/^(?:(?:the rt hon|rt hon|sir|dame|dr|mr|mrs|ms|miss|lord|baroness|baron)\s+)+/i, '')
      .replace(/\s+(mp|mbe|obe|kbe|dbe|cbe|kcb|gcb|dso|mc|qc|kc|bt)\b/gi, '')
      .replace(/\s+/g, ' ')
      .trim();
  };

  const [{ data: ministerRows, error: ministerRowsErr }, { data: mpRows, error: mpRowsErr }] = await Promise.all([
    cachedQuery(['q:app/departments/page.tsx:527b07eb7e'], tableTags('dept_ministers'), () => supabase
      .from('dept_ministers')
      .select('dept_slug, name, photo_url, member_id, is_secretary_of_state')
      .order('dept_slug')
      .order('id')),
    cachedQuery(['q:app/departments/page.tsx:5369305b93'], tableTags('mps'), () => supabase.from('mps').select('member_id, name, display_name, photo_url').eq('current_member', true)),
  ]);
  // A failed read throws (owner's approval, 21 Oct 2026), so the last good version stays up.
  for (const e of [ministerRowsErr, mpRowsErr]) if (e && e.code !== 'PGRST116') throw new Error(`/departments (dept_ministers, mps): ${e.message}`);

  const mpByName = new Map<string, { member_id: number; photo_url: string | null }>();
  (mpRows || []).forEach((mp) => {
    [normalize(mp.display_name), normalize(mp.name)].forEach((k) => {
      if (k && !mpByName.has(k)) mpByName.set(k, { member_id: mp.member_id, photo_url: mp.photo_url });
    });
  });

  // Pick each department's head for the card photo. Prefer the row flagged as
  // Secretary of State, but fall back to the first-listed minister when none is
  // flagged — this mirrors the department page, which treats ministers[0] as the
  // head. Departments whose head holds a non-"Secretary of State" title (e.g.
  // Business & Trade / UK Export Finance, headed by the President of the Board of
  // Trade) have no SoS-flagged row, so a SoS-only lookup left their card blank.
  type HeadRow = { dept_slug: string; name: string | null; photo_url: string | null; is_secretary_of_state?: boolean | null };
  const headBySlug = new Map<string, HeadRow>();
  ((ministerRows as HeadRow[]) || []).forEach((r) => {
    const cur = headBySlug.get(r.dept_slug);
    if (!cur) { headBySlug.set(r.dept_slug, r); return; }
    if (r.is_secretary_of_state && !cur.is_secretary_of_state) headBySlug.set(r.dept_slug, r);
  });

  const photoBySlug = new Map<string, string>(
    [...headBySlug.entries()].map(([slug, r]) => [
      slug,
      mpByName.get(normalize(r.name))?.photo_url || r.photo_url || '',
    ])
  );

  return (
    <OpenGovShell>
      <BackLink
        fallbackHref="/"
        label="← Back"
        className="no-hover-scale"
        style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', marginTop: '-6%', marginBottom: '12px', color: ink, textDecoration: 'none', fontSize: 'clamp(18px, 2.2vw, 28px)', transform: 'rotate(-0.2deg)' }}
      />

      <header style={{ marginBottom: '5%' }}>
        <h1 style={{ fontSize: 'clamp(28px, 4vw, 46px)', fontWeight: 'bold', letterSpacing: '-0.02em', transform: 'rotate(-0.3deg)', textShadow: '1px 1px 0px rgba(0,0,0,0.1)' }}>
          Government Departments
        </h1>
      </header>

      <ShowAll id="departments-grid" count={(departments).length} rows="> li">
      <ul data-main-action style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
        gap: '32px',
        listStyle: 'none',
        padding: 0,
        margin: 0,
      }}>
        {departments.map((dept, idx) => {
          const photo = photoBySlug.get(dept.slug);
          // The head of department comes from the live GOV.UK ministers list (dept_ministers),
          // never the hand-written lib/departments files, which had gone out of date (the
          // Treasury card was labelled Rachel Reeves after John Healey became Chancellor).
          const headName = headBySlug.get(dept.slug)?.name || null;
          const tilt = ((idx % 5) - 2) * 1.5 - 0.5;

          return (
            <li key={dept.slug}>
              <Link
                href={`/departments/${dept.slug}`}
                style={{ display: 'flex', gap: '16px', alignItems: 'flex-start', textDecoration: 'none', color: 'inherit' }}
              >
                <div
                  style={{
                    background: '#ebe5d8',
                    padding: '6px 6px 22px 6px',
                    transform: `rotate(${tilt}deg)`,
                    boxShadow: '0 4px 8px rgba(0,0,0,0.2), inset 0 0 30px rgba(0,0,0,0.03)',
                    flexShrink: 0,
                  }}
                >
                  {photo ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={photo}
                      alt={headName ? `${headName}, head of ${dept.name}` : dept.name}
                      loading="lazy"
                      style={{ display: 'block', width: '84px', height: '96px', objectFit: 'cover', filter: 'contrast(1.05) sepia(0.05)' }}
                    />
                  ) : (
                    <div
                      aria-hidden
                      style={{ width: '84px', height: '96px', background: '#d6cdb8', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '32px', color: ink }}
                    >
                      {dept.name.charAt(0)}
                    </div>
                  )}
                </div>

                <div style={{ flex: 1, paddingTop: '6px', minWidth: 0 }}>
                  <h2 style={{ fontSize: dept.name.length > 35 ? '15px' : '17px', fontWeight: 'bold', lineHeight: 1.25 }}>
                    {dept.name}
                  </h2>
                  {headName && (
                    <p style={{ fontSize: '15px', lineHeight: 1.4, margin: '4px 0 0', overflowWrap: 'anywhere' }}>{headName}</p>
                  )}
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
      </ShowAll>

    </OpenGovShell>
  );
}
