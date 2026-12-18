import { Fragment } from 'react';
// Shared editorial article renderer. Used by both /editorials/[slug]
// (Investigations) and /briefings/[slug] (Briefings) — the only differences
// between the two are the page stamp and the back-link target, passed in.

import Link from 'next/link';
import OpenGovShell from './OpenGovShell';
import BackLink from './BackLink';
import type { ReadNextLink } from '@/lib/read-next';
import ExploreNext from './ExploreNext';
import ReportEnd from './ReportEnd';
import type { RelatedLink } from '@/lib/related-links';
import type { ReactNode } from 'react';
import KeyStat from './KeyStat';
import DataBlock from './DataBlock';
import type { Block, EditorialEntry, FigureBlock } from '@/lib/editorials/types';
import ContentBadge from './ContentBadge';
import SourcesFold from './SourcesFold';
import AnswerCompare from './AnswerCompare';
import { bylineName, hasCreditInText, isOriginalInvestigation, publishedDateTimeLabel, CREDIT_LABEL, CREDIT_TEXT } from '@/lib/editorials/original';
import { isCorrection, isLeadUpdate } from '@/lib/corrections';
import BodyFold, { foldHref } from './BodyFold';
import { SourcesList } from './SourcesList';
import EvidencePanel from './EvidencePanel';
import ShareButton from './ShareButton';
import { readingLabel } from '@/lib/reading-time';
import { shownUpdateIso } from '@/lib/JsonLd';
import { PHONE } from '@/lib/breakpoints';
import { standfirstRepeatsOpening } from '@/lib/editorials/standfirst';
import { phonePlan, type Chain } from '@/lib/editorials/phone-folds';
import { SectionFold } from './ReadOn';

const INK = '#14100d';
const INK_SOFT = '#14100d';
const HAIRLINE = 'rgba(20,16,13,0.25)';
const ACCENT = '#7a1612';

export default function EditorialArticle({ piece, stamp, backHref, basePath, readNext = [], related, banner }: { banner?: ReactNode; related?: RelatedLink[]; piece: EditorialEntry; stamp: string; backHref: string; basePath: '/editorials' | '/briefings'; readNext?: ReadNextLink[] }) {
  const sources = piece.evidence?.recordsReviewed ?? [];
  const showStandfirst = !!piece.standfirst?.trim() && !standfirstRepeatsOpening(piece.standfirst, piece.body);
  // Briefings keep their publish date only (T1-UPDATED, Cowork 13 Nov 2026).
  const updatedIso = basePath === '/briefings' ? null : shownUpdateIso(piece.updateNote, piece.publishedAt);
  // ENTRY 1344/1344a/1344c (owner rule 12 Dec 2026; byline on every article, owner 21:46): every piece shows 'By John Sanders'
  // (lib/editorials/original.ts bylineName); an original investigation also shows its original publication date and time (the stored first publish time, never moved by updates; date only when none is
  // stored) and the credit notice under the text, unless its text already carries it. Reports only, not briefings.
  const original = basePath === '/editorials' && isOriginalInvestigation(piece);
  const byline = bylineName(piece);
  const publishedLabel = (original && publishedDateTimeLabel(piece.publishedTime)) || (piece.publishedAt ? new Date(piece.publishedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/London' }) : null);
  const showCredit = original && !hasCreditInText(piece.body);
  // ENTRY 1435: lead updates ('Update, <date>: ...') at the top; the Updates list at the end keeps every other note.
  const leadUpdates = (piece.updateNote ?? []).filter((u) => isLeadUpdate(u.text));
  const endNotes = (piece.updateNote ?? []).filter((u) => !isLeadUpdate(u.text));
  // The article text (ART-SUMMARY's tabs taken out again, owner approved 18 Nov 2026, Cowork ENTRY 292: the standfirst is the summary).
  const articleText = (
    <>
        {/* data-article-body: the article text, never folded; the phone length check leaves it out (QA2d, owner, 9 Nov 2026). */}
        {/* ENTRY 1274a (owner, 9 Dec 2026, TEST BUILD ONLY until the owner sees pictures): a drop cap on the first body
            paragraph of an article (not briefings), about three lines deep, typewriter font, the site's dark red. CSS
            ::first-letter only, so the text and what screen readers hear are unchanged. */}
        {basePath === '/editorials' && <style>{`#article-text > p:first-child::first-letter { float: left; font-family: var(--font-special-elite), monospace; font-weight: bold; font-size: 4.6em; line-height: 0.82; margin: 0.06em 0.1em 0 0; color: ${ACCENT}; }`}</style>}
        {/* The main action (UX3a, A6): the standfirst when it shows, otherwise the start of the text. */}
        <article id="article-text" data-own-folds="" data-article-body="" data-main-action={showStandfirst ? undefined : ''} style={{ scrollMarginTop: '24px',  fontFamily: 'var(--font-special-elite), monospace', fontSize: '16px', lineHeight: 1.75, color: INK }}>
          <ReportBody body={piece.body} paragraphs={showStandfirst ? 2 : 3} />
          {showCredit && (
            <aside aria-label={CREDIT_LABEL} data-credit-notice="" style={{ borderTop: `1px solid ${HAIRLINE}`, margin: '20px 0 24px', paddingTop: '12px', fontSize: '14px', lineHeight: 1.6, color: INK }}>
              <p style={{ margin: '0 0 4px', fontWeight: 'bold', color: ACCENT, letterSpacing: '0.02em' }}>{CREDIT_LABEL}</p>
              <p style={{ margin: 0 }}>{CREDIT_TEXT}</p>
            </aside>
          )}
          {/* Updates to a published piece, newest first, after the text and before the evidence (owner's approval, 29 Oct 2026). */}
          {endNotes.length > 0 && (
            <section aria-labelledby="article-updates" style={{ borderTop: `1px solid ${HAIRLINE}`, paddingTop: '16px', margin: '8px 0 24px' }}>
              {/* On phones and tablets a closed fold labelled with the number of updates (ENTRY 135 H2, 16 Nov 2026), so the
                  report keeps within the length limit; the label says updates exist. From 1,024px up as before. */}
              <SectionFold
                title="Updates"
                label={`Updates (${endNotes.length})`}
                headingId="article-updates"
                headingStyle={{ fontSize: '15px', fontWeight: 'bold', letterSpacing: '0.18em', textTransform: 'uppercase', color: ACCENT, margin: '0 0 10px' }}
              >
              {endNotes.map((u) => (
                <p key={u.date + u.text.slice(0, 20)} style={{ fontSize: '15px', lineHeight: 1.6, color: INK, margin: '0 0 10px', overflowWrap: 'break-word' }}>
                  {/* ENTRY 1018 (owner, 4 Dec 2026): a correction note ('Correction, <date>: ...', ENTRY 1015) shows as its own text,
                      without the 'Updated <date>: ' prefix (the date is in the note); every other note as before. */}
                  {isCorrection(u.text) ? u.text : <>Updated {new Date(u.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })}: {u.text}</>}
                </p>
              ))}
              </SectionFold>
            </section>
          )}
          {/* ART-SOURCES (owner approved 18 Nov 2026, ENTRY 290): the sources folded at the end of the article, closed, opening
              in place, with the "How this piece was checked" panel under the list as the sources page had it; was one
              "Sources (N)" link to that page (2 Nov 2026), which now redirects here (#sources). */}
          {sources.length > 0 && (
            <SourcesFold count={sources.length}>
              <SourcesList records={sources} />
              {piece.evidence && <EvidencePanel {...piece.evidence} sourcesShownAbove />}
            </SourcesFold>
          )}
          {basePath === '/editorials' && (
            <div className="art-actions" style={{ margin: '0 0 16px' }}>
              <ShareButton title={piece.headline} />
            </div>
          )}
          {/* The one Related list (T1-5x S6): the piece's related links or Read next, then the data and more reports, at most 3. */}
          {/* Reports: not shown below 768px (owner, 26 Nov 2026, Cowork ENTRY 693; app/globals.css .og-related-rep). */}
          <div className={basePath === '/editorials' ? 'og-related-rep' : undefined}><ExploreNext piece={piece} lead={related ?? readNext} /></div>
          {/* Reports only (owner, 25 Nov 2026, Cowork ENTRY 670): the newsletter sign up. */}
          {basePath === '/editorials' && <ReportEnd />}
        </article>
    </>
  );
  return (
    <OpenGovShell pageStamp={stamp}>
      {banner}
      <BackLink fallbackHref={backHref} label="← Reports" className="no-hover-scale" style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', marginTop: '-6%', marginBottom: '12px', color: INK, textDecoration: 'none', fontSize: 'clamp(18px, 2.2vw, 28px)', transform: 'rotate(-0.2deg)' }} />
      {/* ART-WIDTH (owner approved 17 Nov 2026, Cowork ENTRY 257/259 option b): from 1,024px the whole article (picture,
          headline, standfirst, text, figures, tables, sources) is one column the width of its running text (70 characters at the
          body's 16px, D4), centred in the page folder, so there is no empty strip beside the text; the 70ch is measured in the body text's own font. Phones
          and tablets unchanged. */}
      <style>{`@media (min-width: 1024px) { .art-col { max-width: 70ch; margin: 0 auto; font-family: var(--font-special-elite), monospace; font-size: 16px; } }`}</style>
      <div className="art-col">

      {piece.heroImage && (
        <figure style={{ position: 'relative', margin: '0 0 28px', maxWidth: '100%' }}>
          {/* Hand-drawn SVG ink border filter — shared with the rest of the site. */}
          <svg width="0" height="0" style={{ position: 'absolute', pointerEvents: 'none' }} aria-hidden>
            <defs>
              <filter id="handDrawnEdgeEditorial" x="-5%" y="-5%" width="110%" height="110%">
                <feTurbulence type="fractalNoise" baseFrequency="0.018" numOctaves="2" seed="5" result="noise" />
                <feDisplacementMap in="SourceGraphic" in2="noise" scale="5" xChannelSelector="R" yChannelSelector="G" />
              </filter>
            </defs>
          </svg>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={piece.heroImage}
            alt={piece.heroAlt || piece.headline}
            style={{ display: 'block', width: '100%', aspectRatio: '16 / 9', objectFit: 'cover' }}
          />
          <div
            aria-hidden
            style={{ position: 'absolute', inset: 0, border: '3px solid #14100d', filter: 'url(#handDrawnEdgeEditorial)', pointerEvents: 'none' }}
          />
        </figure>
      )}

      <div {...(basePath === '/editorials' ? { 'data-report-page': '' } : {})} style={{ fontFamily: 'var(--font-special-elite), monospace', width: '100%' }}>
        {/* Phones (UX2n, owner approved through Cowork, 10 Nov 2026): the share control straight under the headline, above
            the standfirst, which is unchanged. CSS order, the same with JavaScript off; from 640px up, as before. */}
        <style>{`@media ${PHONE} { .art-head { display: flex; flex-direction: column; } .art-head > .art-sf { order: 2; } .art-head > .art-after { order: 3; } .art-head > .art-actions { order: 1; margin-top: 0; } .art-head { padding-bottom: 12px !important; margin-bottom: 14px !important; } }`}</style>
        <header className="art-head" style={{ borderBottom: `1px solid ${HAIRLINE}`, paddingBottom: '24px', marginBottom: '28px' }}>
          <ContentBadge kind={piece.kind} opinion={piece.opinion} />
          {piece.kicker && (
            <p style={{ fontSize: '15px', textTransform: 'uppercase', letterSpacing: '0.3em', marginBottom: '14px', color: ACCENT, fontFamily: 'var(--font-special-elite), monospace', fontWeight: 'bold' }}>
              {piece.kicker}
            </p>
          )}
          <h1 style={{ fontFamily: 'var(--font-special-elite), monospace', fontSize: 'clamp(24px, 3.4vw, 40px)', fontWeight: 'bold', letterSpacing: '0.01em', lineHeight: 1.1, marginBottom: '20px' }}>
            {piece.headline}
          </h1>
          {/* The stored standfirst, at every width, unless it repeats the opening paragraph (owner, 5 Nov 2026). */}
          {showStandfirst && (
            <p data-main-action className="art-sf" style={{ fontSize: '18px', lineHeight: 1.5, margin: '12px 0 0', color: INK }}>{piece.standfirst}</p>
          )}
          {/* One Sources list per report, at the end of the article (owner, 10 Nov 2026, T1-5r). The share control ("Copy
              link") is at the end of the article (T1-5x, owner 10 Nov 2026). No "By opengovt" line: every report is by
              opengovt; another author is still named. */}
          {byline && (
            <div className="art-after" style={{ marginTop: '20px', fontSize: '15px', color: INK_SOFT, fontFamily: 'var(--font-special-elite), monospace', letterSpacing: '0.12em', textTransform: 'uppercase' }}>
              By {byline}
            </div>
          )}
          {publishedLabel && (
            <div className="art-after" style={{ marginTop: '8px', fontSize: '15px', color: INK_SOFT, fontFamily: 'var(--font-special-elite), monospace', letterSpacing: '0.12em', textTransform: 'uppercase' }}>
              {original && piece.publishedTime ? <time dateTime={new Date(piece.publishedTime).toISOString()}>{publishedLabel}</time> : publishedLabel}
              {/* T1-UPDATED (owner approved 12 Nov, Cowork 13 Nov 2026): the latest stored update date, only when later than the
                  publish date; the same on phones and wider screens. */}
              {updatedIso && <> · Updated {new Date(updatedIso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })}</>}
              {' · '}{readingLabel(piece)}
            </div>
          )}
          {piece.opinion && (
            <div className="art-after" style={{ marginTop: '20px', borderLeft: `4px solid ${ACCENT}`, background: 'rgba(107,36,23,0.06)', padding: '10px 14px' }}>
              <span style={{ fontSize: '15px', fontWeight: 'bold', letterSpacing: '0.18em', textTransform: 'uppercase', color: ACCENT }}>Commentary</span>
              <span style={{ display: 'block', fontSize: '15px', color: INK, marginTop: '4px', fontStyle: 'italic', lineHeight: 1.5 }}>
                This is an opinion piece. It reflects the author&rsquo;s view and is not one of our investigations, which are checked against the facts.
              </span>
            </div>
          )}
        </header>

        {/* ENTRY 1435 (owner 18 Dec 2026): a lead update note, under the summary and before the text; the update notes' own
            type size and colour, set off by rules above and below. */}
        {leadUpdates.length > 0 && (
          <aside aria-label="Update" data-lead-update="" style={{ borderTop: `1px solid ${HAIRLINE}`, borderBottom: `1px solid ${HAIRLINE}`, margin: '20px 0 24px', padding: '12px 0 2px' }}>
            {leadUpdates.map((u) => (
              <Fragment key={u.date + u.text.slice(0, 20)}>
                <p style={{ fontSize: '15px', lineHeight: 1.6, color: INK, margin: '0 0 10px', overflowWrap: 'break-word' }}>{u.text}</p>
                {u.figure && <Figure block={u.figure} />}
              </Fragment>
            ))}
          </aside>
        )}

        {articleText}

      </div>



      </div>
    </OpenGovShell>
  );
}

// Inline links in editorial text, written as [words](/internal/path). Only paths on this
// site (starting with "/") become links; anything else is left as plain text.
const INLINE_LINK = /\[([^\]]+)\]\((\/[^)\s]*)\)/g;
function withLinks(text: string): React.ReactNode {
  if (!text.includes('](/')) return text;
  const out: React.ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(INLINE_LINK)) {
    const at = m.index ?? 0;
    if (at > last) out.push(text.slice(last, at));
    out.push(
      <Link key={at} href={m[2]} style={{ color: INK, textDecoration: 'underline', textUnderlineOffset: '3px', textDecorationColor: ACCENT }}>
        {m[1]}
      </Link>
    );
    last = at + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

// The body as it reads from 1,024px up; on phones and tablets the first 3 paragraphs, then "Continue reading" (lib/editorials/phone-folds.ts).
// afterFirst: shown after the first block (the phones' "On this page" list for a report without a standfirst, UX3b).
function ReportBody({ body, afterFirst, paragraphs = 3 }: { body: Block[]; afterFirst?: ReactNode; paragraphs?: number }) {
  const plan = phonePlan(body, paragraphs);
  if (!plan) return <>{body.map((block, i) => <Fragment key={`b${i}`}>{renderBlock(block, i)}{i === 0 && afterFirst}</Fragment>)}</>;
  let at = 0; // keeps each block's index as it is in the body
  const run = (blocks: Block[]) => blocks.map((block) => { const i = at++; return <Fragment key={`b${i}`}>{renderBlock(block, i)}{i === 0 && afterFirst}</Fragment>; });
  const rest = (c: Chain): ReactNode => (
    <>
      {run(c.blocks)}
      {c.next && (
        <>
          <details className="rf-d rf-more"><summary>Continue reading</summary></details>
          <div className="rf-b">{rest(c.next)}</div>
        </>
      )}
    </>
  );
  return (
    <>
      {rest(plan.lead)}
      {plan.sections.map((s) => {
        const i = at++;
        return (
          <Fragment key={`s${i}`}>
            <div className="rf-h">{renderBlock(s.heading, i)}</div>
            <details className="rf-d" open={s.open}><summary>{s.heading.type === 'heading' ? s.heading.text : ''}</summary></details>
            <div className="rf-b">{rest(s.chain)}</div>
          </Fragment>
        );
      })}
    </>
  );
}

// ENTRY 1435c: a chart; as wide as the text column (phones: full width), never wider than its own pixels; caption under it.
function Figure({ block }: { block: FigureBlock }) {
  return (
    <figure style={{ margin: '4px 0 14px' }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={block.src} alt={block.alt} width={block.width} height={block.height} decoding="async" style={{ display: 'block', width: '100%', maxWidth: `${block.width}px`, height: 'auto' }} />
      <figcaption style={{ marginTop: '8px', fontSize: '14px', lineHeight: 1.5, color: INK }}>{block.caption}</figcaption>
    </figure>
  );
}

function renderBlock(block: Block, i: number): React.ReactNode {
  switch (block.type) {
    case 'figure':
      return <Figure key={i} block={block} />;
    case 'paragraph':
      // ENTRY 1274 (owner 9 Dec 2026 19:35): body paragraphs closer together, 0.6em (about 10px; was 20px); line height
      // and the space above headings unchanged.
      return <p key={i} style={{ marginBottom: '0.6em' }}>{withLinks(block.text)}</p>;
    case 'list':
      return <ul key={i} style={{ margin: '0 0 20px', paddingLeft: '1.4em', listStyle: 'disc' }}>{block.items.map((t, j) => <li key={j} style={{ marginBottom: '4px' }}>{withLinks(t)}</li>)}</ul>;
    case 'fold':
      return <BodyFold key={i} label={block.label}>{block.items.map((t, j) => { const href = foldHref(t.url); return <li key={j} style={{ marginBottom: '4px', overflowWrap: 'anywhere' }}>{href ? <a href={href} target="_blank" rel="noopener noreferrer" style={{ display: 'block', color: INK, textDecoration: 'underline', textUnderlineOffset: '3px', textDecorationColor: ACCENT }}>{t.text}</a> : t.text}</li>; })}</BodyFold>;
    case 'table':
      // ENTRY 878: a real table; its own box scrolls sideways on a narrow screen (the page never does).
      return (
        <div key={i} data-og-table="" style={{ overflowX: 'auto', margin: '0 0 20px' }}>
          <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: '15px', lineHeight: 1.45 }}>
            <thead><tr>{block.header.map((h, j) => <th key={j} scope="col" style={{ textAlign: j === 0 ? 'left' : 'right', padding: '8px 10px', borderBottom: '2px solid currentColor', fontWeight: 'bold', verticalAlign: 'bottom' }}>{h}</th>)}</tr></thead>
            <tbody>{block.rows.map((r, j) => <tr key={j}>{r.map((c, k) => <td key={k} style={{ textAlign: k === 0 ? 'left' : 'right', padding: '8px 10px', borderBottom: '1px solid rgba(20,16,13,0.2)', verticalAlign: 'top', whiteSpace: k === 0 ? 'normal' : 'nowrap' }}>{c}</td>)}</tr>)}</tbody>
          </table>
        </div>
      );
    case 'statBlock':
      return <KeyStat key={i} stat={block.stat} label={block.label} context={block.context} />;
    case 'dataBlock':
      return <DataBlock key={i} headlineFigure={block.headlineFigure} context={block.context} source={block.source} sourceDate={block.sourceDate} historicalComparison={block.historicalComparison} />;
    case 'heading': {
      if (block.level === 2) {
        return (
          // T1-READ (owner approved 13 Nov 2026): a section heading inside a report is a quiet step, not a second title: about
          // 18px on phones rising to 22px from 1,024px, 24px above, 8px below, no rule. The page title is unchanged.
          <h2 key={i} style={{ fontFamily: 'var(--font-special-elite), monospace', fontSize: 'clamp(18px, calc(15.2px + 0.662vw), 22px)', lineHeight: 1.3, fontWeight: 'bold', letterSpacing: '0.01em', marginTop: '24px', marginBottom: '8px' }}>
            {block.text}
          </h2>
        );
      }
      const h3 = (
        <h3 key={`${i}-h`} style={{ fontFamily: 'var(--font-special-elite), monospace', fontSize: 'clamp(20px, 2.2vw, 26px)', fontWeight: 'bold', marginTop: block.photo ? '4px' : '28px', marginBottom: '12px' }}>
          {block.text}
        </h3>
      );
      if (!block.photo) return h3;
      const frameInner = (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={block.photo} alt={block.photoAlt || block.text} width={156} height={156} loading="lazy" decoding="async" style={{ display: 'block', width: '156px', height: '156px', objectFit: 'cover', filter: 'contrast(1.1) sepia(0.05)' }} />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/paperclip.webp" alt="" aria-hidden style={{ position: 'absolute', top: '-18px', right: '-3px', width: '39px', height: 'auto', transform: 'rotate(180deg)', transformOrigin: 'center', pointerEvents: 'none', filter: 'drop-shadow(0 2px 3px rgba(0,0,0,0.35))' }} />
        </>
      );
      const frameStyle: React.CSSProperties = {
        float: 'left', clear: 'left', margin: '4px 28px 10px 0',
        position: 'relative', background: '#ebe5d8', padding: '7px 7px 29px 7px',
        transform: 'rotate(-3deg)', boxShadow: '0 4px 8px rgba(0,0,0,0.2), inset 0 0 30px rgba(0,0,0,0.03)',
        filter: 'contrast(1.05) brightness(0.98)',
      };
      const photoNode = block.photoHref ? (
        <Link key={`${i}-p`} href={block.photoHref} style={{ ...frameStyle, display: 'block' }} className="no-hover-scale">{frameInner}</Link>
      ) : (
        <div key={`${i}-p`} style={frameStyle}>{frameInner}</div>
      );
      return [photoNode, h3];
    }
    case 'bioLine':
      return (
        <p key={i} style={{ fontFamily: 'var(--font-special-elite), monospace', fontSize: '15px', color: ACCENT, fontWeight: 'bold', letterSpacing: '0.02em', lineHeight: 1.5, marginTop: '-6px', marginBottom: '18px' }}>
          {block.text}
        </p>
      );
    case 'answerCompare':
      return <AnswerCompare key={i} block={block} />;
    case 'pullQuote':
      return (
        <blockquote key={i} style={{ borderLeft: `4px solid ${ACCENT}`, margin: '28px 0', padding: '8px 0 8px 22px', fontFamily: 'var(--font-special-elite), monospace', fontSize: 'clamp(20px, 2.2vw, 26px)', fontStyle: 'italic', lineHeight: 1.45, color: INK }}>
          {block.text}
        </blockquote>
      );
    case 'signature':
      return (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img key={i} src={block.src} alt={block.alt || 'Signature'} style={{ display: 'block', width: 'clamp(120px, 22vw, 170px)', height: 'auto', marginTop: '28px' }} />
      );
    case 'cta':
      return (
        <p key={i} style={{ margin: '36px 0 8px', paddingTop: '22px', borderTop: `1px solid ${HAIRLINE}` }}>
          <Link href={block.href} style={{ fontFamily: 'var(--font-special-elite), monospace', fontSize: 'clamp(15px, 1.7vw, 19px)', fontWeight: 'bold', color: ACCENT, textDecoration: 'underline', textUnderlineOffset: '4px', letterSpacing: '0.02em' }}>
            {block.text}
          </Link>
        </p>
      );
    case 'councilEntry':
      return (
        <section key={i} style={{ marginTop: '40px', marginBottom: '32px', paddingBottom: '24px', borderBottom: `1px solid ${HAIRLINE}` }}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '14px', marginBottom: '10px' }}>
            <span style={{ fontFamily: 'var(--font-special-elite), monospace', fontSize: 'clamp(36px, 4vw, 54px)', fontWeight: 'bold', color: ACCENT, lineHeight: 1 }}>{block.rank}</span>
            <h3 style={{ fontFamily: 'var(--font-special-elite), monospace', fontSize: 'clamp(20px, 2.4vw, 28px)', fontWeight: 'bold', letterSpacing: '0.04em', textTransform: 'uppercase', lineHeight: 1.15, margin: 0 }}>
              {block.councilSlug ? (
                <Link href={`/councils/${block.councilSlug}`} style={{ color: INK, textDecoration: 'underline', textUnderlineOffset: '4px' }}>{block.name}</Link>
              ) : block.name}
            </h3>
          </div>
          <p style={{ fontFamily: 'var(--font-special-elite), monospace', fontSize: '15px', color: ACCENT, marginBottom: '18px', letterSpacing: '0.02em', fontWeight: 'bold' }}>{block.topLine}</p>
          {block.paragraphs.map((para, j) => (<p key={j} style={{ marginBottom: '18px' }}>{withLinks(para)}</p>))}
          <p style={{ marginTop: '18px', padding: '2px 0 2px 14px', borderLeft: `3px solid ${ACCENT}`, fontFamily: 'var(--font-special-elite), monospace', fontSize: '15px', fontWeight: 'bold' }}>
            <span style={{ color: ACCENT, textTransform: 'uppercase', letterSpacing: '0.1em', marginRight: '6px' }}>Verdict:</span>
            {block.verdict}
          </p>
        </section>
      );
    case 'mpEntry':
      return (
        <section key={i} style={{ marginTop: '40px', marginBottom: '32px', paddingBottom: '24px', borderBottom: `1px solid ${HAIRLINE}` }}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '14px', marginBottom: '10px', flexWrap: 'wrap' }}>
            <span style={{ fontFamily: 'var(--font-special-elite), monospace', fontSize: 'clamp(36px, 4vw, 54px)', fontWeight: 'bold', color: ACCENT, lineHeight: 1 }}>{block.rank}</span>
            <h3 style={{ fontFamily: 'var(--font-special-elite), monospace', fontSize: 'clamp(20px, 2.4vw, 28px)', fontWeight: 'bold', letterSpacing: '0.04em', textTransform: 'uppercase', lineHeight: 1.15, margin: 0 }}>
              {block.memberId ? (
                <Link href={`/mps/${block.memberId}`} style={{ color: INK, textDecoration: 'underline', textUnderlineOffset: '4px' }}>{block.name}</Link>
              ) : block.name}
            </h3>
            {block.party && (
              <span style={{ fontFamily: 'var(--font-special-elite), monospace', fontSize: '15px', letterSpacing: '0.18em', textTransform: 'uppercase', color: INK_SOFT, padding: '3px 8px', border: `1px solid ${HAIRLINE}` }}>{block.party}</span>
            )}
          </div>
          <p style={{ fontFamily: 'var(--font-special-elite), monospace', fontSize: '15px', color: ACCENT, marginBottom: '18px', letterSpacing: '0.02em', fontWeight: 'bold' }}>{block.topLine}</p>
          {block.paragraphs.map((para, j) => (<p key={j} style={{ marginBottom: '18px' }}>{withLinks(para)}</p>))}
          <p style={{ marginTop: '18px', padding: '2px 0 2px 14px', borderLeft: `3px solid ${ACCENT}`, fontFamily: 'var(--font-special-elite), monospace', fontSize: '15px', fontWeight: 'bold' }}>
            <span style={{ color: ACCENT, textTransform: 'uppercase', letterSpacing: '0.1em', marginRight: '6px' }}>Verdict:</span>
            {block.verdict}
          </p>
        </section>
      );
    default:
      return null;
  }
}
