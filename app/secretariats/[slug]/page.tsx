// Secretariat profile — the lobby firm or charity that operates one
// or more All-Party Parliamentary Groups. Lets a reader see the full
// portfolio of lobby groups a single firm runs, the MPs officering
// those groups, and the funders paying the firm.
//
// Nobody currently surfaces this. The APPG register lists each group
// individually with its secretariat in small print; cross-referencing
// to find that one firm operates 6 different lobby groups requires
// reading 600 separate pages.

import { noVercelSave, macOnlyParams } from '@/lib/vercel-no-save';
import { secretariatNameToSlug } from '@/lib/secretariat-slug';
import { namedTitle } from '@/lib/seo-title';
import type { Metadata } from 'next';
import { metaDescription } from '@/lib/meta-description';
import Link from 'next/link';
import PageSources from '@/app/components/PageSources';
import { supabase } from '@/lib/supabase';
import { notFound, permanentRedirect } from 'next/navigation';
import OpenGovShell from '../../components/OpenGovShell';
import BackLink from '../../components/BackLink';
import { ShowAll } from '../../components/NoJsPager';
import { SubFold } from '../../components/PhoneFolds';
import { phoneUpTo } from '@/lib/breakpoints';
import AppgSource, { appgAmount } from '../../components/AppgSource';
import ReadNext from '../../components/ReadNext';
import type { ReadNextLink } from '@/lib/read-next';
import { donorPageSlug } from '@/lib/donor-slug';
import { donorDisplayName } from '@/lib/donor-display-overrides';
import { displayMpName } from '@/lib/mp-name';
import { cachedQuery } from '@/lib/tagged-read';
import { tableTags } from '@/lib/source-tags';
import { loadDonorDisplayOverrides } from '@/lib/donor-display-overrides-load';

export const revalidate = false; // A16: rebuilt only when its data changes (tags on every read), or on a deploy

async function staticParams() {
  const { data, error } = await cachedQuery(['q:app/secretariats/[slug]/page.tsx:7bc702eab6'], tableTags('appgs'), () => supabase
    .from('appgs')
    .select('secretariat')
    .not('secretariat', 'is', null)
    .limit(20));
  if (error || !data?.length) throw new Error(`generateStaticParams appgs: ${error?.message || 'zero rows'}`);
  const slugs = [...new Set(data.map((r) => secretariatNameToSlug(String(r.secretariat))).filter(Boolean))];
  if (!slugs.length) throw new Error('generateStaticParams secretariats: zero usable values');
  return slugs.map((slug) => ({ slug }));
}

const INK = '#14100d';
const INK_SOFT = '#14100d';
const INK_HAIRLINE = 'rgba(20,16,13,0.25)';
const CREAM = '#ebe5d8';
const ACCENT = '#7a1612';

// Canonical slug rule used across the site.
// The slug rule is in lib/secretariat-slug.ts (shared with the sitemap).
export { secretariatNameToSlug };

interface PageProps {
  params: Promise<{ slug: string }>;
}

async function findCanonicalName(slug: string): Promise<string | null> {
  // Every secretariat name is read and compared by slug. The old database filter used words
  // from the slug, which missed names with apostrophes or "&" (Women's Aid, Images & Co), so
  // their pages 404'd although the list linked them (link crawl, 16 Oct 2026).
  if (!slug) return null;
  const { data, error } = await cachedQuery(['q:app/secretariats/[slug]/page.tsx:71e43b3145'], tableTags('appgs'), () => supabase.from('appgs').select('secretariat').not('secretariat', 'is', null).order('slug').limit(5000));
  if (error) throw new Error(`secretariat lookup: ${error.message}`);
  if (!data) return null;
  const counts = new Map<string, number>();
  for (const r of data as Array<{ secretariat: string | null }>) {
    const name = (r.secretariat || '').trim();
    if (!name) continue;
    if (secretariatNameToSlug(name) === slug) {
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

// The slug rule before 16 Oct 2026 (c6ea4c11) removed only straight apostrophes, so a curly one
// became '-s' ('children-s-society'). Those old addresses were linked and indexed; they now
// redirect permanently to the current slug (ENTRY 1362, Search Console 404, 14 Dec 2026).
function legacySecretariatSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/'/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100);
}

async function legacySlugTarget(slug: string): Promise<string | null> {
  if (!slug) return null;
  const { data, error } = await cachedQuery(['q:app/secretariats/[slug]/page.tsx:71e43b3145'], tableTags('appgs'), () => supabase.from('appgs').select('secretariat').not('secretariat', 'is', null).order('slug').limit(5000));
  if (error) throw new Error(`secretariat lookup: ${error.message}`);
  const targets = new Set<string>();
  for (const r of (data ?? []) as Array<{ secretariat: string | null }>) {
    const name = (r.secretariat || '').trim();
    if (!name) continue;
    const now = secretariatNameToSlug(name);
    if (now !== slug && legacySecretariatSlug(name) === slug) targets.add(now);
  }
  // Only an exact, single target: two names with the same old slug get no redirect.
  return targets.size === 1 ? [...targets][0] : null;
}

// The redirect carries no query string: reading the query would render the page on every request (A16), and this
// page has never read one, so an old address's query held nothing the page uses.
async function legacyRedirect(slug: string): Promise<void> {
  const to = await legacySlugTarget(slug);
  if (to) permanentRedirect(`/secretariats/${to}`);
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  await loadDonorDisplayOverrides(); // ENTRY 1425a: private donor display list
  await noVercelSave();
  const { slug } = await params;
  const name = await findCanonicalName(slug);
  // An address with no record: a real 404, noindex and 'Page not found' (T1-DONOR404, owner approved 12 Nov 2026).
  if (!name) { await legacyRedirect(slug); notFound(); }
  return {
    title: namedTitle(name, (n) => [`${n}: every All-Party Parliamentary Group it runs`, `${n}: All-Party Groups it runs`, `${n}: APPG secretariat`, n]),
    description: metaDescription(`${name} runs the secretariat for APPGs in Westminster: every group, the MPs officering them and the funders paying the firm.`),
    alternates: { canonical: `/secretariats/${slug}` },
  };
}

type AppgRow = {
  slug: string;
  title: string;
  category: string | null;
  purpose: string | null;
  secretariat: string | null;
  secretariat_url: string | null;
  registrable_benefits: string | null;
  website_url: string | null;
};
type FunderRow = { appg_slug: string; source: string; value_band: string | null; value_exact: number | string | null };
type OfficerRow = { appg_slug: string; member_id: number | null; name_at_time: string; party: string | null; role: string | null };

export default async function SecretariatPage({ params }: PageProps) {
  await loadDonorDisplayOverrides(); // ENTRY 1425a: private donor display list
  await noVercelSave();
  const { slug } = await params;
  const canonicalName = await findCanonicalName(slug);
  if (!canonicalName) { await legacyRedirect(slug); notFound(); }

  // All APPGs run by this secretariat, matched by exact name.
  const { data: rawAppgs, error: appgErr } = await cachedQuery(['q:app/secretariats/[slug]/page.tsx:9b56eceb50', JSON.stringify([canonicalName])], tableTags('appgs'), () => supabase.from('appgs').select('slug, title, category, purpose, secretariat, secretariat_url, registrable_benefits, website_url').eq('secretariat', canonicalName).limit(500));
  if (appgErr) throw new Error(`secretariat appgs: ${appgErr.message}`);
  const appgs = ((rawAppgs ?? []) as AppgRow[]).filter((a) =>
    a.secretariat && secretariatNameToSlug(a.secretariat) === slug,
  );
  if (appgs.length === 0) notFound();

  const slugs = appgs.map((a) => a.slug);
  const [fundersRes, officersRes] = await Promise.all([
    cachedQuery(['q:app/secretariats/[slug]/page.tsx:01d17d3743', JSON.stringify([slugs])], tableTags('appg_funders'), () => supabase.from('appg_funders').select('appg_slug, source, value_band, value_exact').in('appg_slug', slugs).limit(2000)),
    cachedQuery(['q:app/secretariats/[slug]/page.tsx:b140ac06c6', JSON.stringify([slugs])], tableTags('appg_officers'), () => supabase.from('appg_officers').select('appg_slug, member_id, name_at_time, party, role').in('appg_slug', slugs).eq('removed', false).limit(2000)),
  ]);
  const fundersBySlug = new Map<string, FunderRow[]>();
  for (const f of (fundersRes.data || []) as FunderRow[]) {
    if (!fundersBySlug.has(f.appg_slug)) fundersBySlug.set(f.appg_slug, []);
    fundersBySlug.get(f.appg_slug)!.push(f);
  }
  const officersBySlug = new Map<string, OfficerRow[]>();
  for (const o of (officersRes.data || []) as OfficerRow[]) {
    if (!officersBySlug.has(o.appg_slug)) officersBySlug.set(o.appg_slug, []);
    officersBySlug.get(o.appg_slug)!.push(o);
  }

  const allFunders = (fundersRes.data || []) as FunderRow[];
  const allOfficerIds = new Set<number>();
  for (const o of (officersRes.data || []) as OfficerRow[]) {
    if (o.member_id != null) allOfficerIds.add(o.member_id);
  }

  // Look up the unique MP names for linking back. The cache key is the sorted list of ids (ENTRY 361): a Set gives '{}'
  // to JSON.stringify, so every secretariat page shared one cached list and officers missing from it lost their link.
  type MpRow = { member_id: number; display_name: string | null };
  let mpById = new Map<number, MpRow>();
  if (allOfficerIds.size > 0) {
    const { data: mps, error: mpsErr } = await cachedQuery(['q:app/secretariats/[slug]/page.tsx:61bbdaa4da', JSON.stringify([[...allOfficerIds].sort((a, b) => a - b)])], tableTags('mps'), () => supabase.from('mps').select('member_id, display_name').in('member_id', Array.from(allOfficerIds)));
    if (mpsErr && mpsErr.code !== 'PGRST116') throw new Error(`/secretariats/[slug] mps: ${mpsErr.message}`);
    for (const m of (mps || []) as MpRow[]) mpById.set(m.member_id, m);
  }

  const sampleSecretariatUrl = appgs.find((a) => a.secretariat_url)?.secretariat_url ?? null;

  // Onward links (owner's approval, 21 Oct 2026): this organisation's own lobbying page (78 of the 454 secretariats
  // have one) and donor page (17) when the name matches exactly, then the secretariats list and the lobbying index.
  const exactName = canonicalName.replace(/[%_\\]/g, '');
  const [lobbyRes, donorRes] = await Promise.all([
    cachedQuery(['q:app/secretariats/[slug]/page.tsx:cc6b58dee7', JSON.stringify([exactName])], tableTags('lobby_org_rankings'), () => supabase.from('lobby_org_rankings').select('slug, name, meetings_all').ilike('name', exactName).limit(1)),
    cachedQuery(['q:app/secretariats/[slug]/page.tsx:3508b15299', JSON.stringify([exactName])], tableTags('political_donations'), () => supabase.from('political_donations').select('donor_name').ilike('donor_name', exactName).limit(1)),
  ]);
  if (lobbyRes.error) throw new Error(`secretariat lobbying page: ${lobbyRes.error.message}`);
  if (donorRes.error) throw new Error(`secretariat donor page: ${donorRes.error.message}`);
  const nextLinks: ReadNextLink[] = [];
  const lobby = (lobbyRes.data || [])[0] as { slug: string; name: string; meetings_all: number | null } | undefined;
  if (lobby) nextLinks.push({ href: `/lobbying/${lobby.slug}`, label: `${lobby.name}: lobbying record`, note: lobby.meetings_all ? `${lobby.meetings_all.toLocaleString('en-GB')} published meetings with ministers, and its lobbying returns` : 'Its meetings with ministers and lobbying returns' });
  const donor = (donorRes.data || [])[0] as { donor_name: string } | undefined;
  // Linked only when /donors/<slug> can find this donor (lib/donor-slug.ts).
  const donorSlug = donor ? donorPageSlug(donor.donor_name) : null;
  if (donor && donorSlug) nextLinks.push({ href: `/donors/${donorSlug}`, label: `${donorDisplayName(donor.donor_name)}: political donations`, note: 'Every donation it has declared to parties and politicians' });
  nextLinks.push({ href: '/secretariats', label: 'Every APPG secretariat', note: 'Who runs the all-party groups inside Parliament' });
  nextLinks.push({ href: '/lobbying', label: 'Lobbying: who meets ministers', note: 'Organisations ranked by their published meetings with ministers' });

  return (
    <OpenGovShell pageStamp="Secretariats">
      <BackLink fallbackHref="/secretariats" label="← Back" className="no-hover-scale" style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', marginTop: '-6%', marginBottom: '12px', color: INK, textDecoration: 'none', fontSize: 'clamp(18px, 2.2vw, 28px)', transform: 'rotate(-0.2deg)' }} />

      <header style={{ borderBottom: `1px solid ${INK_HAIRLINE}`, paddingBottom: '20px', marginBottom: '24px' }}>
        <p style={{ fontSize: '15px', textTransform: 'uppercase', letterSpacing: '0.3em', marginBottom: '12px' }}>
          APPG Secretariat · Lobby firm dossier
        </p>
        <h1 style={{ fontFamily: 'var(--font-special-elite), monospace', fontSize: 'clamp(28px, 4vw, 46px)', fontWeight: 'bold', letterSpacing: '-0.02em', marginBottom: '8px', lineHeight: 1.15 }}>
          {canonicalName}
        </h1>
      </header>

      {/* T1-GUARD (owner approved 13 Nov 2026): under 480px each tile is one compact line, its label and figure side by side and
          its note below; from 480px as before. */}
      <style dangerouslySetInnerHTML={{ __html: `@media ${phoneUpTo(479.98)} { .sec-tiles { gap: 8px !important; margin-bottom: 20px !important; } .sec-appgs > ul > li { padding: 10px 0 !important; } .sec-tile { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; column-gap: 12px; padding: 8px 12px !important; } .sec-tile > :nth-child(1) { margin-bottom: 0 !important; } .sec-tile > :nth-child(3) { flex-basis: 100%; margin-top: 2px !important; } }` }} />
      <style dangerouslySetInnerHTML={{ __html: `.sec-cat-in { display: none; } @media ${phoneUpTo(767.98)} { .sec-cat { display: none; } .sec-cat-in { display: block; } }` }} />
      <section className="sec-tiles" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '14px', marginBottom: '28px' }}>
        <Tile label="APPGs operated" value={String(appgs.length)} sub="lobby groups inside Westminster" accent={ACCENT} />
        <Tile label="MP officers" value={String(allOfficerIds.size)} sub="across all groups run" accent={INK_SOFT} />
        <Tile label="Registered funders" value={String(allFunders.length)} sub="paying entries on the APPG register" accent={INK_SOFT} />
      </section>

      {/* T1-GUARD: on phones the note on what a secretariat is folds; from 768px as before. */}
      <SubFold label="What a secretariat is">
      <section style={{ marginBottom: '28px', padding: '12px 14px', background: CREAM, fontSize: '15px', lineHeight: 1.6 }}>
        A secretariat is the entity that does the operational work of an All-Party Parliamentary Group: drafts agendas, briefs MPs, sends out invitations, books rooms, writes reports. When the secretariat is a lobby firm or PR firm, the APPG is a paid channel for the firm&rsquo;s clients to access MPs. The MPs officer the group, the firm supplies the staff and the policy line, the firm&rsquo;s clients (listed under Funders below) pay for the privilege.
      </section>
      </SubFold>

      <section className="sec-appgs" style={{ marginBottom: '32px' }}>
        <h2 style={sectionH2}>APPGs operated · {appgs.length}</h2>
        {/* Phones and tablets (T1-GUARD, owner approved 13 Nov 2026): the first 3 groups, then "Show all N"; on phones each
            group's purpose, officers and funders fold under its name. Desktop unchanged. */}
        <ShowAll id="sec-appgs" count={appgs.length} rows="> li" first={3}>
        <ul style={{ listStyle: 'none', padding: 0, margin: 0, fontSize: '15px' }}>
          {appgs.map((a) => {
            const aFunders = fundersBySlug.get(a.slug) ?? [];
            const aOfficers = officersBySlug.get(a.slug) ?? [];
            return (
              <li key={a.slug} style={{ padding: '14px 0', borderBottom: `1px solid ${INK_HAIRLINE}` }}>
                <div style={{ display: 'flex', gap: '10px', alignItems: 'baseline', flexWrap: 'wrap' }}>
                  <strong style={{ fontSize: '15px' }}>{a.title}</strong>
                  {a.category && <span className="sec-cat" style={{ fontSize: '15px' }}>{a.category}</span>}
                </div>
                {(a.purpose || aOfficers.length > 0 || aFunders.length > 0) && (
                <SubFold label={[a.purpose && 'Purpose', aOfficers.length > 0 && 'officers', aFunders.length > 0 && 'funders'].filter(Boolean).join(', ').replace(/^./, (c) => c.toUpperCase()).replace(/, ([^,]+)$/, ' and $1')}>
                {a.category && <p className="sec-cat-in" style={{ fontSize: '15px', margin: '4px 0' }}>{a.category}</p>}
                {a.purpose && <p style={{ fontSize: '15px', lineHeight: 1.55, margin: '4px 0' }}>{a.purpose}</p>}
                {aOfficers.length > 0 && (
                  <div style={{ marginTop: '6px', fontSize: '15px' }}>
                    <span >Officered by: </span>
                    {aOfficers.slice(0, 8).map((o, i) => (
                      <span key={i}>
                        {i > 0 && ', '}
                        {o.member_id && mpById.has(o.member_id) ? (
                          <Link href={`/mps/${o.member_id}`} style={{ color: ACCENT, textDecoration: 'underline' }}>{displayMpName(mpById.get(o.member_id)!.display_name) || o.name_at_time}</Link>
                        ) : (
                          o.name_at_time
                        )}
                        <span > ({o.role || 'Officer'})</span>
                      </span>
                    ))}
                    {aOfficers.length > 8 && <span > +{aOfficers.length - 8} more</span>}
                  </div>
                )}
                {aFunders.length > 0 && (
                  <div style={{ marginTop: '6px', fontSize: '15px' }}>
                    <span >Paid by: </span>
                    {aFunders.slice(0, 6).map((f, i) => (
                      <span key={i}>{i > 0 && ', '}<strong>{f.source}</strong>{appgAmount(f) && <span > ({appgAmount(f)})</span>}</span>
                    ))}
                    {aFunders.length > 6 && <span > +{aFunders.length - 6} more</span>}
                  </div>
                )}
                </SubFold>
                )}
              </li>
            );
          })}
        </ul>
        </ShowAll>
        <AppgSource />
      </section>


      {/* Read next at the end of the page, after every section (owner's request, 25 Oct 2026). */}
      <ReadNext links={nextLinks} />

      {/* EL1 (owner, 10 and 11 Nov 2026): only sources link outside. The secretariat's and each group's website are in this
          one Sources fold; the register's licence credit (AppgSource) stays with the list. */}
      <PageSources sources={[
        sampleSecretariatUrl && { label: `${canonicalName}\u2019s website`, href: sampleSecretariatUrl },
        ...appgs.map((a) => a.website_url && { label: `${a.title}: the group\u2019s website`, href: a.website_url }),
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

function Tile({ label, value, sub, accent }: { label: string; value: string; sub: string; accent: string }) {
  return (
    <div className="sec-tile" style={{ border: `1px solid ${INK_HAIRLINE}`, padding: '12px 14px', background: CREAM }}>
      <div style={{ fontSize: '15px', textTransform: 'uppercase', letterSpacing: '0.18em', marginBottom: '4px' }}>{label}</div>
      <div style={{ fontFamily: 'var(--font-special-elite), monospace', fontSize: '22px', fontWeight: 'bold', color: accent }}>{value}</div>
      <div style={{ fontSize: '15px', marginTop: '4px' }}>{sub}</div>
    </div>
  );
}

// ENTRY 874 (2): no generateStaticParams on Vercel (lib/vercel-no-save.ts macOnlyParams), so the page renders per request there.
export const generateStaticParams = macOnlyParams(staticParams);
