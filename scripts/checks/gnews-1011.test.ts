// ENTRY 1011: the Google News sitemap builder and window, and the shared article dates.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newsSitemapXml, newsDate, inWindow } from '../../lib/sitemap/news';
import { editorialArticleDates } from '../../lib/JsonLd';

const now = new Date('2026-12-04T13:00:00Z');
test('news date: stored time with zone, else the date alone', () => {
  assert.equal(newsDate({ publishedAt: '2026-12-04', publishedTime: '2026-12-04 12:32:32+00' }), '2026-12-04T12:32:32Z');
  assert.equal(newsDate({ publishedAt: '2026-12-03', publishedTime: null }), '2026-12-03');
});
test('window: two days by stored time; a dated piece counts from the start of its day plus a day', () => {
  assert.equal(inWindow({ publishedAt: '2026-12-02', publishedTime: '2026-12-02T12:59:00Z' }, now), false);
  assert.equal(inWindow({ publishedAt: '2026-12-02', publishedTime: '2026-12-02T13:01:00Z' }, now), true);
  assert.equal(inWindow({ publishedAt: '2026-12-02', publishedTime: null }, now), true);
  assert.equal(inWindow({ publishedAt: '2026-12-01', publishedTime: null }, now), false);
  assert.equal(inWindow({ publishedAt: '2026-12-05', publishedTime: null }, now), false);
});
test('xml: news namespace, publication, date, escaped title', () => {
  const x = newsSitemapXml([{ path: '/editorials/abc', title: 'Homes & B&Bs <now>', publishedAt: '2026-12-04', publishedTime: '2026-12-04T12:32:32Z' }]);
  assert.match(x, /xmlns:news="http:\/\/www\.google\.com\/schemas\/sitemap-news\/0\.9"/);
  assert.match(x, /<loc>https:\/\/www\.opengovt\.uk\/editorials\/abc<\/loc>/);
  assert.match(x, /<news:name>opengovt<\/news:name><news:language>en<\/news:language>/);
  assert.match(x, /<news:publication_date>2026-12-04T12:32:32Z<\/news:publication_date>/);
  assert.match(x, /<news:title>Homes &amp; B&amp;Bs &lt;now&gt;<\/news:title>/);
  assert.match(newsSitemapXml([]), /<urlset[^>]*>\n\n<\/urlset>/);
});
test('dates: same rules as ENTRY 898 (published time wins; modified never earlier)', () => {
  const a = editorialArticleDates({ datePublished: '2026-12-04', publishedTime: '2026-12-04T12:32:32Z', updateNote: null });
  assert.equal(a.published, a.modified);
  const b = editorialArticleDates({ datePublished: '2026-12-03', publishedTime: null, updateNote: null });
  assert.ok(b.published && b.published.startsWith('2026-12-03'));
});

import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { EDITORIAL_STANDARDS as BLOCKS } from '../../lib/editorial-standards';
test('ENTRY 1012: editorial standards page text is the owner file word for word', () => {
  const raw = readFileSync('/Volumes/EDGE_SSD/opengovt-work/Claude outputs/drafts/editorial-standards-OWNER.txt', 'utf8');
  assert.equal(createHash('md5').update(raw).digest('hex'), '91a86f5e2cea38ffb301357c1c1e8760');
  const fromFile = raw.split('\n\n').slice(1).map((b) => b.trim()).filter(Boolean);
  assert.deepEqual(BLOCKS.map(([, t]) => t), fromFile);
  assert.equal(BLOCKS.filter(([k]) => k === 'h').length, 6);
});
