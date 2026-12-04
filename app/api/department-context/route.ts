import { NextResponse } from 'next/server';
import { pageDb } from '@/lib/page-reads';

// ENTRY 1046 C1 (owner approved 22:44, 4 Dec 2026): no saved copy on Vercel (no ISR write). The response is rendered per request
// and Vercel's CDN holds it for 3600 s instead (next.config.ts API_CDN), the same freshness as the old revalidate.
export const dynamic = 'force-dynamic';

// Server-callable: used both by this route's GET handler and directly
// by app/departments/[slug]/page.tsx at build time.
export async function getDeptContext(slug: string): Promise<{ street_context: string | null }> {
  const { data, error } = await pageDb()
    .from('department_context')
    .select('street_context, generated_at')
    .eq('slug', slug)
    .single();
  if (error || !data) return { street_context: null };
  return { street_context: data.street_context ?? null };
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const slug = searchParams.get('slug');
  if (!slug) return NextResponse.json({ error: 'slug required' }, { status: 400 });
  return NextResponse.json(await getDeptContext(slug));
}
