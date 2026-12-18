// ENTRY 1435: only a note beginning 'Update, <d Month yyyy>:' is a lead update; corrections and ordinary notes are not.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isLeadUpdate, isCorrection } from '../../lib/corrections';

test('the approved nationalitydata note is a lead update', () => {
  const t = 'Update, 18 December 2026: The Ministry of Justice has published conviction figures from the Police National Computer.';
  assert.equal(isLeadUpdate(t), true);
  assert.equal(isCorrection(t), false);
});

test('other notes are not lead updates', () => {
  for (const t of [
    'Correction, 5 December 2026: An earlier version said something.',
    'Added that Manchester Life told the BBC in October 2026 that the loans had been repaid.',
    'adds GMCA\'s second loan approval of 27 October 2017.',
    'Updated figures: update, not dated.',
    'Update: no date given.',
  ]) assert.equal(isLeadUpdate(t), false, t);
});
