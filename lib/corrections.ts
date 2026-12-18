// ENTRY 1013 (owner approved 13:39, 4 Dec 2026): the /corrections page. Its text is the owner's, word for word, from
// "Claude outputs/drafts/corrections-OWNER.txt" (md5 e0f632e2e59b771bf94bb86fb42237e9): the title line is the page heading,
// then two paragraphs (checked by scripts/checks/corrections-1013.test.ts).
// The list: every piece corrected in the last 12 months, newest first, from the dated notes the articles already show
// (editorials.update_note). Only a note whose own text begins 'Correction' counts (Cowork's option A, ENTRY 1013 report):
// the other notes are updates ('Added ...'), and a fix with no note is never guessed from edit history.
export const CORRECTIONS_PARAGRAPHS = [
  'When we get a fact wrong, we correct the article and add a dated note explaining what changed. This page lists every article we have corrected in the last 12 months.',
  'To report an error, email contact@opengovt.uk with the link to the article, the information you believe is wrong and any supporting evidence.',
];
export const NO_CORRECTIONS = 'We have made no corrections in the last 12 months.';

export type CorrectionRow = { date: string; slug: string; kind?: string; headline: string; text: string };
type Piece = { slug: string; kind?: string; headline: string; updateNote?: { date: string; text: string }[] | null };

const YEAR_MS = 365 * 86_400_000;
export const isCorrection = (text: string) => /^\s*correction\b/i.test(text);
// ENTRY 1435 (owner 18 Dec 2026): a note whose own text begins 'Update, <date>:' is a lead update. It shows at the top of
// the article, under the summary, as its own text (its date is in it), and not again in the Updates list at the end.
export const isLeadUpdate = (text: string) => /^\s*update,\s+\d{1,2}\s+[a-z]+\s+\d{4}:/i.test(text);

export function correctionsFrom(pieces: Piece[], now: Date): CorrectionRow[] {
  const rows: CorrectionRow[] = [];
  for (const p of pieces) {
    for (const n of p.updateNote ?? []) {
      const t = Date.parse(n.date);
      if (!n?.text || !Number.isFinite(t) || !isCorrection(n.text)) continue;
      if (t > now.getTime() || now.getTime() - t > YEAR_MS) continue;
      rows.push({ date: n.date.slice(0, 10), slug: p.slug, kind: p.kind, headline: p.headline, text: n.text.trim() });
    }
  }
  return rows.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}
