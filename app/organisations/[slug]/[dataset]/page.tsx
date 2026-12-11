// /organisations/[slug]/[dataset]: every donation, contract or grant linked to one organisation by Companies House
// number (report 71), newest first, all on one page (the longest list is 53 records). Meetings and lobbying are listed in full on /lobbying/<slug>.

import { panelLine, panelPlacesText, seeAllText, PANEL_NOT_ADDED } from '@/lib/panel-lots';
import PageSources from '@/app/components/PageSources';
import { titleWithin } from '@/lib/seo-title';
import { countOf, ledBy } from '@/lib/meta-description';
import NoJsPager from '@/app/components/NoJsPager';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import OpenGovShell from '../../../components/OpenGovShell';
import BackLink from '../../../components/BackLink';
import JsonLd, { buildBreadcrumbs } from '@/lib/JsonLd';
import { EC_DONATIONS_SEARCH } from '@/lib/ec-links';
import {
  DATASETS, getOrganisation, getOrgDonations, getOrgContracts, getOrgGrants, GRANTNAV_HOME, FIND_TENDER_HOME, findTenderNoticeNumber, ocidsWithContractPages, money, fmtDay, buyerLabel,
  type Dataset, getOrgNameBasisNotices, companiesHouseUrl } from '@/lib/organisations';

import { noVercelSave, macOnlyParams } from '@/lib/vercel-no-save';
export const revalidate = false; // A16: rebuilt only when its data changes (tags on every read), or on a deploy
function staticParams() { return []; }

const INK = '#14100d';
const HAIRLINE = 'rgba(20,16,13,0.22)';
const ACCENT = '#7a1612';
const FONT = 'var(--font-special-elite), monospace';
const TITLES: Record<Dataset, string> = { donations: 'Political donations', contracts: 'Public contracts', grants: 'Government grants' };

const isDataset = (d: string): d is Dataset => (DATASETS as readonly string[]).includes(d);

export async function generateMetadata({ params }: { params: Promise<{ slug: string; dataset: string }> }): Promise<Metadata> {
  await noVercelSave();
  const { slug, dataset } = await params;
  // An address with no record: a real 404, noindex and 'Page not found' (T1-DONOR404, owner approved 12 Nov 2026).
  if (!isDataset(dataset)) notFound();
  const org = await getOrganisation(slug);
  if (!org || !org.company_number) notFound();
  return {
    title: titleWithin(`${org.name}: ${TITLES[dataset].toLowerCase()}`),
    // Whole sentences within 160 characters (owner, 7 Nov 2026, L7): the organisation's own count and value for this record.
    description: ledBy(org.name, [
      dataset === 'contracts' ? `${org.name} was awarded ${countOf(org.contracts, 'public contract')}${org.contract_value ? ` worth ${money(org.contract_value)}` : ''}.`
        : dataset === 'grants' ? `${org.name} received ${countOf(org.grants, 'government grant')}${org.grant_value ? ` worth ${money(org.grant_value)}` : ''}.`
        : `${org.name} gave ${countOf(org.donations, 'political donation')}${org.donated_accepted ? ` worth ${money(org.donated_accepted)}` : ''}, as accepted.`,
    ]),
    alternates: { canonical: `/organisations/${org.slug}/${dataset}` },
  };
}

export default async function OrganisationDatasetPage({ params }: { params: Promise<{ slug: string; dataset: string }> }) {
  await noVercelSave();
  const { slug, dataset } = await params;
  if (!isDataset(dataset)) notFound();
  const org = await getOrganisation(slug);
  if (!org || !org.company_number) notFound();

  const rows = dataset === 'donations' ? await getOrgDonations(org)
    : dataset === 'contracts' ? await getOrgContracts(org.company_number)
    : await getOrgGrants(org);
  if (rows.length === 0) notFound();
  // Contract notices linked by the supplier name they print, as on the organisation's page (owner, 7 Nov 2026, M2).
  const byName = dataset === 'contracts' ? await getOrgNameBasisNotices(org.company_number) : [];
  const shown = rows;
  // Find a Tender links only in the Sources fold (owner, Cowork ENTRY 410, 412, 423): each contract row links our own
  // contract history page where we have one (ENTRY 412 (2)), else gives the procurement id as text.
  const withPage = dataset === 'contracts' ? await ocidsWithContractPages((rows as { ocid?: string | null }[]).map((r) => r.ocid)) : new Set<string>();

  return (
    <OpenGovShell pageStamp="Organisations">
      <JsonLd data={buildBreadcrumbs([{ name: 'Home', path: '/' }, { name: 'Organisations', path: '/organisations' }, { name: org.name, path: `/organisations/${org.slug}` }, { name: TITLES[dataset], path: `/organisations/${org.slug}/${dataset}` }])} />
      <BackLink fallbackHref={`/organisations/${org.slug}`} label="← Back" className="no-hover-scale"
        style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', marginTop: '-6%', marginBottom: '12px', color: INK, textDecoration: 'none', fontSize: 'clamp(18px, 2.2vw, 28px)', transform: 'rotate(-0.2deg)' }} />
      <nav aria-label="Breadcrumb" style={{ fontFamily: FONT, fontSize: '15px', marginBottom: '14px', overflowWrap: 'anywhere' }}>
        <Link href="/" style={{ color: INK }}>Home</Link> › <Link href="/organisations" style={{ color: INK }}>Organisations</Link> › <Link href={`/organisations/${org.slug}`} style={{ color: INK }}>{org.name}</Link> › <span aria-current="page">{TITLES[dataset]}</span>
      </nav>
      <header style={{ marginBottom: '18px' }}>
        <h1 style={{ fontSize: 'clamp(24px, 3vw, 36px)', fontWeight: 'bold', lineHeight: 1.2, margin: '0 0 8px', overflowWrap: 'anywhere' }}>{org.name}: {TITLES[dataset].toLowerCase()}</h1>
        <p style={para}>
          {/* The number as plain text; its Companies House record is in the Sources fold (owner, Cowork ENTRY 422 GO item 4). */}
          {rows.length.toLocaleString('en-GB')} record{rows.length === 1 ? '' : 's'} linked by this company&rsquo;s Companies House number (company {org.company_number}), newest first.
          {byName.map((x) => (
            <span key={x.url}>
              {' '}{byName.length === 1 ? 'One contract notice' : 'A contract notice'} gave a Companies House number that doesn&rsquo;t exist; it names the
              supplier as {x.name} and is included on that basis (Find a Tender notice {findTenderNoticeNumber(x.url)}, in the Sources fold).
            </span>
          ))}
          {dataset === 'contracts' && ' Framework values are maximums, not spending.'}
          {dataset === 'donations' && ' Returned, forfeited or deferred donations are marked and are not counted in the totals.'}
        </p>
      </header>

      <NoJsPager id="org-rows" count={(shown as unknown[]).length} rows="> li" size={25}>
      <ol style={{ listStyle: 'none', margin: 0, padding: 0, borderTop: `1px solid ${HAIRLINE}`, fontFamily: FONT }}>
        {dataset === 'donations' && (shown as Awaited<ReturnType<typeof getOrgDonations>>).map((d) => (
          <li key={d.id} style={item}>
            <span style={{ fontWeight: 'bold' }}>{fmtDay(d.accepted_date || d.received_date)}</span> · {d.amount != null ? money(d.amount) : 'value not given'} to {d.recipient_name || 'a recipient not named'}{d.donation_action ? ` (${d.donation_action.toLowerCase()})` : ''}
            <div style={sub}>
              {[d.donation_type_label || d.nature, `given as “${d.donor_name}”`].filter(Boolean).join(' · ')}
            </div>
          </li>
        ))}
        {dataset === 'contracts' && (shown as Awaited<ReturnType<typeof getOrgContracts>>).map((c) => (
          <li key={c.id} style={item}>
            <span style={{ fontWeight: 'bold' }}>{fmtDay(c.awarded_date)}</span> · {c.panel_lot ? panelLine(money(Number(c.lot_value ?? c.value ?? 0)), c.lot_suppliers ?? 0) : c.is_framework ? `framework, up to ${c.value != null ? money(c.value) : 'a value not published'}` : c.value != null ? money(c.value) : 'value not published'} · {buyerLabel(c.dept_slug)}
            <div style={sub}>
              {c.title || 'Untitled contract'} · supplier named as “{c.supplier}”
              {c.ocid && <> · {withPage.has(c.ocid) ? <Link href={`/contracts/${c.ocid}`} style={{ color: ACCENT }}>Contract history</Link> : <>procurement {c.ocid}</>}</>}
            </div>
          </li>
        ))}
        {dataset === 'grants' && (shown as Awaited<ReturnType<typeof getOrgGrants>>).map((g) => (
          <li key={g.identifier} style={item}>
            <span style={{ fontWeight: 'bold' }}>{fmtDay(g.award_date)}</span> · {g.amount != null ? money(g.amount) : 'value not given'} from {g.funder_name || 'a funder not named'}
            <div style={sub}>
              {g.title || g.scheme_title || 'Untitled grant'}{g.recipient_name ? ` · recipient named as “${g.recipient_name}”` : ''}
            </div>
          </li>
        ))}
      </ol>
      </NoJsPager>

      <p style={{ ...para, marginTop: '24px' }}><Link href={`/organisations/${org.slug}`} style={{ color: ACCENT }}>Back to {org.name}</Link></p>
      {/* One Sources fold (Cowork ENTRY 422 GO item 4 and ENTRY 369 #11 and #12; ENTRY 410 and 412: sources only in the
          Sources fold, one entry per dataset): the company's Companies House record, and the Electoral Commission and
          360Giving registers that were links in each row. */}
      <PageSources sources={[
        org.company_number && { label: `Companies House record for ${org.name} (company ${org.company_number})`, href: companiesHouseUrl(org.company_number) },
        dataset === 'donations' && rows.length > 0 && { label: 'Donations: the Electoral Commission\u2019s register of donations', href: EC_DONATIONS_SEARCH },
        dataset === 'grants' && rows.length > 0 && { label: 'Grants: 360Giving GrantNav', href: GRANTNAV_HOME },
        dataset === 'contracts' && rows.length > 0 && { label: 'Contracts: Find a Tender', href: FIND_TENDER_HOME },
        ...byName.map((x) => ({ label: `Find a Tender notice ${findTenderNoticeNumber(x.url)} (supplier named as ${x.name})`, href: x.url })),
      ]} />
    </OpenGovShell>
  );
}

const para: React.CSSProperties = { fontFamily: FONT, fontSize: '15px', lineHeight: 1.7, color: INK, maxWidth: '46em', margin: 0 };
const item: React.CSSProperties = { padding: '9px 0', borderBottom: `1px solid ${HAIRLINE}`, fontSize: '15px', lineHeight: 1.5, overflowWrap: 'anywhere' };
const sub: React.CSSProperties = { fontSize: '15px', marginTop: '2px' };

// ENTRY 1084 C5: no generateStaticParams on Vercel (lib/vercel-no-save.ts macOnlyParams), so the page renders per request there.
export const generateStaticParams = macOnlyParams(staticParams);
