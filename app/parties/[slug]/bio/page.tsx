// Per-party bio — /parties/[slug]/bio
//
// Pure "People's Verdict" page: party header + colour bar + the
// long-form critique. No 11-theme policy grid (that stays at
// /parties/[slug]). This is what the nav-bar PARTIES dropdown
// points at, so users arriving from the dropdown land on the
// editorial assessment rather than a manifesto grid.
//
// Cross-links: back to /parties (comparison) and through to
// /parties/[slug] for the detailed manifesto-vs-record breakdown.

import { supabase } from '@/lib/supabase';
import OpenGovShell from '../../../components/OpenGovShell';
import PartySidebar from '../../../components/PartySidebar';
import { type EvidencePanelProps } from '../../../components/EvidencePanel';
import { partyDescription } from '@/lib/page-descriptions';
import { wholeSentences } from '@/lib/meta-description';
import { namedTitle } from '@/lib/seo-title';
import { PHONE } from '@/lib/breakpoints';

import BackLink from '@/app/components/BackLink';
import { redirect } from 'next/navigation';
import { partyVerdictShown } from '@/lib/party-verdict';
import { cachedQuery } from '@/lib/tagged-read';
import { tableTags } from '@/lib/source-tags';
import { noVercelSave, macOnlyParams } from '@/lib/vercel-no-save';
export const revalidate = false; // A16: rebuilt only when its data changes (tags on every read), or on a deploy

async function staticParams() {
  const { data, error } = await cachedQuery(['q:app/parties/[slug]/bio/page.tsx:8dd3758443'], tableTags('parties'), () => supabase
    .from('parties')
    .select('slug')
    .limit(20));
  if (error || !data?.length) throw new Error(`generateStaticParams parties (bio): ${error?.message || 'zero rows'}`);
  const slugs = data.map((r) => String(r.slug)).filter(Boolean);
  if (!slugs.length) throw new Error('generateStaticParams parties/bio: zero usable values');
  return slugs.map((slug) => ({ slug }));
}

const INK = '#14100d';

type Party = {
  slug: string;
  name: string;
  party_colour: string | null;
  critique: string | null;
  mp_party_string: string | null;
  evidence: EvidencePanelProps | null;
};

async function getPartyBio(slug: string): Promise<Party | null> {
  const { data: partyRow, error } = await cachedQuery(['q:app/parties/[slug]/bio/page.tsx:b875405684', JSON.stringify([slug])], tableTags('parties'), () => supabase
    .from('parties')
    .select('slug, name, party_colour, critique, mp_party_string, evidence')
    .eq('slug', slug)
    .maybeSingle());
  // A failed read throws (owner's approval, 21 Oct 2026) rather than showing "Party not found".
  if (error) throw new Error(`parties ${slug}: ${error.message}`);
  return (partyRow as Party | null) || null;
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  await noVercelSave();
  const { slug } = await params;
  const { data: party, error: partyErr } = await cachedQuery(['q:app/parties/[slug]/bio/page.tsx:f1f49ceae1', JSON.stringify([slug])], tableTags('parties'), () => supabase.from('parties').select('name, critique').eq('slug', slug).maybeSingle());
  if (partyErr && partyErr.code !== 'PGRST116') throw new Error(`/parties/[slug]/bio parties: ${partyErr.message}`);
  const name = party?.name || 'Party';
  // Title and description (owner, 7 Nov 2026, L4): "<Party>: <what the page covers>", the longest that fits in 60
  // characters; the description leads with the page's own first fact (the first sentence of its verdict text), then the
  // template sentence, in whole sentences.
  const firstFact = ((party?.critique as string | null) ?? '').split(/\n\n+/)[0]?.replace(/\s+/g, ' ').trim().match(/^.+?[.!?](?=\s|$)/)?.[0] ?? null;
  return {
    title: party ? namedTitle(name, (n) => [`${n}: promises, record, donations and MPs`, `${n}: promises, record and donations`, `${n}: record and donations`, n]) : name,
    // A first sentence over 160 characters would be cut, so the template sentence stands alone instead.
    description: wholeSentences([firstFact && firstFact.length <= 160 ? firstFact : null, partyDescription(name)]),
    alternates: { canonical: `/parties/${slug}/bio` },
  };
}

export default async function PartyBio({ params }: { params: Promise<{ slug: string }> }) {
  await noVercelSave();
  const { slug } = await params;
  // The verdict is hidden (T1-VERD, owner 12 Nov 2026), its text still stored: the page opens on the party's first page,
  // Manifesto vs Record. A temporary redirect, so the page can come back.
  if (!partyVerdictShown(slug)) redirect(`/parties/${slug}`);
  const party = await getPartyBio(slug);

  if (!party) {
    return (
      <OpenGovShell pageStamp="Parties">
        <p style={{ fontSize: '18px', lineHeight: 1.7 }}>Party not found.</p>
      </OpenGovShell>
    );
  }

  const accent = party.party_colour || '#7697a2';

  return (
    <OpenGovShell pageStamp="Parties">
      <BackLink fallbackHref="/parties/manifestos" />

      {/* Header: name + colour bar. The FOUNDED / COMMONS MPS /
          DONATIONS / WEBSITE metrics row was removed 2026-06-03 per
          user request — the bio leads directly under the colour bar. */}
      {/* Phones (UX3b, 10 Nov 2026): smaller margins round the party's header (5% of the width was 42px on a sideways phone), so
          the page's content starts on the first screen (A6). */}
      <style>{`@media ${PHONE} { .pt-head { margin-top: 12px !important; margin-bottom: 12px !important; } }`}</style>
      <div className="pt-head" style={{ marginTop: '5%', marginBottom: '5%' }}>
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
      </div>

      {/* Two-column body: sidebar nav (col-span-1) + critique
          (col-span-3), mirroring the MP dossier layout in
          MagazineProfileSections. The sidebar is scaffolding for
          future content — BIO is active, the rest link out to
          related routes. Add more items to the SIDEBAR array as
          the parties surface grows. */}
      <PartySidebar party={party} active="bio">
        <div>
          {/* People's critique — sharp ~550-word assessment in MP-bio
              style. Renders as blank-line-separated paragraphs in the
              body-prose typewriter face (Special Elite). The eyebrow
              label was removed 2026-06-03 per user request. */}
          {party.critique ? (
            <section data-main-action style={{ marginBottom: '40px' }}>
              {/* The verdict is article text: never folded, and not counted in the phone length (QA2d; T1-6, 11 Nov 2026). */}
              <div
                data-article-body=""
                style={{
                  fontFamily: 'var(--font-special-elite), monospace',
                  fontSize: 'clamp(16px, 1.6vw, 18px)',
                  lineHeight: 1.7,
                  color: INK,
                  maxWidth: '74ch',
                }}
              >
                {party.critique
                  .split(/\n\n+/)
                  .map((p) => p.trim())
                  .filter(Boolean)
                  .map((p, i) => (
                    <p key={i} style={{ margin: '0 0 1em 0' }}>
                      {p}
                    </p>
                  ))}
              </div>
            </section>
          ) : (
            <p
              style={{
                fontFamily: 'var(--font-special-elite), monospace',
                fontSize: '16px',
                marginBottom: '40px',
              }}
            >
              People&apos;s verdict not yet written for this party.
            </p>
          )}

          {/* T1-5x (owner, 10 Nov 2026): no cross link or Read next here; both only repeated the party's own tabs. */}
        </div>
      </PartySidebar>

    </OpenGovShell>
  );
}

// ENTRY 1084 C5: no generateStaticParams on Vercel (lib/vercel-no-save.ts macOnlyParams), so the page renders per request there.
export const generateStaticParams = macOnlyParams(staticParams);
