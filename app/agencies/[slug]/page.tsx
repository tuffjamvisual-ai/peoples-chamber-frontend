// Server-rendered. Reads from agency_cache (populated nightly by
// /api/sync-agency-cache) directly — drops the previous client useEffect
// that fetched /api/govuk-agency after mount.

import { noVercelSave, macOnlyParams } from '@/lib/vercel-no-save';
import { notFound } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import OpenGovShell from '../../components/OpenGovShell';
import Link from 'next/link';
import BackLink from '../../components/BackLink';
import { cachedQuery } from '@/lib/tagged-read';
import { tableTags } from '@/lib/source-tags';

export const revalidate = false; // A16: rebuilt only when its data changes (tags on every read), or on a deploy

async function staticParams() {
  const { data, error } = await cachedQuery(['q:app/agencies/[slug]/page.tsx:2c9e23554f'], tableTags('agency_cache'), () => supabase
    .from('agency_cache')
    .select('slug')
    .limit(20));
  if (error || !data?.length) throw new Error(`generateStaticParams agency_cache: ${error?.message || 'zero rows'}`);
  const slugs = data.map((r) => String(r.slug)).filter(Boolean);
  if (!slugs.length) throw new Error('generateStaticParams agencies: zero usable values');
  return slugs.map((slug) => ({ slug }));
}

const INK = '#14100d';
const ACCENT = '#7a1612';

type Minister = { name: string; role: string; slug: string };
type BoardMember = { name: string; role: string; slug: string };
type FeaturedDoc = { title: string; url: string; summary: string; type: string };
type SocialMedia = { service: string; url: string };
type ParentOrg = { name: string; slug: string };

type AgencyData = {
  name: string;
  description: string;
  body: string;
  acronym: string;
  ministers: Minister[];
  boardMembers: BoardMember[];
  featuredDocs: FeaturedDoc[];
  socialMedia: SocialMedia[];
  parentOrgs: ParentOrg[];
};

// gov.uk → our dept slug. Used to link agency parent-organisation
// references back to /departments/<slug>.
const DEPT_SLUGS: Record<string, string> = {
  'hm-treasury': 'treasury',
  'home-office': 'home-office',
  'department-of-health-and-social-care': 'health',
  'department-for-energy-security-and-net-zero': 'energy',
  'department-for-education': 'education',
  'department-for-work-and-pensions': 'work-pensions',
  'department-for-transport': 'transport',
  'department-for-environment-food-and-rural-affairs': 'environment',
  'department-for-business-and-trade': 'business-trade',
  // DSIT abolished Jul 2026; its science/innovation functions folded into
  // Business, so route agencies filed under the old DSIT parent there instead
  // of the now-removed science-tech department (which 404s).
  'department-for-science-innovation-and-technology': 'business-trade',
  'ministry-of-housing-communities-and-local-government': 'housing',
  'ministry-of-justice': 'justice',
  'ministry-of-defence': 'defence',
  'department-for-culture-media-and-sport': 'culture',
  'cabinet-office': 'cabinet-office',
  'foreign-commonwealth-and-development-office': 'foreign-office',
  'attorney-generals-office': 'attorney-general',
  'scotland-office': 'scotland-office',
  'wales-office': 'wales-office',
  'northern-ireland-office': 'northern-ireland-office',
  'uk-export-finance': 'ukef',
};

async function getAgency(slug: string): Promise<AgencyData | null> {
  const { data, error: dataErr } = await cachedQuery(['q:app/agencies/[slug]/page.tsx:aff5c816e6', JSON.stringify([slug])], tableTags('agency_cache'), () => supabase
    .from('agency_cache')
    .select('name, description, body, acronym, ministers, board_members, parent_orgs, featured_docs, social_media')
    .eq('slug', slug)
    .maybeSingle());
  if (dataErr && dataErr.code !== 'PGRST116') throw new Error(`/agencies/[slug] agency_cache: ${dataErr.message}`);

  if (!data) return null;

  return {
    name: data.name || '',
    description: data.description || '',
    body: data.body || '',
    acronym: data.acronym || '',
    ministers: (data.ministers as Minister[]) || [],
    boardMembers: (data.board_members as BoardMember[]) || [],
    parentOrgs: (data.parent_orgs as ParentOrg[]) || [],
    featuredDocs: (data.featured_docs as FeaturedDoc[]) || [],
    socialMedia: (data.social_media as SocialMedia[]) || [],
  };
}

export default async function AgencyPage({ params }: { params: Promise<{ slug: string }> }) {
  await noVercelSave();
  const { slug } = await params;
  const agency = await getAgency(slug);
  // No agency_cache row means no agency page: a real 404 (owner's approval, 24 Oct 2026), not a 200 "not found" page.
  if (!agency) notFound();

  // Back-link target: if we can map a parent organisation to one of our
  // department pages, go straight back there; otherwise fall back to the
  // full departments index.
  const parentDept = agency.parentOrgs
    .map((org) => ({ name: org.name, slug: DEPT_SLUGS[org.slug] }))
    .find((d) => d.slug);
  const backHref = parentDept ? `/departments/${parentDept.slug}` : '/departments';
  const backLabel = parentDept ? `← Back to ${parentDept.name}` : '← Back to departments';

  // Only link a person through to /people/{slug} when a real person_cache
  // record exists for them. Agency ministers/board members arrive from gov.uk
  // as bare {name, role, slug} with no profile behind them, so linking every
  // one generated hundreds of dead /people pages (404s in Search Console).
  // People with no record render as plain text (name + role) instead.
  const peopleSlugs = agency
    ? Array.from(new Set([...agency.ministers, ...agency.boardMembers].map((m) => m.slug).filter(Boolean)))
    : [];
  const { data: pcRows } = peopleSlugs.length
    ? await cachedQuery(['q:app/agencies/[slug]/page.tsx:e9427a1814', JSON.stringify([peopleSlugs])], tableTags('person_cache'), () => supabase.from('person_cache').select('slug').in('slug', peopleSlugs))
    : { data: [] as { slug: string }[] };
  const linkablePeople = new Set((pcRows || []).map((r: { slug: string }) => r.slug));

  return (
    <OpenGovShell pageStamp="Agency">
      <BackLink
        fallbackHref={backHref}
        label="← Back"
        className="no-hover-scale"
        style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', marginTop: '-6%', marginBottom: '12px', color: INK, textDecoration: 'none', fontSize: 'clamp(18px, 2.2vw, 28px)', transform: 'rotate(-0.2deg)' }}
      />

      {agency && (
        <>
          <header style={{ marginBottom: '5%' }}>
            <div className="flex items-center gap-3 mb-2">
              <h1 style={{ fontSize: 'clamp(28px, 4vw, 46px)', fontWeight: 'bold', letterSpacing: '-0.02em', transform: 'rotate(-0.3deg)', textShadow: '1px 1px 0px rgba(0,0,0,0.1)' }}>
                {agency.name}
              </h1>
              {agency.acronym && (
                <span className="text-[15px] px-2 py-1 text-[#14100d] border border-[#14100d]/20 rounded font-mono">{agency.acronym}</span>
              )}
            </div>
            {agency.parentOrgs.length > 0 && (
              <div className="flex items-center gap-2 mb-2">
                <span className="text-[#14100d] text-[15px]">Part of:</span>
                {agency.parentOrgs.map((org, i) => {
                  const deptSlug = DEPT_SLUGS[org.slug];
                  return deptSlug ? (
                    <Link key={i} href={`/departments/${deptSlug}`} className="text-[15px] hover:underline" style={{ color: ACCENT }}>{org.name}</Link>
                  ) : (
                    <span key={i} className="text-[#14100d] text-[15px]">{org.name}</span>
                  );
                })}
              </div>
            )}
            <p style={{ fontSize: '16px', lineHeight: 1.8, maxWidth: '720px' }}>{agency.description}</p>
          </header>

          {/* The second paragraph only when it says something the first does not (owner, 7 Nov 2026, PF1): GOV.UK often gives
              the same text as both, which showed it twice. Compared with spaces trimmed. */}
          {agency.body && agency.body.replace(/\s+/g, ' ').trim() !== agency.description.replace(/\s+/g, ' ').trim() && (
            <div className="mb-6 pb-6 border-b border-[#14100d]/20">
              <p className="text-[#14100d] text-[15px] leading-relaxed">{agency.body}</p>
            </div>
          )}

          {agency.ministers.length > 0 && (
            <div className="mb-6 pb-6 border-b border-[#14100d]/20">
              <h2 className="text-[15px] font-semibold text-[#14100d] mb-3">Ministers</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6">
                {agency.ministers.map((m, i) => (
                  <div key={i} className="py-2 border-b border-[#14100d]/10">
                    {linkablePeople.has(m.slug) ? (
                      <Link href={`/people/${m.slug}`} className="text-[#14100d] text-[15px] font-medium hover:text-[#14100d] transition-colors">{m.name}</Link>
                    ) : (
                      <span className="text-[#14100d] text-[15px] font-medium">{m.name}</span>
                    )}
                    <div className="text-[#14100d] text-[15px] mt-0.5">{m.role}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {agency.boardMembers.length > 0 && (
            <div className="mb-6 pb-6 border-b border-[#14100d]/20">
              <h2 className="text-[15px] font-semibold text-[#14100d] mb-3">Senior Staff</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6">
                {agency.boardMembers.map((m, i) => (
                  <div key={i} className="py-2 border-b border-[#14100d]/10">
                    {linkablePeople.has(m.slug) ? (
                      <Link href={`/people/${m.slug}`} className="text-[#14100d] text-[15px] font-medium hover:text-[#14100d] transition-colors">{m.name}</Link>
                    ) : (
                      <span className="text-[#14100d] text-[15px] font-medium">{m.name}</span>
                    )}
                    <div className="text-[#14100d] text-[15px] mt-0.5">{m.role}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {agency.featuredDocs.length > 0 && (
            <div className="mb-6 pb-6 border-b border-[#14100d]/20">
              <h2 className="text-[15px] font-semibold text-[#14100d] mb-3">Publications, newest first</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6">
                {agency.featuredDocs.map((doc, i) => (
                  <div key={i} className="py-2 border-b border-[#14100d]/10">
                    <div className="text-[#14100d] text-[15px]">{doc.title}</div>
                    <div className="text-[#14100d] text-[15px] mt-0.5">{doc.type}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </OpenGovShell>
  );
}

// ENTRY 874 (2): no generateStaticParams on Vercel (lib/vercel-no-save.ts macOnlyParams), so the page renders per request there.
export const generateStaticParams = macOnlyParams(staticParams);
