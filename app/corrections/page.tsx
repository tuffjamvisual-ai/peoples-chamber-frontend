import type { Metadata } from 'next';
import Link from 'next/link';
import OpenGovShell from '../components/OpenGovShell';
import BackLink from '../components/BackLink';
import { allEditorials, getEditorial } from '@/lib/editorials-source';
import { CORRECTIONS_PARAGRAPHS, NO_CORRECTIONS, correctionsFrom } from '@/lib/corrections';

import { noVercelSave } from '@/lib/vercel-no-save';
// ENTRY 1013 (owner approved 13:39, 4 Dec 2026): the corrections page, the owner's text word for word (lib/corrections.ts),
// then every piece corrected in the last 12 months, newest first: date, the headline linked to the piece, and the dated
// correction note's own text. The layout of /editorial-standards and /about (no new design). In the sitemap; linked from
// the About page and each report's corrections line. Read with the 'editorials' tag (the cached list), so a new note shows
// when the piece is republished.
export const metadata: Metadata = {
  title: 'Corrections',
  // The first sentence (ENTRY 1013).
  description: 'When we get a fact wrong, we correct the article and add a dated note explaining what changed.',
  alternates: { canonical: '/corrections' },
};

const EMAIL = 'contact@opengovt.uk';
const LINK = { color: 'inherit', textDecoration: 'underline' } as const;
const longDay = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/London' });

function withEmail(text: string) {
  return text.split(/(contact@opengovt\.uk)/).map((s, i) => (s === EMAIL ? <a key={i} href={`mailto:${EMAIL}`} style={LINK}>{EMAIL}</a> : s));
}

export default async function CorrectionsPage() {
  await noVercelSave();
  // A failed read shows the text without the list rather than failing the page, and says nothing about corrections.
  // The cached list keeps the notes' dates only (lib/editorials-source.ts), so each piece with a note is read in full
  // (its own cached read) for the notes' text: about ten pieces.
  const rows = await allEditorials()
    .then((list) => Promise.all(list.filter((e) => e.updateNote?.length).map(async (e) => ({ ...e, updateNote: (await getEditorial(e.slug))?.updateNote ?? [] }))))
    .then((pieces) => correctionsFrom(pieces, new Date())).catch((e) => {
    console.error('/corrections:', e instanceof Error ? e.message : String(e));
    return null;
  });
  return (
    <OpenGovShell>
      <BackLink
        fallbackHref="/"
        label="← Back"
        className="no-hover-scale"
        style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', marginTop: '-6%', marginBottom: '12px', color: '#14100d', textDecoration: 'none', fontSize: 'clamp(18px, 2.2vw, 28px)' }}
      />
      <header style={{ marginBottom: '5%' }}>
        <p style={{ fontSize: '15px', textTransform: 'uppercase', letterSpacing: '0.3em', marginBottom: '12px', transform: 'rotate(-0.2deg)' }}>
          opengovt
        </p>
        <h1 style={{ fontSize: 'clamp(28px, 4vw, 46px)', fontWeight: 'bold', letterSpacing: '-0.02em', marginBottom: '12px', transform: 'rotate(-0.3deg)', textShadow: '1px 1px 0px rgba(0,0,0,0.1)' }}>
          Corrections
        </h1>
      </header>
      <article style={{ maxWidth: '640px', margin: '0 auto' }}>
        <div style={{ fontSize: '17px', lineHeight: 1.85, letterSpacing: '0.01em' }}>
          {CORRECTIONS_PARAGRAPHS.map((para, idx) => (
            <p key={idx} style={{ marginBottom: '20px' }}>{withEmail(para)}</p>
          ))}
          {rows && rows.length === 0 && <p style={{ marginBottom: '20px' }}>{NO_CORRECTIONS}</p>}
          {rows && rows.length > 0 && rows.map((r, idx) => (
            <p key={idx} style={{ marginBottom: '20px' }}>
              {longDay(r.date)} | <Link href={`/${r.kind === 'briefing' ? 'briefings' : 'editorials'}/${r.slug}`} style={LINK}>{r.headline}</Link> | {r.text}
            </p>
          ))}
        </div>
      </article>
    </OpenGovShell>
  );
}
