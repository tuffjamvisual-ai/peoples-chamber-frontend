// /money — landing page for the cross-register money & power surfaces.
// Sits at the top of the navigation hierarchy alongside /mps, /bills,
// /departments. Aggregates the strongest hidden-in-plain-sight finds:
// double-dip, government contractors who donate, sponsored visits,
// foreign-source donations, donor profiles, APPG secretariats.
//
// Each surface gets a tile with a one-line teaser and a real number
// pulled from the data so the reader sees the size of the finding
// before they click through.

import { noVercelSave } from '@/lib/vercel-no-save';
import type { Metadata } from 'next';
import Link from 'next/link';
import { SubFold } from '../components/PhoneFolds';
import { supabase } from '@/lib/supabase';
import OpenGovShell from '../components/OpenGovShell';
import BackLink from '../components/BackLink';
import { balanceColumns, TWO_COLUMN_CSS } from '@/lib/balance-columns';
import { cachedQuery } from '@/lib/tagged-read';
import { keptOnly } from '@/lib/donation-kept';
import { tableTags } from '@/lib/source-tags';

export const revalidate = false; // A16: rebuilt only when its data changes (tags on every read), or on a deploy

export const metadata: Metadata = {
  title: { absolute: 'Money & Power: UK political money across every register' },
  description:
    'UK political money across registers: MPs paid twice from the same source, government contractors who donate, MP travel paid for by foreign governments.',
  alternates: { canonical: '/money' },
};

const INK = '#14100d';
const INK_HAIRLINE = 'rgba(20,16,13,0.25)';
const ACCENT = '#7a1612';

// Pull headline numbers from the data so each tile carries a real
// figure. Done as a single Promise.all batch.
async function fetchHeadlineNumbers() {
  // ENTRY 1425: donations the recipient did not keep are not counted (lib/donation-kept.ts keptOnly).
  // Foreign-source: count of donations with non-UK addr_country
  const UK_EQUIV = ['United Kingdom', 'UK', 'GB', 'Great Britain', 'England', 'Scotland', 'Wales', 'Northern Ireland'];
  const [
    foreignCountRes,
    sponsoredCountRes,
    trustCountRes,
    bequestCountRes,
    appgFundersRes,
    secretariatsRes,
  ] = await Promise.all([
    cachedQuery(['q:app/money/page.tsx:8f94ac0dbe-kept', JSON.stringify([UK_EQUIV])], tableTags('political_donations'), () => keptOnly(supabase.from('political_donations').select('id', { count: 'exact', head: true }).not('addr_country', 'is', null).not('addr_country', 'in', `(${UK_EQUIV.map((c) => `"${c}"`).join(',')})`))),
    cachedQuery(['q:app/money/page.tsx:a32aa801ed-kept'], tableTags('political_donations'), () => keptOnly(supabase.from('political_donations').select('id', { count: 'exact', head: true }).not('purpose_of_visit', 'is', null).neq('purpose_of_visit', ''))),
    cachedQuery(['q:app/money/page.tsx:56ba5e8ea7-kept'], tableTags('political_donations'), () => keptOnly(supabase.from('political_donations').select('id', { count: 'exact', head: true }).not('trust_name', 'is', null))),
    cachedQuery(['q:app/money/page.tsx:551cc972a8-kept'], tableTags('political_donations'), () => keptOnly(supabase.from('political_donations').select('id', { count: 'exact', head: true }).eq('is_bequest', true))),
    cachedQuery(['q:app/money/page.tsx:e0713007c5'], tableTags('appg_funders'), () => supabase.from('appg_funders').select('source', { count: 'exact', head: true }).not('source', 'is', null)),
    cachedQuery(['q:app/money/page.tsx:60e1d5203b'], tableTags('appgs'), () => supabase.from('appgs').select('slug', { count: 'exact', head: true }).not('secretariat', 'is', null)),
  ]);

  return {
    foreign: foreignCountRes.count ?? 0,
    sponsored: sponsoredCountRes.count ?? 0,
    trust: trustCountRes.count ?? 0,
    bequest: bequestCountRes.count ?? 0,
    appgFunders: appgFundersRes.count ?? 0,
    secretariats: secretariatsRes.count ?? 0,
  };
}

export default async function MoneyLanding() {
  await noVercelSave();
  const n = await fetchHeadlineNumbers();

  return (
    <OpenGovShell>
      <BackLink fallbackHref="/" label="← Back" className="no-hover-scale" style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', marginTop: '-6%', marginBottom: '12px', color: INK, textDecoration: 'none', fontSize: 'clamp(18px, 2.2vw, 28px)', transform: 'rotate(-0.2deg)' }} />

      <header style={{ borderBottom: `1px solid ${INK_HAIRLINE}`, paddingBottom: '20px', marginBottom: '32px' }}>
        <p style={{ fontSize: '15px', textTransform: 'uppercase', letterSpacing: '0.3em', marginBottom: '12px' }}>
          Money &amp; Power · Patterns across registers
        </p>
        <h1 style={{ fontFamily: 'var(--font-special-elite), monospace', fontSize: 'clamp(28px, 4vw, 52px)', fontWeight: 'bold', letterSpacing: '-0.02em', marginBottom: '14px', lineHeight: 1.05 }}>
          The money that moves through UK politics
        </h1>
        <p style={{ fontSize: '16px', lineHeight: 1.7, maxWidth: '60ch' }}>
          Every fact below is on a public register: the Electoral Commission&rsquo;s donations register, Find a Tender, the Register of Members&rsquo; Financial Interests, the APPG register and the GOV.UK transparency releases. Each publishes its own part in its own format. This page reads them side by side, so a donor, an MP and a contract can be seen together.
        </p>
      </header>

      {/* Two columns of links, no boxes. */}
      <style>{TWO_COLUMN_CSS}</style>
      <section style={{ marginBottom: '40px' }}>
        <h2 style={sectionH2}>Headline links between registers</h2>
        <p style={{ fontSize: '15px', marginBottom: '20px' }}>Four places where two registers name the same people or organisations.</p>
        <div className="og-two">
          {balanceColumns([
          { href: '/donations/double-dip', label: 'Employer and donor', headline: 'MPs paid by a body that also donated to them', short: "Organisations an MP lists both as a paying employer or client and as a donor.", teaser: "Organisations listed in an MP's register both as a paying employer or client and as a donor to that MP. Each pairing comes from the MP's own declarations." },
          { href: '/donations/government-contractors', label: 'Public contractors who donate', headline: 'Companies with public contracts that also donate', short: "Companies in both the government contracts records and the donations register.", teaser: "Companies that appear both in the government contracts records and in the Electoral Commission's donations register, with the totals from each." },
          { href: '/donations/sponsored-visits', label: 'Who paid for MPs to travel', headline: `${n.sponsored.toLocaleString()} declared paid trips`, short: "Overseas visits MPs declared as paid for by someone else, ranked by who paid.", teaser: 'Every overseas visit MPs declared as paid for by someone else, ranked by who paid, with the number of trips and their declared value.' },
          { href: '/donors', label: 'Donor profiles', headline: "Each donor's donations, contracts and APPG funding together", short: "A donor's political donations, with any public contracts and APPG funding.", teaser: "A donor's profile shows its political donations and, where the same organisation holds public contracts or funds APPGs, those records too." },
          ], (t) => 4 + t.teaser.length / 45).map((col, ci) => (
            <div key={ci}>{col.map((t) => <HeroTile key={t.href} {...t} />)}</div>
          ))}
        </div>
      </section>

      {/* Phones (owner, 10 Nov 2026, S5-fold): a closed native fold labelled with the heading and count; from 640px up as before. */}
      <SubFold label="Sector and contest pivots (6)">
      <section style={{ marginBottom: '40px' }}>
        <h2 style={sectionH2}>Sector and contest pivots</h2>
        <div className="og-two">
          {balanceColumns([
            { href: '/donations/foreign', label: 'Money from abroad', sub: `${n.foreign.toLocaleString()} declared donations from outside the UK, by country.` },
            { href: '/donations/leadership-contests', label: 'Money in leadership races', sub: 'Donations declared for party leadership contests, by contest and candidate.' },
            { href: '/donations/constituencies', label: 'Money by constituency', sub: 'Donations to local parties and candidates, totalled by constituency.' },
            { href: '/donations/bequest', label: 'Bequests', short: "Money left to parties in wills, by party and estate.", sub: 'Money left to parties in wills, as declared to the Electoral Commission, by party and estate.' },
            { href: '/secretariats', label: 'APPG secretariats', sub: 'The organisations that run APPG secretariats, and how many groups each runs.' },
            { href: '/appg-funders', label: `APPG funders · ${n.appgFunders}`, sub: 'Who funds APPGs, and how many groups each funds.' },
          ], (t) => 2 + t.sub.length / 45).map((col, ci) => (
            <div key={ci}>{col.map((t) => <SecondaryTile key={t.href} {...t} />)}</div>
          ))}
        </div>
      </section>
      </SubFold>

      {/* Phones (owner, 10 Nov 2026, S5-fold): a closed native fold labelled with the heading and count; from 640px up as before. */}
      <SubFold label="Reporting and compliance (3)">
      <section style={{ marginBottom: '40px' }}>
        <h2 style={sectionH2}>Reporting and compliance</h2>
        <div className="og-two">
          {balanceColumns([
            { href: '/donations/late-disclosed', label: 'Late disclosures', short: "Donations reported long after they were accepted, with the gap in days.", sub: 'Donations reported to the Electoral Commission long after they were accepted, with the gap in days.' },
            { href: '/donations/impermissible', label: 'Returned donations', short: "Donations recorded as impermissible, and what happened to them.", sub: 'Donations the Electoral Commission records as impermissible, and what happened to them.' },
            { href: '/donations/trust-funded', label: 'Money routed via trusts', sub: `${n.trust} declared donations from trusts, by trust and recipient.` },
          ], (t) => 2 + t.sub.length / 45).map((col, ci) => (
            <div key={ci}>{col.map((t) => <SecondaryTile key={t.href} {...t} />)}</div>
          ))}
        </div>
      </section>
      </SubFold>

      {/* On phones this note folds (ENTRY 141 N5: /money was 2,626px at 320); from 768px up as before. */}
      <SubFold label="What none of this is">
      <section style={{ fontSize: '15px', lineHeight: 1.65, borderTop: `1px solid ${INK_HAIRLINE}`, paddingTop: '14px' }}>
        <strong>What none of this is.</strong> A pattern visible on more than one public register is not evidence of wrongdoing. UK MPs are legally allowed to take outside employment income, attend visits paid for by foreign governments, accept political donations, and officer All-Party Parliamentary Groups provided each is declared on its appropriate register. UK companies are legally allowed to bid for public contracts and donate to political parties provided each is declared. What none of this is is hidden. Much of it has been unfindable. Putting it in one place is the work.
      </section>
      </SubFold>

      {/* Folded on phones (step 5, 10 Nov 2026: page length). */}
      <SubFold label="Sources">
      <p style={{ fontSize: '15px', marginTop: '24px' }}>
        Sources, in order: Electoral Commission donations register, Find a Tender (gov.uk contract notices), parliament.uk Register of Members&rsquo; Financial Interests, mySociety APPG membership dataset, gov.uk transparency feeds. All five refresh on weekly or daily crons. Each figure on this page is derived from current data; click through to any tile for the underlying rows.
      </p>
      </SubFold>
    </OpenGovShell>
  );
}

function HeroTile({ href, label, headline, teaser, short }: { href: string; label: string; headline: string; teaser: string; short: string }) {
  return (
    <Link href={href} className="no-hover-scale" style={{ display: 'block', textDecoration: 'none', color: INK, padding: '14px 0 20px', borderTop: `1px solid ${INK_HAIRLINE}` }}>
      <div style={{ fontSize: '15px', textTransform: 'uppercase', letterSpacing: '0.2em', marginBottom: '8px', color: ACCENT, fontFamily: 'var(--font-special-elite), monospace' }}>{label}</div>
      <div style={{ fontFamily: 'var(--font-special-elite), monospace', fontSize: '20px', fontWeight: 'bold', lineHeight: 1.2, marginBottom: '10px' }}>{headline}</div>
      <p className="og-desc" style={{ fontFamily: 'var(--font-special-elite), monospace', fontSize: '15px', lineHeight: 1.55, margin: 0 }}>{teaser}</p>
      <p className="og-short" style={{ fontFamily: 'var(--font-special-elite), monospace', fontSize: '15px', lineHeight: 1.55, margin: 0 }}>{short}</p>
      <div className="og-desc" style={{ marginTop: '12px', fontSize: '15px', color: ACCENT, fontWeight: 'bold' }}>Read the full table &rarr;</div>
    </Link>
  );
}

function SecondaryTile({ href, label, sub, short }: { href: string; label: string; sub: string; short?: string }) {
  return (
    <Link href={href} className="no-hover-scale" style={{ display: 'block', textDecoration: 'none', color: INK, padding: '12px 0 16px', borderTop: `1px solid ${INK_HAIRLINE}` }}>
      <div style={{ fontFamily: 'var(--font-special-elite), monospace', fontSize: '15px', fontWeight: 'bold', color: ACCENT, marginBottom: '6px' }}>{label} &rarr;</div>
      {/* A description under 80 characters shows as it is at every width; a longer one has a short version for phones. */}
      <p className={short ? 'og-desc' : undefined} style={{ fontSize: '15px', lineHeight: 1.55, margin: 0 }}>{sub}</p>
      {short && <p className="og-short" style={{ fontSize: '15px', lineHeight: 1.55, margin: 0 }}>{short}</p>}
    </Link>
  );
}

const sectionH2: React.CSSProperties = {
  fontFamily: 'var(--font-special-elite), monospace',
  fontSize: '20px',
  fontWeight: 'bold',
  borderBottom: `1px solid ${INK_HAIRLINE}`,
  paddingBottom: '6px',
  marginBottom: '16px',
};
