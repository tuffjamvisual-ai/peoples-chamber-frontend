// The newsletter's magazine layout (Cowork ENTRY 865, owner approved 29 Nov 2026; the look of
// newsletter/design/layout-preview-2026-11-29-desktop.png and -phone.png). EMAIL SAFE: tables and inline styles only (no
// flex or grid), one 600px column that becomes the phone's width, web fonts with safe fallbacks (Special Elite then
// Courier New for headlines, Georgia for body text), colours set on every block so dark mode stays readable, a
// media query only for phone sizes (Gmail apps, Apple Mail and iOS honour it; Outlook gets the desktop layout).
//
// How the issue's markdown maps (every word comes from the file; newsletter/opengovt-weekly-format.md):
//   header "Issue: <n>"                 the issue number in the masthead (optional)
//   "# opengovt Weekly · <date>"         the masthead's date
//   the first italic paragraph          the strapline band
//   the first "## " section             THE MAIN STORY: its heading big; the first bold paragraph the lead; the
//                                       caricatures (people) as tilted polaroids after the lead, two to a row, scaling
//                                       on phones; "**Our view.** ..." a red edged box; the last links line, its links as
//                                       buttons (first filled, the rest outlined)
//   "## Still waiting"                  a red edged box: the "<n> days late" from its bold title as the big count
//   "## The week's failings"            each bold led paragraph a card: title, text, its link as "<text> →"
//   "## The numbers"                    each "- **<figure>** <words>" a tile, two to a row (one on phones)
//   "## Dates in the diary"             each "- **<date>** · <text>" a row with the date in red capitals
//   any other "## " section             a black bar and its paragraphs
//   the sign off and everything after   the sign off, then the footer on the dark band
import { esc, inlineHtml, splitBlocks, type Issue } from '@/lib/newsletter-issue';
type Person = { name: string; id: number };

const INK = '#1b1714';
const RED = '#b3261e';
const RED_DARK = '#7a1612';
const PAGE = '#e9e2d4';
const CARD = '#fffdf8';
const BAND = '#f1e7cf';
const DARK = '#1d1a17';
const MUTED = '#6b5d50';
const TYPE = "'Special Elite','Courier New',Courier,monospace";
const SERIF = "Georgia,'Times New Roman',Times,serif";
const SANS = "Arial,Helvetica,sans-serif";
export const PHOTO_BASE = 'https://www.opengovt.uk/newsletter/mps/';
export const PHOTO_VERSION = '2026-11-29'; // a fresh picture address (the stuck 404s of ENTRY 844)

const a = (html: string, color = RED) => html.replace(/<a href="([^"]+)" style="color:#7a1612">/g, `<a href="$1" style="color:${color};text-decoration:underline">`);
const P = (html: string, extra = '') => `<p style="margin:0 0 14px;font-family:${SERIF};font-size:16px;line-height:1.6;color:${INK};${extra}">${a(inlineHtml(html)).replace(/\n/g, '<br>')}</p>`;
const isList = (b: string) => b.split('\n').every((l) => /^[-*]\s+/.test(l));
const items = (b: string) => b.split('\n').map((l) => l.replace(/^[-*]\s+/, ''));
const boldLead = (b: string) => b.match(/^\*\*([^*]+)\*\*\s*([\s\S]*)$/);
const LINK = /\[([^\]]+)\]\(([^)\s]+)\)/g;
const linksOf = (b: string) => [...b.matchAll(LINK)].map((m) => ({ text: m[1], url: m[2] }));
const onlyLinks = (b: string) => b.replace(LINK, '').replace(/[·\s]/g, '') === '' && linksOf(b).length > 0;
const stripLinks = (b: string) => b.replace(LINK, '').replace(/\s+$/, '');
const safe = (u: string) => (/^(https?:|mailto:)/i.test(u) ? esc(u) : '#');

const bar = (label: string) => `<tr><td style="background:${DARK};padding:9px 28px" bgcolor="${DARK}"><p style="margin:0;font-family:${SANS};font-size:13px;font-weight:bold;letter-spacing:2px;color:#ffffff">${esc(label.toUpperCase())}</p></td></tr>`;
const section = (inner: string, pad = '22px 28px') => `<tr><td class="ogw-pad" style="padding:${pad};background:${CARD}" bgcolor="${CARD}">${inner}</td></tr>`;
function button(text: string, url: string, filled: boolean): string {
  const bg = filled ? RED : CARD;
  const fg = filled ? '#ffffff' : RED;
  return `<td style="padding:0 10px 10px 0"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td bgcolor="${bg}" style="background:${bg};border:2px solid ${RED};border-radius:3px"><a href="${safe(url)}" style="display:inline-block;padding:11px 18px;font-family:${SANS};font-size:15px;font-weight:bold;color:${fg};text-decoration:none">${esc(text)}</a></td></tr></table></td>`;
}
const buttons = (ls: { text: string; url: string }[]) => `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:6px 0 0"><tr>${ls.map((l, i) => button(l.text, l.url, i === 0)).join('')}</tr></table>`;
const arrowLink = (l: { text: string; url: string }) => `<p style="margin:8px 0 0;font-family:${SANS};font-size:14px"><a href="${safe(l.url)}" style="color:${RED};text-decoration:none;font-weight:bold">${esc(l.text)} &rarr;</a></p>`;

function polaroids(people: Person[], captions: Map<number, string>): string {
  if (!people.length) return '';
  const cell = (p: Person, i: number) => `<td class="ogw-pol" width="50%" valign="top" align="center" style="padding:6px 8px 14px"><div style="display:inline-block;background:#ffffff;padding:8px 8px 10px;box-shadow:2px 3px 8px rgba(0,0,0,0.25);transform:rotate(${i % 2 ? '1.5' : '-1.5'}deg);max-width:184px">
<img src="${PHOTO_BASE}${p.id}.jpg?v=${PHOTO_VERSION}" width="168" height="168" alt="${esc(p.name)}" style="display:block;width:100%;max-width:168px;height:auto;border:0">
<p style="margin:8px 0 0;font-family:${TYPE};font-size:12px;line-height:1.3;color:${INK};text-align:center">${esc(captions.get(p.id) ?? p.name)}</p></div></td>`;
  const rows: string[] = [];
  for (let i = 0; i < people.length; i += 2) rows.push(`<tr>${people.slice(i, i + 2).map((p, j) => cell(p, i + j)).join('')}${people.length - i === 1 ? '<td class="ogw-pol" width="50%"></td>' : ''}</tr>`);
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 12px">${rows.join('')}</table>`;
}

// A caption: the person's title as the issue gives it just before their name ("Justice Secretary Alex Norris"), else the name.
function captionsFor(people: Person[], text: string): Map<number, string> {
  const out = new Map<number, string>();
  for (const p of people) {
    const m = text.replace(/\*+/g, '').match(new RegExp(`([A-Z][a-z]+(?: [a-z]+)? (?:[A-Z][a-z]+ )?(?:minister|Secretary|secretary|Minister|Chancellor|Leader|leader))\\s+${p.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
    out.set(p.id, m ? `${p.name}, ${m[1].charAt(0).toUpperCase()}${m[1].slice(1)}` : p.name);
  }
  return out;
}

type Section = { heading: string; blocks: string[] };
export type LayoutOptions = { webUrl?: string; web?: boolean };

export function layoutHtml(issue: Issue & { number?: string }, people: Person[] = [], opts: LayoutOptions = {}): string {
  let title = '';
  let strap = '';
  let signoff = '';
  const pre: string[] = [];
  const sections: Section[] = [];
  const footer: string[] = [];
  for (const b of splitBlocks(issue.body)) {
    if (signoff) { footer.push(b); continue; }
    if (/^#\s/.test(b) && !sections.length && !title) { title = b.replace(/^#\s+/, ''); continue; }
    const h2 = b.match(/^##\s+(.*)$/);
    if (h2) { sections.push({ heading: h2[1].trim(), blocks: [] }); continue; }
    const lines = b.split('\n');
    if (lines.length >= 2 && lines.length <= 3 && b.length < 80 && (/ {2}\n/.test(b) || /^opengovt$/i.test(lines[lines.length - 1].trim()))) { signoff = b; continue; }
    if (!sections.length && !strap && /^\*[^*][\s\S]*\*$/.test(b)) { strap = b.slice(1, -1); continue; }
    (sections.length ? sections[sections.length - 1].blocks : pre).push(b);
  }
  const date = (title.split('·')[1] ?? '').trim();
  const dayName = (() => { const t = Date.parse(`${date} 12:00 UTC`); return Number.isNaN(t) ? '' : new Date(t).toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' }); })();
  const dateLine = ['Weekly', [dayName, date].filter(Boolean).join(' '), issue.number ? `Issue ${issue.number}` : ''].filter(Boolean).join(' · ').toUpperCase();

  const rows: string[] = [];
  // Masthead: the OPENGOVT stamp, then the date line.
  rows.push(`<tr><td align="center" bgcolor="${DARK}" style="background:${DARK};padding:26px 20px 18px;text-align:center"><table role="presentation" align="center" cellpadding="0" cellspacing="0"><tr><td style="border:2px solid ${RED};padding:6px 18px"><p class="ogw-logo" style="margin:0;font-family:${TYPE};font-size:34px;line-height:1.1;letter-spacing:6px;color:#f4efe6">OPENGOVT</p></td></tr></table>
<p style="margin:12px 0 0;font-family:${SANS};font-size:12px;letter-spacing:2px;color:#c9bfb2">${esc(dateLine)}</p>${opts.webUrl && !opts.web ? `<p style="margin:8px 0 0;font-family:${SANS};font-size:12px"><a href="${safe(opts.webUrl)}" style="color:#c9bfb2;text-decoration:underline">View in your browser</a></p>` : ''}</td></tr>`);
  if (strap) rows.push(`<tr><td class="ogw-pad" bgcolor="${BAND}" style="background:${BAND};padding:14px 28px"><p style="margin:0;font-family:${SERIF};font-size:15px;line-height:1.5;font-style:italic;color:${INK}">${a(inlineHtml(strap))}</p></td></tr>`);
  for (const b of pre) rows.push(section(P(b), '14px 28px 0'));

  sections.forEach((s, n) => {
    const key = s.heading.toLowerCase().replace(/[’']/g, "'");
    if (n === 0) {
      // THE MAIN STORY
      const out: string[] = [`<p style="margin:0 0 4px;font-family:${SANS};font-size:12px;font-weight:bold;letter-spacing:2px;color:${RED}">THE MAIN STORY</p>`,
        `<p class="ogw-h1" style="margin:0 0 12px;font-family:${TYPE};font-size:32px;line-height:1.15;color:${INK}">${esc(s.heading.toUpperCase())}</p>`];
      let leadDone = false;
      const all = s.blocks.join(' ');
      s.blocks.forEach((b, i) => {
        if (!leadDone && /^\*\*[^*]+\*\*$/.test(b.trim())) {
          out.push(`<p style="margin:0 0 14px;font-family:${SERIF};font-size:19px;line-height:1.45;font-weight:bold;color:${INK}">${esc(b.trim().slice(2, -2))}</p>`);
          out.push(polaroids(people, captionsFor(people, all)));
          leadDone = true;
          return;
        }
        if (/^\*\*Our view\.?\*\*/i.test(b)) {
          out.push(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:6px 0 16px"><tr><td bgcolor="#f9eeeb" style="background:#f9eeeb;border-left:4px solid ${RED};padding:12px 16px">${P(b, 'margin:0')}</td></tr></table>`);
          return;
        }
        if (onlyLinks(b) && i === s.blocks.length - 1) { out.push(buttons(linksOf(b))); return; }
        out.push(P(b));
      });
      if (!leadDone && people.length) out.splice(2, 0, polaroids(people, captionsFor(people, all)));
      rows.push(section(out.join('\n'), '24px 28px 24px'));
      return;
    }
    rows.push(bar(s.heading));
    if (key === 'still waiting') {
      const cards = s.blocks.map((b) => {
        const m = boldLead(b);
        const titleText = m ? m[1] : '';
        const rest = m ? m[2] : b;
        const days = (titleText.match(/(\d+)\s+days?\s+(?:late|overdue)/i) || rest.match(/(\d+)\s+days?\s+(?:late|overdue)/i) || [])[1];
        const ls = linksOf(rest);
        const shortTitle = titleText.replace(/\s*Its answer is \d+ days? (?:late|overdue)\.?/i, '').trim();
        return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:2px solid ${RED};margin:0 0 12px"><tr>
${days ? `<td class="ogw-days" width="110" valign="middle" align="center" style="padding:16px 8px"><p style="margin:0;font-family:${SANS};font-size:44px;line-height:1;font-weight:bold;color:${RED}">${esc(days)}</p><p style="margin:4px 0 0;font-family:${SANS};font-size:11px;font-weight:bold;letter-spacing:2px;color:${RED}">DAYS LATE</p></td>` : ''}
<td valign="top" style="padding:16px 16px 14px 8px"><p style="margin:0 0 6px;font-family:${TYPE};font-size:18px;line-height:1.3;color:${INK}">${esc(shortTitle || titleText)}</p>${P(stripLinks(rest), 'font-size:15px;margin:0 0 8px')}${ls.length ? `<table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="border:1px solid ${RED}"><a href="${safe(ls[0].url)}" style="display:inline-block;padding:5px 10px;font-family:${SANS};font-size:13px;font-weight:bold;color:${RED};text-decoration:none">${esc(ls[0].text)}</a></td></tr></table>` : ''}</td></tr></table>`;
      });
      rows.push(section(cards.join('\n'), '18px 28px 8px'));
      return;
    }
    if (key === "the week's failings") {
      const cards: string[] = [];
      for (const b of s.blocks) {
        const m = boldLead(b);
        if (!m) { if (onlyLinks(b)) cards.push(`<tr><td style="padding:12px 0 0">${arrowLink(linksOf(b)[0])}</td></tr>`); else cards.push(`<tr><td>${P(b)}</td></tr>`); continue; }
        const ls = linksOf(m[2]);
        cards.push(`<tr><td style="padding:14px 0;border-bottom:1px solid #e3d9c6"><p style="margin:0 0 6px;font-family:${TYPE};font-size:19px;line-height:1.3;color:${INK}">${esc(m[1])}</p>${P(stripLinks(m[2]), 'font-size:15px;margin:0')}${ls.length ? arrowLink(ls[0]) : ''}</td></tr>`);
      }
      rows.push(section(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${cards.join('')}</table>`, '6px 28px 18px'));
      return;
    }
    if (key === 'the numbers') {
      const out: string[] = [];
      for (const b of s.blocks) {
        if (!isList(b)) { out.push(onlyLinks(b) ? arrowLink(linksOf(b)[0]) : P(b)); continue; }
        const tiles = items(b).map((it) => {
          const m = boldLead(it);
          const fig = m ? m[1] : it;
          const words = m ? m[2] : '';
          const ls = linksOf(words);
          return `<td class="ogw-tile" width="50%" valign="top" style="padding:0 6px 12px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td bgcolor="${BAND}" style="background:${BAND};padding:14px 14px 12px"><p style="margin:0 0 4px;font-family:${SANS};font-size:26px;line-height:1.1;font-weight:bold;color:${INK}">${esc(fig)}</p><p style="margin:0;font-family:${SERIF};font-size:14px;line-height:1.45;color:${INK}">${a(inlineHtml(stripLinks(words)))}</p>${ls.length ? `<p style="margin:6px 0 0;font-family:${SANS};font-size:13px"><a href="${safe(ls[0].url)}" style="color:${RED};text-decoration:none;font-weight:bold">${esc(ls[0].text)} &rarr;</a></p>` : ''}</td></tr></table></td>`;
        });
        const trs: string[] = [];
        for (let i = 0; i < tiles.length; i += 2) trs.push(`<tr>${tiles[i]}${tiles[i + 1] ?? '<td class="ogw-tile" width="50%"></td>'}</tr>`);
        out.push(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 -6px">${trs.join('')}</table>`);
      }
      rows.push(section(out.join('\n'), '18px 28px 14px'));
      return;
    }
    if (key === 'dates in the diary') {
      const out: string[] = [];
      for (const b of s.blocks) {
        if (!isList(b)) { out.push(P(b)); continue; }
        out.push(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${items(b).map((it) => {
          const m = it.match(/^\*\*([^*]+)\*\*\s*·?\s*([\s\S]*)$/);
          const when = m ? m[1] : '';
          const short = when.replace(/^(\d{1,2})\s+([A-Za-z]{3})[a-z]*$/, '$1 $2').toUpperCase();
          return `<tr><td width="78" valign="top" style="padding:9px 8px 9px 0;border-bottom:1px dashed #d8ccb6;font-family:${SANS};font-size:13px;font-weight:bold;color:${RED}">${esc(short)}</td><td valign="top" style="padding:9px 0;border-bottom:1px dashed #d8ccb6;font-family:${SERIF};font-size:15px;line-height:1.5;color:${INK}">${a(inlineHtml(m ? m[2] : it))}</td></tr>`;
        }).join('')}</table>`);
      }
      rows.push(section(out.join('\n'), '14px 28px 10px'));
      return;
    }
    rows.push(section(s.blocks.map((b) => (onlyLinks(b) ? arrowLink(linksOf(b)[0]) : P(b))).join('\n')));
  });

  // Sign off and footer.
  const close: string[] = [];
  if (signoff) close.push(P(signoff.split('\n').map((l) => l.trim()).join('\n'), 'margin:6px 0 0'));
  rows.push(section(close.join(''), '6px 28px 24px'));
  rows.push(`<tr><td class="ogw-pad" bgcolor="${DARK}" style="background:${DARK};padding:18px 28px">${footer.map((b) => `<p style="margin:0 0 6px;font-family:${SANS};font-size:12px;line-height:1.5;color:#c9bfb2">${a(inlineHtml(b), '#e8dfd2')}</p>`).join('')}</td></tr>`);

  const preheader = issue.preview ? `<div style="display:none;max-height:0;overflow:hidden;mso-hide:all">${esc(issue.preview)}</div>` : '';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light">${opts.web ? '<meta name="robots" content="noindex">' : ''}<title>${esc(issue.subject)}</title>
<link href="https://fonts.googleapis.com/css2?family=Special+Elite&display=swap" rel="stylesheet">
<style>
@media only screen and (max-width:620px){
 td.ogw-pad{padding-left:18px!important;padding-right:18px!important}
 td.ogw-tile{display:block!important;width:100%!important;box-sizing:border-box}
 td.ogw-pol{width:50%!important;padding:4px 4px 12px!important}
 .ogw-h1{font-size:26px!important}
 .ogw-logo{font-size:28px!important;letter-spacing:4px!important}
 td.ogw-days{width:84px!important}
}
</style></head><body style="margin:0;padding:0;background:${PAGE}" bgcolor="${PAGE}">${preheader}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${PAGE}" style="background:${PAGE}"><tr><td align="center" style="padding:16px 8px">
<!--[if mso]><table role="presentation" width="600" align="center" cellpadding="0" cellspacing="0"><tr><td><![endif]-->
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:${CARD}" bgcolor="${CARD}">
${rows.join('\n')}
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table></body></html>`;
}
