// Evidence panel — sits at the foot of an article (editorial, investigation, profile).
// Shows how the piece was checked. Rows render only when they apply, so a neutral
// data page can show just the baseline (AI use + corrections) while an investigation
// shows records reviewed, who was contacted and whether they replied.
// Part of the "report more, perform less" standing rule (accountability shown, not claimed).

import { SourcesList, type EvidenceRecord } from './SourcesList';

const INK = '#14100d';
const ACCENT = '#7a1612';
const HAIRLINE = 'rgba(20,16,13,0.25)';
const MONO = "var(--font-special-elite), monospace";

export type { EvidenceRecord };

// "Facts last checked" as written, except an ISO date (YYYY-MM-DD), which shows as "23 October 2026".
export function formatLastChecked(value: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return value;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  if (d.getUTCFullYear() !== Number(m[1]) || d.getUTCMonth() !== Number(m[2]) - 1 || d.getUTCDate() !== Number(m[3])) return value;
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}

export type EvidencePanelProps = {
  recordsReviewed?: EvidenceRecord[];
  contacted?: string;
  response?: string;
  lastChecked?: string; // human label, e.g. "11 July 2026"
  correctionsEmail?: string;
  aiDisclosure?: string;
  // The sources are already listed above the panel (the /sources page): leave the records row out.
  sourcesShownAbove?: boolean;
};

// AI-use disclosure temporarily removed from rendering (pending a decision on how
// to properly disclose it). Preserved here so it can be reinstated later.
// const DEFAULT_AI =
//   'Researched and drafted with AI tools; every figure is verified against the named public records above before publication.';

function Row({ label, first = false, children }: { label: string; first?: boolean; children: React.ReactNode }) {
  return (
    <div className="ev-row" style={{ padding: '7px 0', borderTop: first ? 'none' : `1px solid ${HAIRLINE}` }}>
      <div style={{ fontFamily: MONO, fontSize: '15px', textTransform: 'uppercase', letterSpacing: '0.12em', color: ACCENT }}>{label}</div>
      <div style={{ fontFamily: MONO, fontSize: '15px', lineHeight: 1.6, color: INK }}>{children}</div>
    </div>
  );
}

export default function EvidencePanel({
  recordsReviewed,
  contacted,
  response,
  lastChecked,
  correctionsEmail = 'contact@opengovt.uk',
  sourcesShownAbove = false,
  // aiDisclosure = DEFAULT_AI, // temporarily not rendered — see note above
}: EvidencePanelProps) {
  const showRecords = !!recordsReviewed?.length && !sourcesShownAbove;
  // With nothing recorded about the checks, only the corrections line shows, without the heading (owner, 4 Nov 2026).
  const hasChecks = showRecords || !!contacted || !!response || !!lastChecked;
  // The heading says what the panel holds (T1-CITE option a, Cowork 13 Nov 2026): "How this piece was checked" only when
  // there is an account of the checks (who was contacted, their response, or the records reviewed); with only the date,
  // the heading is "Facts last checked" and the date sits under it.
  const dateOnly = !!lastChecked && !showRecords && !contacted && !response;
  const heading = dateOnly ? 'Facts last checked' : 'How this piece was checked';
  return (
    <aside
      aria-label={hasChecks ? heading : 'Corrections'}
      style={{ marginTop: '44px', padding: '18px 20px 8px', border: `1px solid ${HAIRLINE}`, borderTop: `3px solid ${ACCENT}`, background: 'rgba(107,36,23,0.03)' }}
    >
      {/* Label beside the text on wider screens; stacked above it on phones, where a 150px
          label column left the records a few characters wide. */}
      <style>{`
        .ev-row { display: grid; grid-template-columns: 150px minmax(0, 1fr); gap: 8px 16px; }
        @media (max-width: 600px) { .ev-row { grid-template-columns: minmax(0, 1fr); gap: 4px; } }
      `}</style>
      {hasChecks && (
        <p style={{ fontFamily: MONO, fontSize: '15px', textTransform: 'uppercase', letterSpacing: '0.2em', color: ACCENT, margin: '0 0 6px' }}>
          {heading}
        </p>
      )}
      {dateOnly && (
        <p style={{ fontFamily: MONO, fontSize: '15px', lineHeight: 1.6, color: INK, margin: '0 0 7px' }}>{formatLastChecked(lastChecked!)}</p>
      )}
      {showRecords && (
        <Row label="Records reviewed">
          <SourcesList records={recordsReviewed!} />
        </Row>
      )}
      {contacted && <Row label="Contacted">{contacted}</Row>}
      {response && <Row label="Response">{response}</Row>}
      {lastChecked && !dateOnly && <Row label="Facts last checked">{formatLastChecked(lastChecked)}</Row>}
      <Row label="Corrections" first={!hasChecks}>
        {/* ENTRY 1033 (owner 'fix' 17:41, 4 Dec 2026; standing rule 1034): on phones and tablets the site's touch rule (app/globals.css
            'Phones and tablets') made each link on this line a 44px inline-block box, so the lines looked double spaced. The
            .ev-inline override (app/globals.css, after that layer) keeps these links inline, as links in running text are
            (no padding: 44px tap areas would overlap the lines above and below, T2). Kept in this <div> so the row keeps its typewriter font
            (a <p> took the phone reading serif, T2). ' · ' between the two page links. Same words, colours, place. */}
        <span className="ev-inline">
          Spotted an error? <a href={`mailto:${correctionsEmail}`} style={{ color: ACCENT, textDecoration: 'underline' }}>{correctionsEmail}</a>. Corrections are logged.{' '}
          {/* ENTRY 1012 (owner, 4 Dec 2026): the editorial standards page, a plain link styled as the email link on this line. */}
          <a href="/editorial-standards" style={{ color: ACCENT, textDecoration: 'underline' }}>Editorial standards</a>{' · '}
          {/* ENTRY 1013 (owner, 4 Dec 2026): beside it, styled the same. */}
          <a href="/corrections" style={{ color: ACCENT, textDecoration: 'underline' }}>Corrections</a>
        </span>
      </Row>
      {/* AI-use row temporarily removed from rendering (pending a disclosure decision):
      <Row label="AI use">{aiDisclosure}</Row> */}
    </aside>
  );
}
