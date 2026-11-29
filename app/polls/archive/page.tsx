import { noVercelSave } from '@/lib/vercel-no-save';
import type { Metadata } from 'next'
import { supabase } from '@/lib/supabase'
import OpenGovShell from '../../components/OpenGovShell'
import BackLink from '../../components/BackLink'
import { SubFold } from '../../components/PhoneFolds'
import { ShowAll } from '../../components/NoJsPager'
import { cachedQuery } from '@/lib/tagged-read';
import { tableTags } from '@/lib/source-tags';

export const revalidate = false; // A16: rebuilt only when its data changes (tags on every read), or on a deploy


export const metadata: Metadata = {
  title: 'Archived Polls',
  description: 'Past opengovt polls that have been overtaken by events, kept here as a record with their final results.',
  alternates: { canonical: '/polls/archive' },
}

const INK = '#14100d'
const INK_SOFT = '#14100d'
const INK_HAIRLINE = 'rgba(20,16,13,0.25)'
const ACCENT = '#7a1612'
const SUCCESS = '#4e6b34'
const DANGER = '#8a2f20'
const MONO = 'var(--font-special-elite), monospace'

type Poll = {
  id: number
  question: string
  constituency: string | null
  vote_count_yes: number
  vote_count_no: number
  explainer: string | null
  explainer_sources: { label: string; url: string }[] | null
}

// Sources under the explainer (10 Nov 2026), in a closed "Sources" fold. Only https links with a label are shown;
// anything else in the stored list is left out rather than linked.
const httpsSources = (s: Poll['explainer_sources']) =>
  (Array.isArray(s) ? s : []).filter((x) => x && typeof x.url === 'string' && x.url.startsWith('https://') && typeof x.label === 'string' && x.label.trim())

export default async function ArchivedPollsPage() {
  await noVercelSave();
  const { data, error: dataErr } = await cachedQuery(['q:app/polls/archive/page.tsx:0632641ee0'], tableTags('polls'), () => supabase
    .from('polls')
    .select('id, question, constituency, vote_count_yes, vote_count_no, explainer, explainer_sources')
    .eq('archived', true)
    .order('id', { ascending: false }))
  if (dataErr && dataErr.code !== 'PGRST116') throw new Error(`/polls/archive polls: ${dataErr.message}`);

  const polls = (data || []) as Poll[]

  return (
    <OpenGovShell pageStamp="Archive">
      <BackLink
        fallbackHref="/polls"
        label="← Back to polls"
        className="no-hover-scale"
        style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', marginTop: '-6%', marginBottom: '12px', color: INK, textDecoration: 'none', fontSize: 'clamp(18px, 2.2vw, 28px)', transform: 'rotate(-0.2deg)' }}
      />

      <header style={{ marginBottom: '5%' }}>
        <h1 style={{ fontSize: 'clamp(28px, 4vw, 46px)', fontWeight: 'bold', letterSpacing: '-0.02em', marginBottom: '12px', transform: 'rotate(-0.3deg)', textShadow: '1px 1px 0px rgba(0,0,0,0.1)' }}>
          Archived Polls
        </h1>
        <p style={{ fontSize: '16px', lineHeight: 1.8, maxWidth: '720px', color: INK_SOFT }}>
          Polls that have been overtaken by events, kept here as a record with the results they reached. Voting is closed.
        </p>
      </header>

      {polls.length === 0 && (
        <p style={{ fontFamily: MONO, fontSize: '16px' }}>No archived polls.</p>
      )}

      {/* Phones and tablets: the 3 newest polls (growing lists rule, owner 12 Nov 2026; 6 under UX3d), then "Show all <N>"
          (a native details, ShowAll). From 1,024px up, every poll. */}
      <ShowAll id="polls-archive" count={polls.length} rows="> article" first={3}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '28px' }}>
        {polls.map((p, pi) => {
          const total = (p.vote_count_yes || 0) + (p.vote_count_no || 0)
          const yesPct = total ? Math.round((p.vote_count_yes / total) * 100) : 0
          const noPct = total ? 100 - yesPct : 0
          return (
            <article key={p.id} data-main-action={pi === 0 ? '' : undefined} style={{ borderTop: `3px solid ${ACCENT}`, paddingTop: '16px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '6px' }}>
                {p.constituency && (
                  <span style={{ fontFamily: MONO, fontSize: '15px', letterSpacing: '0.16em', textTransform: 'uppercase', color: INK_SOFT }}>
                    {p.constituency}
                  </span>
                )}
                <span style={{ fontFamily: MONO, fontSize: '15px', letterSpacing: '0.12em', textTransform: 'uppercase', color: ACCENT, border: `1px solid ${ACCENT}`, borderRadius: '2px', padding: '1px 6px' }}>
                  Archived
                </span>
              </div>

              <h2 style={{ fontSize: 'clamp(18px, 2.2vw, 24px)', fontWeight: 'bold', letterSpacing: '-0.01em', lineHeight: 1.25, margin: '0 0 10px 0', color: INK }}>
                {p.question}
              </h2>

              {/* Final result bar */}
              <div style={{ display: 'flex', height: '26px', borderRadius: '3px', overflow: 'hidden', border: `1px solid ${INK_HAIRLINE}`, marginBottom: '6px' }}>
                <div style={{ width: `${yesPct}%`, background: SUCCESS }} />
                <div style={{ width: `${noPct}%`, background: DANGER }} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: MONO, fontSize: '15px', color: INK_SOFT, marginBottom: '12px' }}>
                <span>Yes {yesPct}%</span>
                <span>{total.toLocaleString()} votes</span>
                <span>No {noPct}%</span>
              </div>

              {/* Phones (UX3d, owner approved, 10 Nov 2026): the question and the result, then the explainer and its sources in one
                  closed native fold, "About this poll" (SubFold). From 640px up, as before. */}
              {(p.explainer || httpsSources(p.explainer_sources).length > 0) && (
              <SubFold tablets label="About this poll">
              {p.explainer && (
                <p style={{ fontSize: '15px', lineHeight: 1.7, color: INK_SOFT, maxWidth: '760px' }}>
                  {p.explainer}
                </p>
              )}
              {/* A closed native fold, so the page (already about 9,500px on phones) grows by one line per poll. */}
              {httpsSources(p.explainer_sources).length > 0 && (
                <details data-og-citations="" style={{ fontSize: '15px', lineHeight: 1.7, color: INK_SOFT, maxWidth: '760px' }}>
                  <summary style={{ cursor: 'pointer', minHeight: '44px', display: 'flex', alignItems: 'center', fontFamily: MONO }}>Sources</summary>
                  <ul style={{ margin: '0 0 8px', paddingLeft: '20px' }}>
                    {httpsSources(p.explainer_sources).map((x) => (
                      <li key={x.url}><a href={x.url} target="_blank" rel="noopener noreferrer" style={{ color: ACCENT, textDecoration: 'underline', textUnderlineOffset: '3px' }}>{x.label}</a></li>
                    ))}
                  </ul>
                </details>
              )}
              </SubFold>
              )}
            </article>
          )
        })}
      </div>
      </ShowAll>

    </OpenGovShell>
  )
}
