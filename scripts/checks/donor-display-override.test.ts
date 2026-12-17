// ENTRY 1425 (owner approved, 17 Dec 2026): the donor display override (Task B), the 'not kept' rule and the money
// formatter (Task A). No database reads.
//   tsx --tsconfig tsconfig.json --test scripts/checks/donor-display-override.test.ts
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';

// A made-up donor (the real list is the private table donor_display_overrides, never in this public repository).
const REGISTERED = 'Jane Example';
const OTHER = 'Lady Margaret Jane Example Smith'; // a different donor whose longer name holds the same two words
/* eslint-disable @typescript-eslint/no-explicit-any */
let donorOverride: any, donorDisplayName: any, isOverriddenDonorName: any, donorDisplayOverrides: any, isGoneDonorSlug: any, donorNameToSlug: any, donorPageSlug: any,
  goneAction: any, proxy: any, donationNotKept: any, donationKept: any, notKeptStatus: any, notKeptHeading: any, splitKept: any,
  keptOnly: any, notKeptOnly: any, NOT_KEPT_OR: any, exactPounds: any, fmtMoneyShort: any, fmtMoneyWhole: any;
before(async () => {
  const mod = await import('../../lib/donor-display-overrides');
  ({ donorOverride, donorDisplayName, isOverriddenDonorName, donorDisplayOverrides, isGoneDonorSlug } = mod);
  mod.setDonorDisplayOverrides([{ donorId: 999001, registeredName: REGISTERED, display: 'J E', slug: 'j-e', oldSlug: 'jane-example' }]);
  ({ donorNameToSlug, donorPageSlug } = await import('../../lib/donor-slug'));
  ({ goneAction } = await import('../../lib/url-gone'));
  ({ proxy } = await import('../../proxy'));
  ({ donationNotKept, donationKept, notKeptStatus, notKeptHeading, splitKept, keptOnly, notKeptOnly, NOT_KEPT_OR } = await import('../../lib/donation-kept'));
  ({ exactPounds, fmtMoneyShort, fmtMoneyWhole } = await import('../../lib/donation-money'));
});

test('the listed donor is shown by initials at the new address', () => {
  const o = donorOverride(REGISTERED, 999001);
  assert.ok(o);
  assert.equal(o.display, 'J E');
  assert.equal(o.slug, 'j-e');
  assert.equal(donorDisplayName(REGISTERED, 999001), 'J E');
  assert.equal(donorDisplayName(null, 999001), 'J E');
  assert.equal(donorDisplayName(REGISTERED), 'J E');
  assert.equal(donorNameToSlug(REGISTERED), 'j-e');
  assert.equal(donorPageSlug(` ${REGISTERED} `), 'j-e');
  assert.equal(donorNameToSlug('JANE  EXAMPLE'), 'j-e');
  assert.equal(donorDisplayOverrides().length, 1);
});

test('the other donor whose name holds the same two words is not changed', () => {
  assert.equal(donorOverride(OTHER, 999002), null);
  assert.equal(donorOverride(OTHER), null);
  assert.equal(donorDisplayName(OTHER, 999002), OTHER);
  assert.equal(isOverriddenDonorName(OTHER), false);
  assert.equal(donorNameToSlug(OTHER), 'lady-margaret-jane-example-smith');
  // A part of the name, or the name inside a longer one, never matches.
  assert.equal(donorOverride('Jane Example Ltd'), null);
  assert.equal(donorOverride('Mrs Jane Example'), null);
  assert.equal(donorOverride('Jane'), null);
});

test('the old address answers 410 Gone, not a redirect; the new one goes on to the page', async () => {
  assert.ok(isGoneDonorSlug('jane-example'));
  assert.equal(isGoneDonorSlug('j-e'), false);
  assert.deepEqual(await goneAction('donors', 'jane-example'), { kind: 'gone' });
  assert.deepEqual(await goneAction('donors', 'Jane-Example'), { kind: 'gone' });
  assert.deepEqual(await goneAction('donors', 'j-e'), { kind: 'pass' });
  assert.deepEqual(await goneAction('donors', 'lady-margaret-jane-example-smith'), { kind: 'pass' });
  for (const path of ['/donors/jane-example', '/donors/jane-example/']) {
    const res = await proxy(new NextRequest(`https://www.opengovt.uk${path}`));
    assert.equal(res.status, 410, path);
    assert.equal(res.headers.get('location'), null, path);
  }
  const ok = await proxy(new NextRequest('https://www.opengovt.uk/donors/j-e'));
  assert.notEqual(ok.status, 410);
  assert.equal(ok.headers.get('location'), null);
});

test('not kept: returned, forfeited, returned date, impermissible without an accepted date', () => {
  const base = { donation_action: null, returned_date: null, impermissibility_reason: null, accepted_date: '2026-01-01' };
  const returned = { ...base, donation_action: 'Returned', accepted_date: null };
  const forfeited = { ...base, donation_action: 'Forfeited', accepted_date: null };
  const returnedDateOnly = { ...base, returned_date: '2026-09-30', accepted_date: null };
  const impermissible = { ...base, impermissibility_reason: 'Not registered at the time of donation', accepted_date: null };
  const deferred = { ...base, donation_action: 'Deferred', accepted_date: null };
  const impermissibleAccepted = { ...base, impermissibility_reason: 'Some reason' };
  for (const r of [returned, forfeited, returnedDateOnly, impermissible]) assert.equal(donationNotKept(r), true, JSON.stringify(r));
  for (const r of [base, deferred, impermissibleAccepted]) assert.equal(donationKept(r), true, JSON.stringify(r));
  assert.equal(notKeptStatus(returned), 'Returned');
  assert.equal(notKeptStatus(forfeited), 'Forfeited');
  assert.equal(notKeptStatus(returnedDateOnly), 'Returned');
  assert.equal(notKeptStatus(impermissible), 'Impermissible, not accepted');
  const { kept, notKept } = splitKept([base, returned, deferred, impermissible]);
  assert.deepEqual(kept, [base, deferred]);
  assert.deepEqual(notKept, [returned, impermissible]);
  assert.equal(notKeptHeading(true), 'Returned: not kept by the party');
  assert.equal(notKeptHeading(false), 'Returned: not kept by the recipient');
});

test('the PostgREST filters chain the rule (two .or() calls AND together)', () => {
  const calls: unknown[][] = [];
  const builder = { or(f: string) { calls.push(['or', f]); return builder; }, is(c: string, v: null) { calls.push(['is', c, v]); return builder; } };
  assert.equal(keptOnly(builder), builder);
  assert.deepEqual(calls, [
    ['or', 'donation_action.is.null,donation_action.not.in.(Returned,Forfeited)'],
    ['is', 'returned_date', null],
    ['or', 'impermissibility_reason.is.null,accepted_date.not.is.null'],
  ]);
  calls.length = 0;
  notKeptOnly(builder);
  assert.deepEqual(calls, [['or', NOT_KEPT_OR]]);
});

test('money: exact under £10,000, the old style from £10,000', () => {
  assert.equal(exactPounds(2500), '£2,500');
  assert.equal(exactPounds(2500.5), '£2,500.50');
  assert.equal(fmtMoneyShort(2500), '£2,500');
  assert.equal(fmtMoneyShort('2500'), '£2,500');
  assert.equal(fmtMoneyShort(9999.99), '£9,999.99');
  assert.equal(fmtMoneyShort(10_000), '£10k');
  assert.equal(fmtMoneyShort(12_345), '£12k');
  assert.equal(fmtMoneyShort(1_500_000), '£1.5m');
  assert.equal(fmtMoneyShort(2_000_000), '£2m');
  assert.equal(fmtMoneyWhole(2500), '£2,500');
  assert.equal(fmtMoneyWhole(125_000.4), '£125,000');
});
