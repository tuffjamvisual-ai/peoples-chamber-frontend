// POST /api/newsletter/remind-pending: the one off reminder to unconfirmed newsletter sign ups (Cowork ENTRY 863, owner
// approved 29 Nov 2026). Rules in lib/newsletter-remind.ts. Not linked, not in the sitemap, never cached, noindex, and
// refused without the server secret. Body: { "mode": "test" | "send" }.
import { NextRequest, NextResponse } from 'next/server';
import { Resend } from 'resend';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { handleRemind, type RemindDeps } from '@/lib/newsletter-remind';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const HEADERS = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' };
const REPLY_TO = 'contact@opengovt.uk';

const deps: RemindDeps = {
  secret: process.env.CRON_SECRET,
  async pendingNotReminded() {
    const { data, error } = await supabaseAdmin.from('newsletter_subscribers').select('id, email, token').eq('status', 'pending').is('reminded_at', null).order('id');
    if (error) throw new Error(`pending: ${error.message}`);
    return (data ?? []) as { id: number; email: string; token: string }[];
  },
  async claim(id) {
    const { data, error } = await supabaseAdmin.from('newsletter_subscribers').update({ reminded_at: new Date().toISOString() }).eq('id', id).eq('status', 'pending').is('reminded_at', null).select('id');
    if (error) throw new Error(`claim: ${error.message}`);
    return (data ?? []).length === 1;
  },
  async sendOne(e, idempotencyKey) {
    const key = process.env.RESEND_API_KEY;
    const from = process.env.RESEND_FROM;
    if (!key || !from) throw new Error('RESEND_API_KEY and RESEND_FROM are not set');
    const { data, error } = await new Resend(key).emails.send({ from, replyTo: REPLY_TO, to: e.to, subject: e.subject, html: e.html, text: e.text, headers: e.headers }, { idempotencyKey });
    if (error || !data) throw new Error(`Resend: ${error?.message ?? 'no id returned'}`);
    return { id: data.id };
  },
};

export async function POST(req: NextRequest) {
  let input: unknown = null;
  try { input = await req.json(); } catch { input = null; }
  const r = await handleRemind(input, req.headers.get('authorization'), deps);
  return NextResponse.json(r.body, { status: r.status, headers: HEADERS });
}
