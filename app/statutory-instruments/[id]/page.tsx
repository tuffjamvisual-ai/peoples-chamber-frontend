// Server component — renders statutory instrument metadata + Commons division
// vote breakdown. Dossier template (matches /bills/[id], /laws, /transparency).

import { noVercelSave, macOnlyParams } from '@/lib/vercel-no-save';
import { ShowAll } from '@/app/components/NoJsPager'
import formerNames from '@/lib/data/former-mp-names.json'
import { namedTitle, shortDate } from '@/lib/seo-title';
import { supabase } from '@/lib/supabase'
import { notFound } from 'next/navigation'
import Link from 'next/link'
import OpenGovShell from '../../components/OpenGovShell'
import BackLink from '../../components/BackLink';
import { displayMpName } from '@/lib/mp-name';
import { getSi, getSiVersions, isApiId } from '@/lib/si-treaties-data';
import ApiInstrument from './ApiInstrument';
import { cachedQuery } from '@/lib/tagged-read';
import { tableTags } from '@/lib/source-tags';

export const revalidate = false // A16: rebuilt only when its data changes (table tags on every read), or on a deploy

// Titles for API records (report 81); division pages keep the site default as before.
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<import('next').Metadata> {
  await noVercelSave();
  const { id } = await params
  // An address with no record: a real 404, noindex and 'Page not found' (T1-DONOR404, owner approved 12 Nov 2026).
  // As the page: a number is a Commons division on an instrument; neither kind of record means no page.
  if (!isApiId(id)) {
    const divisionId = parseInt(id, 10)
    if (!Number.isFinite(divisionId)) notFound()
    const { data: division, error } = await cachedQuery(['q:app/statutory-instruments/[id]/page.tsx:c8e6e72df9:title', JSON.stringify([divisionId])], tableTags('statutory_instrument'), () => supabase.from('statutory_instrument').select('title, date, ayes, noes').eq('division_id', divisionId).limit(1).maybeSingle())
    if (error) throw new Error(`/statutory-instruments/[id] metadata: ${error.message}`)
    if (!division) notFound()
    // ENTRY 645 (7): its own title, description and canonical; these pages had the site's generic ones.
    const title = division.title || `Statutory instrument, division ${divisionId}`
    const votes = division.ayes != null && division.noes != null ? ` ${division.ayes} voted aye and ${division.noes} voted no.` : ''
    return {
      title: namedTitle(title, (n) => [`${n}: Commons vote`, n]),
      description: `How MPs voted on ${title}${shortDate(division.date) ? ` on ${shortDate(division.date)}` : ''}.${votes}`,
      alternates: { canonical: `/statutory-instruments/${divisionId}` },
    }
  }
  const si = await getSi(id)
  if (!si) notFound()
  return {
    // T1-A3 (6) (owner approved): says it is a statutory instrument when that fits; the title is never cut.
    title: namedTitle(si.title, (n) => [`${n}: statutory instrument`, n]),
    description: `${si.si_number ? `${si.si_number}: ` : ''}${si.procedure || 'Statutory instrument'} laid by ${si.laying_department || 'the government'} on ${si.laid_date || 'a date not given'}, with its path through Parliament.`.slice(0, 155),
    alternates: { canonical: `/statutory-instruments/${id}` },
  }
}

async function staticParams() {
  const { data, error } = await cachedQuery(['q:app/statutory-instruments/[id]/page.tsx:bcf4f0e0a0'], tableTags('statutory_instrument'), () => supabase
    .from('statutory_instrument')
    .select('division_id')
    .limit(20))
  if (error || !data?.length) throw new Error(`generateStaticParams statutory_instrument: ${error?.message || 'zero rows'}`)
  const ids = data.map((r) => String(r.division_id)).filter(Boolean)
  if (!ids.length) throw new Error('generateStaticParams statutory-instruments: zero usable values')
  return ids.map((id) => ({ id }))
}

const INK = '#14100d'
const INK_SOFT = '#14100d'
const INK_HAIRLINE = 'rgba(20,16,13,0.3)'
const CREAM = '#ebe5d8'
const ACCENT = '#7a1612'
const SUCCESS = '#4a8a3a'
const DANGER = '#a64030'

type VoteRow = {
  vote_type: string
  member_id: number
  is_rebellion: boolean | null
  party: string | null   // the party stored with the vote (owner, 6 Nov 2026), never today's
  mps: { display_name: string; party: string | null; constituency: string | null; photo_url: string | null } | null
}

export default async function SIDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await noVercelSave();
  const { id } = await params
  // An API id (letters and digits) is an instrument from the statutory_instruments table (report 81); a number is a
  // Commons division on an instrument, shown below as before.
  if (isApiId(id)) {
    const si = await getSi(id)
    if (!si) notFound()
    return <ApiInstrument si={si} versions={await getSiVersions(si)} />
  }
  const divisionId = parseInt(id, 10)
  if (!Number.isFinite(divisionId)) notFound()

  const { data: si, error: siErr } = await cachedQuery(['q:app/statutory-instruments/[id]/page.tsx:396b65ad14', JSON.stringify([divisionId])], tableTags('statutory_instrument'), () => supabase
    .from('statutory_instrument')
    .select('*')
    .eq('division_id', divisionId)
    .single())
  if (siErr && siErr.code !== 'PGRST116') throw new Error(`/statutory-instruments/[id] statutory_instrument: ${siErr.message}`);
  if (!si) notFound()

  // mp_division_votes has no FK to mps, so PostgREST can't embed it (PGRST200)
  // and the embed form silently returns no rows — which zeroed the vote lists.
  // Fetch the vote rows, then look up MP metadata separately and merge in JS.
  // Orphan voters (member_id absent from mps) render without a profile link
  // instead of failing the whole query.
  const { data: voteRows, error: voteRowsErr } = await cachedQuery(['q:app/statutory-instruments/[id]/page.tsx:6db80c23b8', JSON.stringify([divisionId])], tableTags('mp_division_votes'), () => supabase
    .from('mp_division_votes')
    .select('vote_type, member_id, is_rebellion, party')
    .eq('division_id', divisionId)
    .order('vote_type'))
  if (voteRowsErr && voteRowsErr.code !== 'PGRST116') throw new Error(`/statutory-instruments/[id] mp_division_votes: ${voteRowsErr.message}`);

  const memberIds = [...new Set((voteRows ?? []).map((v) => v.member_id))]
  const mpRows = memberIds.length
    ? (
        await cachedQuery(['q:app/statutory-instruments/[id]/page.tsx:ba3af916b8', JSON.stringify([memberIds])], tableTags('mps'), () => supabase
          .from('mps')
          .select('member_id, display_name, party, constituency, photo_url')
          .in('member_id', memberIds))
      ).data
    : []
  const mpById = new Map((mpRows ?? []).map((m) => [m.member_id, m]))

  const votes: VoteRow[] = (voteRows ?? []).map((v) => ({
    vote_type: v.vote_type,
    member_id: v.member_id,
    is_rebellion: v.is_rebellion,
    party: v.party,
    mps: mpById.get(v.member_id) ?? null,
  }))
  const ayes = votes.filter((v) => v.vote_type === 'aye')
  const noes = votes.filter((v) => v.vote_type === 'no')

  const ayes_total = si.ayes ?? ayes.length
  const noes_total = si.noes ?? noes.length
  const dateLabel = new Date(si.date as string).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/London' })

  return (
    <OpenGovShell pageStamp="Statutory Instrument">
      <BackLink
        fallbackHref="/laws"
        label="← Back"
        className="no-hover-scale"
        style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', marginTop: '-6%', marginBottom: '12px', color: INK, textDecoration: 'none', fontSize: 'clamp(18px, 2.2vw, 28px)', transform: 'rotate(-0.2deg)' }}
      />

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '20px' }}>
        <Tag colour={ACCENT}>Statutory Instrument</Tag>
        <Tag colour={INK_SOFT}>Division {si.division_id}</Tag>
        {si.passed === true && <Tag colour={SUCCESS}>✓ Passed</Tag>}
        {si.passed === false && <Tag colour={DANGER}>✗ Rejected</Tag>}
      </div>

      <header style={{ borderBottom: `1px solid ${INK_HAIRLINE}`, paddingBottom: '32px', marginBottom: '32px' }}>
        <p
          style={{
            fontSize: '15px',
            textTransform: 'uppercase',
            letterSpacing: '0.3em',
            marginBottom: '12px',
            transform: 'rotate(-0.2deg)',
          }}
        >
          UK Parliament · Delegated Legislation · {dateLabel}
        </p>
        <h1
          style={{
            fontSize: 'clamp(28px, 4vw, 46px)',
            fontWeight: 'bold',
            letterSpacing: '-0.02em',
            marginBottom: '12px',
            transform: 'rotate(-0.3deg)',
            textShadow: '1px 1px 0px rgba(0,0,0,0.1)',
            lineHeight: 1.15,
          }}
        >
          {si.title}
        </h1>
      </header>

      <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '16px', marginBottom: '40px' }}>
        <Stat label="Ayes" value={ayes_total} accent={SUCCESS} />
        <Stat label="Noes" value={noes_total} accent={DANGER} />
        <Stat label="Margin" value={ayes_total - noes_total} accent={ACCENT} />
        <Stat label="MPs recorded" value={votes.length} accent={INK_SOFT} />
      </section>

      {si.description && (
        <section style={{ marginBottom: '40px' }}>
          <h2 style={sectionH2}>About this instrument</h2>
          <p style={{ fontSize: '17px', lineHeight: 1.7, marginTop: '12px' }}>{si.description}</p>
        </section>
      )}

      <section style={{ marginBottom: '40px' }}>
        <h2 style={sectionH2}>How MPs voted</h2>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '32px', marginTop: '24px' }}>
          <VoteColumn heading={`Voted AYE (${ayes.length})`} rows={ayes} accent={SUCCESS} />
          <VoteColumn heading={`Voted NO (${noes.length})`} rows={noes} accent={DANGER} />
        </div>
      </section>
    </OpenGovShell>
  )
}

const sectionH2: React.CSSProperties = {
  fontSize: '24px',
  fontWeight: 'bold',
  letterSpacing: '-0.01em',
  borderBottom: `1px solid ${INK_HAIRLINE}`,
  paddingBottom: '8px',
}

function Tag({ colour, children }: { colour: string; children: React.ReactNode }) {
  return (
    <span
      style={{
        display: 'inline-block',
        padding: '4px 10px',
        fontSize: '15px',
        textTransform: 'uppercase',
        letterSpacing: '0.15em',
        fontWeight: 'bold',
        color: '#14100d',
        border: `1px solid ${colour}`,
        background: 'transparent',
      }}
    >
      {children}
    </span>
  )
}

function Stat({ label, value, accent }: { label: string; value: number; accent: string }) {
  return (
    <div style={{ background: CREAM, padding: '16px', border: `1px solid ${INK_HAIRLINE}` }}>
      <div style={{ fontSize: '15px', textTransform: 'uppercase', letterSpacing: '0.18em', marginBottom: '4px' }}>{label}</div>
      <div style={{ fontSize: '28px', fontWeight: 'bold', color: accent }}>{value}</div>
    </div>
  )
}

function VoteColumn({ heading, rows, accent }: { heading: string; rows: VoteRow[]; accent: string }) {
  return (
    <div>
      <h3 style={{ fontSize: '15px', textTransform: 'uppercase', letterSpacing: '0.18em', borderBottom: `2px solid ${accent}`, paddingBottom: '6px', marginBottom: '12px', color: accent }}>
        {heading}
      </h3>
      {/* T1-MOB batch 2 (Cowork 13 Nov 2026): on phones and tablets the first 3 MPs, then "Show N more" (each list was up to
          600px tall at 320); from 1,024px as before. */}
      <ShowAll id={`si-${accent === SUCCESS ? 'aye' : 'no'}`} count={rows.length} rows="> li" first={3}>
      <ul style={{ listStyle: 'none', padding: 0, margin: 0, fontSize: '15px', lineHeight: 1.6, maxHeight: '600px', overflowY: 'auto' }}>
        {rows.map((v) => (
          <li key={v.member_id} style={{ padding: '6px 0', borderBottom: `1px solid ${INK_HAIRLINE}` }}>
            <Link href={`/mps/${v.member_id}`} style={{ color: INK, textDecoration: 'none' }}>
              <strong>{displayMpName(v.mps?.display_name) ?? (formerNames as Record<string, string>)[String(v.member_id)] ?? `Member ${v.member_id}`}</strong>
              {v.party?.trim() && (
                <span style={{ fontSize: '15px' }}> · {v.party}</span>
              )}
              {v.mps?.constituency && (
                <div style={{ fontSize: '15px' }}>{v.mps.constituency}</div>
              )}
              {v.is_rebellion && <span style={{ color: ACCENT, fontSize: '15px', fontWeight: 'bold' }}> · REBEL</span>}
            </Link>
          </li>
        ))}
      </ul>
      </ShowAll>
    </div>
  )
}

// ENTRY 874 (2): no generateStaticParams on Vercel (lib/vercel-no-save.ts macOnlyParams), so the page renders per request there.
export const generateStaticParams = macOnlyParams(staticParams);
