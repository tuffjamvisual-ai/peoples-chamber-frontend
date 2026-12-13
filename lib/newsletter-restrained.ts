// The RESTRAINED email layout for opengovt Weekly (ENTRY 1351, owner chose it 13 Dec 2026 for Issue 6, 20 Dec; visual
// reference newsletter/design/opengovt-weekly-ISSUE6-mockup-restrained.html, Cowork's email-safe mock up).
//
// The folder, logo and dark surround stay as in the folder layout (lib/newsletter-template.ts issueHtmlFolder), the folder
// 600px at most. Typewriter face (Special Elite, then Courier New) for the masthead, section headings and link lines;
// Georgia for the text, 17px, line height 1.55. Every word comes from the issue's markdown; the only words added are the
// masthead line 'ISSUE NN · D MONTH YYYY' (from the 'Issue:' line and the title line's date) and the '→' after each link.
//
// How the markdown maps:
//   text before the first '##'               paragraphs (an all-italic one stays italic)
//   the FIRST '##' section (the lead)         2px red rule, red 26px headline; an all-bold paragraph 19px; '**Our view.**'
//                                             with a 4px red bar; a paragraph of links only: each link on its own line
//                                             'Label →'; 'Also worth reading' 15px muted
//   '**Headline.** text [Label](url)'         bold Georgia 20px headline, the text, then each trailing link on its own line
//   (in OUR INVESTIGATIONS THIS WEEK and STILL WAITING a thin rule between items)
//   'WARNINGS FROM CORONERS'                  heading and rule in ink, not red
//   THE NUMBERS list '- **figure** text'      the figure on its own line (typewriter 22px red), then the text, then links
//   DATES IN THE DIARY list '- **date:** text' a two column table with thin rules
//   a section whose heading starts 'The Minutes'  a shaded panel (#dcc38d, 1px border) with the italic intro and each
//                                             '**NAME:** line' as the name in small red typewriter capitals above the line;
//                                             plain paragraphs after the dialogue stay outside the panel
//   the sign-off and everything after it      the sign-off in typewriter, then the footer lines, 13px muted
// Unsubscribe link, list headers, preview text, plain text and the overdue count are unchanged (lib/newsletter-issue.ts
// emailFor fills the {{unsubscribe_url}} before this runs).
import { esc, inlineHtml, splitBlocks, type Issue } from '@/lib/newsletter-issue';
import type { HtmlOptions, Person } from '@/lib/newsletter-template';

const INK = '#14100d';
const ACCENT = '#7a1612';
const MUTED = '#5b4a3a';
const RULE = '#b89a63';
const PANEL = '#dcc38d';
const PAPER = '#e8d3a2';
const SURROUND = '#2a221c';
const FOLDER_TOP = 'https://www.opengovt.uk/newsletter/folder-top.png';
const FOLDER_MID = 'https://www.opengovt.uk/newsletter/folder-mid.png';
const LOGO_URL = 'https://www.opengovt.uk/newsletter/logo.png';
const PHOTO_BASE = 'https://www.opengovt.uk/newsletter/mps/';
const TYPE = "'Special Elite','Courier New',Courier,monospace";
const SERIF = "Georgia,'Times New Roman',Times,serif";

const P = `font-family:${SERIF};font-size:17px;line-height:1.55;color:${INK}`;
const para = (html: string, margin = '0 0 12px', style = P) => `<p style="margin:${margin};${style}">${html}</p>`;
// Links in the text: the site red, underlined (inlineHtml gives the colour only).
const ul = (html: string) => html.replace(/style="color:#7a1612"/g, `style="color:${ACCENT};text-decoration:underline"`);
const inline = (md: string) => ul(inlineHtml(md));
const linkLine = (label: string, url: string) =>
  `<p style="margin:0 0 8px;font-family:${TYPE};font-size:15px;line-height:1.4"><a class="ogw-ln" href="${esc(url)}" style="display:inline-block;padding:6px 0;color:${ACCENT};text-decoration:underline">${inlineHtml(label)} &rarr;</a></p>`;
const gap = (px: number) => `<div style="height:${px}px;line-height:${px}px;font-size:1px">&nbsp;</div>`;
const thinRule = `<div style="border-top:1px solid ${RULE};height:1px;line-height:1px;font-size:1px;margin:4px 0 20px">&nbsp;</div>`;
const sectionHead = (text: string, colour: string) =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:34px 0 18px"><tr><td style="border-top:2px solid ${colour};padding-top:10px;font-family:${TYPE};font-size:20px;letter-spacing:1px;color:${colour};text-transform:uppercase">${esc(text.toUpperCase())}</td></tr></table>`;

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
const linkLines = (md: string) => [...md.matchAll(LINK_G)].map((x) => (safe(x[2]) ? linkLine(x[1], x[2]) : `<p style="margin:0 0 8px;font-family:${TYPE};font-size:15px;line-height:1.4;color:${INK}">${inlineHtml(x[1])}</p>`)).join('');
const linksOnly = (md: string) => md.replace(LINK_G, '').replace(/[\s·]/g, '') === '' && LINK.test(md);
const allBold = (md: string) => /^\*\*[^*]+\*\*$/.test(md.trim());
const allItalic = (md: string) => /^\*[^*].*\*$/.test(md.trim()) && !/^\*\*/.test(md.trim());
const isList = (b: string) => b.split('\n').every((l) => /^[-*]\s+/.test(l));
const isQuote = (b: string) => b.split('\n').every((l) => /^>/.test(l));
const listItems = (b: string) => b.split('\n').map((l) => l.replace(/^[-*]\s+/, ''));
// '**Head.** rest' -> ['Head.', 'rest'].
const lead = (md: string) => { const m = md.match(/^\*\*([^*]+)\*\*\s*([\s\S]*)$/); return m ? { head: m[1].trim(), rest: m[2].trim() } : null; };

// The default rendering of any block no rule below names (a future issue may use them).
function plain(b: string): string {
  if (isQuote(b)) {
    const q = b.split('\n').map((l) => l.replace(/^>\s?/, '')).join('\n');
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:6px 0 16px"><tr><td style="border-left:4px solid ${ACCENT};padding:4px 0 4px 14px">${splitBlocks(q).map((x) => para(inline(x).replace(/\n/g, '<br>'), '0 0 8px')).join('')}</td></tr></table>`;
  }
  if (isList(b)) return listItems(b).map((i) => para(`&bull; ${inline(i)}`, '0 0 6px')).join('');
  if (/^###\s/.test(b)) return para(`<strong>${inline(b.replace(/^###\s+/, ''))}</strong>`, '18px 0 8px');
  if (/^-{3,}$/.test(b.trim())) return thinRule;
  if (linksOnly(b)) return linkLines(b) + gap(1);
  if (allItalic(b)) return para(inline(b), '0 0 12px', `font-family:${SERIF};font-size:15px;line-height:1.55;color:${MUTED}`);
  return para(inline(b).replace(/\n/g, '<br>'));
}

// An item: '**Headline.** text [Label](url)'.
function item(b: string): string | null {
  const l = lead(b);
  if (!l || !l.rest) return null;
  const { text, links } = trailingLinks(l.rest);
  return para(inline(l.head), '0 0 8px', `font-family:${SERIF};font-size:20px;line-height:1.3;font-weight:bold;color:${INK}`)
    + (text ? para(inline(text), '0 0 8px') : '')
    + links.map((x) => linkLine(x.label, x.url)).join('') + gap(10);
}

function leadSection(heading: string, blocks: string[], frame: (parts: string[]) => string[]): string {
  const out: string[] = [`<p style="margin:0 0 18px;font-family:${TYPE};font-size:26px;line-height:1.15;color:${ACCENT}">${esc(heading)}</p>`];
  for (const b of blocks) {
    if (allBold(b)) out.push(para(inline(b), '0 0 14px', `font-family:${SERIF};font-size:19px;line-height:1.55;color:${INK}`));
    else if (/^\*\*Our view\.?\*\*/i.test(b)) out.push(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:6px 0 16px"><tr><td style="border-left:4px solid ${ACCENT};padding:4px 0 4px 14px">${para(inline(b), '0')}</td></tr></table>`);
    else if (linksOnly(b)) out.push(linkLines(b) + gap(6));
    else if (/^Also worth reading/i.test(b)) out.push(para(inline(b), '0 0 4px', `font-family:${SERIF};font-size:15px;line-height:1.55;color:${MUTED}`));
    else if (isList(b) || isQuote(b) || /^###\s|^-{3,}$/.test(b)) out.push(plain(b));
    else out.push(para(inline(b), '0 0 14px'));
  }
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:30px 0 0"><tr><td style="border-top:2px solid ${ACCENT};padding-top:16px">\n${frame(out).join('\n')}\n${gap(2)}\n</td></tr></table>`;
}

function numbers(b: string): string {
  return listItems(b).map((i) => {
    const l = lead(i);
    if (!l) return para(inline(i));
    const { text, links } = trailingLinks(l.rest);
    return `<p style="margin:0 0 4px;font-family:${TYPE};font-size:22px;line-height:1.1;color:${ACCENT}">${inline(l.head)}</p>`
      + (text ? para(inline(text), '0 0 4px') : '') + links.map((x) => linkLine(x.label, x.url)).join('') + gap(8);
  }).join('\n');
}

function diary(b: string): string {
  const rows = listItems(b).map((i) => {
    const l = lead(i);
    const date = l ? l.head.replace(/:$/, '') : '';
    const text = l ? l.rest : i;
    return `<tr><td class="ogw-dd" width="130" valign="top" style="padding:8px 12px 8px 0;border-bottom:1px solid ${RULE};font-family:${TYPE};font-size:15px;color:${ACCENT}">${inline(date)}</td><td valign="top" style="padding:8px 0;border-bottom:1px solid ${RULE};font-family:${SERIF};font-size:16px;line-height:1.5;color:${INK}">${inline(text)}</td></tr>`;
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
    if (allItalic(b)) inPanel.push(para(inline(b), '0 0 14px', `font-family:${SERIF};font-size:15px;line-height:1.55;color:${MUTED}`));
    else if (isDialogue(b)) {
      for (const line of b.split('\n')) {
        const m = line.trim().match(SPEAKER)!;
        inPanel.push(para(`<span style="font-family:${TYPE};font-size:13px;letter-spacing:1px;color:${ACCENT}">${esc(m[1].trim().toUpperCase())}</span><br>${inline(m[2])}`, '0 0 10px', `font-family:${SERIF};font-size:17px;line-height:1.5;color:${INK}`));
      }
    } else break;
  }
  for (; i < blocks.length; i++) after.push(plain(blocks[i]));
  const panel = inPanel.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${PANEL}" style="background:${PANEL};margin:0 0 26px"><tr><td style="padding:20px 20px 10px;border:1px solid ${RULE}">${inPanel.join('')}</td></tr></table>`
    : '';
  return [panel, ...after].join('\n');
}

const RULED = new Set(['our investigations this week', 'still waiting']);

// MP caricatures (owner rule: every MP pictured uses their caricature): as in the folder layout, a named person's frame
// sits beside the first text paragraph that names them; desktop only (hidden under 600px).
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
    left.splice(left.indexOf(p), 1); // once each, at the first paragraph naming them
  }
  return out;
  };
}

// 'Issue: 5' and '# opengovt Weekly · 13 December 2026' -> 'ISSUE 05 · 13 DECEMBER 2026'.
function masthead(issue: Issue): string {
  const n = (issue.number ?? '').trim();
  const title = splitBlocks(issue.body).find((b) => /^#\s/.test(b)) ?? '';
  const date = title.match(/(\d{1,2}\s+[A-Za-z]+\s+\d{4})\s*$/)?.[1] ?? '';
  const parts = [n ? `ISSUE ${/^\d$/.test(n) ? `0${n}` : n}` : '', date.toUpperCase()].filter(Boolean);
  return parts.map(esc).join(' &middot; ');
}

export function issueHtmlRestrained(issue: Issue, people: Person[] = [], opts: HtmlOptions = {}): string {
  let signoff = '';
  const pre: string[] = [];
  const sections: { heading: string; blocks: string[] }[] = [];
  const footer: string[] = [];
  for (const b of splitBlocks(issue.body)) {
    if (signoff) { footer.push(b); continue; }
    if (/^#\s/.test(b) && !sections.length) continue; // the title line: the masthead line carries its date
    const h2 = b.match(/^##\s+(.*)$/);
    if (h2) { sections.push({ heading: h2[1].trim(), blocks: [] }); continue; }
    // The sign-off, as in the folder layout: two or three short lines, the last the site's name or joined by line breaks.
    const lines = b.split('\n');
    if (lines.length >= 2 && lines.length <= 3 && b.length < 80 && (/ {2}\n/.test(b) || /^opengovt$/i.test(lines[lines.length - 1].trim()))) { signoff = b; continue; }
    (sections.length ? sections[sections.length - 1].blocks : pre).push(b);
  }
  const [name = '', ...signRest] = signoff.split('\n').map((l) => l.trim());

  const head: string[] = [];
  head.push(`<p align="center" style="margin:0 0 14px;text-align:center"><img class="ogw-logo" src="${LOGO_URL}" width="225" height="72" alt="opengovt" style="display:block;margin:0 auto;border:0;width:225px;height:72px;color:${ACCENT};font-family:${TYPE};font-weight:bold;font-size:20px"></p>`);
  const mast = masthead(issue);
  if (mast) head.push(`<p align="center" style="margin:0 0 4px;text-align:center;font-family:${TYPE};font-size:16px;letter-spacing:2px;color:${ACCENT}">${mast}</p>`);
  if (name) head.push(`<p align="center" style="margin:0 0 ${opts.webUrl && !opts.web ? '6' : '26'}px;text-align:center;font-family:${TYPE};font-size:13px;color:${MUTED}">By ${esc(name.toUpperCase())}</p>`);
  if (opts.webUrl && !opts.web) head.push(`<p align="center" style="margin:0 0 26px;text-align:center;font-family:${TYPE};font-size:13px;color:${MUTED}"><a href="${esc(opts.webUrl)}" style="color:${ACCENT};text-decoration:underline">View in your browser</a></p>`);

  const frame = photoFramer(people);
  const body: string[] = [];
  // Before the first section (the summary and the intro) every paragraph is body text, an italic one 17px ink too.
  body.push(...frame(pre.map((b) => (allItalic(b) ? para(inline(b)) : plain(b)))));
  const preCount = body.length;
  sections.forEach((s, n) => {
    const key = s.heading.toLowerCase();
    if (n === 0) { body.push(leadSection(s.heading, s.blocks, frame)); return; }
    body.push(sectionHead(s.heading, key === 'warnings from coroners' ? INK : ACCENT));
    if (key.startsWith('the minutes')) { body.push(minutes(s.blocks)); return; }
    const ruled = RULED.has(key);
    let items = 0;
    for (const b of s.blocks) {
      if (key === 'the numbers' && isList(b)) { body.push(numbers(b)); continue; }
      if (key === 'dates in the diary' && isList(b)) { body.push(diary(b)); continue; }
      const it = item(b);
      if (it) { if (ruled && items++ > 0) body.push(thinRule); body.push(it); continue; }
      body.push(plain(b));
    }
  });

  // Pictures in reading order: the text before the lead and the lead were framed as they were built; then the rest.
  const leadDone = sections.length ? preCount + 1 : preCount;
  const out = [...head, ...body.slice(0, leadDone), ...frame(body.slice(leadDone))];
  if (name) out.push(`<p style="margin:0 0 26px;font-family:${TYPE};font-size:16px;line-height:1.55;color:${INK}">${esc(name)}${signRest.length ? `<br>${esc(signRest.join(' '))}` : ''}</p>`);
  footer.forEach((b) => {
    const isLinks = linksOnly(b.replace(/\s*·\s*/g, ' '));
    out.push(isLinks
      ? `<p style="margin:0;font-family:${TYPE};font-size:13px;line-height:1.55;color:${MUTED}">${inline(b)}</p>`
      : para(inline(b), '0 0 10px', `font-family:${SERIF};font-size:13px;line-height:1.55;color:${MUTED}`));
  });

  const preheader = issue.preview ? `<div style="display:none;max-height:0;overflow:hidden;mso-hide:all">${esc(issue.preview)}</div>` : '';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light">${opts.web ? '<meta name="robots" content="noindex">' : ''}<title>${esc(issue.subject)}</title><link href="https://fonts.googleapis.com/css2?family=Special+Elite&display=swap" rel="stylesheet"><style>
@media only screen and (max-width:599px){td.ogw-ph{display:none!important;width:0!important;padding:0!important}img.ogw-logo{width:185px!important;height:59px!important}td.ogw-dd{width:96px!important}}
</style></head><body style="margin:0;padding:0;background:${SURROUND}" bgcolor="${SURROUND}">${preheader}<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${SURROUND}" style="background:${SURROUND}"><tr><td align="center" style="padding:16px 0">
<!--[if mso]><table role="presentation" width="600" align="center" cellpadding="0" cellspacing="0"><tr><td><![endif]-->
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${PAPER}" background="${FOLDER_MID}" style="max-width:600px;width:100%;background-color:${PAPER};background-image:url(${FOLDER_TOP}),url(${FOLDER_MID});background-repeat:no-repeat,repeat-y;background-size:100% auto,100% auto;background-position:top,top"><tr><td class="ogw-in" style="padding:30px 24px 28px;text-align:left">
${out.join('\n')}
</td></tr></table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table></body></html>`;
}
