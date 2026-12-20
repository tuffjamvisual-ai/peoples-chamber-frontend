// ENTRY 1351: the restrained email layout (lib/newsletter-restrained.ts), the live layout from Issue 6.
// Run: npx --no-install tsx --tsconfig tsconfig.json --test scripts/checks/newsletter-restrained.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseIssue, emailFor, unsubscribeUrl, render } from '../../lib/newsletter-issue';

const issue = `Subject: A test issue
Preview text: The preview line.
Issue: 6
Kicker: Exclusive investigation
Stats: £1m | Loans ; 0 | Homes

# opengovt Weekly · 20 December 2026

*An italic summary line.*

An intro with [a link](https://www.opengovt.uk/reports).

## THE LEAD HEADLINE

**A bold opening paragraph.**

A plain lead paragraph.

**Our view.** An opinion line.

[Read the investigation](https://www.opengovt.uk/editorials/a) · [Tell your MP](https://www.opengovt.uk/find-your-mp)

Also worth reading: something else. [The other piece](https://www.opengovt.uk/editorials/b).

## OUR INVESTIGATIONS THIS WEEK

**First item headline.** First item text. [Read the first](https://www.opengovt.uk/editorials/c)

[[53|days overdue]] **Second item headline.** Second item text. [Read the second](https://www.opengovt.uk/editorials/d)

## WARNINGS FROM CORONERS

**A coroner item.** Its text. [Read the report](https://www.opengovt.uk/editorials/e)

*A helpline line.*

## THE NUMBERS

- **77 of 11,141** homes passed. [Read the figures](https://www.opengovt.uk/editorials/f)

## DATES IN THE DIARY

- **14 December:** Something is due.
- **End of December:** Something else.

## THE MINUTES, PRIME MINISTER: AN EXTRACT

*An italic intro.*

**PRIME MINISTER:** A first line.
**CABINET SECRETARY:** A reply.

A closing paragraph outside the panel.

John Sanders
opengovt

A footer line.

[Unsubscribe]({{unsubscribe_url}}) · [Privacy policy](https://www.opengovt.uk/privacy)
`;

const tok = '11111111-2222-3333-4444-555555555555';
const e = emailFor(parseIssue(issue), tok, '', '2026-12-20', [], { layout: 'restrained' });
const h = e.html;
const visible = (s: string) => s.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]+>/g, ' ').replace(/&rarr;|&middot;|&nbsp;|&bull;/g, ' ').replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/\s+/g, ' ');

test('masthead: larger logo, WEEKLY (no issue number), date and byline from the file', () => {
  assert.ok(h.includes('width="281" height="90"'));
  // ENTRY 1354h: no issue number anywhere; the file's 'Issue: 6' line is accepted and never printed.
  assert.ok(h.includes('letter-spacing:1px;color:#7a1612">WEEKLY</p>'));
  assert.ok(!/ISSUE 0?6|Issue 0?6/.test(h) && !/ISSUE|Issue \d/.test(e.text), 'no issue number in the HTML or the plain text');
  assert.ok(h.includes('20 DECEMBER 2026 &middot; BY JOHN SANDERS</p>'));
});

test('intro paragraphs in plain Georgia (an all-italic one loses its italics)', () => {
  assert.ok(/<p style="margin:0 0 12px;font-family:Georgia[^"]*">An italic summary line\.<\/p>/.test(h));
});

test('kicker, statistic boxes and counter come only from the file; none without their lines', () => {
  // ENTRY 1565: kicker typewriter 17px, letter-spacing 1px.
  assert.ok(/font-size:17px;letter-spacing:1px;color:#7a1612;text-transform:uppercase">EXCLUSIVE INVESTIGATION<\/p>/.test(h));
  // ENTRY 1565b/c: a plain row, figures Georgia bold 22px red, labels 17px muted; no boxes.
  assert.ok(/font-family:Georgia[^"]*font-size:22px;font-weight:bold;line-height:1.2;color:#7a1612">£1m<\/p><p[^>]*font-size:17px[^>]*color:#5b4a3a">Loans<\/p>/.test(h) && /">0<\/p><p[^>]*>Homes<\/p>/.test(h));
  // ENTRY 1565c: stacked under 600px; no 360px rules left.
  assert.ok(h.includes('td.ogw-st{display:block!important;width:100%!important;padding:0!important}') && !h.includes('max-width:360px'));
  assert.ok(/font-family:Georgia[^"]*font-size:22px;font-weight:bold;line-height:1.2;color:#7a1612">53<\/span> <span[^>]*font-size:15px[^>]*>DAYS OVERDUE<\/span>/.test(h));
  const bare = emailFor(parseIssue(issue.replace(/^Kicker:.*\n|^Stats:.*\n/gm, '').replace('[[53|days overdue]] ', '')), tok, '', '2026-12-20', [], { layout: 'restrained' }).html;
  assert.ok(!bare.includes('EXCLUSIVE INVESTIGATION') && !bare.includes('class="ogw-st"') && !bare.includes('DAYS OVERDUE'));
});

test('a counter marker never shows as written; the plain text writes it as words', () => {
  const folder = emailFor(parseIssue(issue), tok, '', '2026-12-20');
  assert.ok(!folder.html.includes('[[') && !folder.text.includes('[['));
  assert.ok(!e.text.includes('[[') && e.text.includes('Second item headline.'));
  // ENTRY 1354g: the plain text writes the counter as its figure and label before the headline, in both layouts.
  assert.ok(e.text.includes('53 days overdue: Second item headline.'), 'restrained plain text');
  assert.ok(folder.text.includes('53 days overdue: Second item headline.'), 'folder plain text');
  assert.ok(!folder.html.includes('53 days overdue'), 'the folder HTML still drops the marker');
});

test('every word of the text is in the email, and nothing but the masthead line is added', () => {
  const words = (s: string) => s.replace(/\[\[[^\]]+\]\]/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/[*#>\-·]/g, ' ').split(/\s+/).filter((w) => /\w/.test(w) && !w.includes('{{'));
  const body = parseIssue(issue).body.replace(/^# .*$/m, '');
  const v = visible(h);
  // In order (T2): each word is found after the one before it.
  let at = 0;
  for (const w of words(body)) {
    const bare = w.replace(/[.,:;!?"]+$/, '').replace(/^["(]+/, '');
    const i = v.indexOf(bare, at);
    assert.ok(i >= 0, `missing or out of order: ${w}`);
    at = i + bare.length;
  }
});

test('the subscriber\'s own unsubscribe link, the one click headers and the preview text are as before', () => {
  assert.ok(h.includes(`href="${unsubscribeUrl(tok)}"`));
  assert.equal(e.headers['List-Unsubscribe'], `<${unsubscribeUrl(tok)}>`);
  assert.equal(e.headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click');
  assert.ok(h.includes('mso-hide:all">The preview line.</div>'));
  assert.equal(e.text, render(parseIssue(issue).body.split('{{unsubscribe_url}}').join(unsubscribeUrl(tok))).text);
  assert.ok(!h.includes('#f6ecd4'), 'ENTRY 1354f: no lighter reading area; the text sits on the folder parchment');
});

test('lead (ENTRY 1565): red rule, headline Georgia bold 22px ink, body 17px, Our view bar, links 17px darker red on their own lines', () => {
  assert.ok(/border-top:2px solid #7a1612;padding-top:14px[\s\S]*class="ogw-lh" style="[^"]*font-family:Georgia[^"]*font-size:22px;line-height:1.3;font-weight:bold;color:#14100d">THE LEAD HEADLINE/.test(h));
  assert.ok(/font-family:Georgia,'Times New Roman',Times,serif;font-size:17px;line-height:1.4;font-weight:bold"><a class="ogw-ln"[^>]*color:#7a1612;text-decoration:none;font-weight:bold">Read the investigation/.test(h));
  assert.ok(/font-size:17px[^"]*"><strong>A bold opening paragraph\.<\/strong>/.test(h));
  assert.ok(/border-left:4px solid #7a1612[^>]*><p[^>]*><strong>Our view\.<\/strong> An opinion line\./.test(h));
  assert.ok(h.includes('>Read the investigation</a></p>') && h.includes('>Tell your MP</a></p>'));
  assert.ok(/font-size:15px;line-height:1.55;color:#5b4a3a">Also worth reading/.test(h));
});

test('items: bold headline, text, link line; thin rule between items in OUR INVESTIGATIONS', () => {
  assert.ok(/font-size:22px;line-height:1.3;font-weight:bold[^"]*">First item headline\.<\/p><p[^>]*>First item text\.<\/p><p[^>]*><a class="ogw-ln" href="https:\/\/www.opengovt.uk\/editorials\/c"[^>]*>Read the first/.test(h));
  const inv = h.slice(h.indexOf('OUR INVESTIGATIONS THIS WEEK'), h.indexOf('WARNINGS FROM CORONERS'));
  assert.equal((inv.match(/border-top:1px solid #c9ad78;height:1px/g) || []).length, 1, 'one rule between two stories');
});

test('coroners heading in ink; numbers, diary and minutes as designed', () => {
  assert.ok(/border-top:2px solid #14100d;[^"]*color:#14100d;text-transform:uppercase">WARNINGS FROM CORONERS/.test(h));
  assert.ok(/font-family:Georgia[^"]*font-size:22px;font-weight:bold;line-height:1.2;color:#7a1612">77 of 11,141<\/p>/.test(h));
  assert.ok(/class="ogw-dd"[^>]*>14 December<\/td>/.test(h) && /class="ogw-dd"[^>]*>End of December<\/td>/.test(h));
  const panel = h.slice(h.indexOf('bgcolor="#e6d3a6"'));
  assert.ok(/><strong>PRIME MINISTER:<\/strong> A first line\./.test(panel));
  assert.ok(panel.indexOf('A closing paragraph') > panel.indexOf('</table>'), 'the closing paragraph is outside the panel');
});

test('Outlook tables, 600px, light colour scheme, folder and logo as now', () => {
  assert.ok(h.includes('<!--[if mso]><table role="presentation" width="600"'));
  assert.ok(h.includes('max-width:600px'));
  assert.ok(h.includes('<meta name="color-scheme" content="light">'));
  assert.ok(h.includes('https://www.opengovt.uk/newsletter/folder-top.png') && h.includes('https://www.opengovt.uk/newsletter/logo.png'));
});

test('people get their caricature beside the first paragraph naming them', () => {
  const withPerson = emailFor(parseIssue(issue.replace('A plain lead paragraph.', 'A plain lead paragraph about Jane Example.')), tok, '', '2026-12-20', [{ name: 'Jane Example', id: 9999 }], { layout: 'restrained' }).html;
  assert.ok(withPerson.includes('newsletter/mps/9999.jpg'));
  assert.ok(!h.includes('ogw-ph"'), 'no people, no pictures');
});

test('a link that is not http(s) keeps its words (T2 nit)', () => {
  const odd = emailFor(parseIssue(issue.replace('[Tell your MP](https://www.opengovt.uk/find-your-mp)', '[Tell your MP](javascript:void0)')), tok, '', '2026-12-20', [], { layout: 'restrained' }).html;
  assert.ok(odd.includes('>Tell your MP</p>') && !odd.includes('href="javascript'));
});

test('ENTRY 1354c: diary dates bold, space before each speaker, stronger links, footer tap targets', () => {
  assert.ok(/class="ogw-dd"[^>]*font-weight:bold;color:#7a1612">14 December<\/td>/.test(h));
  assert.ok(/<p style="margin:0 0 13px;[^"]*"><strong>PRIME MINISTER:<\/strong> A first line\./.test(h));
  assert.ok(h.includes('color:#7a1612;text-decoration:none;font-weight:bold">Read the first</a>'));
  assert.ok(new RegExp(`<a class="ogw-ft" href="${unsubscribeUrl(tok).replace(/[.?]/g, '\\$&')}" style="display:inline-block;padding:13px 0;font-size:15px`).test(h), 'unsubscribe: a 44px tap target');
  assert.ok(/<a class="ogw-ft" href="https:\/\/www.opengovt.uk\/privacy"[^>]*>Privacy policy<\/a>/.test(h));
});

test('ENTRY 1354j/k: no arrows or chevrons, link lines and footer links not underlined, numbers in Georgia bold', () => {
  for (const g of ['&rarr;', '\u2192', '\u203a', '\u00bb', '\u25b8', '\u2197', '&rsaquo;', '&raquo;']) assert.ok(!h.includes(g) && !e.text.includes(g), `no ${g}`);
  assert.ok(!/class="ogw-ln"[^>]*text-decoration:underline/.test(h) && !/class="ogw-ft"[^>]*text-decoration:underline/.test(h));
  assert.ok(/class="ogw-ft"[^>]*color:#7a1612;text-decoration:none">Unsubscribe/.test(h.replace(/href="[^"]*"/g, '')) || /class="ogw-ft"[^>]*text-decoration:none">Unsubscribe/.test(h));
  // ENTRY 1354l: links inside running text and 'View in your browser' are bold, no underline (bold is the non-colour cue)
  assert.ok(/color:#7a1612;text-decoration:none;font-weight:bold">a link<\/a>/.test(h));
  assert.ok(!h.includes('text-decoration:underline'), 'no underline anywhere');
  const web = emailFor(parseIssue(issue), tok, '', '2026-12-20', [], { layout: 'restrained', webUrl: 'https://www.opengovt.uk/newsletter/issues/2026-12-20.html' }).html;
  assert.ok(/text-decoration:none;font-weight:bold">View in your browser<\/a>/.test(web) && !web.includes('text-decoration:underline'));
});
