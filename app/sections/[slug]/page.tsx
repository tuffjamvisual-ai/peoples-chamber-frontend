import { fitTitle } from '@/lib/seo-title';
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { phoneUpTo } from '@/lib/breakpoints';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import OpenGovShell from '../../components/OpenGovShell';
import BackLink from '../../components/BackLink';
import JsonLd, { buildBreadcrumbs } from '@/lib/JsonLd';
import { SECTION_PAGES, SECTION_GROUP_ORDER, type NavLink } from '@/lib/site-nav';
import DirectoryList, { DirectoryHeader, type DirectoryGroup } from '@/app/components/DirectoryList';
import { KEYWORDS } from '@/lib/directory';
import { TWO_COLUMN_GRID_CSS } from '@/lib/balance-columns';
import { ShowAll } from '@/app/components/NoJsPager';
import { SubFold } from '@/app/components/PhoneFolds';

import { noVercelSave, macOnlyParams } from '@/lib/vercel-no-save';
// Section pages (owner's design, 25 Oct 2026, report 60): a top level menu item opens its own page listing every link in
// that section, instead of a hover dropdown. Built from lib/site-nav.ts, the same list as the header, the phone panel and
// the "In this section" rows, so they cannot drift. Each link's line comes from its destination's meta description.
// Static: every section is rendered at build time and the page has no client code of its own.

// ENTRY 1084 C5 (T2): no dynamicParams = false: on Vercel macOnlyParams drops the list, which would make every address 404;
// an unknown address is refused by the notFound() guard in the page instead.

function staticParams() {
  return SECTION_PAGES.map((s) => ({ slug: s.slug }));
}

function find(slug: string) {
  return SECTION_PAGES.find((s) => s.slug === slug);
}

function intro(label: string) {
  return `Every page in the ${label} section of opengovt.`;
}

function sectionDescription(label: string, all: (string | null)[]): string {
  const names = all.filter((x): x is string => !!x);
  const lead = intro(label);
  for (let n = names.length; n > 0; n--) {
    const list = n === 1 ? names[0] : `${names.slice(0, n - 1).join(', ')} and ${names[n - 1]}`;
    const s = `${n === names.length ? 'It covers' : 'Its pages include'} ${list}.`;
    if (lead.length + 1 + s.length <= 160) return `${lead} ${s}`;
  }
  return lead;
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  await noVercelSave();
  const { slug } = await params;
  const s = find(slug);
  if (!s) return {};
  return {
    // T1-A3 (6) (owner approved): a section page lists the site's pages in that section.
    title: fitTitle(`${s.item.label}: every page in this section`, `${s.item.label} on opengovt`, s.item.label),
    // With more than two groups (Parliament) the groups are named; otherwise every link.
    // Whole sentences within 160 characters (owner, 7 Nov 2026, L7): the section, then as many of its groups or pages as fit.
    description: sectionDescription(s.item.label, groups(s.item.children!).length > 2 ? groups(s.item.children!).map((g) => g.title) : s.item.children!.map((c) => c.label)),
    alternates: { canonical: `/sections/${slug}` },
  };
}

const INK = '#14100d';
const ACCENT = '#7a1612';
const HAIRLINE = 'rgba(20,16,13,0.25)';
const MONO = 'var(--font-special-elite), monospace';

// A subheading's anchor: "MPs" is #mps, "Money & Power" is #money-power.
function anchor(title: string) {
  return title.toLowerCase().replace(/&/g, ' ').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

// The 15 party cards (report 62): a compact grid, so the page stays scannable. On phones (520px and under) two columns of
// names only (Cowork ENTRY 502: the Parties section opens on them, and one card a row with its line made it 3,331px).
const COMPACT_CSS = '.og-cards{display:grid;grid-template-columns:repeat(3,1fr);gap:10px 14px;margin-top:6px}@media (max-width:900px){.og-cards{grid-template-columns:repeat(2,1fr)}}@media (max-width:520px){.og-cards p{display:none}}';

// The links in their order, split into their subheadings.
function groups(links: NavLink[]): { title: string | null; links: NavLink[] }[] {
  const out: { title: string | null; links: NavLink[] }[] = [];
  for (const l of links) {
    const title = l.group ?? null;
    if (!out.length || out[out.length - 1].title !== title) out.push({ title, links: [] });
    out[out.length - 1].links.push(l);
  }
  return out;
}

// UX5 (T1-6, 11 Nov 2026): on phones each group after the first (Parliament: Parliament, Parties, Departments) is a closed
// fold named by its heading, so the page opens within the phone length; the first group holds the main action and stays
// open. From 640px up the groups show as before (SubFold's content is display: contents there). Folded, nothing cut.
function GroupFold({ fold, label, count, children }: { fold: boolean; label: string; count: number; children: ReactNode }) {
  if (!fold) return <>{children}</>;
  return <SubFold label={label} summary={`${count} ${count === 1 ? 'page' : 'pages'}`}>{children}</SubFold>;
}

// The Parliament page in the A - Z Directory's look (owner decisions 12 Nov 2026, T1-SECT: 'similar to the A - Z Directory
// but with 2 columns'; Departments directly under MPs): the directory's jump bar (the group names), 'Filter this list',
// group headings and entries (app/components/DirectoryList.tsx), the entries in 2 columns from 768px. Every entry and its
// line are as before; only the order of the groups changed. MPs, the first group, starts open on phones.
function ParliamentPage({ slug, label, links }: { slug: string; label: string; links: NavLink[] }) {
  const order = SECTION_GROUP_ORDER[slug] ?? [];
  const rank = (t: string | null) => { const i = order.indexOf(t ?? ''); return i < 0 ? order.length : i; };
  const list: DirectoryGroup[] = groups(links)
    .map((g, i) => ({ g, i }))
    .sort((a, b) => rank(a.g.title) - rank(b.g.title) || a.i - b.i)
    .map(({ g }, gi) => {
      const id = anchor(g.title ?? 'pages');
      return { key: id, id, fold: `sf-${id}`, label: g.title ?? 'Pages', open: gi === 0, entries: g.links.map((l) => ({ name: l.label, href: l.href, desc: l.desc ?? null, keywords: KEYWORDS[l.href] ?? null })) };
    });
  return (
    <OpenGovShell>
      <JsonLd data={buildBreadcrumbs([{ name: 'Home', path: '/' }, { name: label, path: `/sections/${slug}` }])} />
      <BackLink
        fallbackHref="/"
        label="← Back"
        className="no-hover-scale"
        style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', marginTop: '-6%', marginBottom: '12px', color: INK, textDecoration: 'none', fontSize: 'clamp(18px, 2.2vw, 28px)', transform: 'rotate(-0.2deg)' }}
      />
      <DirectoryHeader title={label}>{intro(label)}</DirectoryHeader>
      <DirectoryList listId="section-list" groups={list} jumpLabel="Jump to a group" words columns
        placeholder="For example votes or Labour" noMatch="No match. Try another word or browse the groups." />
    </OpenGovShell>
  );
}

export default async function SectionPage({ params }: { params: Promise<{ slug: string }> }) {
  await noVercelSave();
  const { slug } = await params;
  const s = find(slug);
  if (!s) notFound();
  const { item } = s;
  if (slug === 'parliament') return <ParliamentPage slug={slug} label={item.label} links={item.children!} />;
  const grouped = groups(item.children!);
  return (
    <OpenGovShell>
      <JsonLd data={buildBreadcrumbs([{ name: 'Home', path: '/' }, { name: item.label, path: `/sections/${slug}` }])} />
      <BackLink
        fallbackHref="/"
        label="← Back"
        className="no-hover-scale"
        style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', marginTop: '-6%', marginBottom: '12px', color: INK, textDecoration: 'none', fontSize: 'clamp(18px, 2.2vw, 28px)', transform: 'rotate(-0.2deg)' }}
      />

      <header style={{ marginBottom: '4%' }}>
        <h1 style={{ fontSize: 'clamp(28px, 4vw, 46px)', fontWeight: 'bold', letterSpacing: '-0.02em', marginBottom: '12px', transform: 'rotate(-0.3deg)', textShadow: '1px 1px 0px rgba(0,0,0,0.1)' }}>
          {item.label}
        </h1>
        <p style={{ fontSize: '16px', lineHeight: 1.8, maxWidth: '720px', color: INK, margin: 0 }}>{intro(item.label)}</p>
      </header>

      <style>{TWO_COLUMN_GRID_CSS + COMPACT_CSS + `@media ${phoneUpTo(767.98)} { .sec-group .pf-sb > h2 { display: none; } }`}</style>
      {/* No "On this page" list (T1-5x, owner 10 Nov 2026): the groups follow straight on. */}
      {grouped.map((g, gi) => (
        <section key={g.title ?? 'all'} data-main-action={gi === 0 ? '' : undefined} aria-label={g.title ?? undefined} className="sec-group" style={{ marginBottom: '28px' }}>
          <GroupFold fold={gi > 0 && !!g.title} label={g.title ?? ''} count={g.links.length}>
          {/* The address of the group is inside the fold, so a link to it ("On this page") opens the fold on phones. */}
          <span id={g.title ? anchor(g.title) : undefined} style={{ display: 'block', scrollMarginTop: '16px' }} />
          {g.title && (
            <h2 style={{ fontFamily: MONO, fontSize: '15px', textTransform: 'uppercase', letterSpacing: '0.12em', color: INK, margin: '0 0 6px' }}>{g.title}</h2>
          )}
          <ShowAll id={`section-tiles-${gi}`} count={g.links.filter((l) => !l.compact).length} rows="> *">
          <div className="og-grid2">
            {g.links.filter((l) => !l.compact).map((l) => (
              <Link
                key={`${l.href}-${l.label}`}
                href={l.href}
                className="no-hover-scale"
                style={{ display: 'block', textDecoration: 'none', color: INK, borderTop: `1px solid ${HAIRLINE}`, padding: '14px 0 16px', minHeight: '44px' }}
              >
                <div style={{ fontFamily: MONO, fontSize: 'clamp(18px, 2vw, 22px)', fontWeight: 'bold', marginBottom: l.desc ? '6px' : 0 }}>
                  {l.label} <span style={{ color: ACCENT }}>→</span>
                </div>
                {l.desc && <p style={{ fontSize: '15px', lineHeight: 1.6, color: INK, margin: 0 }}>{l.desc}</p>}
              </Link>
            ))}
          </div>
          </ShowAll>
          {g.links.some((l) => l.compact) && (
            <div className="og-cards">
              {g.links.filter((l) => l.compact).map((l) => (
                <Link
                  key={`${l.href}-${l.label}`}
                  href={l.href}
                  className="no-hover-scale"
                  style={{ display: 'block', textDecoration: 'none', color: INK, border: `1px solid ${HAIRLINE}`, padding: '10px 12px 12px', minHeight: '44px' }}
                >
                  <div style={{ fontFamily: MONO, fontSize: '17px', fontWeight: 'bold', marginBottom: l.desc ? '4px' : 0 }}>
                    {l.label} <span style={{ color: ACCENT }}>→</span>
                  </div>
                  {l.desc && <p style={{ fontSize: '15px', lineHeight: 1.5, color: INK, margin: 0 }}>{l.desc}</p>}
                </Link>
              ))}
            </div>
          )}
          </GroupFold>
        </section>
      ))}
    </OpenGovShell>
  );
}

// ENTRY 1084 C5: no generateStaticParams on Vercel (lib/vercel-no-save.ts macOnlyParams), so the page renders per request there.
export const generateStaticParams = macOnlyParams(staticParams);
