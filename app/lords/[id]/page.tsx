import { noVercelSave, macOnlyParams } from '@/lib/vercel-no-save';
import { titleWithin } from '@/lib/seo-title';
import type { Metadata } from 'next';
import Link from 'next/link';
import PageSources from '@/app/components/PageSources';
import { notFound, permanentRedirect } from 'next/navigation';
import { cache } from 'react';
import { supabase } from '@/lib/supabase';
import JsonLd, { buildBreadcrumbs } from '@/lib/JsonLd';
import { firstThatFits, wholeSentences } from '@/lib/meta-description';
import OpenGovShell from '../../components/OpenGovShell';
import WrittenQuestionsSummary from '../../components/WrittenQuestionsSummary';
import PhoneFolds, { type Fold } from '../../components/PhoneFolds';
import RecordDate from '../../components/RecordDate';
import StandardsCasesLine from '../../components/StandardsCasesLine';
import { newestPostDate, updatedDate, updatedDateOf } from '@/lib/record-dates';
import { getPeer, peerInterests, peerVoting, peerActivityCounts, lordsDivisionUrl, type Peer } from '@/lib/lords';
import { peerHasPosts, peerNoActivity } from '@/lib/index-rules';
import { peerHasPage, parliamentProfileUrl, parliamentRegisterUrl, type Post } from '@/lib/peers';
import { questionsSummary } from '@/lib/mp-written-questions';
import { lookupMember } from '@/lib/former-mps';

import BackLink from '@/app/components/BackLink';
import { cachedQuery } from '@/lib/tagged-read';
import { tableTags } from '@/lib/source-tags';
// A member of the House of Lords (owner's yes, 3 Nov 2026): name, party, type of peerage, sitting since, posts held,
// a voting record summary with recent votes, the register of interests (owner, 4 Nov 2026), written questions and links
// to the official Parliament profile. No biography. Full pages exist for current peers and anyone who has sat since 4 July 2024 (lib/peers.ts peerHasPage);
// every earlier former peer has a basic page from their peers row (Cowork ENTRY 369, owner approved in ENTRY 429: "we never link
// to outside data, only sources go off site", so no redirect to Parliament), and a member who was only ever an MP goes to /mps/[id]. A former MP now
// in the Lords links to their Commons record, and that record links back. Cached for a day; /api/sync-peers refreshes a
// peer's page when their stored row changes.
export const revalidate = false; // A16: rebuilt only when its data changes (tags on every read), or on a deploy

function staticParams() {
  return [];
}

const INK = '#14100d';
const ACCENT = '#7a1612';
const divider = '1px dashed rgba(20,16,13,0.2)';
const h2: React.CSSProperties = { fontSize: '20px', fontWeight: 'bold', margin: '26px 0 8px', color: INK };
const link: React.CSSProperties = { color: ACCENT, textDecoration: 'underline', textUnderlineOffset: '3px' };

const fmt = (d: string | null | undefined) => (d ? new Date(`${d.slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : '');
const peer = cache((memberId: number) => getPeer(supabase, memberId));
const statusLabel = (p: Peer) => (!p.is_current ? `Former member${p.end_date ? `, left ${fmt(p.end_date)}` : ''}` : p.status && p.status !== 'Current Member' ? p.status : null);

// Description in whole sentences (owner, 7 Nov 2026, L6), never cut with an ellipsis: who, party, peerage type and the
// dates in the Lords from Parliament's record, then what the page lists where that fits.
function lordsDescription(p: Peer, what: string): string {
  const who = `${p.name_display}${what ? ` (${what})` : ''}`;
  const lead = p.is_current
    ? (p.start_date ? `${who} has been a member of the House of Lords since ${fmt(p.start_date)}.` : `${who} is a member of the House of Lords.`)
    : (p.start_date && p.end_date ? `${who} was a member of the House of Lords from ${fmt(p.start_date)} to ${fmt(p.end_date)}.` : `${who} is a former member of the House of Lords.`);
  return wholeSentences([lead, firstThatFits(lead, ["This page lists their posts, votes and written questions from Parliament's records.", 'Their posts, votes and written questions are listed.'])]);
}

// An earlier former peer (Cowork ENTRY 369): who, then their dates when Parliament's record gives both in order.
function formerPeerDescription(p: Peer, what: string): string {
  const who = `${p.name_display}${what ? ` (${what})` : ''}`;
  const dated = !!p.start_date && !!p.end_date && p.start_date <= p.end_date;
  const lead = dated ? `${who} was a member of the House of Lords from ${fmt(p.start_date)} to ${fmt(p.end_date)}.` : `${who} is a former member of the House of Lords.`;
  return wholeSentences([lead, firstThatFits(lead, ["This page gives their party, type of peerage and dates in the Lords from Parliament's records.", "Their dates in the Lords are from Parliament's records."])]);
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  await noVercelSave();
  const { id } = await params;
  const memberId = Number(id);
  // An address with no record: a real 404, noindex and 'Page not found' (T1-DONOR404, owner approved 12 Nov 2026). As the page: a former MP is sent to their MP page.
  if (!Number.isInteger(memberId) || memberId <= 0) notFound();
  const p = await peer(memberId);
  if (!p) { if ((await lookupMember(memberId)).kind === 'former_mp') permanentRedirect(`/mps/${memberId}`); notFound(); }
  const what = [p.party, p.peerage_type].filter(Boolean).join(', ');
  // A title another member has held too (two Archbishops of Canterbury) adds their years in the Lords from Parliament's data, so no two pages share a title (owner, 7 Nov 2026).
  const { count: sameName, error: sameErr } = await cachedQuery(['q:app/lords/[id]/page.tsx:dc6ef93acd', JSON.stringify([p.name_display])], tableTags('peers'), () => supabase.from('peers').select('member_id', { count: 'exact', head: true }).eq('name_display', p.name_display));
  if (sameErr) throw new Error(`/lords/[id] same name: ${sameErr.message}`);
  const from = p.start_date?.slice(0, 4), to = p.end_date?.slice(0, 4);
  const years = (sameName ?? 0) > 1 && from ? ` (${to ? (to === from ? from : `${from} to ${to}`) : `since ${from}`})` : '';
  // An earlier former peer's basic page (Cowork ENTRY 369): the title the entry gives, indexable.
  if (!peerHasPage(p)) return {
    title: titleWithin(`${p.name_display}${years}: former member of the House of Lords`),
    description: formerPeerDescription(p, what),
    alternates: { canonical: `/lords/${memberId}` },
  };
  // Cowork ENTRY 367 item 6 (lib/index-rules.ts): a member with no posts, committees, votes, written questions or registered
  // interests is noindex, follow (and left out of the sitemap). Posts are on the peer's row; the rest are cached head counts,
  // read only for a member with no posts. A failed count keeps the page indexed.
  const inactive = !peerHasPosts(p) && peerNoActivity(p, await peerActivityCounts(supabase, memberId).catch(() => ({ votes: 1, questions: 0, interests: 0 })));
  return {
    title: titleWithin(`${p.name_display}${years}${p.party ? `, ${p.party}` : ''}`),
    description: lordsDescription(p, what),
    alternates: { canonical: `/lords/${memberId}` },
    ...(inactive ? { robots: { index: false, follow: true } } : {}),
  };
}

function PostList({ posts, current }: { posts: Post[]; current: boolean }) {
  const rows = posts.filter((p) => (current ? !p.endDate : !!p.endDate));
  if (!rows.length) return null;
  return (
    <ul style={{ listStyle: 'none', padding: 0, margin: '0 0 6px', fontSize: '15px' }}>
      {rows.map((p, i) => (
        <li key={`${p.name}-${p.startDate}-${i}`} style={{ padding: '5px 0', borderBottom: divider }}>
          <strong>{p.name}</strong>
          {p.additionalInfo && p.additionalInfo !== p.name && <span>, {p.additionalInfo}</span>}
          {/* inline-block, not nowrap: the whole date range moves to the next line in every browser (ENTRY 141 N7: WebKit cut it off). */}
          <span style={{ display: 'inline-block' }}> · {p.startDate ? fmt(p.startDate) : ''}{p.endDate ? ` to ${fmt(p.endDate)}` : ' to date'}</span>
        </li>
      ))}
    </ul>
  );
}

export default async function PeerPage({ params }: { params: Promise<{ id: string }> }) {
  await noVercelSave();
  const { id } = await params;
  const memberId = Number(id);
  if (!Number.isInteger(memberId) || memberId <= 0) notFound();
  const p = await peer(memberId);
  if (!p) {
    // Not a peer: an MP or former MP has a page at /mps/[id]; anyone else is not found.
    const m = await lookupMember(memberId);
    if (m.kind === 'former_mp') permanentRedirect(`/mps/${memberId}`);
    notFound();
  }
  if (!peerHasPage(p)) return <FormerPeerProfile p={p} wasMp={(await lookupMember(memberId).catch(() => null))?.kind === 'former_mp'} />;

  const [voting, interests, questions, member] = await Promise.all([
    peerVoting(supabase, memberId).catch((e) => { console.error(`/lords/${memberId} votes:`, e instanceof Error ? e.message : e); return null; }),
    peerInterests(supabase, memberId).catch((e) => { console.error(`/lords/${memberId} interests:`, e instanceof Error ? e.message : e); return []; }),
    questionsSummary(supabase, memberId, 'Lords').catch((e) => { console.error(`/lords/${memberId} questions:`, e instanceof Error ? e.message : e); return null; }),
    lookupMember(memberId).catch(() => null), // a former MP: link to the Commons record
  ]);
  const wasMp = member?.kind === 'former_mp';
  const status = statusLabel(p);
  const allPosts = { government: p.government_posts ?? [], opposition: p.opposition_posts ?? [], other: p.other_posts ?? [] };
  const posts = [...allPosts.government, ...allPosts.opposition, ...allPosts.other];
  const committees = p.committee_memberships ?? [];

  // Under each section (ENTRY 893): when the data last changed, never a feed's run time. Posts: the newest start or end date in
  // the peer's own posts; votes: the newest division's date; questions: the newest tabled or answered date; interests: when an
  // entry was first seen (no date of Parliament's own is stored for peers' interests).
  const postsUpdated = newestPostDate([posts, committees]);
  const [votesUpdated, questionsUpdated, interestsUpdated] = await Promise.all([
    updatedDate('lords_divisions', 'division_date'), updatedDateOf('parliament_written_questions', ['date_tabled', 'date_answered']),
    interests.length ? updatedDate('peer_registered_interests', 'first_seen_date') : null,
  ]);
  const countOf = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-GB')} ${n === 1 ? one : many}`;
  const currentPosts = posts.filter((x) => !x.endDate).length;
  const currentCommittees = committees.filter((x) => !x.endDate).length;
  const folds: Fold[] = [];
  if (posts.length > 0 || committees.length > 0) folds.push({
    id: 'posts',
    label: 'Posts held',
    summary: [currentPosts > 0 && countOf(currentPosts, 'current post'), currentCommittees > 0 && countOf(currentCommittees, 'committee')].filter(Boolean).join(', ') || null,
    node: (
        <div style={{ color: INK }}>
          <h2 id="peer-posts" style={h2}>Posts held</h2>
          <PostList posts={posts} current />
          {committees.some((c) => !c.endDate) && (
            <>
              <h3 style={{ fontSize: '15px', textTransform: 'uppercase', letterSpacing: '0.1em', margin: '12px 0 4px' }}>Committees</h3>
              <PostList posts={committees} current />
            </>
          )}
          {(posts.some((x) => x.endDate) || committees.some((x) => x.endDate)) && (
            <details style={{ marginTop: '8px' }}>
              <summary style={{ cursor: 'pointer', fontSize: '15px' }}>Past posts and committees</summary>
              <PostList posts={posts} current={false} />
              <PostList posts={committees} current={false} />
            </details>
          )}
          {postsUpdated && <RecordDate text={`Updated ${postsUpdated}`} source="peers posts: newest start or end date" />}
        </div>
    ),
  });
  const interestCount = interests.reduce((n, c) => n + c.entries.length, 0);
  if (interestCount > 0) folds.push({
    id: 'interests',
    label: 'Register of interests',
    summary: countOf(interestCount, 'entry', 'entries'),
    node: (
        <div style={{ color: INK }}>
          <h2 id="peer-interests" style={h2}>Register of interests</h2>
          {!p.is_current && p.end_date && (
            <p style={{ fontSize: '15px', margin: '0 0 8px' }}>Last published by Parliament. This member left the House of Lords on {fmt(p.end_date)}.</p>
          )}
          {interests.map((c) => (
            <section key={c.id} style={{ marginBottom: '12px' }}>
              <h3 style={{ fontSize: '15px', textTransform: 'uppercase', letterSpacing: '0.1em', margin: '12px 0 4px' }}>{c.name}</h3>
              <ul style={{ listStyle: 'none', padding: 0, margin: 0, fontSize: '15px' }}>
                {c.entries.map((e) => (
                  <li key={e.interest_id} style={{ padding: '6px 0', borderBottom: divider, overflowWrap: 'anywhere' }}>
                    <div style={{ whiteSpace: 'pre-wrap' }}>{e.interest_text}</div>
                    {(e.child_interests ?? []).length > 0 && (
                      <ul style={{ listStyle: 'none', padding: 0, margin: '6px 0 0 12px', borderLeft: '2px solid rgba(20,16,13,0.15)' }}>
                        {(e.child_interests ?? []).map((k, i) => (
                          <li key={k.id ?? i} style={{ padding: '4px 0 4px 12px', whiteSpace: 'pre-wrap' }}>{k.interest || ''}</li>
                        ))}
                      </ul>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {interestsUpdated && <RecordDate text={`Updated ${interestsUpdated}`} source="peer_registered_interests.first_seen_date" />}
        </div>
    ),
  });
  if (voting) folds.push({
    id: 'votes',
    label: 'Voting record',
    summary: voting.voted === 0 ? 'no votes recorded' : `voted in ${voting.voted.toLocaleString('en-GB')} of ${voting.divisions.toLocaleString('en-GB')} divisions`,
    node: (
        <div style={{ color: INK }}>
          <h2 id="peer-votes" style={h2}>Voting record</h2>
          {voting.voted === 0 ? (
            <p style={{ fontSize: '15px' }}>No votes recorded in the {voting.divisions.toLocaleString('en-GB')} Lords divisions since {fmt(voting.firstDivision)}.</p>
          ) : (
            <>
              <p style={{ fontSize: '15px', margin: '0 0 8px' }}>
                Voted in <strong>{voting.voted.toLocaleString('en-GB')}</strong> of {voting.divisions.toLocaleString('en-GB')} divisions since {fmt(voting.firstDivision)}:
                {' '}{voting.content.toLocaleString('en-GB')} content, {voting.notContent.toLocaleString('en-GB')} not content.
              </p>
              <ul style={{ listStyle: 'none', padding: 0, margin: 0, fontSize: '15px' }}>
                {voting.recent.map((v) => (
                  <li key={v.division_id} style={{ padding: '7px 0', borderBottom: divider }}>
                    <span style={{ fontFamily: 'var(--font-special-elite), monospace', whiteSpace: 'nowrap' }}>{fmt(v.division_date)}</span>
                    {' · '}<strong>{v.vote === 'content' ? 'Content' : v.vote === 'not_content' ? 'Not content' : v.vote}</strong>
                    <div>
                      <a data-og-row-source="" href={lordsDivisionUrl(v.division_id)} target="_blank" rel="noopener noreferrer" style={link}>{(v.title || `Division ${v.division_id}`).trim()}</a>
                      {v.bill_id && <> · <Link href={`/bills/${v.bill_id}`} style={link}>the bill</Link></>}
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
          {votesUpdated && <RecordDate text={`Updated ${votesUpdated}`} source="lords_divisions.division_date" />}
        </div>
    ),
  });
  if (questions && questions.total > 0) folds.push({
    id: 'questions',
    label: 'Written questions',
    summary: countOf(questions.total, 'question'),
    node: (
        <div style={{ color: INK }}>
          <h2 id="peer-questions" style={h2}>Written questions</h2>
          <WrittenQuestionsSummary summary={questions} allHref={`/lords/${memberId}/questions`} />
          {questionsUpdated && <RecordDate text={`Updated ${questionsUpdated}`} source="parliament_written_questions.date_tabled or date_answered" />}
        </div>
    ),
  });

  return (
    <OpenGovShell pageStamp="House of Lords">
      <JsonLd data={buildBreadcrumbs([{ name: 'Home', path: '/' }, { name: 'House of Lords', path: '/lords' }, { name: p.name_display, path: `/lords/${memberId}` }])} />
      <BackLink fallbackHref="/lords" />

      <header style={{ display: 'flex', gap: '18px', alignItems: 'flex-start', flexWrap: 'wrap', marginBottom: '8px', color: INK }}>
        {p.thumbnail_url && (
          // Parliament's official thumbnail, served by Parliament (attributed in the site footer, as on MP pages).
          // eslint-disable-next-line @next/next/no-img-element
          <img src={p.thumbnail_url} alt={p.name_display} width={120} height={120} loading="eager" fetchPriority="high"
            style={{ width: '120px', height: '120px', objectFit: 'cover', border: `1px solid rgba(20,16,13,0.25)`, background: '#d6cdb8' }} />
        )}
        <div style={{ flex: '1 1 260px', minWidth: 0 }}>
          <h1 style={{ fontSize: 'clamp(28px, 4vw, 42px)', fontWeight: 'bold', margin: '0 0 6px', lineHeight: 1.15 }}>{p.name_display}</h1>
          <p style={{ fontSize: '16px', margin: '0 0 4px' }}>
            {p.party_colour && <span aria-hidden style={{ display: 'inline-block', width: '12px', height: '12px', borderRadius: '50%', background: `#${p.party_colour}`, marginRight: '8px' }} />}
            {[p.party, p.peerage_type].filter(Boolean).join(' · ')}
          </p>
          {p.start_date && <p style={{ fontSize: '15px', margin: '0 0 4px' }}>{p.is_current ? 'Sitting since' : 'Sat from'} {fmt(p.start_date)}{!p.is_current && p.end_date ? ` to ${fmt(p.end_date)}` : ''}</p>}
          {status && <p style={{ fontSize: '15px', fontWeight: 'bold', color: ACCENT, margin: '0 0 4px', textTransform: 'uppercase', letterSpacing: '0.08em' }}>{status}</p>}
          {wasMp && (
            <p style={{ fontSize: '15px', margin: '6px 0 0' }}>
              <Link href={`/mps/${memberId}`} style={link}>Record as an MP</Link>
            </p>
          )}
        </div>
      </header>

      {/* Commissioner for Standards cases (owner, 7 Nov 2026, T1): one line, at every width, for a member with any. */}
      <StandardsCasesLine memberId={memberId} style={{ marginTop: '12px' }} />

      {/* Under 480px each section folds away, as on MP pages; from 480px up they read as before. */}
      <PhoneFolds folds={folds} />
      {/* EL1 (owner, 10 and 11 Nov 2026): only sources link outside. The peer's profile and register at Parliament are in
          this one Sources fold; each vote stays on its row. */}
      <PageSources sources={[
        { label: 'Profile on UK Parliament\u2019s Members website', href: parliamentProfileUrl(memberId) },
        interests.length > 0 && { label: 'Register of Lords\u2019 Interests on UK Parliament\u2019s Members website', href: parliamentRegisterUrl(memberId) },
      ]} />
    </OpenGovShell>
  );
}

// A peer who left before 4 July 2024 (Cowork ENTRY 369, owner approved in ENTRY 429). Only what their peers row holds:
// name as published, party or group, type of peerage, the dates of membership and the end reason, each 'Not published'
// where Parliament's record is blank. Posts are shown only once their Biography has been read into the row
// (posts_checked_at set; scripts/load-peers.ts or /api/sync-peers): until then the section is left out, as no figure is
// invented. Parliament's profile is in the Sources fold only.
const NOT_PUBLISHED = 'Not published';
function FormerPeerProfile({ p, wasMp }: { p: Peer; wasMp: boolean }) {
  const memberId = p.member_id;
  const posts = [...(p.government_posts ?? []), ...(p.opposition_posts ?? []), ...(p.other_posts ?? [])];
  const committees = p.committee_memberships ?? [];
  const facts: [string, string][] = [
    ['Party or group', p.party || NOT_PUBLISHED],
    ['Type of peerage', p.peerage_type || NOT_PUBLISHED],
    ['Joined the Lords', fmt(p.start_date) || NOT_PUBLISHED],
    ['Left the Lords', fmt(p.end_date) || NOT_PUBLISHED],
    ['Reason membership ended', p.end_reason || NOT_PUBLISHED],
  ];
  // The membership facts are the page's main content, so they are never folded; posts fold on phones as on the full page.
  const membership = (
      <section data-main-action style={{ color: INK }}>
        <h2 id="peer-membership" style={h2}>Membership of the House of Lords</h2>
        <dl style={{ margin: 0, fontSize: '15px' }}>
          {facts.map(([k, v]) => (
            <div key={k} style={{ display: 'flex', flexWrap: 'wrap', gap: '0 12px', padding: '6px 0', borderBottom: divider }}>
              <dt style={{ fontWeight: 'bold', flex: '0 0 13em', maxWidth: '100%' }}>{k}</dt>
              <dd style={{ margin: 0, flex: '1 1 12em', minWidth: 0 }}>{v}</dd>
            </div>
          ))}
        </dl>
      </section>
  );
  const folds: Fold[] = [];
  if (p.posts_checked_at && (posts.length > 0 || committees.length > 0)) folds.push({
    id: 'posts',
    label: 'Posts held',
    summary: `${(posts.length + committees.length).toLocaleString('en-GB')} ${posts.length + committees.length === 1 ? 'post' : 'posts'}`,
    node: (
      <div style={{ color: INK }}>
        <h2 id="peer-posts" style={h2}>Posts held</h2>
        <PostList posts={posts} current={false} />
        <PostList posts={posts} current />
        {committees.length > 0 && (
          <>
            <h3 style={{ fontSize: '15px', textTransform: 'uppercase', letterSpacing: '0.1em', margin: '12px 0 4px' }}>Committees</h3>
            <PostList posts={committees} current={false} />
            <PostList posts={committees} current />
          </>
        )}
        {newestPostDate([posts, committees]) && <RecordDate text={`Updated ${newestPostDate([posts, committees])}`} source="peers posts: newest start or end date" />}
      </div>
    ),
  });
  return (
    <OpenGovShell pageStamp="House of Lords">
      <JsonLd data={buildBreadcrumbs([{ name: 'Home', path: '/' }, { name: 'House of Lords', path: '/lords' }, { name: p.name_display, path: `/lords/${memberId}` }])} />
      <BackLink fallbackHref="/lords" />
      <header style={{ display: 'flex', gap: '18px', alignItems: 'flex-start', flexWrap: 'wrap', marginBottom: '8px', color: INK }}>
        {p.thumbnail_url && (
          // Parliament's official thumbnail, served by Parliament (attributed in the site footer, as on MP pages).
          // eslint-disable-next-line @next/next/no-img-element
          <img src={p.thumbnail_url} alt={p.name_display} width={120} height={120} loading="eager" fetchPriority="high"
            style={{ width: '120px', height: '120px', objectFit: 'cover', border: `1px solid rgba(20,16,13,0.25)`, background: '#d6cdb8' }} />
        )}
        <div style={{ flex: '1 1 260px', minWidth: 0 }}>
          <h1 style={{ fontSize: 'clamp(28px, 4vw, 42px)', fontWeight: 'bold', margin: '0 0 6px', lineHeight: 1.15 }}>{p.name_display}</h1>
          <p style={{ fontSize: '15px', fontWeight: 'bold', color: ACCENT, margin: '0 0 4px', textTransform: 'uppercase', letterSpacing: '0.08em' }}>Former member of the House of Lords</p>
          {wasMp && (
            <p style={{ fontSize: '15px', margin: '6px 0 0' }}>
              <Link href={`/mps/${memberId}`} style={link}>Record as an MP</Link>
            </p>
          )}
        </div>
      </header>
      <StandardsCasesLine memberId={memberId} style={{ marginTop: '12px' }} />
      {membership}
      {folds.length > 0 && <PhoneFolds folds={folds} />}
      <PageSources sources={[{ label: 'Profile on UK Parliament\u2019s Members website', href: parliamentProfileUrl(memberId) }]} />
    </OpenGovShell>
  );
}

// ENTRY 874 (2): no generateStaticParams on Vercel (lib/vercel-no-save.ts macOnlyParams), so the page renders per request there.
export const generateStaticParams = macOnlyParams(staticParams);
