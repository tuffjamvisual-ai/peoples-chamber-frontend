// ENTRY 1425 fix (T2, 18 Dec 2026): when the donor display list's 10-minute TTL has run out, loadDonorDisplayOverrides()
// reads it again through the fetch Next keeps unpatched (_nextOriginalFetch), never through the patched fetch that Next
// tracks while a page renders (a tracked 'no-store' read in an ISR render made /mps/[id] answer 500). It still fails
// closed when the list has never been read, and keeps the last good list when a later read fails. No network.
//   node --experimental-strip-types --import ./scripts/checks/ts-resolve-hook.mjs --test scripts/checks/donor-display-load-ttl.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.invalid';
process.env.SUPABASE_SECRET_KEY = 'test-key-not-real';
const KEY = Symbol.for('opengovt.donorDisplayOverridesLoad');
const ROW = { donor_id: 999001, registered_name: 'Jane Example', display_name: 'J E', slug: 'j-e', old_slug: 'jane-example' };

let originalCalls = 0, patchedCalls = 0, answer: 'ok' | 'fail' = 'ok';
const original = async () => {
  originalCalls++;
  if (answer === 'fail') return new Response('no', { status: 503 });
  return new Response(JSON.stringify([ROW]), { status: 200, headers: { 'content-type': 'application/json' } });
};
const patched = Object.assign(async () => { patchedCalls++; throw new Error('the patched (render-tracked) fetch was used'); }, { _nextOriginalFetch: original });
globalThis.fetch = patched as unknown as typeof fetch;

const age = (ms: number) => { (globalThis as unknown as Record<symbol, { at: number }>)[KEY].at = Date.now() - ms; };

test('fails closed before the list has ever been read', async () => {
  answer = 'fail';
  const { loadDonorDisplayOverrides } = await import('../../lib/donor-display-overrides-load');
  await assert.rejects(loadDonorDisplayOverrides(), /read failed: HTTP 503/);
  assert.equal(patchedCalls, 0);
});

test('reads through _nextOriginalFetch, and again when the TTL has run out', async () => {
  answer = 'ok';
  const { loadDonorDisplayOverrides } = await import('../../lib/donor-display-overrides-load');
  const { donorDisplayName, donorDisplayOverridesLoaded } = await import('../../lib/donor-display-overrides');
  const before = originalCalls;
  await loadDonorDisplayOverrides();
  assert.equal(donorDisplayOverridesLoaded(), true);
  assert.equal(donorDisplayName('Jane Example'), 'J E');
  await loadDonorDisplayOverrides(); // within the TTL: no read
  assert.equal(originalCalls, before + 1);
  age(11 * 60 * 1000); // the TTL (10 minutes) has run out
  await loadDonorDisplayOverrides();
  assert.equal(originalCalls, before + 2, 'read again after the TTL');
  assert.equal(patchedCalls, 0, 'never the render-tracked fetch');
});

test('keeps the last good list when a read after the TTL fails', async () => {
  const { loadDonorDisplayOverrides } = await import('../../lib/donor-display-overrides-load');
  const { donorDisplayName } = await import('../../lib/donor-display-overrides');
  answer = 'fail';
  age(11 * 60 * 1000);
  await loadDonorDisplayOverrides(); // does not throw: the last good list stays
  assert.equal(donorDisplayName('Jane Example'), 'J E');
  assert.equal(patchedCalls, 0);
});
