// ENTRY 1252: same-day article lists run newest first (lib/editorials/order.ts).
//   npx tsx scripts/checks/editorials-order.test.ts
import assert from 'node:assert/strict';
import { newestFirst, compareNewestFirst } from '../../lib/editorials/order';

let n = 0;
const t = (name: string, f: () => void) => { f(); n++; console.log('ok', name); };

// The 8 Dec 2026 pieces in registry order (oldest registered first), with one from the day before.
const list = [
  { slug: 'prev', publishedAt: '2026-12-07', publishedTime: '2026-12-07T20:00:00Z' },
  { slug: 'burgess', publishedAt: '2026-12-08', publishedTime: '2026-12-08T10:04:16Z' },
  { slug: 'neas', publishedAt: '2026-12-08', publishedTime: '2026-12-08T11:05:06Z' },
  { slug: 'covid', publishedAt: '2026-12-08', publishedTime: '2026-12-08T12:45:19Z' },
  { slug: 'insulation', publishedAt: '2026-12-08', publishedTime: '2026-12-08T15:03:48Z' },
  { slug: 'gsg', publishedAt: '2026-12-08', publishedTime: '2026-12-08T17:10:31Z' },
];

t('same day: newest published time first; days newest first', () => {
  assert.deepEqual(newestFirst(list).map((e) => e.slug), ['gsg', 'insulation', 'covid', 'neas', 'burgess', 'prev']);
});
t('no published time on either: later registered first', () => {
  const old = [{ slug: 'a', publishedAt: '2026-08-04' }, { slug: 'b', publishedAt: '2026-08-04' }, { slug: 'c', publishedAt: '2026-08-04' }];
  assert.deepEqual(newestFirst(old).map((e) => e.slug), ['c', 'b', 'a']);
});
t('a piece with a time comes before one without on the same date', () => {
  assert.ok(compareNewestFirst({ publishedAt: '2026-12-03', publishedTime: '2026-12-03T09:00:00Z' }, { publishedAt: '2026-12-03' }, 0, 1) < 0);
});
t('registry index function is used for the tie-break', () => {
  const rows = [{ slug: 'x', publishedAt: '2026-11-01', ro: 5 }, { slug: 'y', publishedAt: '2026-11-01', ro: 9 }];
  assert.deepEqual(newestFirst(rows, (r) => r.ro).map((e) => e.slug), ['y', 'x']);
});
t('date order unchanged across days', () => {
  assert.equal(compareNewestFirst({ publishedAt: '2026-12-01' }, { publishedAt: '2026-12-02' }, 9, 0) > 0, true);
});
console.log(`${n} passed`);
