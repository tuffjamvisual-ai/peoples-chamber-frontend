// Tests for the one send gate (scripts/newsletter/send-gate.mjs, Cowork ENTRY 1574 (4)): temporary folders, no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checkGate, testLogRow } from '../newsletter/send-gate.mjs';

const MD5 = 'c4bea862034429b5f76c6a6693b36908';
const OTHER = '0123456789abcdef0123456789abcdef';
const ID = '01a2938c-b8bc-7e24-bacf-5d8f80f6fb54';
const T2 = `- 20 Dec 13:07 GMT T2 SEND PASS for ENTRY 1575: v10 md5 ${MD5}. This line is not approval.`;
const OWNER = '## ENTRY 1575 (20 Dec 13:05 GMT) OWNER SEND, in Cowork\'s chat at 13:04: "send it out", after he saw test 01a2938c.';
function folder({ status = [T2], tests = [testLogRow({ md5: MD5, id: ID, layout: 'restrained', issueDate: '2026-12-20', at: new Date('2026-12-20T13:03:22Z') })], cowork = [OWNER] } = {}) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-gate-'));
  fs.mkdirSync(path.join(d, 'newsletter'));
  fs.writeFileSync(path.join(d, 'STATUS.md'), status.join('\n') + '\n');
  fs.writeFileSync(path.join(d, 'newsletter', 'TEST-LOG.md'), tests.join(''));
  fs.writeFileSync(path.join(d, 'COWORK-TO-T1.md'), cowork.join('\n') + '\n');
  return d;
}

test('all three for the exact md5: open, and each is found', () => {
  const g = checkGate(MD5, { outputs: folder() });
  assert.equal(g.ok, true, g.missing.join('; '));
  assert.equal(g.found.test?.id, ID);
  assert.match(g.found.t2 ?? '', /SEND PASS/);
  assert.match(g.found.owner ?? '', /OWNER SEND/);
});
test('the full test id and lower-case "owner approved" also count', () => {
  const g = checkGate(MD5, { outputs: folder({ cowork: [`## ENTRY 1600 owner approved the test ${ID} for send`] }) });
  assert.equal(g.ok, true, g.missing.join('; '));
});
test('an OWNER heading naming only the md5, or not saying SEND or APPROVED, is not approval (ENTRY 1571a case)', () => {
  for (const cowork of [['## ENTRY 1600 OWNER APPROVED v10 c4bea862 for a test'], ['## ENTRY 1571a (20 Dec 12:46 GMT) OWNER is waiting for the newsletter test 01a2938c']]) {
    const g = checkGate(MD5, { outputs: folder({ cowork }) });
    assert.equal(g.ok, false, cowork[0]);
  }
});
// STATUS 3 Dec 18:33 (T2's review, 20 Dec): a void line that also says WORD CHECK PASS and names a full md5.
const VOID_LINE = '- 03 Dec 18:33 GMT T2 ENTRY 980: MY WORD CHECK PASS ON e0d405a5 IS VOID (Cowork replaced the text at 18:48 with e1c2e5016099d17a90378220c04fc885). PRE-CHECK ONLY, NOT A PASS, of the new text: five checks contrast 0.';
test('the 3 Dec void line is not a pass for the md5 it names in full', () => {
  const md5 = 'e1c2e5016099d17a90378220c04fc885';
  const d = folder({ status: [VOID_LINE], tests: [testLogRow({ md5, id: ID, layout: 'restrained', issueDate: '2026-12-03' })] });
  const g = checkGate(md5, { outputs: d });
  assert.equal(g.ok, false);
  assert.match(g.missing.join(';'), /not a clean pass/);
});
test('the void line also voids an earlier pass of the md5 it names by its first 8 characters', () => {
  const md5 = 'e0d405a5' + '0'.repeat(24);
  const pass = `- 03 Dec 17:50 GMT T2 ENTRY 980 WORD CHECK PASS for md5 ${md5}.`;
  const d = folder({ status: [pass, VOID_LINE], tests: [testLogRow({ md5, id: ID, layout: 'restrained', issueDate: '2026-12-03' })] });
  assert.equal(checkGate(md5, { outputs: d }).ok, false);
  // and the same pass with no later void line opens
  const d2 = folder({ status: [pass], tests: [testLogRow({ md5, id: ID, layout: 'restrained', issueDate: '2026-12-03' })] });
  assert.equal(checkGate(md5, { outputs: d2 }).ok, true);
});
test('a later FAIL or HELD cancels a pass; a later clean pass after a FAIL opens', () => {
  for (const neg of ['WORD CHECK FAIL', 'SEND HELD', 'pass WITHDRAWN']) {
    assert.equal(checkGate(MD5, { outputs: folder({ status: [T2, `- 20 Dec 13:08 GMT T2 ${neg} on ${MD5}`] }) }).ok, false, neg);
  }
  assert.equal(checkGate(MD5, { outputs: folder({ status: [`- 20 Dec 12:00 GMT T2 WORD CHECK FAIL ${MD5}`, T2] }) }).ok, true);
});
// STATUS 3 Dec 18:34: a pass of the first md5 'against' a second; only the first is passed (T2 recheck, 20 Dec).
const AGAINST_LINE = '- 03 Dec 18:34 GMT T2 ENTRY 980 WORD CHECK PASS (drafts/t5yf9bxzgb-980.ts md5 bd5db5bfa7cdf2f52630ff75c7365692 against drafts/ofsted-illegal-homes-OWNER.txt md5 e1c2e5016099d17a90378220c04fc885, the 18:48 text): headline, kicker Investigation.';
test('a pass line opens only the FIRST full md5 it names', () => {
  for (const [md5, ok] of [['bd5db5bfa7cdf2f52630ff75c7365692', true], ['e1c2e5016099d17a90378220c04fc885', false]] as const) {
    const d = folder({ status: [AGAINST_LINE], tests: [testLogRow({ md5, id: ID, layout: 'restrained', issueDate: '2026-12-03' })] });
    assert.equal(checkGate(md5, { outputs: d }).ok, ok, md5);
  }
});
test('no T2 pass: refused', () => {
  const g = checkGate(MD5, { outputs: folder({ status: [`- 20 Dec 13:07 GMT T2 PRE-CHECK ONLY, NOT A PASS ${MD5}`] }) });
  assert.equal(g.ok, false);
  assert.match(g.missing.join(';'), /not a clean pass/);
});
test("a pass written by T1, or quoting T2, is not T2's pass", () => {
  const g = checkGate(MD5, { outputs: folder({ status: [`- 20 Dec 13:07 GMT T1 waiting for T2 SEND PASS on ${MD5}`, `  - 20 Dec 13:07 GMT T2 SEND PASS ${MD5}`] }) });
  assert.equal(g.ok, false);
});
test("T2's pass for another md5: refused", () => {
  const g = checkGate(MD5, { outputs: folder({ status: [T2.replace(MD5, OTHER)] }) });
  assert.equal(g.ok, false);
});
test('no logged test of this md5: refused (a test of another version does not count)', () => {
  const g = checkGate(MD5, { outputs: folder({ tests: [testLogRow({ md5: OTHER, id: ID, layout: 'restrained', issueDate: '2026-12-20' })] }) });
  assert.equal(g.ok, false);
  assert.match(g.missing.join(';'), /no test of/);
});
test('owner heading without OWNER, or in the body only, or naming another test: refused', () => {
  for (const cowork of [['## ENTRY 1575 Cowork: send, test 01a2938c'], ['## ENTRY 1575 send', 'OWNER approved test 01a2938c'], ['## ENTRY 1575 OWNER SEND after test 99999999']]) {
    const g = checkGate(MD5, { outputs: folder({ cowork }) });
    assert.equal(g.ok, false, cowork.join(' / '));
    assert.match(g.missing.join(';'), /no Cowork ENTRY heading with OWNER and SEND or APPROVED/);
  }
});
test('missing files refuse; a bad md5 throws', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-gate-'));
  assert.equal(checkGate(MD5, { outputs: d }).ok, false);
  assert.throws(() => checkGate('c4bea862', { outputs: d }));
});
test('a version already in SENT-LOG.md is refused even with all three', () => {
  const d = folder();
  fs.writeFileSync(path.join(d, 'newsletter', 'SENT-LOG.md'), `| 2026-12-20 | opengovt-weekly-2026-12-20-SEND.md | ${MD5} | 13:10 | 16 of 16 |\n`);
  const g = checkGate(MD5, { outputs: d });
  assert.equal(g.ok, false);
  assert.match(g.missing.join(';'), /ALREADY SENT/);
});
