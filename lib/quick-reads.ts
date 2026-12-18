// Quick reads (owner go 18 Dec 2026, Cowork ENTRY 1432): a short version of a live investigation, linked from X and
// Bluesky, ending in a large button to the full article. One approved text file per quick read in content/quick/<slug>.txt,
// used VERBATIM; adding one is that file plus a build. The page is /quick/<slug> (app/quick/[slug]/page.tsx).
//
// File format (the approved drafts' own format):
//   SLUG: <slug>                         must equal the file name
//   FULL ARTICLE: /editorials/<slug>     the button's link and the page's canonical
//   HEADLINE: <headline>
//   <paragraphs, blank line between>     the first paragraph before any '## ' subhead is the intro
//   ## <subhead>
//   BUTTON: <button text>                last line
// Anything else stops the build (a wrong file never reaches the site in a changed form).
import fs from 'node:fs';
import path from 'node:path';

export type QuickSection = { heading: string | null; paragraphs: string[] };
export type QuickRead = { slug: string; fullArticle: string; headline: string; intro: string; sections: QuickSection[]; button: string };

const DIR = path.join(process.cwd(), 'content', 'quick');
const SLUG_RE = /^[a-z0-9-]+$/;

export function quickReadSlugs(): string[] {
  if (!fs.existsSync(DIR)) return [];
  return fs.readdirSync(DIR).filter((f) => f.endsWith('.txt')).map((f) => f.slice(0, -4)).filter((s) => SLUG_RE.test(s)).sort();
}

export function parseQuickRead(fileSlug: string, text: string): QuickRead {
  const fail = (m: string): never => { throw new Error(`[quick-reads] content/quick/${fileSlug}.txt: ${m}`); };
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const head = (i: number, key: string) => {
    const l = lines[i] ?? '';
    if (!l.startsWith(`${key}: `)) fail(`line ${i + 1} must start '${key}: '`);
    const v = l.slice(key.length + 2).trim();
    if (!v) fail(`${key} is empty`);
    return v;
  };
  const slug = head(0, 'SLUG');
  if (slug !== fileSlug) fail(`SLUG '${slug}' is not the file name`);
  const fullArticle = head(1, 'FULL ARTICLE');
  if (fullArticle !== `/editorials/${slug}`) fail(`FULL ARTICLE must be /editorials/${slug}`);
  const headline = head(2, 'HEADLINE');
  let last = lines.length - 1;
  while (last > 2 && lines[last].trim() === '') last--;
  const button = head(last, 'BUTTON');
  // The body: blocks separated by blank lines; a block is one '## ' subhead line or one paragraph (its lines joined).
  const blocks: string[] = [];
  let cur: string[] = [];
  for (const l of lines.slice(3, last)) {
    if (l.trim() === '') { if (cur.length) blocks.push(cur.join(' ')); cur = []; continue; }
    if (/^[A-Z ]+: /.test(l)) fail(`unexpected field line '${l.slice(0, 30)}'`);
    if (l.startsWith('## ')) { if (cur.length) blocks.push(cur.join(' ')); blocks.push(l); cur = []; continue; }
    cur.push(l.trim());
  }
  if (cur.length) blocks.push(cur.join(' '));
  if (!blocks.length || blocks[0].startsWith('## ')) fail('no intro paragraph before the first subhead');
  const [intro, ...rest] = blocks;
  const sections: QuickSection[] = [];
  for (const b of rest) {
    if (b.startsWith('## ')) { const h = b.slice(3).trim(); if (!h) fail('empty subhead'); sections.push({ heading: h, paragraphs: [] }); continue; }
    if (!sections.length) sections.push({ heading: null, paragraphs: [] });
    sections[sections.length - 1].paragraphs.push(b);
  }
  for (const s of sections) if (s.heading && !s.paragraphs.length) fail(`subhead '${s.heading}' has no text`);
  return { slug, fullArticle, headline, intro, sections, button };
}

export function getQuickRead(slug: string): QuickRead | null {
  if (!SLUG_RE.test(slug)) return null;
  const file = path.join(DIR, `${slug}.txt`);
  if (!fs.existsSync(file)) return null;
  return parseQuickRead(slug, fs.readFileSync(file, 'utf8'));
}
