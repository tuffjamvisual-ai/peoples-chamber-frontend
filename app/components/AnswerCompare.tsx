// ENTRY 1343 (12 Dec 2026): the 'answerCompare' block. Two official answers side by side from about 600px, one above the
// other on phones (the grid wraps by width, so no media query is needed). Each answer is word for word from its record;
// the wording the answers share is highlighted, and each column links to its original record.
import type { Block } from '@/lib/editorials/types';

type Compare = Extract<Block, { type: 'answerCompare' }>;

const INK = '#14100d';
const ACCENT = '#7a1612';
const RULE = 'rgba(20,16,13,0.25)';
// Highlight: pale yellow behind ink text (contrast 15.6:1, well above 4.5:1).
const MARK = '#f6e3a1';

function marked(text: string, highlight?: string): React.ReactNode {
  if (!highlight) return text;
  const at = text.indexOf(highlight);
  if (at < 0) return text;
  return (
    <>
      {text.slice(0, at)}
      <mark style={{ background: MARK, color: INK, padding: '0 2px', boxDecorationBreak: 'clone', WebkitBoxDecorationBreak: 'clone' }}>{highlight}</mark>
      {text.slice(at + highlight.length)}
    </>
  );
}

export default function AnswerCompare({ block }: { block: Compare }) {
  return (
    <section aria-label={block.heading} style={{ margin: '28px 0', border: `1px solid ${RULE}`, borderTop: `4px solid ${ACCENT}`, padding: '16px 16px 12px', background: 'rgba(255,255,255,0.35)' }}>
      <h3 style={{ fontFamily: 'var(--font-special-elite), monospace', fontSize: 'clamp(18px, calc(15.2px + 0.662vw), 22px)', lineHeight: 1.3, fontWeight: 'bold', margin: '0 0 14px' }}>
        {block.heading}
      </h3>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 280px), 1fr))', gap: '16px' }}>
        {block.columns.map((c, j) => (
          <div key={j} style={{ borderTop: `1px solid ${RULE}`, paddingTop: '10px', fontSize: '15px', lineHeight: 1.5, minWidth: 0 }}>
            <p style={{ fontFamily: 'var(--font-special-elite), monospace', fontWeight: 'bold', color: ACCENT, margin: '0 0 8px', letterSpacing: '0.02em' }}>{c.meta}</p>
            <p style={{ margin: '0 0 10px' }}><strong>Question:</strong> {c.question}</p>
            <p style={{ margin: '0 0 6px' }}><strong>Answer:</strong></p>
            {c.answer.map((t, k) => (
              <p key={k} style={{ margin: '0 0 8px' }}>{marked(t, c.highlight)}</p>
            ))}
            <p style={{ margin: '10px 0 0' }}>
              <a href={c.link.url} target="_blank" rel="noopener noreferrer" style={{ color: INK, textDecoration: 'underline', textUnderlineOffset: '3px', textDecorationColor: ACCENT, overflowWrap: 'anywhere' }}>
                {c.link.text}
              </a>
            </p>
          </div>
        ))}
      </div>
      {block.footnote && <p style={{ margin: '14px 0 0', fontSize: '14px', lineHeight: 1.5, borderTop: `1px solid ${RULE}`, paddingTop: '10px' }}>{block.footnote}</p>}
    </section>
  );
}
