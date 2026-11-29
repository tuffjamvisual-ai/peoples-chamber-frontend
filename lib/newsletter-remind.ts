// The one off reminder to people who signed up for opengovt Weekly but never confirmed (Cowork ENTRY 863, owner
// approved 29 Nov 2026). POST /api/newsletter/remind-pending runs it; scripts/newsletter/remind-pending.mjs posts to it.
//   test  ONE email to contact@opengovt.uk only (fixed here, never taken from the request), with dead test links.
//   send  every row with status = 'pending' and reminded_at empty, each ONCE: the row is claimed first (reminded_at set
//         where it is still empty), then emailed with an Idempotency-Key of its own id; a claimed row is never emailed
//         again, even if this is run twice. More than MAX pending refuses the whole run (a person looks first).
// Refused without the server secret (the same CRON_SECRET check as the issue sender). No address is ever returned.
import { inviteEmail } from './newsletter-invite';
import { authorised } from './newsletter-send';

export const TEST_TO = 'contact@opengovt.uk';
export const MAX = 20;
const SITE = 'https://www.opengovt.uk';

export type Pending = { id: number; email: string; token: string };
export type RemindDeps = {
  secret: string | undefined;
  pendingNotReminded: () => Promise<Pending[]>;
  claim: (id: number) => Promise<boolean>; // true only if this call set reminded_at (it was empty)
  sendOne: (e: { to: string; subject: string; text: string; html: string; headers: Record<string, string> }, idempotencyKey: string) => Promise<{ id: string }>;
};
export type Result = { status: number; body: Record<string, unknown> };

const links = (token: string) => {
  const t = encodeURIComponent(token);
  return { confirm: `${SITE}/api/newsletter/confirm?token=${t}`, unsubscribe: `${SITE}/api/newsletter/unsubscribe?token=${t}` };
};
const emailFor = (to: string, token: string) => {
  const { confirm, unsubscribe } = links(token);
  const e = inviteEmail('remind', confirm, unsubscribe);
  return { to, ...e, headers: { 'List-Unsubscribe': `<${unsubscribe}>` } };
};

export async function handleRemind(input: unknown, authHeader: string | null, deps: RemindDeps): Promise<Result> {
  if (!deps.secret) return { status: 503, body: { error: 'not configured' } };
  if (!authorised(authHeader, deps.secret)) return { status: 401, body: { error: 'unauthorised' } };
  const mode = (input as { mode?: unknown } | null)?.mode;
  if (mode !== 'test' && mode !== 'send') return { status: 400, body: { error: "mode must be 'test' or 'send'" } };

  if (mode === 'test') {
    // A dead token: the test address is not on the list, so its links lead nowhere (as the issue sender's test does).
    const e = emailFor(TEST_TO, 'test-not-a-subscriber');
    const r = await deps.sendOne({ ...e, subject: `[TEST] ${e.subject}` }, `opengovt-remind-test-${Date.now()}`);
    return { status: 200, body: { mode, sent: 1, to: 'contact@opengovt.uk only', resendId: r.id } };
  }

  const rows = await deps.pendingNotReminded();
  if (rows.length > MAX) return { status: 409, body: { error: `${rows.length} pending, more than ${MAX}: nothing sent; a person looks first` } };
  const sent: { id: number; resendId: string }[] = [];
  const skipped: number[] = [];
  const failed: { id: number; error: string }[] = [];
  for (const row of rows) {
    if (!(await deps.claim(row.id))) { skipped.push(row.id); continue; } // already reminded (another run): never twice
    try {
      const r = await deps.sendOne(emailFor(row.email, row.token), `opengovt-remind-${row.id}`);
      sent.push({ id: row.id, resendId: r.id });
    } catch (e) {
      // The row stays claimed, so it is never retried by accident; a person decides (the owner's word) after reading why.
      failed.push({ id: row.id, error: (e as Error).message.slice(0, 200) });
    }
  }
  return { status: failed.length ? 502 : 200, body: { mode, pending: rows.length, sent: sent.length, sentIds: sent, skippedAlreadyReminded: skipped, failed } };
}
