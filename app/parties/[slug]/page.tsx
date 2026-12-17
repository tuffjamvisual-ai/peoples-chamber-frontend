// Per-party policy dossier — /parties/[slug]
//
// Renders inside OpenGovShell (folder background, masthead nav). Pulls
// the party row + its 11 themed policies from the `parties` and
// `party_policies` tables. For each theme: 2024 manifesto position +
// (optional) post-election shift, each with a source URL.
//
// Cross-reference back to /parties (the comparison grid) at the top.

import { noVercelSave, macOnlyParams } from '@/lib/vercel-no-save';
import { notFound } from 'next/navigation';
import { titleWithin } from '@/lib/seo-title';
import { supabase } from '@/lib/supabase';
import OpenGovShell from '../../components/OpenGovShell';
import PartySidebar from '../../components/PartySidebar';
import { SubFold } from '../../components/PhoneFolds';
import PhoneMore from '../../components/PhoneMore';
import Link from 'next/link';
import { THEME_TOPIC, partySecondJobs } from '@/lib/party-links';
import { PHONE } from '@/lib/breakpoints';

import BackLink from '@/app/components/BackLink';
import { cachedQuery } from '@/lib/tagged-read';
import { tableTags } from '@/lib/source-tags';
import { partyPoliciesShown } from '@/lib/party-policies';
import { notKeptHeading } from '@/lib/donation-kept';
import { readNotKeptRows } from '@/lib/donation-not-kept-rows';
import { fmtMoneyShort, exactPounds } from '@/lib/donation-money';
import { loadDonorDisplayOverrides } from '@/lib/donor-display-overrides-load';
export const revalidate = false; // A16: rebuilt only when its data changes (tags on every read), or on a deploy

async function staticParams() {
  const { data, error } = await cachedQuery(['q:app/parties/[slug]/page.tsx:8dd3758443'], tableTags('parties'), () => supabase
    .from('parties')
    .select('slug')
    .limit(20));
  if (error || !data?.length) throw new Error(`generateStaticParams parties: ${error?.message || 'zero rows'}`);
  const slugs = data.map((r) => String(r.slug)).filter(Boolean);
  if (!slugs.length) throw new Error('generateStaticParams parties: zero usable values');
  return slugs.map((slug) => ({ slug }));
}

const INK = '#14100d';
const CREAM = '#ebe5d8';

type Party = {
  slug: string;
  name: string;
  party_colour: string | null;
  website: string | null;
  founded_year: number | null;
  brief: string | null;
  critique: string | null;
  mp_party_string: string | null;
  recipient_name: string | null;
};

type Policy = {
  theme: string;
  theme_order: number;
  position_label: string;
  manifesto_position: string;
  manifesto_source: string | null;
  current_shift: string | null;
  shift_source: string | null;
  last_verified: string | null;
};

async function getPartyAndPolicies(slug: string): Promise<{
  party: Party | null;
  policies: Policy[];
  mpCount: number;
  donationsTotal: number;
  notKept: { count: number; total: number };
}> {
  const [{ data: partyRow, error: partyErr }, { data: policyRows, error: policyErr }] = await Promise.all([
    cachedQuery(['q:app/parties/[slug]/page.tsx:6cfe9f888e', JSON.stringify([slug])], tableTags('parties'), () => supabase
      .from('parties')
      .select('slug, name, party_colour, website, founded_year, brief, critique, mp_party_string, recipient_name')
      .eq('slug', slug)
      .maybeSingle()),
    cachedQuery(['q:app/parties/[slug]/page.tsx:a405081369', JSON.stringify([slug])], tableTags('party_policies'), () => supabase
      .from('party_policies')
      .select('theme, theme_order, position_label, manifesto_position, manifesto_source, current_shift, shift_source, last_verified')
      .eq('party_slug', slug)
      .order('theme_order', { ascending: true })),
  ]);

  // A failed read throws (owner's approval, 21 Oct 2026); before, it fell through to "no party" and a cached 404.
  if (partyErr) throw new Error(`parties ${slug}: ${partyErr.message}`);
  if (policyErr) throw new Error(`party_policies ${slug}: ${policyErr.message}`);
  if (!partyRow) return { party: null, policies: [], mpCount: 0, donationsTotal: 0, notKept: { count: 0, total: 0 } };

  const party = partyRow as Party;
  // PP-HIDE (ENTRY 235): a party's policy texts reach the page only while lib/party-policies.ts lists it.
  // A theme with neither a position nor a shift is left out; a position may be empty where the party has published none
  // (party_policies.manifesto_position is NOT NULL, so 'none' is stored as '', ENTRY 249 and 250).
  const policies = partyPoliciesShown(slug) ? ((policyRows || []) as Policy[]).filter((p) => p.manifesto_position?.trim() || p.current_shift?.trim()) : [];

  // MP count uses the EXACT mps.party string the party row points at,
  // plus the Labour (Co-op) merge for Labour. Falls back to 0 if no
  // mapping is set (Independent, Speaker).
  let mpCount = 0;
  if (party.mp_party_string) {
    const variants =
      party.slug === 'labour'
        ? ['Labour', 'Labour (Co-op)', 'Labour and Co-operative']
        : [party.mp_party_string];
    const { count, error: countErr } = await cachedQuery(['q:app/parties/[slug]/page.tsx:c96827edad', JSON.stringify([variants])], tableTags('mps'), () => supabase
      .from('mps')
      .select('member_id', { count: 'exact', head: true })
      .in('party', variants));
    if (countErr) throw new Error(`mps count ${slug}: ${countErr.message}`);
    mpCount = count || 0;
  }

  // Donations total uses the exact EC recipient_name on political_donations. Sums all-time; the page line below
  // labels it. Summed in the database (party_donations_total, migration 2026-10-21b): the earlier read returned at
  // most 1,000 rows, so parties with more donations than that showed a partial total.
  let donationsTotal = 0;
  let notKept = { count: 0, total: 0 };
  if (party.recipient_name) {
    const recipient = party.recipient_name;
    const { data: total, error: totalErr } = await cachedQuery(['q:app/parties/[slug]/page.tsx:6d4e1eae22', JSON.stringify([recipient])], tableTags('political_donations'), () => supabase.rpc('party_donations_total', { p_recipient_name: recipient }));
    if (totalErr) throw new Error(`party_donations_total: ${totalErr.message}`);
    // ENTRY 1425 (owner approved): party_donations_total sums every row, including donations the party did not keep
    // (lib/donation-kept.ts). The database function is left as it is; the not kept rows for this recipient (a few at
    // most, 495 across the whole register on 17 Dec 2026; lib/donation-not-kept-rows.ts) are taken off here, and shown
    // on their own line.
    const list = (await readNotKeptRows()).filter((r) => r.recipient_name === recipient);
    notKept = { count: list.length, total: list.reduce((s, r) => s + (Number(r.amount) || 0), 0) };
    donationsTotal = (Number(total) || 0) - notKept.total;
  }

  return { party, policies, mpCount, donationsTotal, notKept };
}

// '£12k', '£1.5m'; exact under £10,000 (ENTRY 1425, lib/donation-money.ts).
const fmtMoney = fmtMoneyShort;

// Strip the protocol + trailing slash for source display labels — we
// want a readable host name under the policy block rather than the
// full URL, which would wrap and clutter the dossier.
function sourceLabel(url: string): string {
  try {
    const u = new URL(url);
    return u.hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  await loadDonorDisplayOverrides(); // ENTRY 1425a: private donor display list
  await noVercelSave();
  const { slug } = await params;
  const { data: party, error: partyErr2 } = await cachedQuery(['q:app/parties/[slug]/page.tsx:e73e5db871', JSON.stringify([slug])], tableTags('parties'), () => supabase.from('parties').select('name').eq('slug', slug).maybeSingle());
  if (partyErr2 && partyErr2.code !== 'PGRST116') throw new Error(`/parties/[slug] parties: ${partyErr2.message}`);
  // No party has this address: a real 404 with noindex, as /mps/99999999 (T1-DONOR404, owner approved 12 Nov 2026).
  if (!party) notFound();
  const name = party.name || 'Party';
  return {
    title: titleWithin(`${name}, Policies`),
    description: `${name}'s 2024 General Election manifesto positions across 11 themes, with post-election shifts tracked.`,
    alternates: { canonical: `/parties/${slug}` },
  };
}

export default async function PartyDossier({ params }: { params: Promise<{ slug: string }> }) {
  await loadDonorDisplayOverrides(); // ENTRY 1425a: private donor display list
  await noVercelSave();
  const { slug } = await params;
  const { party, policies, mpCount, donationsTotal, notKept } = await getPartyAndPolicies(slug);
  const secondJobs = party ? await partySecondJobs(party.mp_party_string) : null;

  // No party has this address: a real 404 with noindex, as /mps/99999999 (T1-DONOR404, owner approved 12 Nov 2026).
  if (!party) notFound();

  const accent = party.party_colour || '#7697a2';

  return (
    <OpenGovShell pageStamp="Parties">
      <BackLink fallbackHref="/parties/manifestos" />

      {/* Header: name + colour bar. The FOUNDED / COMMONS MPS /
          DONATIONS / WEBSITE metrics row was removed 2026-06-03 per
          user request — critique leads directly under the colour bar. */}
      {/* Phones (UX3b, 10 Nov 2026): smaller margins round the party's header (5% of the width was 42px on a sideways phone), so
          the page's content starts on the first screen (A6). */}
      <style>{`@media ${PHONE} { .pt-head { margin-top: 12px !important; margin-bottom: 12px !important; } }`}</style>
      {/* While the policy texts are hidden (PP-HIDE) the party's header is the page's main action for A6 (the policy blocks
          carry it when shown). */}
      <div className="pt-head" data-main-action={partyPoliciesShown(party.slug) ? undefined : ''} style={{ marginTop: '5%', marginBottom: '5%' }}>
        <h1
          style={{
            fontSize: 'clamp(28px, 4.6vw, 60px)',
            fontWeight: 'bold',
            letterSpacing: '-0.02em',
            lineHeight: 1.05,
            margin: '0 0 12px',
          }}
        >
          {party.name}
        </h1>
        <div
          aria-hidden
          style={{
            height: '8px',
            background: accent,
            width: '40%',
            borderRadius: '2px',
          }}
        />
        {party.recipient_name && (
          <div style={{ marginTop: '14px', fontFamily: 'var(--font-special-elite), monospace', fontSize: '15px' }}>
            {/* The Money tab is the link to the detail (T1-5x: one link per destination). */}
            {fmtMoney(donationsTotal)} lifetime declared donations{donationsTotal >= 10_000 ? ' (rounded)' : ''}
            {/* ENTRY 1425: donations the party did not keep, not in the total above. */}
            {notKept.count > 0 && (
              <div style={{ marginTop: '4px' }}>
                {notKeptHeading(true)}: {notKept.count.toLocaleString('en-GB')} {notKept.count === 1 ? 'donation' : 'donations'}, {exactPounds(notKept.total)}, not counted above
              </div>
            )}
          </div>
        )}
        {secondJobs && (
          <div style={{ marginTop: '6px', fontFamily: 'var(--font-special-elite), monospace', fontSize: '15px' }}>
            <Link href={`/second-jobs/${secondJobs.slug}`} style={{ color: INK, textDecoration: 'underline', textUnderlineOffset: '3px' }}>{secondJobs.count} {party.name} MP{secondJobs.count === 1 ? ' has' : 's have'} paid roles outside Parliament →</Link>
          </div>
        )}
      </div>

      <PartySidebar party={party} active="manifesto">

      {/* The People's critique/verdict lives only on the /bio tab now —
          removed here 2026-06-10 to stop it duplicating across the
          Manifesto vs Record and People's verdict pages. */}

      {/* The 11 themed policy blocks. Each block: theme label, 2024
          manifesto position, source, optional post-election shift in a
          coloured callout, shift source. */}
      {/* PP-HIDE (owner approved 17 Nov 2026, ENTRY 235): while a party's texts are hidden, nothing is shown here (no
          placeholder). */}
      {partyPoliciesShown(party.slug) && (
      <div data-main-action>
        {policies.length === 0 && (
          <p style={{ fontFamily: 'var(--font-special-elite), monospace', fontSize: '16px' }}>
            Policy positions not yet researched for this party. Coming soon.
          </p>
        )}
        {/* L7 (owner, 16 Nov 2026, ENTRY 155): on phones and tablets up to 1,023px the policy blocks open with 3, then "Show N
            more" adds 10, with "Show fewer" (PhoneMore; with JavaScript off every block shows). Desktop unchanged. */}
        <div id="party-policies">
        {policies.map((p) => (
          <section
            key={p.theme}
            id={p.theme.toLowerCase().replace(/\s+/g, '-')}
            style={{ scrollMarginTop: '32px', marginBottom: '36px' }}
          >
            <h2
              style={{
                fontSize: 'clamp(20px, 2.6vw, 32px)',
                fontWeight: 'bold',
                letterSpacing: '-0.01em',
                margin: '0 0 4px 0',
                borderBottom: `2px solid ${accent}`,
                paddingBottom: '6px',
                display: 'inline-block',
              }}
            >
              {p.theme}
            </h2>
            {/* Phones (step 5, 10 Nov 2026; the page was 8,272px): each theme's manifesto position and shift folded under its
                heading. From 640px up, as before. */}
            <SubFold label={!p.manifesto_position?.trim() ? 'Since 2024' : p.current_shift ? 'Manifesto and shift since 2024' : 'Manifesto position'} tablets>
            <div
              style={{
                fontFamily: 'var(--font-special-elite), monospace',
                fontSize: 'clamp(15px, 1.7vw, 19px)',
                lineHeight: 1.65,
                marginTop: '12px',
                color: INK,
              }}
            >
              {p.manifesto_position?.trim() && (<>
              <div style={{ marginBottom: '8px' }}>
                <span style={{ fontSize: 'max(15px, 0.85em)', letterSpacing: '0.04em' }}>
                  {p.position_label || '2024 MANIFESTO'}
                </span>
              </div>
              <p style={{ margin: 0 }}>{p.manifesto_position}</p>
              </>)}

              {p.current_shift && (
                <div
                  style={{
                    marginTop: '16px',
                    padding: '4px 0 4px 16px',
                    borderLeft: `4px solid ${accent}`,
                  }}
                >
                  <div style={{ marginBottom: '6px' }}>
                    <span style={{ fontSize: 'max(15px, 0.85em)', letterSpacing: '0.04em' }}>
                      SHIFT SINCE 2024
                    </span>
                  </div>
                  <p style={{ margin: 0 }}>{p.current_shift}</p>
                </div>
              )}
              {THEME_TOPIC[p.theme] && (
                <p style={{ margin: '12px 0 0', fontSize: '15px' }}>
                  <Link href={`/topics/${THEME_TOPIC[p.theme].slug}`} style={{ color: INK, textDecoration: 'underline', textUnderlineOffset: '3px' }}>Everything on {THEME_TOPIC[p.theme].title}: votes, bills, departments and reporting →</Link>
                </p>
              )}
            </div>
            </SubFold>
          </section>
        ))}
        </div>
        <PhoneMore selector="#party-policies" total={policies.length} />
      </div>
      )}

      </PartySidebar>

    </OpenGovShell>
  );
}

// ENTRY 874 (2): no generateStaticParams on Vercel (lib/vercel-no-save.ts macOnlyParams), so the page renders per request there.
export const generateStaticParams = macOnlyParams(staticParams);
