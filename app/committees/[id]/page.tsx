import { wholeNameTitle } from '@/lib/seo-title';
import { asSentence, sentencesOf, wholeSentences } from '@/lib/meta-description';
import { htmlToText } from '@/lib/written-question-row';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { sanitizeHtml } from '@/lib/html-sanitize';
import { COMMITTEE_IDS } from '@/lib/committees';
import OpenGovShell from '../../components/OpenGovShell';
import BackLink from '../../components/BackLink';
import { displayMpName } from '@/lib/mp-name';
import { cachedQuery } from '@/lib/tagged-read';
import { tableTags } from '@/lib/source-tags';

import { noVercelSave, macOnlyParams } from '@/lib/vercel-no-save';
// dynamicParams = false: any committee ID not in generateStaticParams returns a
// clean Next.js 404 without hitting the database. mp_committee_memberships holds
// 309 distinct committee IDs; only the 29 in COMMITTEE_IDS get pages.
// ENTRY 1084 C5 (T2): no dynamicParams = false: on Vercel macOnlyParams drops the list, which would make every address 404;
// an unknown address is refused by the notFound() guard in the page instead.
export const revalidate = false; // A16: rebuilt only when its data changes (tags on every read), or on a deploy

async function staticParams() {
  return COMMITTEE_IDS.map((id) => ({ id: String(id) }));
}

const INK = '#14100d';
const ACCENT = '#7a1612';
const MONO = 'var(--font-special-elite), monospace';

const PARTY_COLOURS: Record<string, string> = {
  Labour: '#e4003b',
  Conservative: '#0087dc',
  'Liberal Democrat': '#faa61a',
  'Scottish National Party': '#fff95d',
  'Reform UK': '#12b6cf',
  'Green Party': '#02a95b',
  'Plaid Cymru': '#005b54',
  'Democratic Unionist Party': '#d46a4c',
  'Sinn Féin': '#326760',
  'Social Democratic & Labour Party': '#2aa82c',
  'Alliance Party': '#f6cb2f',
  Independent: '#888',
};

function partyDot(party: string | null) {
  if (!party) return null;
  const colour = PARTY_COLOURS[party] ?? '#888';
  return (
    <span
      aria-hidden
      style={{
        display: 'inline-block',
        width: '8px',
        height: '8px',
        borderRadius: '50%',
        backgroundColor: colour,
        flexShrink: 0,
        marginTop: '2px',
      }}
    />
  );
}

function formatYear(iso: string | null): string {
  if (!iso) return '';
  return new Date(iso).getFullYear().toString();
}

interface Props {
  params: Promise<{ id: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await noVercelSave();
  const { id } = await params;
  if (!(COMMITTEE_IDS as readonly number[]).includes(Number(id))) notFound();
  const [{ data, error: dataErr2 }, current] = await Promise.all([
    cachedQuery(['q:app/committees/[id]/page.tsx:meta-v2', JSON.stringify([id])], tableTags('committees'), () => supabase
      .from('committees')
      .select('name, purpose')
      .eq('id', Number(id))
      .single()),
    // The same read as the page's member list (one cached copy for both).
    cachedQuery(['q:app/committees/[id]/page.tsx:2df2c6e6d5', JSON.stringify([Number(id)])], tableTags('mp_committee_memberships'), () => supabase
      .from('mp_committee_memberships')
      .select('member_id, role, start_date, end_date')
      .eq('committee_id', Number(id))
      .order('start_date', { ascending: false })),
  ]);
  if (dataErr2 && dataErr2.code !== 'PGRST116') throw new Error(`/committees/[id] committees: ${dataErr2.message}`);
  if (!data) return { title: 'Committee' };
  // How many members it has now, then the committee's own stated purpose (its first sentence) when that fits whole (owner
  // approved 17 Nov 2026, COWORK-TO-T1 ENTRY 217 item 4; T2's review 03:36: 18 of 29 purpose sentences are 166 to 358
  // characters, so the lead is the part that always fits and the purpose is never cut).
  const purpose = sentencesOf(htmlToText(data.purpose ?? ''))[0];
  const n = (current.data ?? []).filter((m) => m.end_date === null).length;
  const count = n ? `${n.toLocaleString('en-GB')} current member${n === 1 ? '' : 's'}.` : null;
  return {
    // A sub-committee is clear without its parent's long name, and then fits.
    title: wholeNameTitle(data.name.replace(/^.+ (Sub-Committee on )/, '$1'), (n) => [`${n}: UK Parliament`]),
    // "<name>: <N> current members, from UK Parliament's record." then the purpose sentence only if it fits whole in 160.
    description: wholeSentences([
      n ? `${data.name}: ${count!.replace(/\.$/, '')}, from UK Parliament's record.` : `Current members of the ${data.name}, sourced from UK Parliament.`,
      purpose ? asSentence(purpose) : null,
    ]),
    alternates: { canonical: `/committees/${id}` },
  };
}

export default async function CommitteeProfilePage({ params }: Props) {
  await noVercelSave();
  const { id } = await params;
  const idNum = Number(id);
  if (!(COMMITTEE_IDS as readonly number[]).includes(idNum)) notFound(); // only the 29 listed committees have pages

  const [committeeRes, membershipsRes] = await Promise.all([
    cachedQuery(['q:app/committees/[id]/page.tsx:7d5069ec34', JSON.stringify([idNum])], tableTags('committees'), () => supabase.from('committees').select('*').eq('id', idNum).single()),
    cachedQuery(['q:app/committees/[id]/page.tsx:2df2c6e6d5', JSON.stringify([idNum])], tableTags('mp_committee_memberships'), () => supabase
      .from('mp_committee_memberships')
      .select('member_id, role, start_date, end_date')
      .eq('committee_id', idNum)
      .order('start_date', { ascending: false })),
  ]);

  if (committeeRes.error) throw new Error(`committee ${idNum}: ${committeeRes.error.message}`);
  const committee = committeeRes.data;
  if (!committee) notFound();

  const allMemberships = membershipsRes.data ?? [];
  const currentMemberships = allMemberships.filter((m) => m.end_date === null);
  const formerMemberships = allMemberships.filter((m) => m.end_date !== null);

  // Fetch MP details for current members only (former members shown as count).
  const currentMemberIds = currentMemberships.map((m) => m.member_id);
  let mpRows: { member_id: number; display_name: string; list_as: string; party: string | null; constituency: string | null }[] = [];
  if (currentMemberIds.length > 0) {
    const { data, error: dataErr } = await cachedQuery(['q:app/committees/[id]/page.tsx:fb04a952fa', JSON.stringify([currentMemberIds])], tableTags('mps'), () => supabase
      .from('mps')
      .select('member_id, display_name, list_as, party, constituency')
      .in('member_id', currentMemberIds));
    if (dataErr && dataErr.code !== 'PGRST116') throw new Error(`/committees/[id] mps: ${dataErr.message}`);
    mpRows = data ?? [];
  }

  const mpById = new Map(mpRows.map((m) => [m.member_id, m]));

  // Sort: chair first, then alphabetical by list_as.
  const sortedCurrent = [...currentMemberships].sort((a, b) => {
    if (a.role === 'Chair' && b.role !== 'Chair') return -1;
    if (b.role === 'Chair' && a.role !== 'Chair') return 1;
    const aName = mpById.get(a.member_id)?.list_as ?? '';
    const bName = mpById.get(b.member_id)?.list_as ?? '';
    return aName.localeCompare(bName);
  });

  const purposeHtml = committee.purpose ? sanitizeHtml(committee.purpose) : null;

  return (
    <OpenGovShell>
      <BackLink
        fallbackHref="/committees"
        label="← Committees"
        className="no-hover-scale"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '8px',
          marginTop: '-6%',
          marginBottom: '12px',
          color: INK,
          textDecoration: 'none',
          fontSize: 'clamp(18px, 2.2vw, 28px)',
          transform: 'rotate(-0.2deg)',
        }}
      />

      {/* T1-5x S2 (owner, 10 Nov 2026): no boxed "Source:" tag; the source is in Sources at the end. */}

      <p className="text-[15px] uppercase tracking-[0.3em] mb-3" style={{ color: ACCENT, fontFamily: MONO }}>
        {committee.category} Committee
      </p>

      <header className="mb-6">
        <h1 className="text-3xl sm:text-4xl font-bold leading-tight" style={{ color: INK }}>
          {committee.name}
        </h1>
        {committee.start_date && (
          <p className="mt-2 text-[15px]" style={{ color: INK, fontFamily: MONO }}>
            Established {formatYear(committee.start_date)}
            {committee.end_date ? ` · Dissolved ${formatYear(committee.end_date)}` : ''}
          </p>
        )}
      </header>

      {purposeHtml && (
        <div
          className="mb-10 text-[15px] leading-relaxed pl-4 border-l-2 prose-p:mb-3"
          style={{ borderColor: ACCENT, color: INK }}
          dangerouslySetInnerHTML={{ __html: purposeHtml }}
        />
      )}

      {/* Current membership */}
      <section className="mb-12">
        <h2
          className="text-[15px] uppercase tracking-[0.25em] mb-5 pb-2 border-b"
          style={{ color: ACCENT, fontFamily: MONO, borderColor: `${INK}22` }}
        >
          Current members ({currentMemberships.length})
        </h2>

        {sortedCurrent.length === 0 ? (
          <p className="text-[15px]" style={{ color: INK }}>No current members on record.</p>
        ) : (
          <div className="divide-y" style={{ borderColor: `${INK}18` }}>
            {sortedCurrent.map((m) => {
              const mp = mpById.get(m.member_id);
              return (
                <div key={m.member_id} className="py-3 flex items-start gap-3">
                  {partyDot(mp?.party ?? null)}
                  <div className="min-w-0">
                    {mp ? (
                      <Link
                        href={`/mps/${m.member_id}`}
                        className="font-semibold text-[15px] hover:underline"
                        style={{ color: INK }}
                      >
                        {displayMpName(mp.display_name)}
                      </Link>
                    ) : (
                      <span className="font-semibold text-[15px]" style={{ color: INK }}>
                        Member {m.member_id}
                      </span>
                    )}
                    <span className="text-[15px] ml-2" style={{ color: INK, fontFamily: MONO }}>
                      {mp?.party ?? ''}
                      {mp?.constituency ? ` · ${mp.constituency}` : ''}
                      {m.role === 'Chair' ? ' · Chair' : ''}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Former members — count only in v1; evidence sessions come later */}
      {formerMemberships.length > 0 && (
        <section className="mb-8">
          <h2
            className="text-[15px] uppercase tracking-[0.25em] mb-3 pb-2 border-b"
            style={{ color: INK, fontFamily: MONO, borderColor: `${INK}18` }}
          >
            Former members
          </h2>
          <p className="text-[15px]" style={{ color: INK }}>
            {formerMemberships.length} former member{formerMemberships.length !== 1 ? 's' : ''} on record.
          </p>
        </section>
      )}

      <p className="text-[15px] mt-6" style={{ color: INK, fontFamily: MONO }}>
        Source: UK Parliament members and committees APIs. Updated nightly.
      </p>
    </OpenGovShell>
  );
}

// ENTRY 1084 C5: no generateStaticParams on Vercel (lib/vercel-no-save.ts macOnlyParams), so the page renders per request there.
export const generateStaticParams = macOnlyParams(staticParams);
