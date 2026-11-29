// ENTRY 863: the owner's wording for the confirmation and reminder emails (lib/newsletter-invite.ts) and the one off
// reminder's rules (lib/newsletter-remind.ts). Nothing is sent: Resend and the subscriber table are stand-ins.
//   npx tsx --tsconfig tsconfig.json --test scripts/checks/newsletter-invite.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inviteEmail } from '../../lib/newsletter-invite';
import { handleRemind, MAX, TEST_TO, type Pending, type RemindDeps } from '../../lib/newsletter-remind';

const C = 'https://www.opengovt.uk/api/newsletter/confirm?token=abc';
const U = 'https://www.opengovt.uk/api/newsletter/unsubscribe?token=abc';

test('confirmation email: the owner’s subject and every line, the confirm button, the unsubscribe foot', () => {
  const e = inviteEmail('confirm', C, U);
  assert.equal(e.subject, 'One click to get opengovt Weekly');
  for (const line of ['Thanks for signing up.', 'Every Sunday morning we send one short email', 'Free, no adverts, and you can unsubscribe in one click from any issue.', 'ignore this email and you won’t be added.', 'John Sanders']) {
    assert.ok(e.text.includes(line), line);
  }
  assert.ok(e.html.includes(`href="${C}"`) && e.html.includes('>Confirm my subscription</a>'), 'button is the confirm link');
  assert.ok(e.html.includes(`href="${U}"`) && e.text.includes(`Unsubscribe at any time: ${U}`), 'unsubscribe kept');
  assert.ok(e.html.includes('newsletter/logo.png'), 'the newsletter logo heads it');
});

test('reminder email: the owner’s subject and lines', () => {
  const e = inviteEmail('remind', C, U);
  assert.equal(e.subject, 'Still want opengovt Weekly?');
  for (const line of ['You asked to receive opengovt Weekly but didn’t confirm, so we haven’t sent you anything.', 'one click is all it takes', 'If not, ignore this and we won’t email you again.']) assert.ok(e.text.includes(line), line);
  assert.ok(e.html.includes(`href="${C}"`));
});

function stand(rows: Pending[]) {
  const reminded = new Set<number>();
  const sent: { to: string; subject: string; key: string }[] = [];
  const deps: RemindDeps = {
    secret: 's',
    async pendingNotReminded() { return rows.filter((r) => !reminded.has(r.id)); },
    async claim(id) { if (reminded.has(id)) return false; reminded.add(id); return true; },
    async sendOne(e, key) { sent.push({ to: e.to, subject: e.subject, key }); return { id: `re_${sent.length}` }; },
  };
  return { deps, sent, reminded };
}
const rows = [{ id: 7, email: 'a@example.com', token: 't7' }, { id: 9, email: 'b@example.com', token: 't9' }];

test('refused without the secret; mode must be test or send', async () => {
  const { deps, sent } = stand(rows);
  assert.equal((await handleRemind({ mode: 'send' }, null, deps)).status, 401);
  assert.equal((await handleRemind({ mode: 'all' }, 'Bearer s', deps)).status, 400);
  assert.equal(sent.length, 0);
});

test('test mode: one email to contact@ only, marked [TEST], whatever the request says', async () => {
  const { deps, sent } = stand(rows);
  const r = await handleRemind({ mode: 'test', to: 'someone@else.com' }, 'Bearer s', deps);
  assert.equal(r.status, 200);
  assert.deepEqual(sent.map((s) => s.to), [TEST_TO]);
  assert.ok(sent[0].subject.startsWith('[TEST] '));
});

test('send: each pending row once, its own key; a second run sends nothing', async () => {
  const { deps, sent } = stand(rows);
  const r1 = await handleRemind({ mode: 'send' }, 'Bearer s', deps);
  assert.equal(r1.status, 200);
  assert.deepEqual(sent.map((s) => s.key), ['opengovt-remind-7', 'opengovt-remind-9']);
  const r2 = await handleRemind({ mode: 'send' }, 'Bearer s', deps);
  assert.equal((r2.body as { sent: number }).sent, 0);
  assert.equal(sent.length, 2);
  assert.ok(!JSON.stringify(r1.body).includes('@'), 'no address in the answer');
});

test('send: more than MAX pending refuses the whole run', async () => {
  const many = Array.from({ length: MAX + 1 }, (_, i) => ({ id: i + 1, email: `x${i}@example.com`, token: `t${i}` }));
  const { deps, sent } = stand(many);
  assert.equal((await handleRemind({ mode: 'send' }, 'Bearer s', deps)).status, 409);
  assert.equal(sent.length, 0);
});
