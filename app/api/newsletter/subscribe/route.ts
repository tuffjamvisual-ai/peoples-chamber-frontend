// Email-only newsletter sign-up (audit reassessment, 16 Oct 2026). Adds the address as
// 'pending' and sends a confirmation link; the address joins the list only when the link is
// clicked. The reply is the same whether or not the address was already known, so the form
// cannot be used to find out who subscribes.

import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin as supabase } from '@/lib/supabase-admin';
import { emailEnabled, sendNewsletterConfirmation } from '@/lib/email';
import { clientIp, dailyCapReached, overIpLimit } from '@/lib/email-limits';

export const dynamic = 'force-dynamic';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const RESEND_GAP_MS = 10 * 60 * 1000; // at most one confirmation email per address every 10 minutes

// ENTRY 918 (owner, 1 Dec 2026): every failure is logged (Vercel runtime logs) with the route, the failure type and the error's
// code and message only. Never the address or any other personal data: anything shaped like an email address is replaced.
const NO_EMAIL = /[^\s@<>"'(),;:]+@[^\s@<>"'(),;:]+/g;
function logFail(route: string, type: string, err?: { code?: unknown; message?: unknown } | string | null) {
  const e = typeof err === 'string' ? { message: err } : err ?? {};
  const code = e.code == null ? '' : String(e.code).replace(NO_EMAIL, '[email]').slice(0, 40);
  const message = e.message == null ? '' : String(e.message).replace(NO_EMAIL, '[email]').slice(0, 200);
  console.error(`[newsletter] ${route} failed: ${type}${code ? ` code=${code}` : ''}${message ? ` message=${message}` : ''}`);
}

export async function POST(request: NextRequest) {
  // No email key (local or preview builds): answer before touching the database, as /api/commission does, so no
  // pending address is stored that could never be confirmed.
  if (!emailEnabled) { logFail('subscribe', 'email_disabled'); return NextResponse.json({ error: 'Signing up is unavailable just now. Please try again later.' }, { status: 503 }); }
  let body: { email?: unknown; website?: unknown; source?: unknown };
  try { body = await request.json(); } catch (err) { logFail('subscribe', 'invalid_json', { code: err instanceof Error ? err.name : 'unknown' }); return NextResponse.json({ error: 'Invalid request' }, { status: 400 }); }

  // Honeypot: a hidden field people never see. Bots that fill it get a normal-looking reply.
  if (typeof body.website === 'string' && body.website.trim() !== '') { logFail('subscribe', 'honeypot'); return NextResponse.json({ ok: true }); }

  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (!email || email.length > 254 || !EMAIL_RE.test(email)) {
    logFail('subscribe', 'validation', !email ? 'empty' : email.length > 254 ? 'too long' : 'bad format');
    return NextResponse.json({ error: 'Please enter a valid email address.' }, { status: 400 });
  }
  const source = typeof body.source === 'string' ? body.source.slice(0, 40) : null;
  // Security review M2 (lib/email-limits.ts): at most 5 an hour from one IP, and 30 confirmation emails a UTC day.
  if (overIpLimit('newsletter', clientIp(request.headers))) {
    logFail('subscribe', 'ip_limit');
    return NextResponse.json({ error: 'Too many sign-ups from here. Please try again in an hour.' }, { status: 429 });
  }

  const { data: existing, error: readErr } = await supabase
    .from('newsletter_subscribers')
    .select('id, status, token, last_sent_at')
    .eq('email', email) // stored lower-cased
    .maybeSingle();
  if (readErr) { logFail('subscribe', 'db_read', readErr); return NextResponse.json({ error: 'Signing up is unavailable just now. Please try again later.' }, { status: 500 }); }

  if (existing?.status === 'confirmed') return NextResponse.json({ ok: true });
  if (existing?.last_sent_at && Date.now() - new Date(existing.last_sent_at).getTime() < RESEND_GAP_MS) {
    return NextResponse.json({ ok: true });
  }

  // Only a request that would send an email counts against the day's cap (an address already confirmed, or emailed
  // in the last 10 minutes, has been answered above without one).
  if (await dailyCapReached(supabase, 'newsletter')) {
    logFail('subscribe', 'daily_cap');
    return NextResponse.json({ error: 'Signing up is unavailable just now. Please try again later.' }, { status: 503 });
  }

  let token: string;
  if (existing) {
    const { data, error } = await supabase
      .from('newsletter_subscribers')
      .update({ status: 'pending', last_sent_at: new Date().toISOString(), unsubscribed_at: null })
      .eq('id', existing.id)
      .select('token')
      .single();
    if (error || !data) { logFail('subscribe', 'db_update', error ?? 'no row'); return NextResponse.json({ error: 'Signing up is unavailable just now. Please try again later.' }, { status: 500 }); }
    token = data.token;
  } else {
    const { data, error } = await supabase
      .from('newsletter_subscribers')
      .insert({ email, source, last_sent_at: new Date().toISOString() })
      .select('token')
      .single();
    if (error || !data) { logFail('subscribe', 'db_insert', error ?? 'no row'); return NextResponse.json({ error: 'Signing up is unavailable just now. Please try again later.' }, { status: 500 }); }
    token = data.token;
  }

  const base = process.env.NODE_ENV === 'production' ? 'https://www.opengovt.uk' : new URL(request.url).origin;
  const sent = await sendNewsletterConfirmation(email, token, base);
  if (!sent.sent) { logFail('subscribe', 'email_send', sent.reason); return NextResponse.json({ error: 'We could not send the confirmation email. Please try again later.' }, { status: 502 }); }
  return NextResponse.json({ ok: true });
}
