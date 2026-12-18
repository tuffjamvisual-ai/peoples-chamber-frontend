// ENTRY 1432: the quick read parser keeps the approved text verbatim and refuses a malformed file.
//   node --experimental-strip-types --import ./scripts/checks/ts-resolve-hook.mjs --test scripts/checks/quick-reads.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseQuickRead, quickReadSlugs, getQuickRead } from '../../lib/quick-reads';

const OK = 'SLUG: abc\nFULL ARTICLE: /editorials/abc\nHEADLINE: A head\n\nIntro line.\n\n## One\n\nPara "quoted".\n\nSecond para.\n\n## Two\n\nThird.\n\nBUTTON: Read it\n';

test('parses fields, intro, sections and button verbatim', () => {
  const q = parseQuickRead('abc', OK);
  assert.equal(q.headline, 'A head');
  assert.equal(q.intro, 'Intro line.');
  assert.deepEqual(q.sections, [{ heading: 'One', paragraphs: ['Para "quoted".', 'Second para.'] }, { heading: 'Two', paragraphs: ['Third.'] }]);
  assert.equal(q.button, 'Read it');
  assert.equal(q.fullArticle, '/editorials/abc');
});

test('refuses a wrong slug, a wrong article link, a missing button or no intro', () => {
  assert.throws(() => parseQuickRead('xyz', OK), /not the file name/);
  assert.throws(() => parseQuickRead('abc', OK.replace('/editorials/abc', '/editorials/other')), /FULL ARTICLE/);
  assert.throws(() => parseQuickRead('abc', OK.replace('BUTTON: Read it', 'Read it')), /BUTTON/);
  assert.throws(() => parseQuickRead('abc', OK.replace('Intro line.\n\n', '')), /no intro/);
});

test('every file in content/quick parses, and every word of it reaches the page text', () => {
  const slugs = quickReadSlugs();
  assert.ok(slugs.includes('grenfellcomplete'));
  for (const s of slugs) {
    const raw = fs.readFileSync(`content/quick/${s}.txt`, 'utf8');
    const q = getQuickRead(s)!;
    const shown = [q.headline, q.intro, ...q.sections.flatMap((x) => [x.heading ?? '', ...x.paragraphs]), q.button].join(' ');
    const words = (t: string) => t.split(/\s+/).filter(Boolean);
    const body = raw.split('\n').filter((l) => !/^(SLUG|FULL ARTICLE): /.test(l)).map((l) => l.replace(/^(HEADLINE|BUTTON): |^## /, '')).join(' ');
    assert.deepEqual(words(shown), words(body), `${s}: the page text is not the file's text`);
  }
});
