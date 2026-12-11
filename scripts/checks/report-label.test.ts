// ENTRY 1325: no 'Investigation' label on report cards in listings (lib/report-label.ts).
//   npx tsx --tsconfig tsconfig.json --test scripts/checks/report-label.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reportLabel, listingKicker } from '../../lib/report-label';
test('the Investigation type is not shown; a real kicker still is', () => {
  assert.equal(reportLabel('Investigation', null), '');
  assert.equal(reportLabel('Investigation', 'Investigation'), '');
  assert.equal(reportLabel('Investigation', 'EXCLUSIVE INVESTIGATION'), 'EXCLUSIVE INVESTIGATION');
  assert.equal(reportLabel('Investigation', 'Accountability'), 'Accountability');
});
test('other types are unchanged', () => {
  assert.equal(reportLabel('Briefing', null), 'Briefing');
  assert.equal(reportLabel('Briefing', 'Defence'), 'Briefing · Defence');
  assert.equal(reportLabel('Commentary', 'Commentary'), 'Commentary');
});
test('a plain Investigation kicker is not shown in search listings', () => {
  assert.equal(listingKicker('Investigation'), undefined);
  assert.equal(listingKicker('EXCLUSIVE INVESTIGATION'), 'EXCLUSIVE INVESTIGATION');
  assert.equal(listingKicker(null), undefined);
});
