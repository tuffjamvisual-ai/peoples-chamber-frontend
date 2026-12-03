// ENTRY 898: datePublished uses the stored publish time when there is one; an old article (no time) keeps its date as
// before (midnight UTC); dateModified is unchanged either way.
//   npx --no-install tsx --tsconfig tsconfig.json --test scripts/checks/published-time-898.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildEditorialArticle } from '../../lib/JsonLd';
const base = { slug: '2ni6zpg1vb', headline: 'H', datePublished: '2026-11-30' };
test('a stored publish time is used for datePublished', () => {
  const a = buildEditorialArticle({ ...base, publishedTime: '2026-11-30T19:57:12+00:00' }) as Record<string, unknown>;
  assert.equal(a.datePublished, '2026-11-30T19:57:12+00:00');
});
test('an old article with no publish time is unchanged (midnight UTC, as before)', () => {
  const a = buildEditorialArticle({ ...base }) as Record<string, unknown>;
  const b = buildEditorialArticle({ ...base, publishedTime: null }) as Record<string, unknown>;
  assert.equal(a.datePublished, '2026-11-30T00:00:00Z');
  assert.deepEqual(a, b);
});
test('dateModified does not change when a publish time is added', () => {
  const note = [{ date: '2026-12-01' }];
  const a = buildEditorialArticle({ ...base, updateNote: note }) as Record<string, unknown>;
  const b = buildEditorialArticle({ ...base, updateNote: note, publishedTime: '2026-11-30T19:57:12Z' }) as Record<string, unknown>;
  assert.equal(a.dateModified, b.dateModified);
  const c = buildEditorialArticle({ ...base }) as Record<string, unknown>;
  const d = buildEditorialArticle({ ...base, publishedTime: '2026-11-30T19:57:12Z' }) as Record<string, unknown>;
  assert.equal(c.dateModified, d.dateModified, 'no update note: dateModified stays the publish date as before');
});
