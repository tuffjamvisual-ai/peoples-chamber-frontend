// /lobbying — who meets ministers, and who pays consultant lobbyists.
// Organisation rankings come from the lobbying index (lib/lobbying.ts); only names matched
// through hand-checked spellings, GOV.UK's official list or our councils' names are counted.

import { noVercelSave } from '@/lib/vercel-no-save';
import type { Metadata } from 'next';
import type { CSSProperties } from 'react';
import Link from 'next/link';
import OpenGovShell from '../components/OpenGovShell';
import BackLink from '../components/BackLink';
import LastUpdated from '../components/LastUpdated';
import PageSources from '../components/PageSources';
import LobbyRanking, { type RankingTab } from './LobbyRanking';
import { ShowAll, NoJsFold } from '../components/NoJsPager';
import { SubFold } from '../components/PhoneFolds';
import { phoneUpTo } from '@/lib/breakpoints';
import ClientSearch from './ClientSearch';
import { getRankings, getSummary, getFirmsForQuarter, quarterLabel, fmtDate, type RankingRow, type OrgType } from '@/lib/lobbying';

export const revalidate = false; // A16: rebuilt only when its data changes (tags on every read), or on a deploy

export const metadata: Metadata = {
  title: { absolute: 'Lobbying: who meets UK ministers and who pays lobbyists' },
  description:
    "Which companies, trade bodies, unions and charities meet UK government ministers most often, and which consultant lobbying firms act for which clients.",
  alternates: { canonical: '/lobbying' },
};

const INK = '#14100d';
const INK_SOFT = '#14100d';
const INK_HAIRLINE = 'rgba(20,16,13,0.2)';
const ACCENT = '#7a1612';
const SERIF = 'var(--font-special-elite), monospace';
const MONO = 'var(--font-special-elite), monospace';
const TOP = 30;

// "All" leaves out public bodies (government talking to itself) and media (mostly
// interviews); both have their own tabs.
const TABS: { key: string; label: string; types: OrgType[] | null }[] = [
  { key: 'all', label: 'All', types: null },
  { key: 'company', label: 'Companies', types: ['company'] },
  { key: 'trade_body', label: 'Trade bodies', types: ['trade_body'] },
  { key: 'union', label: 'Unions', types: ['union'] },
  { key: 'charity', label: 'Charities', types: ['charity'] },
  { key: 'campaign', label: 'Campaigns', types: ['campaign'] },
  { key: 'think_tank', label: 'Think tanks', types: ['think_tank'] },
  { key: 'professional_body', label: 'Professional bodies', types: ['professional_body'] },
  { key: 'academic', label: 'Universities', types: ['academic'] },
  { key: 'public_body', label: 'Public bodies', types: ['public_body'] },
  { key: 'media', label: 'Media', types: ['media'] },
];

function topFor(rows: RankingRow[], types: OrgType[] | null, period: '12m' | 'all') {
  const pick = (r: RankingRow) => (period === '12m' ? r.meetings_12m : r.meetings_all);
  return rows
    .filter((r) => (types ? types.includes(r.org_type) : r.org_type !== 'public_body' && r.org_type !== 'media'))
    .filter((r) => pick(r) > 0)
    .sort((a, b) => pick(b) - pick(a) || a.name.localeCompare(b.name))
    .slice(0, TOP)
    .map((r) => ({
      slug: r.slug,
      name: r.name,
      orgType: r.org_type,
      meetings: pick(r),
      ministers: period === '12m' ? r.ministers_12m : r.ministers_all,
      lobbyingFirms: r.lobbying_firms,
    }));
}

export default async function LobbyingPage() {
  await noVercelSave();
  const [rankings, summary] = await Promise.all([getRankings(), getSummary()]);
  const latestQuarter = summary?.orcl_last_quarter || null;
  const firms = latestQuarter ? await getFirmsForQuarter(latestQuarter) : [];

  const tabs: RankingTab[] = TABS.map((t) => ({
    key: t.key,
    label: t.label,
    last12: topFor(rankings, t.types, '12m'),
    sinceStart: topFor(rankings, t.types, 'all'),
  })).filter((t) => t.sinceStart.length > 0);

  const ranked = rankings.filter((r) => r.meetings_all > 0).length;
  const both = rankings.filter((r) => r.meetings_all > 0 && r.lobbying_firms > 0).length;
  const matchedShare = summary && summary.mentions - summary.mentions_excluded > 0
    ? Math.round((100 * summary.mentions_matched) / (summary.mentions - summary.mentions_excluded))
    : 0;
  // Meetings naming at least one matched organisation, of meetings naming any organisation that is not excluded
  // (owner's decision, 20 Oct 2026).
  const meetingShare = summary && summary.meetings_counted > 0
    ? Math.round((100 * summary.meetings_matched) / summary.meetings_counted)
    : 0;
  const since = fmtDate(summary?.first_meeting || null);

  return (
    <OpenGovShell>
      <BackLink
        fallbackHref="/"
        label="← Back"
        className="no-hover-scale"
        style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', marginTop: '-6%', marginBottom: '12px', color: INK, textDecoration: 'none', fontSize: 'clamp(18px, 2.2vw, 28px)', transform: 'rotate(-0.2deg)' }}
      />

      <article style={{ padding: 'clamp(15px, 2vw, 24px) 0', color: '#14100d', fontFamily: SERIF }}>
        <header style={{ borderTop: `1.5px solid ${INK}`, borderBottom: `1.5px solid ${INK}`, padding: '14px 12px', textAlign: 'center', marginBottom: '28px' }}>
          <div style={{ fontFamily: SERIF, fontSize: '15px', letterSpacing: '0.16em', fontVariant: 'small-caps', color: INK_SOFT, marginBottom: '4px' }}>
            Ministers’ meetings · Register of Consultant Lobbyists
          </div>
          <h1 style={{ fontFamily: SERIF, fontSize: 'clamp(28px, 3.4vw, 44px)', fontWeight: 500, letterSpacing: '0.005em', lineHeight: 1.18, margin: 0 }}>
            Lobbying
          </h1>
        </header>

        {/* T1-MOB batch 2 (Cowork 13 Nov 2026): on phones the introduction after its first sentence folds; from 768px the fold
            is not there and it reads as one paragraph, as before. */}
        <div style={{ fontFamily: MONO, fontSize: '15px', lineHeight: 1.75, margin: '0 auto 28px', maxWidth: '46em', color: INK }}>
          Who gets in the room with government ministers, and who pays professional lobbyists to
          speak for them.{' '}
          <SubFold label="Where the figures come from">
          Meetings come from the returns each department publishes; lobbying firms
          and their clients come from the statutory Register of Consultant Lobbyists. Choose an
          organisation to see every meeting and every lobbying firm it used.
          </SubFold>
        </div>

        {/* T1-MOB batch 2: under 480px each figure is one compact line, its label and number side by side (as on the
            secretariat pages); from 480px as before. */}
        <style dangerouslySetInnerHTML={{ __html: `@media ${phoneUpTo(479.98)} { .lb-stats { grid-template-columns: minmax(0, 1fr) !important; gap: 0 !important; } .lb-stat { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; padding: 8px 0 !important; } .lb-stat > p:first-child { margin: 0 !important; letter-spacing: 0.08em !important; } }` }} />
        <div className="lb-stats" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '12px', marginBottom: '32px' }}>
          <Stat label="Ministers’ meeting entries" value={(summary?.meeting_entries || 0).toLocaleString('en-GB')} />
          <Stat label="Organisations ranked" value={ranked.toLocaleString('en-GB')} />
          <Stat label="Lobbying firms on the register" value={(summary?.orcl_firms || 0).toLocaleString('en-GB')} />
        </div>

        <h2 style={sectionHead}>Who meets ministers most</h2>
        {summary && summary.meetings_counted > 0 && (
          <SubFold label="What the ranking covers">
          <p style={{ fontFamily: MONO, fontSize: '15px', color: INK, lineHeight: 1.6, margin: '-6px 0 14px', maxWidth: '46em' }}>
            Rankings cover the organisations matched, which appear in {meetingShare} per cent of meetings.
          </p>
          </SubFold>
        )}
        <LobbyRanking tabs={tabs} sinceLabel={since ? `Since ${since}` : 'All'} />
        {both > 0 && (
          <p style={{ fontFamily: MONO, fontSize: '15px', lineHeight: 1.7, color: INK, margin: '14px 0 0', maxWidth: '46em' }}>
            {both.toLocaleString('en-GB')} of the ranked organisations also appear as a client of a consultant lobbying firm.
          </p>
        )}

        <h2 style={{ ...sectionHead, marginTop: '44px' }}>Consultant lobbyists</h2>
        {/* Folded on phones (step 5, 10 Nov 2026; the page was 6,987px): the register note and the firms with most clients. */}
        <NoJsFold id="lb-firms-f" always tablets label={latestQuarter ? `Firms with the most clients, ${quarterLabel(latestQuarter)}` : 'About the register'}>
        <p style={{ fontFamily: MONO, fontSize: '15px', lineHeight: 1.7, color: INK, margin: '0 0 16px', maxWidth: '46em' }}>
          Firms that lobby ministers or permanent secretaries for a paying client must register and
          name their clients every quarter. Lobbyists employed directly by the organisation they
          lobby for, do not have to register.
        </p>
        {latestQuarter && firms.length > 0 && (
          <>
            <h3 style={{ fontFamily: MONO, fontSize: '15px', letterSpacing: '0.18em', textTransform: 'uppercase', color: INK, margin: '0 0 8px', fontWeight: 'bold' }}>
              Firms with the most clients, {quarterLabel(latestQuarter)}
            </h3>
            <ShowAll id="lb-firms" count={Math.min(firms.length, 15)} rows="> li">
            <ol style={{ listStyle: 'none', padding: 0, margin: '0 0 28px', borderTop: `1px solid ${INK_HAIRLINE}`, maxWidth: '46em' }}>
              {firms.slice(0, 15).map((f, i) => (
                <li key={f.firm} style={{ display: 'flex', gap: '12px', alignItems: 'baseline', padding: '8px 2px', borderBottom: `1px solid ${INK_HAIRLINE}`, fontFamily: SERIF, fontSize: '16px', color: INK }}>
                  <span style={{ width: '2em', flex: '0 0 auto', fontVariantNumeric: 'tabular-nums' }}>{i + 1}</span>
                  <span style={{ flex: '1 1 auto', minWidth: 0, overflowWrap: 'anywhere' }}>{f.firm}</span>
                  <span style={{ flex: '0 0 auto', fontVariantNumeric: 'tabular-nums', fontWeight: 700 }}>{f.clients} client{f.clients === 1 ? '' : 's'}</span>
                </li>
              ))}
            </ol>
            </ShowAll>
          </>
        )}
        </NoJsFold>
        <ClientSearch />

        <section style={{ marginTop: '40px', borderTop: `1px solid ${INK_HAIRLINE}`, paddingTop: '20px', fontFamily: MONO, fontSize: '15px', color: INK, lineHeight: 1.7, maxWidth: '46em' }}>
          {/* T1-MOB batch 2: folds on tablets too (/lobbying was 3,015px at 768). */}
          <SubFold tablets label="How this is counted">
          <strong>How this is counted.</strong> A meeting is one entry in a minister’s published
          return, so a meeting with two ministers counts once for each, as the government publishes
          it. Organisations are counted only when their name matches a spelling checked by hand,
          GOV.UK’s official list of public bodies or the name of a council; people’s names, job titles,
          generic entries (“various stakeholders”) and names that could mean more than one organisation
          are left out of the rankings but kept in the meeting records.{summary ? ` ${matchedShare} per cent of the ${(summary.mentions - summary.mentions_excluded).toLocaleString('en-GB')} organisation names in the meeting returns are matched${summary.meetings_counted > 0 ? `, and a matched organisation is named in ${meetingShare} per cent of meetings` : ''}; the rest are still to be checked, so less frequent visitors may be missing from the rankings.` : ''}{' '}
          Departments publish their returns months after the meetings, so the most recent months
          are incomplete. The lobbyist register covers {summary ? registerSpan(summary.orcl_first_quarter, summary.orcl_last_quarter) : 'recent quarters'}.
          Sources: GOV.UK ministers’ meetings transparency returns and the Registrar of Consultant
          Lobbyists quarterly returns, both under the Open Government Licence v3.0.
          </SubFold>
        </section>
        {/* Every organisation, A to Z (Cowork ENTRY 536 item 2): the rankings show 30; this reaches every lobbying page. */}
        <p style={{ fontSize: '16px', margin: '16px 0' }}>
          <Link href="/lobbying/a-z" style={{ display: 'inline-flex', alignItems: 'center', minHeight: '44px', color: '#7a1612', textDecoration: 'underline', textUnderlineOffset: '3px' }}>Every organisation, A to Z</Link>
        </p>
        {/* T1-MOB batch 2: on phones the two dates fold together; from 768px as before. */}
        <SubFold label="When the figures were updated">
        <LastUpdated sourceKey="lobbying_meetings" />
        <LastUpdated sourceKey="consultant_lobbyists" />
        </SubFold>
        {/* Cowork ENTRY 410 (owner, 20 Nov 2026): the source the date line named, in a Sources fold. */}
        <PageSources sources={[
          { label: 'GOV.UK, ministers\u2019 meetings transparency returns', href: 'https://www.gov.uk/government/collections/ministers-transparency-publications' },
          { label: 'Registrar of Consultant Lobbyists, quarterly returns', href: 'https://registrarofconsultantlobbyists.org.uk/' },
        ]} />
      </article>
    </OpenGovShell>
  );
}

// "2024-04-01", "2026-04-01" -> "April 2024 to June 2026".
function registerSpan(first: string | null, last: string | null): string {
  const a = quarterLabel(first).split(' to ');
  const b = quarterLabel(last).split(' to ');
  if (a.length < 2 || b.length < 2) return 'recent quarters';
  return `${a[0]} ${a[1].split(' ').pop()} to ${b[1]}`;
}

const sectionHead: CSSProperties = {
  fontFamily: MONO, fontSize: '15px', letterSpacing: '0.22em', textTransform: 'uppercase', color: ACCENT, fontWeight: 'bold', margin: '0 0 14px',
};

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="lb-stat" style={{ borderTop: `2px solid ${INK}`, padding: '10px 0 4px' }}>
      <p style={{ fontSize: '15px', textTransform: 'uppercase', letterSpacing: '0.22em', color: INK_SOFT, margin: '0 0 6px', fontWeight: 'bold', fontFamily: MONO }}>{label}</p>
      <p style={{ fontSize: 'clamp(18px, 2vw, 22px)', fontWeight: 700, letterSpacing: '-0.01em', color: INK, fontVariantNumeric: 'tabular-nums', margin: 0, lineHeight: 1.1, fontFamily: SERIF }}>{value}</p>
    </div>
  );
}
