// ENTRY 1318: per-supplier panel lots (lib/panel-lots.ts).
//   npx tsx --tsconfig tsconfig.json --test scripts/checks/panel-lots.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { onePerLot, panelLine, panelPlacesText, seeAllText, PANEL_NOT_ADDED } from '../../lib/panel-lots';

// The n > 1 test case T2 named: ocds-h6vhtk-02dd25 lot 'Facility', 3 suppliers each with 2 awards, row value 66.67m (value / 3), lot value 200m.
const facility = (supplier: string, id: string) => ({ id, supplier, panel_lot: true, ocid: 'ocds-h6vhtk-02dd25', title: 'Facility', value: 66666666.67, lot_value: 200000000, lot_suppliers: 3 });

test('one line per panel lot for a supplier holding two awards of the same lot', () => {
  const optegra = [facility('OPTEGRA UK LIMITED', 'a'), facility('OPTEGRA UK LIMITED', 'b')];
  assert.equal(onePerLot(optegra).length, 1);
});

test('other rows (normal contracts and frameworks) are never merged', () => {
  const rows = [
    { id: '1', panel_lot: false, ocid: 'x', title: 'Same', value: 10 },
    { id: '2', panel_lot: false, ocid: 'x', title: 'Same', value: 10 },
    { id: '3', panel_lot: true, ocid: 'y', title: 'Lot 1', value: 5 },
    { id: '4', panel_lot: true, ocid: 'y', title: 'Lot 2', value: 5 },
  ];
  assert.deepEqual(onePerLot(rows).map((r) => r.id), ['1', '2', '3', '4']);
});

test("the owner's approved line, with the lot value and the lot's supplier count", () => {
  const r = facility('VALE EYE SURGEONS LIMITED', 'c');
  assert.equal(panelLine('£200,000,000', r.lot_suppliers), 'on a panel lot worth up to £200,000,000, shared with 3 suppliers');
});

test('the owner-approved wording strings (ENTRY 1318c) are in one place', () => {
  assert.equal(panelPlacesText(1), '1 panel lot place');
  assert.equal(panelPlacesText(4), '4 panel lot places');
  assert.equal(seeAllText(12), 'All 12 contracts, framework places and panel lots');
  assert.equal(PANEL_NOT_ADDED, "Panel lots, where several suppliers share one contract's value, are not added.");
});

// T2, 11 Dec 2026: a panel-only organisation (contracts 0, framework places 0, panel places > 0) must keep its index status
// and listing, as before the migration counted those rows as contracts.
import { orgHasCompanyRecords, thinSupplier } from '../../lib/index-rules';
const company = { kind: 'company' as const, lobby_org_id: null, donations: 0, contracts: 0, framework_places: 0, grants: 0, meetings: 0, lobbying_quarters: 0 };
test('a panel-only organisation still has company records', () => {
  assert.equal(orgHasCompanyRecords({ ...company, panel_places: 2 }), true);
  assert.equal(orgHasCompanyRecords({ ...company, panel_places: 0 }), false);
});
test('panel places count towards the thin supplier rule as contracts did', () => {
  assert.equal(thinSupplier({ ...company, panel_places: 2 }, { linked: false, heldBack: 0 }), true);
  assert.equal(thinSupplier({ ...company, panel_places: 4 }, { linked: false, heldBack: 0 }), false);
  assert.equal(thinSupplier({ ...company, contracts: 2, panel_places: 2 }, { linked: false, heldBack: 0 }), false);
});
