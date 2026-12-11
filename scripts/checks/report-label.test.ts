// ENTRY 1325 and 1328a: no 'Investigation', 'News' or 'EXCLUSIVE INVESTIGATION' label on report cards in listings
// (lib/report-label.ts).   npx tsx --tsconfig tsconfig.json --test scripts/checks/report-label.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reportLabel, listingKicker } from '../../lib/report-label';
test('Investigation, News and EXCLUSIVE INVESTIGATION are not shown, as type or kicker', () => {
  assert.equal(reportLabel('Investigation', null), '');
  assert.equal(reportLabel('Investigation', 'Investigation'), '');
  assert.equal(reportLabel('Investigation', 'EXCLUSIVE INVESTIGATION'), '');
  assert.equal(reportLabel('Investigation', 'News'), '');
  assert.equal(reportLabel('News', null), '');
  assert.equal(reportLabel('Investigation', 'Exclusive  investigation'), '');
});
test('other labels stay (ENTRY 1328a)', () => {
  assert.equal(reportLabel('Investigation', 'Accountability'), 'Accountability');
  assert.equal(reportLabel('Briefing', null), 'Briefing');
  assert.equal(reportLabel('Briefing', 'Defence'), 'Briefing · Defence');
  assert.equal(reportLabel('Commentary', 'Commentary'), 'Commentary');
  assert.equal(reportLabel('Briefing', 'News'), 'Briefing');
});
test('search listings: the removed kickers are not shown, others are', () => {
  assert.equal(listingKicker('Investigation'), undefined);
  assert.equal(listingKicker('EXCLUSIVE INVESTIGATION'), undefined);
  assert.equal(listingKicker('News'), undefined);
  assert.equal(listingKicker('Accountability'), 'Accountability');
  assert.equal(listingKicker(null), undefined);
});
