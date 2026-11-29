// Cross-comparison grid — /parties/manifestos (moved from /parties on 25 Oct 2026, report 64; /parties is now the
// parties index)
//
// Parties as columns, the 11 themes as rows. Each cell shows a short
// extract of the manifesto position and a small dot if there has been
// a post-election shift. The full text lives behind a click into
// /parties/[slug], which is the per-party dossier.
//
// Parties without policy rows yet (currently 14 of 17) still get a
// column with "Coming soon" so the index reflects the full set.

import { noVercelSave } from '@/lib/vercel-no-save';
import type { Metadata } from 'next';
import { supabase } from '@/lib/supabase';
import OpenGovShell from '../../components/OpenGovShell';
import ArchiveLink from '../../components/ArchiveLink';
import BackLink from '../../components/BackLink';
import ManifestoPicker, { type ThemeRow } from './ManifestoPicker';
import { phoneUpTo } from '@/lib/breakpoints';
import { cachedQuery } from '@/lib/tagged-read';
import { tableTags } from '@/lib/source-tags';
import { partyPoliciesShown, anyPartyPoliciesShown } from '@/lib/party-policies';

export const revalidate = false; // A16: rebuilt only when its data changes (tags on every read), or on a deploy

const INK = '#14100d';
const INK_SOFT = '#14100d';
const INK_HAIRLINE = 'rgba(20,16,13,0.2)';
const PARCHMENT_CREAM = '#efe6d2';
const ACCENT = '#7a1612';
const SERIF = 'var(--font-special-elite), monospace';
const MONO = 'var(--font-special-elite), monospace';

export const metadata: Metadata = {
  title: { absolute: 'UK Party Manifestos 2024, Side by Side Policy Comparison' },
  description:
    "Compare the 2024 General Election manifestos of Labour, Conservative, Reform, Lib Dem, SNP, Green and 9 other parties across 11 policy themes.",
  alternates: { canonical: '/parties/manifestos' },
};

// The canonical theme order. Mirrored in /parties/[slug] via
// party_policies.theme_order so the rows match in both views.
const THEMES = [
  'Economy & Tax',
  'NHS & Health',
  'Immigration & Asylum',
  'Education',
  'Climate & Energy',
  'Housing',
  'Welfare & Work',
  'Crime & Justice',
  'Defence & Foreign Policy',
  'Europe',
  'Constitution & Devolution',
];

type Party = { slug: string; name: string; party_colour: string | null; founded_year: number | null };
type Policy = {
  party_slug: string;
  theme: string;
  manifesto_position: string;
  current_shift: string | null;
};

// mps.party stores the display string Parliament publishes, which
// doesn't always match parties.name on this site (Lib Dem singular vs
// plural, SDLP vs Social Democratic & Labour Party, etc.). Map by
// hand so MP counts roll up to the right parties.slug. 'Labour' and
// 'Labour (Co-op)' both count toward the Labour bench.
const MP_PARTY_TO_SLUG: Record<string, string> = {
  'Labour': 'labour',
  'Labour (Co-op)': 'labour',
  'Conservative': 'conservative',
  'Liberal Democrat': 'liberal-democrats',
  'Liberal Democrats': 'liberal-democrats',
  'Reform UK': 'reform-uk',
  'Green Party': 'green',
  'Scottish National Party': 'snp',
  'Plaid Cymru': 'plaid-cymru',
  'Sinn Féin': 'sinn-fein',
  'Sinn Fein': 'sinn-fein',
  'Democratic Unionist Party': 'dup',
  'Ulster Unionist Party': 'uup',
  'Social Democratic & Labour Party': 'sdlp',
  'Alliance': 'alliance',
  'Alliance Party': 'alliance',
  'Traditional Unionist Voice': 'tuv',
  'Restore Britain': 'restore-britain',
  'Your Party': 'your-party',
};

async function getAll(): Promise<{ parties: Party[]; byParty: Record<string, Record<string, Policy>>; mpCounts: Record<string, number> }> {
  const [{ data: partyRows, error: partyRowsErr }, { data: policyRows, error: policyRowsErr }, { data: mpRows, error: mpRowsErr }] = await Promise.all([
    cachedQuery(['q:app/parties/manifestos/page.tsx:017356bc38'], tableTags('parties'), () => supabase
      .from('parties')
      .select('slug, name, party_colour, founded_year')
      // Drop Speaker + Independents from the comparison grid — they
      // are not parties with manifestos.
      .not('slug', 'in', '(speaker,independent)')
      .order('name')),
    cachedQuery(['q:app/parties/manifestos/page.tsx:a6e2f1cf78'], tableTags('party_policies'), () => supabase
      .from('party_policies')
      .select('party_slug, theme, manifesto_position, current_shift')),
    cachedQuery(['q:app/parties/manifestos/page.tsx:b4cde23639'], tableTags('mps'), () => supabase
      .from('mps')
      .select('party')
      .eq('current_member', true)),
  ]);
  // A failed read throws (owner's approval, 21 Oct 2026), so the last good version stays up.
  for (const e of [partyRowsErr, policyRowsErr, mpRowsErr]) if (e && e.code !== 'PGRST116') throw new Error(`/parties (parties, party_policies, mps): ${e.message}`);

  const parties = (partyRows || []) as Party[];

  // Roll MP party labels up to parties.slug counts.
  const mpCounts: Record<string, number> = {};
  for (const row of (mpRows || []) as { party: string | null }[]) {
    if (!row.party) continue;
    const slug = MP_PARTY_TO_SLUG[row.party];
    if (!slug) continue;
    mpCounts[slug] = (mpCounts[slug] || 0) + 1;
  }

  // Sort by MP count desc — biggest benches first. Parties with zero
  // MPs (typically the placeholder / minor-party columns) tie on count
  // and fall back to alphabetical so the order is at least stable.
  parties.sort((a, b) => {
    const ac = mpCounts[a.slug] || 0;
    const bc = mpCounts[b.slug] || 0;
    if (ac !== bc) return bc - ac;
    return a.name.localeCompare(b.name);
  });

  const byParty: Record<string, Record<string, Policy>> = {};
  // PP-HIDE (owner approved 17 Nov 2026, ENTRY 235): only the parties lib/party-policies.ts lists; no other text reaches
  // the page, the picker included.
  for (const r of (policyRows || []) as Policy[]) {
    if (!partyPoliciesShown(r.party_slug)) continue;
    // No published position for a theme ('' in the NOT NULL column): no cell, shown as 'No published position'.
    if (!r.manifesto_position?.trim()) continue;
    (byParty[r.party_slug] ||= {})[r.theme] = r;
  }
  return { parties, byParty, mpCounts };
}

// Cell extract: first sentence so the row fits without wrapping into an unreadable wall.
// Full text on the dossier. A sentence ends at . ! or ? followed by a space or the end of
// the text, so a decimal point never ends it: the old rule cut "1.5 million homes" to
// "Labour pledged 1." (ChatGPT audit, 15 Oct 2026). Long sentences are cut at a word boundary.
function extract(text: string): string {
  const t = text.trim();
  const m = t.match(/^[\s\S]*?(?<!\b(?:Mr|Mrs|Ms|Dr|St|No|e\.g|i\.e|etc))[.!?](?=\s|$)/);
  const s = m ? m[0] : t;
  if (s.length <= 180) return s;
  const cut = s.slice(0, 178);
  return cut.slice(0, cut.lastIndexOf(' ') > 120 ? cut.lastIndexOf(' ') : 178).replace(/[,;:\s]+$/, '') + '…';
}

function PickerIfAny({ themes, children }: { themes: ThemeRow[]; children: React.ReactNode }) {
  return anyPartyPoliciesShown() ? <ManifestoPicker themes={themes}>{children}</ManifestoPicker> : <>{children}</>;
}

export default async function PartiesIndex() {
  await noVercelSave();
  const { parties, byParty, mpCounts } = await getAll();
  // Phones: every party's position on each theme, for "Compare by policy" (ManifestoPicker.tsx).
  const themeRows: ThemeRow[] = THEMES.map((theme) => ({
    theme,
    href: `#${encodeURIComponent(theme.toLowerCase().replace(/\s+/g, '-'))}`,
    positions: parties.filter((p) => partyPoliciesShown(p.slug)).map((p) => {
      const cell = byParty[p.slug]?.[theme];
      return { slug: p.slug, name: p.name, colour: p.party_colour || '#7697a2', text: cell ? extract(cell.manifesto_position) : null, shifted: !!cell?.current_shift };
    }),
  }));

  return (
    <OpenGovShell pageStamp="Parties">
      <BackLink
        fallbackHref="/parties"
        label="← Back"
        className="no-hover-scale"
        style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', marginTop: '-6%', marginBottom: '14px', color: '#14100d', textDecoration: 'none', transform: 'rotate(-0.2deg)' }}
      />
      {/* Same parchment article wrapper used by /bills/[id] and
          /bills/[id]/full so the parties index reads as part of the
          dossier line rather than a cream table dropped on top of it. */}
      {/* Content sits directly on the dossier folder (parchment paper removed). */}
      {/* Phones (UX2m, owner approved through Cowork, 10 Nov 2026): the policy selector straight after the title, with the colour
          key beside the results (ManifestoPicker); the introduction follows the comparison. CSS order, the same with
          JavaScript off. From 640px up, as before. */}
      {/* Phones and tablets (T1-GUARD): up to 1,023px, with the picker. */}
      <style>{`@media ${phoneUpTo(1023.98)} { .mf-flow { display: flex; flex-direction: column; } .mf-flow > header { margin-bottom: 12px !important; padding-bottom: 8px !important; } .mf-flow .mf-modes { margin-bottom: 8px; } .mf-flow > .mf-intro { order: 1; margin-top: 24px !important; } }`}</style>
      <article
        className="mf-flow"
        style={{
          padding: 0,
          color: '#14100d',
          fontFamily: SERIF,
        }}
      >
        <header
          style={{
            borderTop: `1.5px solid ${INK}`,
            borderBottom: `1.5px solid ${INK}`,
            padding: '14px 12px',
            textAlign: 'center',
            marginBottom: '28px',
          }}
        >
          <div style={{ fontFamily: SERIF, fontSize: '15px', letterSpacing: '0.16em', fontVariant: 'small-caps', color: INK_SOFT, marginBottom: '4px' }}>
            2024 General Election · Theme by Theme
          </div>
          <h1 style={{ fontFamily: SERIF, fontSize: 'clamp(28px, 3.4vw, 44px)', fontWeight: 500, letterSpacing: '0.005em', lineHeight: 1.18, margin: 0 }}>
            Manifesto Comparisons
          </h1>
        </header>
        <ArchiveLink />

        {anyPartyPoliciesShown() && (
        <p
          className="mf-intro"
          style={{
            fontFamily: MONO,
            fontSize: 'clamp(15px, 1.4vw, 17px)',
            lineHeight: 1.75,
            margin: '0 auto 28px',
            maxWidth: '46em',
            color: INK,
          }}
        >
          What every UK party promised at the 2024 General Election, theme by theme. A coloured dot
          marks where a party has materially shifted since. Click any column header to read that
          {"party's"} full dossier.
        </p>
        )}

        {/* Stacked layout: one section per party, with the 11 themes
            running vertically under each. Replaced the
            horizontally-scrolling cross-comparison table on 2026-06-03
            because the scroll buried the data on anything smaller than
            a desktop. Each party gets a party-colour accent rule, name
            in EB Garamond serif, and a two-column theme/position list.
            Parties without research yet render a single 'Coming soon'
            stub instead of a full empty list. */}
        {/* PP-HIDE: with no party's texts shown there is nothing to compare, so no picker; the parties list stays. */}
        <PickerIfAny themes={themeRows}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '40px' }}>
          {parties.map((p) => {
            const hasData = !!byParty[p.slug] && Object.keys(byParty[p.slug]).length > 0;
            const colour = p.party_colour || '#7697a2';
            const seats = mpCounts[p.slug] || 0;
            const seatLabel = seats === 1 ? '1 seat' : seats > 0 ? `${seats} seats` : 'No Commons seats';
            return (
              <section
                key={p.slug}
                style={{
                  borderTop: `3px solid ${colour}`,
                  paddingTop: '18px',
                }}
              >
                <a
                  href={`/parties/${p.slug}`}
                  className="no-hover-scale"
                  style={{
                    display: 'inline-block',
                    textDecoration: 'none',
                    color: INK,
                    fontFamily: SERIF,
                    fontWeight: 600,
                    fontSize: 'clamp(22px, 2.6vw, 30px)',
                    lineHeight: 1.15,
                    letterSpacing: '-0.005em',
                    marginBottom: '4px',
                  }}
                >
                  {p.name}
                </a>
                <div style={{ fontFamily: MONO, fontSize: '15px', letterSpacing: '0.18em', textTransform: 'uppercase', color: INK_SOFT, marginBottom: '18px' }}>
                  {hasData ? `${seatLabel} · Manifesto positions 2024` : seatLabel}
                </div>

                {hasData ? (
                  <dl
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'minmax(160px, 200px) 1fr',
                      gap: '0',
                      margin: 0,
                      borderTop: `1px solid ${INK_HAIRLINE}`,
                    }}
                  >
                    {THEMES.map((theme) => {
                      const cell = byParty[p.slug]?.[theme];
                      if (!cell) {
                        return (
                          <div key={theme} style={{ display: 'contents' }}>
                            <dt
                              style={{
                                fontFamily: MONO,
                                fontWeight: 'normal',
                                fontSize: '15px',
                                letterSpacing: '0.04em',
                                padding: '14px 16px 14px 0',
                                borderBottom: `1px solid ${INK_HAIRLINE}`,
                                color: INK_SOFT,
                              }}
                            >
                              {theme}
                            </dt>
                            <dd style={{ padding: '14px 0', borderBottom: `1px solid ${INK_HAIRLINE}`, margin: 0, fontFamily: MONO, fontSize: '15px', fontStyle: 'italic', color: INK_SOFT }}>
                              No published position
                            </dd>
                          </div>
                        );
                      }
                      return (
                        <div key={theme} style={{ display: 'contents' }}>
                          <dt
                            style={{
                              fontFamily: MONO,
                              fontWeight: 'normal',
                              fontSize: '15px',
                              letterSpacing: '0.04em',
                              padding: '14px 16px 14px 0',
                              borderBottom: `1px solid ${INK_HAIRLINE}`,
                            }}
                          >
                            {theme}
                          </dt>
                          <dd style={{ padding: '14px 0', borderBottom: `1px solid ${INK_HAIRLINE}`, margin: 0 }}>
                            <a
                              href={`/parties/${p.slug}#${encodeURIComponent(theme.toLowerCase().replace(/\s+/g, '-'))}`}
                              style={{ color: INK, textDecoration: 'none', display: 'block', fontFamily: MONO, fontSize: '15px', lineHeight: 1.7 }}
                            >
                              {extract(cell.manifesto_position)}
                              {cell.current_shift && (
                                <span
                                  title="Shifted since 2024, click for detail"
                                  aria-label="Shifted since 2024"
                                  style={{
                                    display: 'inline-block',
                                    width: '9px',
                                    height: '9px',
                                    borderRadius: '50%',
                                    background: colour,
                                    marginLeft: '8px',
                                    verticalAlign: 'middle',
                                  }}
                                />
                              )}
                            </a>
                          </dd>
                        </div>
                      );
                    })}
                  </dl>
                ) : null}
              </section>
            );
          })}
        </div>
        </PickerIfAny>

      </article>
    </OpenGovShell>
  );
}

