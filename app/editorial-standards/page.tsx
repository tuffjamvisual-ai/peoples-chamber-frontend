import type { Metadata } from 'next';
import Link from 'next/link';
import OpenGovShell from '../components/OpenGovShell';
import BackLink from '../components/BackLink';
import { EDITORIAL_STANDARDS as BLOCKS } from '@/lib/editorial-standards';

import { noVercelSave } from '@/lib/vercel-no-save';
// ENTRY 1012 (owner "go" 12:56, 4 Dec 2026): the editorial standards page, word for word from "Claude outputs/drafts/
// editorial-standards-OWNER.txt" (md5 91a86f5e2cea38ffb301357c1c1e8760): its six headings and paragraphs in order (the
// TITLE line is the page heading). "contact@opengovt.uk" is a mailto link and "legal pages" links to /terms; "Our view"
// is plain text. The About page's layout (app/about/page.tsx), no new design. Linked from the About page and from each
// report's corrections line (app/components/EvidencePanel.tsx); listed in the sitemap (lib/sitemap/main.ts). Text: lib/editorial-standards.ts.

export const metadata: Metadata = {
  title: 'Editorial standards',
  // The first sentence (ENTRY 1012).
  description: "Our investigations are based on public records, including official documents, government statistics, parliamentary answers, court and tribunal decisions, regulatory findings and published accounts.",
  alternates: { canonical: '/editorial-standards' },
};

const EMAIL = 'contact@opengovt.uk';
const LINK = { color: 'inherit', textDecoration: 'underline' } as const;

// The paragraph's text with the email address as a mailto link and "legal pages" as a link to /terms.
function rich(text: string) {
  const parts = text.split(/(contact@opengovt\.uk|legal pages)/);
  return parts.map((s, i) =>
    s === EMAIL ? <a key={i} href={`mailto:${EMAIL}`} style={LINK}>{EMAIL}</a>
      : s === 'legal pages' ? <Link key={i} href="/terms" style={LINK}>legal pages</Link>
        : s);
}

export default async function EditorialStandardsPage() {
  await noVercelSave();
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
          Editorial standards
        </h1>
      </header>
      <article style={{ maxWidth: '640px', margin: '0 auto' }}>
        <div style={{ fontSize: '17px', lineHeight: 1.85, letterSpacing: '0.01em' }}>
          {BLOCKS.map(([kind, text], idx) =>
            kind === 'h'
              ? <h2 key={idx} style={{ fontSize: '1.1em', fontWeight: 'bold', marginTop: '28px', marginBottom: '6px' }}>{text}</h2>
              : <p key={idx} style={{ marginBottom: '20px' }}>{rich(text)}</p>)}
        </div>
      </article>
    </OpenGovShell>
  );
}
