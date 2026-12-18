// Editorial article shape. Each piece is a row in the editorials table, published with scripts/publish-editorial.ts.
// Each editorial is hand-authored;
// the page renderer at app/editorials/[slug] reads the row through lib/editorials-source.ts.

export type EditorialEntry = {
  slug: string;
  headline: string;
  standfirst: string;
  // One sentence of 22 words or fewer for article lists. Lists fall back to the standfirst when it is missing;
  // the article page always shows the full standfirst.
  summary?: string;
  publishedAt: string;          // ISO date
  publishedTime?: string;       // ENTRY 898: when it was first published (timestamptz); absent for articles before 3 Dec 2026
  authorByline: string;
  // 'briefing' = daily news analysis (lives only in the Briefings section);
  // undefined = long-form Investigation (lives only in the Investigations list).
  kind?: 'briefing';
  // Optional eyebrow shown above the headline (e.g. "Investigation",
  // "Money & Power", "Reading the Record").
  kicker?: string;
  // Marks the piece as commentary/opinion rather than a fact-checked
  // investigation. When set, the article renders a distinct "Commentary"
  // notice so readers can tell opinion apart from the record-based pieces.
  opinion?: boolean;
  // Optional hero image rendered above the headline + ink border on
  // the article page and as the lead photo on the homepage card.
  heroImage?: string;           // public path, e.g. '/councils.webp'
  heroAlt?: string;
  body: Block[];                // dispatched by `type`
  // Optional evidence panel data (populated during the reporting-texture pass).
  evidence?: {
    // Plain text, or { text, url } when the exact document has been found and opened.
    recordsReviewed?: (string | { text: string; url?: string; links?: { match: string; url: string }[] })[];
    contacted?: string;
    response?: string;
    lastChecked?: string;
  };
  // Optional notes on changes made after publication, shown as "Updates" after the text (EditorialArticle).
  updateNote?: { date: string; text: string; figure?: FigureBlock }[];   // ISO date + what was added and why; newest first
  // (ENTRY 1435c: a lead update, 'Update, <date>: ...', may carry a chart, shown directly under the note.)
  // Optional entity tags for the RelatedLinks block. When populated, a
  // "Related" aside renders after the evidence panel linking out to the
  // relevant department, MP, and bill pages. Omit entirely (or leave as
  // empty arrays) to render nothing extra — zero change on untagged pieces.
  relatedDeptSlugs?: string[];
  relatedMemberIds?: number[];
  relatedBillIds?: number[];
  relatedProgrammeSlugs?: string[];
  /** Councils the piece names (owner's brief, 3 Nov 2026; editorials.related_council_slugs): read with the councils
   *  linked in the body text (lib/editorials/council-slugs.ts) by the council pages' Related links. */
  relatedCouncilSlugs?: string[];
  // Optional hand-picked links for the "Explore next" block at the foot of the piece
  // (app/components/ExploreNext.tsx): the data pages behind the story. Internal paths only.
  explore?: { href: string; label: string; note?: string }[];
  // Optional hand-picked editorial slugs shown first under "More investigations" in the
  // Explore next block, before the automatic same-topic and newest picks.
  readNext?: string[];
};

export type Block =
  | { type: 'paragraph'; text: string }
  // ENTRY 1343 (12 Dec 2026): two official texts side by side (stacked on phones), each word for word from its record,
  // with the wording they share highlighted. highlight must occur in that column's answer exactly; it is the only marking.
  | {
      type: 'answerCompare';
      heading: string;
      columns: { meta: string; question: string; answer: string[]; highlight?: string; link: { text: string; url: string } }[];
      footnote?: string;
    }
  // A bulleted list (T1-PUB-ASY, 13 Nov 2026): each item is one line, with the same [text](url) links as a paragraph.
  | { type: 'list'; items: string[] }
  // A small table (ENTRY 878, 30 Nov 2026): header cells, then rows of cells as plain text (no links), drawn as a real table; on a
  // narrow screen it scrolls sideways inside its own box, never the page.
  | { type: 'table'; header: string[]; rows: string[][] }
  // A closed fold under the block before it (owner, 26 Nov 2026, Cowork ENTRY 705, 706): label is the words beside the + (for
  // example 'All 10 entries'), items one line each. A line's source address is its own url field, as the Sources list's
  // {text, url} (no link inside the text: ENTRY 288, scripts/body-links.ts); the line is drawn as that link. BodyFold.tsx.
  | { type: 'fold'; label: string; items: { text: string; url?: string }[] }
  // Key-figure callout. stat is the display value (any string — number, %, £ etc.),
  // label is what it measures, context is an optional source/explanatory line.
  | { type: 'statBlock'; stat: string; label: string; context?: string }
  // Structured data block. headlineFigure is the primary value, context explains
  // what it measures, source is plain text, sourceDate
  // is an optional year/period, historicalComparison is an optional trend line.
  | { type: 'dataBlock'; headlineFigure: string; context: string; source: string; sourceDate?: string; historicalComparison?: string }
  // A level-3 heading may carry an optional polaroid portrait, floated to
  // the left of the entry (used by the revolving-door piece). photoHref
  // links the frame through to the subject's profile.
  | { type: 'heading'; level: 2 | 3; text: string; photo?: string; photoAlt?: string; photoHref?: string }
  // Short context line (e.g. party + offices held) rendered directly
  // under a heading so the reader knows who the subject is.
  | { type: 'bioLine'; text: string }
  | { type: 'pullQuote'; text: string }
  // Author signature image (transparent PNG/WebP) rendered at the foot of
  // the piece.
  | { type: 'signature'; src: string; alt?: string }
  // ENTRY 1435c (owner 18 Dec 2026): a picture (a chart) with its alt text and a caption under it; width and height are the
  // file's own pixels, so the page keeps its space while it loads.
  | FigureBlock
  // Prominent call-to-action link (e.g. into a companion editorial).
  | { type: 'cta'; text: string; href: string }
  | {
      type: 'councilEntry';
      rank: number;
      name: string;                  // display name (rendered uppercase)
      councilSlug?: string;          // links into /councils/[slug] when present
      topLine: string;               // 'Section 114 notice: June 2023. Deficit: £1.2 billion against a £16 million annual budget.'
      paragraphs: string[];
      verdict: string;               // closing verdict line
    }
  | {
      type: 'mpEntry';
      rank: number;
      name: string;                  // display name (rendered uppercase)
      memberId?: number;             // links into /mps/[memberId] when present
      party?: string | null;         // optional party tag rendered alongside rank
      topLine: string;               // 'Date: month YYYY. Offence: …'
      paragraphs: string[];
      verdict: string;               // closing verdict line
    };

export type FigureBlock = { type: 'figure'; src: string; alt: string; caption: string; width: number; height: number };

export type EditorialRegistry = { [slug: string]: EditorialEntry };
