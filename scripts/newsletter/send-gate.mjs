// The one gate before a subscriber send (Cowork ENTRY 1574 (4), owner 20 Dec 2026). send-issue.mjs --mode send refuses
// unless ALL THREE are found for the exact md5 of the issue file, and prints each before sending:
//   1. T2's pass: T2's LATEST verdict on the md5 in STATUS.md is a clean pass. A verdict line is a line written by T2
//      ('- <d> <Mon> HH:MM GMT T2 ...') naming the md5 (in full or its first 8 characters) and saying a pass word
//      (SEND PASS, WORD CHECK PASS) or a negative word (NOT A PASS, PRE-CHECK, VOID, FAIL, HELD, HOLD, WITHDRAWN,
//      REVOKED). The latest must have a pass word, no negative word, and the md5 as the FIRST full (32 character)
//      md5 on the line: 'WORD CHECK PASS (x.ts md5 bd5db5bf... against y.txt md5 e1c2e501...)' (STATUS 3 Dec 18:34)
//      passes bd5db5bf only (T2 recheck, 20 Dec). So a later VOID or FAIL
//      cancels an earlier pass, and a line like 'MY WORD CHECK PASS ON e0d405a5 IS VOID ... PRE-CHECK ONLY, NOT A
//      PASS ... <md5>' (STATUS 3 Dec 18:33) is never a pass (T2 review, 20 Dec).
//   2. A test of that md5: a row in newsletter/TEST-LOG.md, which send-issue.mjs --mode test appends after the site
//      confirms the test email (md5, Resend id, layout, time).
//   3. The owner's approval of that test: a Cowork ENTRY heading in COWORK-TO-T1.md ('## ENTRY ...') that contains
//      'OWNER SEND' or 'OWNER APPROVED' (any case) and names that test's Resend id (its first 8 characters or more).
//      The md5 alone is not enough: headings name the md5 before any test exists ('OWNER is waiting for the test').
//      The id exists only once the test has gone.
// And it refuses if newsletter/SENT-LOG.md already has a row for that md5 (this version has gone to subscribers).
// The gate reads files only. It is a check on this Mac's command; the site's own rules (confirmed subscribers only, one
// send per subject, Idempotency-Key) still apply on top.
import fs from 'node:fs';
import path from 'node:path';

export const OUTPUTS = '/Volumes/EDGE_SSD/opengovt-work/Claude outputs';
export const testLogPath = (outputs = OUTPUTS) => path.join(outputs, 'newsletter', 'TEST-LOG.md');

// The row send-issue.mjs appends after a confirmed test.
export function testLogRow({ md5, id, layout, issueDate, at = new Date() }) {
  return `| ${issueDate} | ${md5} | ${id} | ${layout} | ${at.toISOString()} |\n`;
}

const read = (p) => (fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : '');

export function checkGate(md5, { outputs = OUTPUTS } = {}) {
  if (!/^[0-9a-f]{32}$/.test(md5)) throw new Error(`not an md5: ${md5}`);
  /** @type {{ t2: string | null, t2Latest: string | null, test: { issueDate: string, md5: string, id: string, layout: string, at: string } | null, owner: string | null, sent: string | null }} */
  const found = { t2: null, t2Latest: null, test: null, owner: null, sent: null };
  const PASS = /\b(SEND PASS|WORD CHECK PASS)\b/;
  const NEG = /NOT A PASS|PRE-?CHECK|\bVOID\b|\bFAIL|\bHELD\b|\bHOLD\b|\bWITHDRAWN\b|\bREVOKED\b/i;
  const verdicts = read(path.join(outputs, 'STATUS.md')).split('\n')
    .filter((l) => /^- \d{1,2} [A-Z][a-z]{2} \d{2}:\d{2} GMT T2 /.test(l) && l.includes(md5.slice(0, 8)) && (PASS.test(l) || NEG.test(l)));
  const last = verdicts[verdicts.length - 1] ?? null;
  found.t2 = last && PASS.test(last) && !NEG.test(last) && last.match(/(?<![0-9a-f])[0-9a-f]{32}(?![0-9a-f])/)?.[0] === md5 ? last : null;
  found.t2Latest = last;
  const tests = read(testLogPath(outputs)).split('\n').map((l) => l.split('|').map((c) => c.trim()))
    .filter((c) => c.length >= 6 && c[2] === md5 && c[3]).map((c) => ({ issueDate: c[1], md5: c[2], id: c[3], layout: c[4], at: c[5] }));
  const headings = read(path.join(outputs, 'COWORK-TO-T1.md')).split('\n').filter((l) => /^## ENTRY /.test(l) && /\bOWNER (SEND|APPROVED)\b/i.test(l));
  for (const t of tests) {
    const owner = headings.find((h) => [...h.matchAll(/\b[0-9a-f]{8}[0-9a-f-]*/g)].some((m) => t.id.startsWith(m[0])));
    if (owner) { found.test = t; found.owner = owner; break; }
  }
  if (!found.test && tests.length) found.test = tests[tests.length - 1];
  const missing = [];
  found.sent = read(path.join(outputs, 'newsletter', 'SENT-LOG.md')).split('\n').find((l) => l.startsWith('|') && l.includes(md5)) ?? null;
  if (found.sent) missing.push(`ALREADY SENT: newsletter/SENT-LOG.md has ${md5}`);
  if (!found.t2) missing.push(last ? `T2's latest verdict on ${md5.slice(0, 8)} is not a clean pass: "${last.slice(0, 120)}"` : `no T2 'SEND PASS' or 'WORD CHECK PASS' line in STATUS.md naming ${md5}`);
  if (!found.test) missing.push(`no test of ${md5} in newsletter/TEST-LOG.md (send one with --mode test first)`);
  else if (!found.owner) missing.push(`no Cowork ENTRY heading with OWNER and SEND or APPROVED naming test ${found.test.id.slice(0, 8)}`);
  return { ok: missing.length === 0, missing, found };
}
