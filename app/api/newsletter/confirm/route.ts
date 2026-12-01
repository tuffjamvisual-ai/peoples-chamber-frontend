// Confirmation link from the newsletter email: marks the address confirmed, notifies the
// owner (first confirmation only, so clicking the link twice does not send a second
// notification), then shows /newsletter.

import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin as supabase } from '@/lib/supabase-admin';
import { sendNewsletterSubscriberNotification } from '@/lib/email';

export const dynamic = 'force-dynamic';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ENTRY 918 (owner, 1 Dec 2026): every failure is logged (Vercel runtime logs) with the route, the failure type and the error's
// code and message only. Never the address or any other personal data: anything shaped like an email address is replaced.
const NO_EMAIL = /[^\s@<>"'(),;:]+@[^\s@<>"'(),;:]+/g;
function logFail(route: string, type: string, err?: { code?: unknown; message?: unknown } | string | null) {
  const e = typeof err === 'string' ? { message: err } : err ?? {};
  const code = e.code == null ? '' : String(e.code).replace(NO_EMAIL, '[email]').slice(0, 40);
  const message = e.message == null ? '' : String(e.message).replace(NO_EMAIL, '[email]').slice(0, 200);
  console.error(`[newsletter] ${route} failed: ${type}${code ? ` code=${code}` : ''}${message ? ` message=${message}` : ''}`);
}

export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get('token') || '';
  const to = (status: string) => NextResponse.redirect(new URL(`/newsletter/status/${status}`, request.url));
  if (!UUID_RE.test(token)) { logFail('confirm', 'validation', token ? 'bad token format' : 'no token'); return to('invalid'); }

  const confirmedAt = new Date().toISOString();
  // Only rows not already confirmed are updated, so `changed` is empty on a repeat click.
  const { data: changed, error } = await supabase
    .from('newsletter_subscribers')
    .update({ status: 'confirmed', confirmed_at: confirmedAt, unsubscribed_at: null })
    .eq('token', token)
    .neq('status', 'confirmed')
    .select('email, source');
  if (error) { logFail('confirm', 'db_update', error); return to('error'); }

  if (changed && changed.length) {
    const { count, error: countErr } = await supabase
      .from('newsletter_subscribers')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'confirmed');
    if (countErr) logFail('confirm', 'db_count', countErr);
    // Awaited so the serverless function does not stop before the email is handed to Resend;
    // the notification never throws, and a failure does not affect the reader's confirmation.
    const note = await sendNewsletterSubscriberNotification({ email: changed[0].email, source: changed[0].source, confirmedAt, totalConfirmed: count ?? null });
    if (!note.sent) logFail('confirm', 'owner_notification_send', note.reason);
    return to('confirmed');
  }

  // Nothing changed: either already confirmed (a repeat click) or an unknown token.
  const { data: existing, error: readErr } = await supabase.from('newsletter_subscribers').select('id').eq('token', token).maybeSingle();
  if (readErr) logFail('confirm', 'db_read', readErr);
  else if (!existing) logFail('confirm', 'unknown_token');
  return to(existing ? 'confirmed' : 'invalid');
}
