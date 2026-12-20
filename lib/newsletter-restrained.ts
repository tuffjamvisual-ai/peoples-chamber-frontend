// The RESTRAINED email layout for opengovt Weekly, version 2 (ENTRY 1354, owner approved 13 Dec 2026, for Issue 6; version 1
// was ENTRY 1351 after Cowork's mock up newsletter/design/opengovt-weekly-ISSUE6-mockup-restrained.html). TEST ONLY: the
// send route uses it only for a '--mode test --layout restrained' email (ENTRY 1351d); live sends stay the folder layout.
//
// The folder, its aged edges and the dark surround stay; the text sits on a lighter parchment card inside the folder.
// Typewriter face (Special Elite, then Courier New) for the masthead, headings, figures and link lines; Georgia 17px for the
// text. Every word comes from the issue file: its body, and the optional header lines 'Kicker:' and 'Stats:'. The only words
// the layout itself writes are 'WEEKLY' and 'BY' (no issue number, ENTRY 1354h; no arrows after links, ENTRY 1354j).
//
// How the issue maps:
//   the title line's date                          masthead: 'WEEKLY' and '13 DECEMBER 2026 · BY JOHN SANDERS'; an
//                                                  'Issue:' header line is accepted and never printed (ENTRY 1354h)
//                                                  (the name from the sign-off), under a logo 25 per cent larger
//   text before the first '##'                     plain Georgia paragraphs (an all-italic paragraph loses its italics)
//   the FIRST '##' section (the lead)              optional kicker ('Kicker:' line), the headline as every story headline (Georgia bold 22px, ENTRY 1565),
//                                                  optional figures row ('Stats: figure | label ; ...', no boxes, ENTRY 1565b), then an all-bold
//                                                  paragraph at body size, '**Our view.**' with a red bar, links each on their own line,
//                                                  'Also worth reading' 15px muted
//   '**Headline.** text [Label](url)'              bold Georgia 22px headline, the text, each trailing link on its own line (no arrow, no underline);
//                                                  a leading '[[53|days overdue]]' draws a large red number and its label
//                                                  above the headline (no marker, no counter); thin rules between stories
//   'WARNINGS FROM CORONERS'                       heading and rule in ink, not red
//   THE NUMBERS list '- **figure** text'           the figure on its own line (Georgia bold 22px red, ENTRY 1565c), the text, the link line
//   DATES IN THE DIARY list '- **date:** text'     a two column table with thin rules (the date column narrows on phones)
//   a heading starting 'The Minutes' or 'Not for the Minutes' (ENTRY 1567): a shaded panel: the italic intro, then each '**NAME:** line' with the name
//                                                  in bold inline; plain paragraphs after the dialogue stay outside the panel
//   the sign-off and everything after it           unchanged from version 1: sign-off in typewriter, footer lines 13px muted
// Unsubscribe link, list headers, preview text, plain text and the overdue count are unchanged (lib/newsletter-issue.ts
// emailFor fills the {{unsubscribe_url}} before this runs; the plain text drops counter markers).
import { esc, inlineHtml, splitBlocks, COUNTER, type Issue } from '@/lib/newsletter-issue';
import type { HtmlOptions, Person } from '@/lib/newsletter-template';

const INK = '#14100d';
const ACCENT = '#7a1612';
// Link lines and footer links (ENTRY 1354j, owner): the heading red, bold, no underline and no arrow; contrast 7.3:1 on the
// parchment, 7.3:1 on the Minutes panel. Links inside running text are bold instead (see ul).
const LINKRED = '#7a1612';
const MUTED = '#5b4a3a';
const RULE = '#c9ad78';
const PANEL = '#e6d3a6';
// ENTRY 1354f (owner): no lighter reading area; the text sits on the folder's parchment again, as before 2c1ab963.
// Contrast on the parchment #e8d3a2: body ink 12.9:1, red headings 7.3:1, links #4a0c0a 10.6:1, muted 5.7:1 (WCAG AA 4.5:1).
const PAPER = '#e8d3a2';
const SURROUND = '#2a221c';
const FOLDER_TOP = 'https://www.opengovt.uk/newsletter/folder-top.png';
const FOLDER_MID = 'https://www.opengovt.uk/newsletter/folder-mid.png';
const LOGO_URL = 'https://www.opengovt.uk/newsletter/logo.png';
const PHOTO_BASE = 'https://www.opengovt.uk/newsletter/mps/';
const TYPE = "'Special Elite','Courier New',Courier,monospace";
const SERIF = "Georgia,'Times New Roman',Times,serif";

const P = `font-family:${SERIF};font-size:17px;line-height:1.55;color:${INK}`;
// ENTRY 1565 (owner: "the font sizes are all over the place"): ONE type scale. Body Georgia 17px (running text, link lines,
// diary text, the lead's bold opening paragraph); every story headline, the lead's included, Georgia bold 22px in ink;
// section headings typewriter 20px capitals; the kicker typewriter at body size in capitals; every figure (figures row,
// THE NUMBERS, counters) Georgia bold 22px red, the headline size (ENTRY 1565c); secondary notes Georgia 15px muted; nothing under 15px except the footer
// small print (13px).
const HEADLINE = `font-family:${SERIF};font-size:22px;line-height:1.3;font-weight:bold;color:${INK}`;
const FIGURE = `font-family:${SERIF};font-size:22px;font-weight:bold;line-height:1.2;color:${ACCENT}`;
const para = (html: string, margin = '0 0 12px', style = P) => `<p style="margin:${margin};${style}">${html}</p>`;
// Links inside running text: bold, in the link red, no underline (ENTRY 1354l, owner: no underlines; bold is the non-colour
// cue, since red on the body ink alone is 1.76:1, under WCAG 1.4.1's 3:1).
const ul = (html: string) => html.replace(/style="color:#7a1612"/g, `style="color:${LINKRED};text-decoration:none;font-weight:bold"`);
const inline = (md: string) => ul(inlineHtml(md));
// ENTRY 1354f: article link lines in Georgia bold (were typewriter), the same colour, underline and 16px.
const linkLine = (label: string, url: string) =>
  `<p style="margin:0 0 4px;font-family:${SERIF};font-size:17px;line-height:1.4;font-weight:bold"><a class="ogw-ln" href="${esc(url)}" style="display:inline-block;padding:5px 0;color:${LINKRED};text-decoration:none;font-weight:bold">${inlineHtml(label)}</a></p>`;
const gap = (px: number) => `<div style="height:${px}px;line-height:${px}px;font-size:1px">&nbsp;</div>`;
const storyRule = `<div style="border-top:1px solid ${RULE};height:1px;line-height:1px;font-size:1px;margin:10px 0 20px">&nbsp;</div>`;
const sectionHead = (text: string, colour: string) =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:30px 0 14px"><tr><td style="border-top:2px solid ${colour};padding-top:9px;font-family:${TYPE};font-size:20px;letter-spacing:1px;color:${colour};text-transform:uppercase">${esc(text.toUpperCase())}</td></tr></table>`;

const LINK = /\[([^\]]+)\]\(([^)\s]+)\)/;
const LINK_G = /\[([^\]]+)\]\(([^)\s]+)\)/g;
const safe = (u: string) => /^(https?:|mailto:)/i.test(u);
// A paragraph's trailing links (after the text, separated by spaces or '·'), and the text before them.
function trailingLinks(md: string): { text: string; links: { label: string; url: string }[] } {
  const m = md.match(/((?:\s*(?:·\s*)?\[[^\]]+\]\([^)\s]+\))+)\s*$/);
  if (!m) return { text: md, links: [] };
  const all = [...m[1].matchAll(LINK_G)].map((x) => ({ label: x[1], url: x[2] }));
  // A link that is not http(s) or mailto stays in the text as its words (inlineHtml shows it as written).
  if (all.some((l) => !safe(l.url))) return { text: md, links: [] };
  return { text: md.slice(0, m.index).trim(), links: all };
}
// Each link of a links-only paragraph on its own line; a link that is not http(s) or mailto keeps its words as text.
const linkLines = (md: string) => [...md.matchAll(LINK_G)].map((x) => (safe(x[2]) ? linkLine(x[1], x[2]) : `<p style="margin:0 0 4px;font-family:${SERIF};font-size:17px;line-height:1.4;color:${INK}">${inlineHtml(x[1])}</p>`)).join('');
const linksOnly = (md: string) => md.replace(LINK_G, '').replace(/[\s·]/g, '') === '' && LINK.test(md);
const allBold = (md: string) => /^\*\*[^*]+\*\*$/.test(md.trim());
const allItalic = (md: string) => /^\*[^*].*\*$/.test(md.trim()) && !/^\*\*/.test(md.trim());
const unItalic = (md: string) => md.trim().replace(/^\*([\s\S]*)\*$/, '$1');
const isList = (b: string) => b.split('\n').every((l) => /^[-*]\s+/.test(l));
const isQuote = (b: string) => b.split('\n').every((l) => /^>/.test(l));
const listItems = (b: string) => b.split('\n').map((l) => l.replace(/^[-*]\s+/, ''));
// '**Head.** rest' -> ['Head.', 'rest'].
const lead = (md: string) => { const m = md.match(/^\*\*([^*]+)\*\*\s*([\s\S]*)$/); return m ? { head: m[1].trim(), rest: m[2].trim() } : null; };
// A leading counter marker '[[53|days overdue]]' -> the number, its label and the rest of the paragraph.
function counterOf(md: string): { n: string; label: string; rest: string } | null {
  const m = md.match(/^\[\[([^|\]]+)\|([^\]]+)\]\]\s*([\s\S]*)$/);
  return m ? { n: m[1].trim(), label: m[2].trim(), rest: m[3] } : null;
}
const counterHtml = (n: string, label: string) =>
  `<p style="margin:0 0 4px;font-family:${TYPE};line-height:1.1"><span style="${FIGURE}">${esc(n)}</span> <span style="font-size:15px;letter-spacing:1px;color:${ACCENT};text-transform:uppercase">${esc(label.toUpperCase())}</span></p>`;

// The default rendering of any block no rule below names (a future issue may use them).
function plain(b: string): string {
  if (isQuote(b)) {
    const q = b.split('\n').map((l) => l.replace(/^>\s?/, '')).join('\n');
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:6px 0 14px"><tr><td style="border-left:4px solid ${ACCENT};padding:4px 0 4px 14px">${splitBlocks(q).map((x) => para(inline(x).replace(/\n/g, '<br>'), '0 0 8px')).join('')}</td></tr></table>`;
  }
  if (isList(b)) return listItems(b).map((i) => para(`&bull; ${inline(i)}`, '0 0 6px')).join('');
  if (/^###\s/.test(b)) return para(`<strong>${inline(b.replace(/^###\s+/, ''))}</strong>`, '16px 0 7px');
  if (/^-{3,}$/.test(b.trim())) return storyRule;
  if (linksOnly(b)) return linkLines(b) + gap(1);
  if (allItalic(b)) return para(inline(b), '0 0 12px', `font-family:${SERIF};font-size:15px;line-height:1.55;color:${MUTED}`);
  return para(inline(b).replace(/\n/g, '<br>'));
}

// A story: an optional counter, '**Headline.** text [Label](url)'.
function item(b: string): string | null {
  const c = counterOf(b);
  const l = lead(c ? c.rest : b);
  if (!l || !l.rest) return null;
  const { text, links } = trailingLinks(l.rest);
  return (c ? counterHtml(c.n, c.label) : '')
    + para(inline(l.head), '0 0 7px', HEADLINE)
    + (text ? para(inline(text), '0 0 9px') : '')
    + links.map((x) => linkLine(x.label, x.url)).join('');
}

// The figures from the 'Stats:' header line (ENTRY 1565b, owner: "does not need to [be] in boxes"): no boxes, borders,
// backgrounds or padding; a plain, evenly spaced row of up to four on the page, left aligned with the text column, each
// figure at the headline size (Georgia bold 22px red, ENTRY 1565c) with its label underneath at body size; under 600px they stack as
// plain lines. (Was boxes, ENTRY 1354b and 1354k.)
function statBoxes(stats: { figure: string; label: string }[]): string {
  const row = stats.slice(0, 4);
  const w = Math.floor(100 / row.length);
  const cells = row.map((s, i) =>
    `<td class="ogw-st" width="${w}%" valign="top" style="padding:0 ${i < row.length - 1 ? '16px' : '0'} 0 0;text-align:left"><p class="ogw-sf" style="margin:0 0 2px;${FIGURE}">${esc(s.figure)}</p><p class="ogw-sl" style="margin:0 0 10px;font-family:${SERIF};font-size:17px;line-height:1.35;color:${MUTED}">${esc(s.label)}</p></td>`).join('');
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 10px"><tr>${cells}</tr></table>`;
}

function leadSection(heading: string, blocks: string[], issue: Issue, frame: (parts: string[]) => string[]): string {
  const out: string[] = [];
  if (issue.kicker) out.push(`<p style="margin:0 0 8px;font-family:${TYPE};font-size:17px;letter-spacing:1px;color:${ACCENT};text-transform:uppercase">${esc(issue.kicker.toUpperCase())}</p>`);
  // ENTRY 1565: the lead headline is a story headline like the others (was typewriter 26px red, ENTRY 1354m).
  out.push(`<p class="ogw-lh" style="margin:0 0 14px;${HEADLINE}">${esc(heading)}</p>`);
  if (issue.stats?.length) out.push(statBoxes(issue.stats));
  const body: string[] = [];
  for (const b of blocks) {
    if (allBold(b)) body.push(para(inline(b), '0 0 12px'));
    else if (/^\*\*Our view\.?\*\*/i.test(b)) body.push(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 12px"><tr><td style="border-left:4px solid ${ACCENT};padding:3px 0 3px 14px">${para(inline(b), '0')}</td></tr></table>`);
    else if (linksOnly(b)) body.push(linkLines(b) + gap(6));
    else if (/^Also worth reading/i.test(b)) body.push(para(inline(b), '0 0 4px', `font-family:${SERIF};font-size:15px;line-height:1.55;color:${MUTED}`));
    else if (isList(b) || isQuote(b) || /^###\s|^-{3,}$/.test(b)) body.push(plain(b));
    else body.push(para(inline(b), '0 0 12px'));
  }
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:22px 0 0"><tr><td style="border-top:2px solid ${ACCENT};padding-top:14px">\n${[...out, ...frame(body)].join('\n')}\n</td></tr></table>`;
}

function numbers(b: string): string {
  return listItems(b).map((i) => {
    const l = lead(i);
    if (!l) return para(inline(i));
    const { text, links } = trailingLinks(l.rest);
    return `<p style="margin:0 0 4px;${FIGURE}">${inline(l.head)}</p>`
      + (text ? para(inline(text), '0 0 9px') : '') + links.map((x) => linkLine(x.label, x.url)).join('');
  }).join(`\n${storyRule}\n`);
}

function diary(b: string): string {
  const rows = listItems(b).map((i) => {
    const l = lead(i);
    const date = l ? l.head.replace(/:$/, '') : '';
    const text = l ? l.rest : i;
    return `<tr><td class="ogw-dd" width="130" valign="top" style="padding:8px 12px 8px 0;border-bottom:1px solid ${RULE};font-family:${TYPE};font-size:15px;font-weight:bold;color:${ACCENT}">${inline(date)}</td><td valign="top" style="padding:8px 0;border-bottom:1px solid ${RULE};font-family:${SERIF};font-size:17px;line-height:1.5;color:${INK}">${inline(text)}</td></tr>`;
  });
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 8px;border-collapse:collapse">${rows.join('')}</table>`;
}

const SPEAKER = /^\*\*([^*:]+):\*\*\s*(.*)$/;
const isDialogue = (b: string) => b.split('\n').every((l) => SPEAKER.test(l.trim()));
function minutes(blocks: string[]): string {
  const inPanel: string[] = [];
  const after: string[] = [];
  let i = 0;
  // The panel: the italic intro and the dialogue, up to the first block that is neither.
  for (; i < blocks.length; i++) {
    const b = blocks[i];
    if (allItalic(b)) inPanel.push(para(inline(b), '0 0 10px', `font-family:${SERIF};font-size:15px;line-height:1.5;color:${MUTED}`));
    else if (isDialogue(b)) {
      for (const line of b.split('\n')) {
        const m = line.trim().match(SPEAKER)!;
        inPanel.push(para(`<strong>${esc(m[1].trim())}:</strong> ${inline(m[2])}`, '0 0 13px', `font-family:${SERIF};font-size:17px;line-height:1.45;color:${INK}`));
      }
    } else break;
  }
  for (; i < blocks.length; i++) after.push(plain(blocks[i]));
  const panel = inPanel.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${PANEL}" style="background:${PANEL};margin:0 0 22px"><tr><td style="padding:16px 18px 10px;border:1px solid ${RULE}">${inPanel.join('')}</td></tr></table>`
    : '';
  return [panel, ...after].join('\n');
}

// MP caricatures (owner rule: every MP pictured uses their caricature): beside the first text paragraph that names them, in
// reading order, once each; desktop only (hidden under 600px).
const textOf = (html: string) => html.replace(/<[^>]+>/g, ' ');
function photoFramer(people: Person[]): (blocks: string[]) => string[] {
  const left = [...people];
  return (blocks) => {
    const out = [...blocks];
    for (const p of [...left]) {
      const re = new RegExp(p.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+'), 'i');
      const i = out.findIndex((b) => b.startsWith('<p ') && b.includes(SERIF) && re.test(textOf(b)));
      if (i < 0) continue;
      out[i] = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 10px"><tr><td class="ogw-ph" valign="top" width="108" style="padding:4px 18px 0 2px"><div style="background:#fbf8f0;padding:6px 6px 18px;box-shadow:2px 3px 6px rgba(20,16,13,0.3);transform:rotate(-2deg);width:84px"><img src="${PHOTO_BASE}${p.id}.jpg" width="84" height="84" alt="${esc(p.name)}" style="display:block;width:84px;height:84px;border:0"></div></td><td valign="top">${out[i]}</td></tr></table>`;
      left.splice(left.indexOf(p), 1);
    }
    return out;
  };
}

// The masthead lines: 'WEEKLY' and '13 DECEMBER 2026 · BY JOHN SANDERS', from the title line's
// date and the sign-off's name; a part that is missing is left out.
function mastheadLines(issue: Issue, name: string): [string, string] {
  const title = splitBlocks(issue.body).find((b) => /^#\s/.test(b)) ?? '';
  const date = title.match(/(\d{1,2}\s+[A-Za-z]+\s+\d{4})\s*$/)?.[1] ?? '';
  const one = 'WEEKLY'; // ENTRY 1354h (owner 13 Dec 2026, "no longer number them"): no issue number
  const two = [date.toUpperCase(), name ? `BY ${name.toUpperCase()}` : ''].filter(Boolean).map(esc).join(' &middot; ');
  return [one, two];
}

export function issueHtmlRestrained(issue: Issue, people: Person[] = [], opts: HtmlOptions = {}): string {
  let signoff = '';
  const pre: string[] = [];
  const sections: { heading: string; blocks: string[] }[] = [];
  const footer: string[] = [];
  for (const b of splitBlocks(issue.body)) {
    if (signoff) { footer.push(b); continue; }
    if (/^#\s/.test(b) && !sections.length) continue; // the title line: the masthead carries its date
    const h2 = b.match(/^##\s+(.*)$/);
    if (h2) { sections.push({ heading: h2[1].trim(), blocks: [] }); continue; }
    // The sign-off, as in the folder layout: two or three short lines, the last the site's name or joined by line breaks.
    const lines = b.split('\n');
    if (lines.length >= 2 && lines.length <= 3 && b.length < 80 && (/ {2}\n/.test(b) || /^opengovt$/i.test(lines[lines.length - 1].trim()))) { signoff = b; continue; }
    (sections.length ? sections[sections.length - 1].blocks : pre).push(b);
  }
  const [name = '', ...signRest] = signoff.split('\n').map((l) => l.trim());
  const frame = photoFramer(people);

  // Masthead, on the folder above the reading card.
  const head: string[] = [];
  head.push(`<p align="center" style="margin:0 0 12px;text-align:center"><img class="ogw-logo" src="${LOGO_URL}" width="281" height="90" alt="opengovt" style="display:block;margin:0 auto;border:0;width:281px;height:90px;color:${ACCENT};font-family:${TYPE};font-weight:bold;font-size:24px"></p>`);
  const [m1, m2] = mastheadLines(issue, name);
  if (m1) head.push(`<p align="center" style="margin:0 0 4px;text-align:center;font-family:${TYPE};font-size:18px;letter-spacing:1px;color:${ACCENT}">${m1}</p>`);
  if (m2) head.push(`<p align="center" style="margin:0 0 ${opts.webUrl && !opts.web ? '6' : '22'}px;text-align:center;font-family:${TYPE};font-size:15px;letter-spacing:1px;color:${INK}">${m2}</p>`);
  if (opts.webUrl && !opts.web) head.push(`<p align="center" style="margin:0 0 22px;text-align:center;font-family:${TYPE};font-size:15px;color:${MUTED}"><a href="${esc(opts.webUrl)}" style="color:${LINKRED};text-decoration:none;font-weight:bold">View in your browser</a></p>`);

  // The reading card.
  const body: string[] = [];
  body.push(...frame(pre.map((b) => (allItalic(b) ? para(inline(unItalic(b))) : plain(b)))));
  sections.forEach((s, n) => {
    const key = s.heading.toLowerCase();
    if (n === 0) { body.push(leadSection(s.heading, s.blocks, issue, frame)); return; }
    body.push(sectionHead(s.heading, key === 'warnings from coroners' ? INK : ACCENT));
    // ENTRY 1567: the satire section was renamed 'NOT FOR THE MINUTES' (20 Dec 2026); both headings get the panel.
    if (key.startsWith('the minutes') || key.startsWith('not for the minutes')) { body.push(minutes(s.blocks)); return; }
    let stories = 0;
    const part: string[] = [];
    for (const b of s.blocks) {
      if (key === 'the numbers' && isList(b)) { part.push(numbers(b)); continue; }
      if (key === 'dates in the diary' && isList(b)) { part.push(diary(b)); continue; }
      const it = item(b);
      if (it) { if (stories++ > 0) part.push(storyRule); part.push(it); continue; }
      part.push(plain(b));
    }
    body.push(...frame(part));
  });
  if (name) body.push(`<p style="margin:10px 0 22px;font-family:${TYPE};font-size:17px;line-height:1.55;color:${INK}">${esc(name)}${signRest.length ? `<br>${esc(signRest.join(' '))}` : ''}</p>`);
  footer.forEach((b) => {
    const isLinks = linksOnly(b.replace(/\s*·\s*/g, ' '));
    // ENTRY 1354c: each footer link a comfortable tap target (15px text, 13px padding above and below: about 44px tall),
    // spaced apart; the separator between them kept as written.
    const tap = (md: string) => md.split(/\s*·\s*/).map((part) => part.replace(LINK_G, (all, label: string, url: string) => (safe(url)
      ? `<a class="ogw-ft" href="${esc(url)}" style="display:inline-block;padding:13px 0;font-size:15px;font-weight:bold;color:${LINKRED};text-decoration:none">${inlineHtml(label)}</a>`
      : inlineHtml(all)))).join(`<span style="display:inline-block;padding:0 14px;color:${MUTED}">&middot;</span>`);
    body.push(isLinks
      ? `<p style="margin:0;font-family:${TYPE};font-size:15px;line-height:1.2;color:${MUTED}">${tap(b)}</p>`
      : para(inline(b), '0 0 10px', `font-family:${SERIF};font-size:13px;line-height:1.55;color:${MUTED}`));
  });

  const preheader = issue.preview ? `<div style="display:none;max-height:0;overflow:hidden;mso-hide:all">${esc(issue.preview)}</div>` : '';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light">${opts.web ? '<meta name="robots" content="noindex">' : ''}<title>${esc(issue.subject)}</title><link href="https://fonts.googleapis.com/css2?family=Special+Elite&display=swap" rel="stylesheet"><style>
@media only screen and (max-width:599px){td.ogw-ph{display:none!important;width:0!important;padding:0!important}img.ogw-logo{width:231px!important;height:74px!important}td.ogw-dd{width:96px!important}td.ogw-card{padding:20px 16px 18px!important}td.ogw-fold{padding:26px 10px 20px!important}td.ogw-st{display:block!important;width:100%!important;padding:0!important}}
</style></head><body style="margin:0;padding:0;background:${SURROUND}" bgcolor="${SURROUND}">${preheader}<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${SURROUND}" style="background:${SURROUND}"><tr><td align="center" style="padding:16px 0">
<!--[if mso]><table role="presentation" width="600" align="center" cellpadding="0" cellspacing="0"><tr><td><![endif]-->
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${PAPER}" background="${FOLDER_MID}" style="max-width:600px;width:100%;background-color:${PAPER};background-image:url(${FOLDER_TOP}),url(${FOLDER_MID});background-repeat:no-repeat,repeat-y;background-size:100% auto,100% auto;background-position:top,top"><tr><td class="ogw-fold" style="padding:30px 18px 24px;text-align:left">
${head.join('\n')}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td class="ogw-card" style="padding:24px 22px 20px;text-align:left">
${body.join('\n')}
</td></tr></table>
</td></tr></table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table></body></html>`;
}
