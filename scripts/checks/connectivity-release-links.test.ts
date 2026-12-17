// ENTRY 1422: the Ofcom release finder accepts both the old underscore and the 2026 hyphen file names.
//   npx tsx --tsconfig tsconfig.json --test scripts/checks/connectivity-release-links.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { releaseLinks } from '../../lib/connectivity';

const D = '/siteassets/resources/documents/research-and-data/multi-sector/infrastructure-research';

test('old underscore names (spring 2026) still match', () => {
  const html = `<a href="${D}/connected-nations-spring-2026/202601_fixed_broadband_coverage_and_full_fibre_take-up-r1.zip?v=1">x</a>
    <a href="${D}/connected-nations-spring-2026/202601_mobile_coverage_r1.zip">y</a>`;
  assert.deepEqual(releaseLinks(html), [
    { kind: 'fixed', month: '202601', url: `https://www.ofcom.org.uk${D}/connected-nations-spring-2026/202601_fixed_broadband_coverage_and_full_fibre_take-up-r1.zip` },
    { kind: 'mobile', month: '202601', url: `https://www.ofcom.org.uk${D}/connected-nations-spring-2026/202601_mobile_coverage_r1.zip` },
  ]);
});

test('2026 hyphen names (July 2026 data) match; the performance zip does not', () => {
  const html = `<a href="${D}/connected-nations-2026/202607-fixed-broadband-coverage.zip?v=429140">a</a>
    <a href="${D}/connected-nations-2026/202607-fixed-broadband-performance.zip?v=429141">b</a>
    <a href="${D}/connected-nations-2026/202607-mobile-coverage.zip?v=429139">c</a>`;
  assert.deepEqual(releaseLinks(html), [
    { kind: 'fixed', month: '202607', url: `https://www.ofcom.org.uk${D}/connected-nations-2026/202607-fixed-broadband-coverage.zip` },
    { kind: 'mobile', month: '202607', url: `https://www.ofcom.org.uk${D}/connected-nations-2026/202607-mobile-coverage.zip` },
  ]);
});

test('absolute links are kept as they are', () => {
  const u = `https://www.ofcom.org.uk${D}/connected-nations-2026/202607-mobile-coverage.zip`;
  assert.deepEqual(releaseLinks(`<a href="${u}">m</a>`), [{ kind: 'mobile', month: '202607', url: u }]);
});
