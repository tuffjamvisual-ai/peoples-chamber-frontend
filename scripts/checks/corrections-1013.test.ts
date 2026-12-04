// ENTRY 1013: the corrections page text = the owner's file; the list counts only notes that begin 'Correction'.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { CORRECTIONS_PARAGRAPHS, correctionsFrom, isCorrection } from '../../lib/corrections';

test('page text is the owner file word for word', () => {
  const raw = readFileSync('/Volumes/EDGE_SSD/opengovt-work/Claude outputs/drafts/corrections-OWNER.txt', 'utf8');
  assert.equal(createHash('md5').update(raw).digest('hex'), 'e0f632e2e59b771bf94bb86fb42237e9');
  const blocks = raw.split('\n\n').map((b) => b.trim()).filter(Boolean);
  assert.equal(blocks[0], 'Corrections');
  assert.deepEqual(CORRECTIONS_PARAGRAPHS, blocks.slice(1));
});
const now = new Date('2026-12-04T13:00:00Z');
const pieces = [
  { slug: 'a', headline: 'A', updateNote: [{ date: '2026-11-25', text: 'Correction, 25 November 2026: figures recalculated.' }, { date: '2026-11-25', text: 'this article has been rewritten.' }] },
  { slug: 'b', headline: 'B', updateNote: [{ date: '2026-11-23', text: 'Added that the loans were repaid.' }] },
  { slug: 'c', headline: 'C', updateNote: [{ date: '2025-11-01', text: 'Correction: too old.' }, { date: '2026-12-01', text: 'correction: lower case counts.' }] },
  { slug: 'd', headline: 'D', updateNote: null },
];
test('only notes beginning Correction, within 12 months, newest first', () => {
  const rows = correctionsFrom(pieces, now);
  assert.deepEqual(rows.map((r) => [r.slug, r.date]), [['c', '2026-12-01'], ['a', '2026-11-25']]);
  assert.equal(rows[1].text, 'Correction, 25 November 2026: figures recalculated.');
  assert.equal(isCorrection('Added ...'), false);
  assert.deepEqual(correctionsFrom([], now), []);
});

test('ENTRY 1018: correction notes are recognised by their own text (display drops the Updated prefix for these only)', () => {
  assert.equal(isCorrection('Correction, 25 November 2026: this article\'s figures have been recalculated.'), true);
  assert.equal(isCorrection('Added that the council did not reply.'), false);
  assert.equal(isCorrection('this article has been rewritten around MPs\' declared tickets.'), false);
});
