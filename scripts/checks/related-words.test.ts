// ENTRY 1222 (owner, 7 Dec 2026): the 'specifically related' test (lib/related-words.ts).
//   npx tsx --tsconfig tsconfig.json --test scripts/checks/related-words.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MIN_SHARED, significantWords, sharedWords } from '../../lib/related-words';

test('dates, months, years, numbers and everyday words are not significant', () => {
  const w = significantWords({ headline: 'Three Councils Told in December 2026 Before the Record Year', standfirst: 'They were warned, 12 times, and still answered questions.' });
  for (const x of ['three', 'told', 'december', '2026', 'before', 'record', 'year', 'warned', 'still', 'question']) assert.ok(![...w].some((v) => v.startsWith(x.slice(0, 5))), x);
  assert.ok(w.has('council'));
});

test('names and subjects are significant and shared counts them once each', () => {
  const a = significantWords({ headline: 'Peter Mandelson Was Vetted', standfirst: 'Security vetting advice was overruled.' });
  assert.equal(sharedWords(a, { headline: 'Peter Mandelson Given Security Clearance Against Vetting Advice' }), 5);
  assert.equal(sharedWords(a, { headline: 'Rail Fares Rise Again' }), 0);
});

test('one shared word is not enough under MIN_SHARED', () => {
  const a = significantWords({ headline: 'Child Rape Law Gap', standfirst: '' });
  assert.ok(sharedWords(a, { headline: 'No Statutory Paid Leave for Parents of a Seriously Ill Child' }) < MIN_SHARED);
});
