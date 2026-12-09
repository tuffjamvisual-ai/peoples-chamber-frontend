// ENTRY 1259m (owner, 9 Dec 2026): links in article text are allowed ONLY to our own published articles.
//   npx tsx --tsconfig tsconfig.json --test scripts/checks/inline-links.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stripInternalLinks, internalLinkSlugs } from '../../lib/editorials/inline-links';
import { bodyLinks, textLink, internalLinkProblems } from '../body-links';
import { extractBodyText } from '../editorial-row';
import { toListEntry } from '../../lib/editorials/list-entry';
import type { EditorialEntry } from '../../lib/editorials/types';

const P = (text: string) => ({ type: 'paragraph', text });
const LINKED = '[On 4 November, we reported](/editorials/q1yfr4lome) that Andy Burnham attended two meetings.';

test('a link to one of our articles is allowed in the body', () => {
  assert.deepEqual(bodyLinks([P(LINKED)]), []);
  assert.deepEqual(internalLinkSlugs(LINKED), ['q1yfr4lome']);
});

test('an external link is still refused', () => {
  assert.equal(bodyLinks([P('See [the report](https://example.gov.uk/x).')]).length, 1);
  assert.equal(bodyLinks([P('See https://example.gov.uk/x for more.')]).length, 1);
});

test('a link to any other site path is still refused', () => {
  assert.equal(bodyLinks([P('See [his record](/mps/4131).')]).length, 1);
  assert.equal(bodyLinks([P('See [the list](/editorials).')]).length, 1);
  assert.equal(bodyLinks([P('See [x](/editorials/q1yfr4lome/sources).')]).length, 1);
});

test('an allowed link next to a banned one: the banned one is still refused', () => {
  assert.equal(bodyLinks([P(`${LINKED} Also [this](https://example.org).`)]).length, 1);
});

test('unknown, unpublished and self slugs are refused', () => {
  assert.deepEqual(internalLinkProblems(['q1yfr4lome'], [{ slug: 'q1yfr4lome', unpublished: false }], 'k99pt9wp73'), []);
  assert.match(internalLinkProblems(['nosuch123'], [], 'k99pt9wp73')[0], /not in editorials/);
  assert.match(internalLinkProblems(['abc123'], [{ slug: 'abc123', unpublished: true }], 'k99pt9wp73')[0], /unpublished/);
  assert.match(internalLinkProblems(['k99pt9wp73'], [{ slug: 'k99pt9wp73', unpublished: false }], 'k99pt9wp73')[0], /itself/);
});

test('body_text and the front page lede keep the words only', () => {
  const body = [P(LINKED)] as never;
  assert.equal(extractBodyText(body), 'On 4 November, we reported that Andy Burnham attended two meetings.');
  assert.equal(stripInternalLinks(LINKED), 'On 4 November, we reported that Andy Burnham attended two meetings.');
  const e = { slug: 'k99pt9wp73', headline: 'H', standfirst: 'S', publishedAt: '2026-12-09', authorByline: 'B', body } as EditorialEntry;
  assert.equal(toListEntry(e).lede, 'On 4 November, we reported that Andy Burnham attended two meetings.');
});

test('MP biographies are unchanged: any link, even to an article, is refused', () => {
  assert.notEqual(textLink(LINKED), null);
});
