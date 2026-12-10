// ENTRY 1298: which award notice a government_contracts row stands for (lib/contract-award-keys.ts).
//   npx tsx --tsconfig tsconfig.json --test scripts/checks/contract-award-keys.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assignAwardReleases, keepStoredSuppliers, isAmendingRelease, normSupplier, DYNAMIC_MARKET_NOTICES, type Existing } from '../../lib/contract-award-keys';

const row = (supplier: string, award_id = '1') => ({ ocid: 'ocds-x', award_id, contract_id: `award:${award_id}`, supplier });
const rel = (releaseId: string, date: string, amendment = false) => ({ releaseId, date, amendment });

test('names normalise the way the migration does', () => {
  assert.equal(normSupplier('Acme Ltd.'), normSupplier('ACME LIMITED'));
  assert.equal(normSupplier('The Wildlife Trust (UK) Co'), 'WILDLIFE TRUST');
  assert.notEqual(normSupplier('Acme Ltd'), normSupplier('Acme Holdings Ltd'));
});

test('a later notice of the same award with the same supplier replaces the row (stages of one award)', () => {
  const out = assignAwardReleases([{ row: row('Acme Ltd'), rel: rel('R1', '2026-01-01') }, { row: row('ACME LIMITED'), rel: rel('R2', '2026-02-01') }], []);
  assert.deepEqual(out.map((r) => r.award_release), ['R1', 'R1']);
});

test('a reused award id with a new first supplier adds a row (its own release)', () => {
  const out = assignAwardReleases([{ row: row('Acme Ltd'), rel: rel('R1', '2026-01-01') }, { row: row('Beta Ltd'), rel: rel('R2', '2026-02-01') }], []);
  assert.deepEqual(out.map((r) => r.award_release), ['R1', 'R2']);
});

test('an amendment replaces the latest row of the award, even when it names a new supplier', () => {
  const out = assignAwardReleases([
    { row: row('Acme Ltd'), rel: rel('R1', '2026-01-01') },
    { row: row('Beta Ltd'), rel: rel('R2', '2026-02-01') },
    { row: row('Gamma Ltd'), rel: rel('R3', '2026-03-01', true) },
  ], []);
  assert.deepEqual(out.map((r) => r.award_release), ['R1', 'R2', 'R2']);
});

test('rows already stored are respected: same supplier keeps the stored release, amendments go to the newest stored row', () => {
  const stored: Existing[] = [
    { ocid: 'ocds-x', award_id: '1', contract_id: 'award:1', supplier: 'Acme Ltd', award_release: 'OLD1', updated_at: '2026-01-01' },
    { ocid: 'ocds-x', award_id: '1', contract_id: 'award:1', supplier: 'Beta Ltd', award_release: 'OLD2', updated_at: '2026-02-01' },
  ];
  const out = assignAwardReleases([
    { row: row('ACME LIMITED'), rel: rel('N1', '2026-05-01') },
    { row: row('Delta Ltd'), rel: rel('N2', '2026-05-02', true) },
    { row: row('Zeta Ltd'), rel: rel('N3', '2026-05-03') },
  ], stored);
  assert.deepEqual(out.map((r) => r.award_release), ['OLD1', 'OLD2', 'N3']);
});

test('an amendment goes to the newest AWARD, not the row written last (restored older awards are written later)', () => {
  const stored: Existing[] = [
    { ocid: 'ocds-x', award_id: '1', contract_id: 'award:1', supplier: 'Newer Award Ltd', award_release: 'DEC', awarded_date: '2026-12-02', updated_at: '2026-12-10T04:26:00Z' },
    { ocid: 'ocds-x', award_id: '1', contract_id: 'award:1', supplier: 'Older Award Ltd', award_release: 'AUG', awarded_date: '2026-08-03', updated_at: '2026-12-10T20:00:00Z' },
  ];
  const out = assignAwardReleases([{ row: row('Someone Else Ltd'), rel: rel('AMEND', '2026-12-20', true) }], stored);
  assert.deepEqual(out.map((r) => r.award_release), ['DEC']);
});

test('a page out of date order is processed oldest first, and rows come back in their own order', () => {
  const out = assignAwardReleases([{ row: row('Beta Ltd'), rel: rel('R2', '2026-02-01') }, { row: row('Acme Ltd'), rel: rel('R1', '2026-01-01') }], []);
  assert.deepEqual(out.map((r) => [r.supplier, r.award_release]), [['Beta Ltd', 'R2'], ['Acme Ltd', 'R1']]);
});

test('different awards of one procurement do not share releases', () => {
  const out = assignAwardReleases([{ row: row('Acme Ltd', '1'), rel: rel('R1', '2026-01-01') }, { row: row('Acme Ltd', '2'), rel: rel('R1', '2026-01-01') }], []);
  assert.deepEqual(out.map((r) => r.award_release), ['R1', 'R1']);
  assert.notEqual(out[0].award_id, out[1].award_id);
});

test('dynamic market notices are UK13 to UK16', () => {
  assert.deepEqual([...DYNAMIC_MARKET_NOTICES].sort(), ['UK13', 'UK14', 'UK15', 'UK16']);
});

test('a later notice with no supplier keeps the stored supplier; a named supplier still replaces it (ENTRY 1299)', () => {
  const stored: Existing[] = [{ ocid: 'ocds-x', award_id: '1', contract_id: 'award:1', supplier: 'Acme Ltd', award_release: 'R1', awarded_date: '2026-01-01' }];
  const blank = assignAwardReleases([{ row: { ...row(''), supplier: null }, rel: rel('TERM', '2026-06-01', true) }], stored);
  assert.equal(blank[0].award_release, 'R1');
  assert.equal(keepStoredSuppliers(blank, stored)[0].supplier, 'Acme Ltd');
  const named = assignAwardReleases([{ row: row('Beta Ltd'), rel: rel('AMEND', '2026-06-01', true) }], stored);
  assert.equal(keepStoredSuppliers(named, stored)[0].supplier, 'Beta Ltd');
  const fresh = keepStoredSuppliers([{ ...row(''), supplier: null, award_release: 'NEW' }], stored);
  assert.equal(fresh[0].supplier, null, 'no stored row for that award notice: stays empty');
});

test('the real blanking notices count as amendments, by their OCDS tag arrays (T2, ENTRY 1299)', () => {
  for (const tags of [['contractTermination'], ['contractAmendment'], ['implementation'], ['tenderCancellation'], ['awardUpdate', 'contractUpdate']]) {
    assert.equal(isAmendingRelease(tags), true, tags.join(','));
  }
  for (const tags of [['award', 'contract'], ['award'], ['tender'], ['planning'], [], null]) {
    assert.equal(isAmendingRelease(tags as string[] | null), false, String(tags));
  }
});

test('a termination notice with no suppliers replaces the newest award row and keeps its supplier; no stray row is added', () => {
  const stored: Existing[] = [
    { ocid: 'ocds-x', award_id: '1', contract_id: 'award:1', supplier: 'Acme Ltd', award_release: 'R1', awarded_date: '2026-01-01' },
    { ocid: 'ocds-x', award_id: '1', contract_id: 'award:1', supplier: 'Beta Ltd', award_release: 'R2', awarded_date: '2026-03-01' },
  ];
  for (const tags of [['contractTermination'], ['contractAmendment'], ['implementation'], ['tenderCancellation']]) {
    const keyed = assignAwardReleases([{ row: { ...row(''), supplier: null }, rel: { releaseId: 'T', date: '2026-06-01', amendment: isAmendingRelease(tags) } }], stored);
    assert.equal(keyed[0].award_release, 'R2', `${tags}: replaces the newest award, not a new row`);
    assert.equal(keepStoredSuppliers(keyed, stored)[0].supplier, 'Beta Ltd', `${tags}: keeps the stored supplier`);
  }
});
