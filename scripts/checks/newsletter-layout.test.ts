// ENTRY 865: the magazine layout (lib/newsletter-layout.ts), the email from 6 Dec 2026.
//   npx tsx --tsconfig tsconfig.json --test scripts/checks/newsletter-layout.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseIssue, emailFor, unsubscribeUrl, UNSUBSCRIBE_PLACEHOLDER, type Issue } from '../../lib/newsletter-issue';
import { PHOTO_VERSION, layoutHtml } from '../../lib/newsletter-layout';
import { withOverdue } from '../../lib/newsletter-template';
import type { Person } from '../../lib/newsletter-template';

const issue = [
  'Subject: Tag, you’re not it',
  'Preview text: 5,041 people had no tagging equipment.',
  'Issue: 3',
  '',
  '# opengovt Weekly · 29 November 2026',
  '',
  '*Serco could get credit for a visit even when nobody got a tag.*',
  '',
  '## TAG, YOU’RE NOT IT',
  '',
  '**On 30 September, 5,041 people ordered to be tagged had no equipment at all.**',
  '',
  'On 25 November, Justice Secretary Alex Norris said 83 prisons would do it.',
  '',
  '**Our view.** Tell us what the £48 million buys.',
  '',
  '[Read the investigation](https://www.opengovt.uk/editorials/8z9nenmokc) · [Tell your MP what you think](https://www.opengovt.uk/find-your-mp)',
  '',
  '## STILL WAITING',
  '',
  '**The MOD wants its money back. Its answer is 39 days late.** The answer was due on 21 October. [Read the unanswered question](https://questions-statements.parliament.uk/written-questions/detail/2026-10-19/36146)',
  '',
  '## THE WEEK’S FAILINGS',
  '',
  '**Your son needs therapy. Could you pay?** The council owed his son. [Read the case](https://www.opengovt.uk/editorials/ym5u8hu7j0)',
  '',
  '**NHS patients, private prices.** The watchdog found it. [Read the findings](https://www.opengovt.uk/editorials/5aa9q4iebb)',
  '',
  '## THE NUMBERS',
  '',
  '- **304 MPs** declared free tickets. [See who declared the most](https://www.opengovt.uk/editorials/rnpgtvyk7k)',
  '- **77,000** net migration.',
  '- **3.6 per cent** inflation in October.',
  '',
  '## DATES IN THE DIARY',
  '',
  '- **2 December** · The Ministry of Justice is due to hand over its 2008 tagging inspection.',
  '- **January** · England’s annual homelessness figures.',
  '',
  'Thanks for reading. See you next Sunday.',
  '',
  'John Sanders  ',
  'opengovt',
  '',
  '‘Our view’ is our opinion.',
  '',
  '[Unsubscribe]({{unsubscribe_url}}) · [Privacy policy](https://www.opengovt.uk/privacy)',
].join('\n');

const tok = 'abc';
const people = [{ name: 'Alex Norris', id: 4641 }];
// ENTRY 1123: the email is the folder layout again (issueHtmlFolder); these tests keep checking the magazine layout itself, built with
// emailFor()'s own steps (overdue days, the subscriber's unsubscribe link) but through layoutHtml.
const magazine = (raw: string, who: Person[] = []) => {
  const dated: Issue = withOverdue(parseIssue(raw), '2026-11-29');
  return layoutHtml({ ...dated, body: dated.body.split(UNSUBSCRIBE_PLACEHOLDER).join(unsubscribeUrl(tok)) }, who);
};
const h = magazine(issue, people);
const e = emailFor(parseIssue(issue), tok, '', '2026-11-29', people); // headers and plain text: the same in either layout

test('email safe: tables and inline styles, 600px, no flex or grid, phone rules, light scheme', () => {
  assert.ok(h.includes('max-width:600px') && h.includes('<!--[if mso]><table role="presentation" width="600"'));
  assert.ok(!/display:\s*(flex|grid)/.test(h), 'no flex or grid');
  assert.ok(h.includes('@media only screen and (max-width:620px)'));
  assert.ok(h.includes('<meta name="color-scheme" content="light">'));
});

test('masthead: OPENGOVT stamp and the date line with the day and the issue number', () => {
  assert.ok(h.includes('>OPENGOVT</p>'));
  assert.ok(h.includes('WEEKLY · SUNDAY 29 NOVEMBER 2026 · ISSUE 3'));
});

test('strapline band, main story heading, lead, Our view box, buttons', () => {
  assert.ok(h.includes('Serco could get credit for a visit even when nobody got a tag.'));
  assert.ok(h.includes('THE MAIN STORY') && h.includes('TAG, YOU’RE NOT IT'));
  assert.ok(h.includes('font-size:19px;line-height:1.45;font-weight:bold') && h.includes('On 30 September, 5,041 people'));
  assert.ok(h.includes('border-left:4px solid #b3261e') && h.includes('<strong>Our view.</strong>'));
  assert.ok(/bgcolor="#b3261e"[^>]*><a href="https:\/\/www.opengovt.uk\/editorials\/8z9nenmokc"[^>]*>Read the investigation<\/a>/.test(h), 'first link a filled button');
  assert.ok(h.includes('>Tell your MP what you think</a>'), 'second link an outlined button');
});

test('caricatures: polaroid with a fresh picture address, alt text, title caption, scales on phones', () => {
  assert.ok(h.includes('src="https://www.opengovt.uk/newsletter/mps/4641.jpg?v=2026-11-29"'));
  assert.ok(h.includes('alt="Alex Norris"') && h.includes('Alex Norris, Justice Secretary'));
  assert.ok(h.includes('max-width:168px;height:auto') && h.includes('td.ogw-pol{width:50%!important'));
  assert.ok(!magazine(issue).includes('newsletter/mps/'), 'no people, no pictures');
});

test('still waiting: the big day count; failings as cards with arrow links', () => {
  assert.ok(/>39<\/p><p[^>]*>DAYS LATE</.test(h));
  assert.ok(h.includes('>The MOD wants its money back.</p>'), 'title without the count sentence');
  assert.ok(h.includes('>Your son needs therapy. Could you pay?</p>') && h.includes('>Read the case &rarr;</a>'));
});

test('numbers as tiles (two to a row, one on phones); diary with short red dates; sign off; footer', () => {
  assert.equal((h.match(/class="ogw-tile"/g) || []).length, 4, 'three tiles and one empty cell');
  assert.ok(h.includes('>304 MPs</p>') && h.includes('td.ogw-tile{display:block!important'));
  assert.ok(h.includes('>2 DEC</td>') && h.includes('>JANUARY</td>'));
  assert.ok(h.includes('John Sanders<br>opengovt'));
  assert.ok(h.includes(`href="${unsubscribeUrl(tok)}"`), 'own unsubscribe link');
  assert.equal(e.headers['List-Unsubscribe'], `<${unsubscribeUrl(tok)}>`);
});

test('every link and every number in the issue is in the plain text', () => {
  for (const s of ['https://www.opengovt.uk/editorials/8z9nenmokc', '39 days late', '304 MPs', '2 December', 'Thanks for reading']) assert.ok(e.text.includes(s), s);
});

test('the send script checks the same picture address the email uses', () => {
  const s = readFileSync('scripts/newsletter/send-issue.mjs', 'utf8');
  assert.ok(s.includes(`const PHOTO_VERSION = '${PHOTO_VERSION}'`), 'send-issue.mjs PHOTO_VERSION equals the layout\'s');
  assert.ok(s.includes('.jpg?v=${PHOTO_VERSION}'), 'its check uses the versioned address');
});
