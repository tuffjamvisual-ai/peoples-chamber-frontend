import { NextRequest, NextResponse } from 'next/server';
import { loadMpPetitions } from '@/lib/mp-petitions';

// The Petitions tab of /mps/[id] (owner, 30 Oct 2026, cache Stage 2a part 4): loaded when a reader opens the tab, so the
// MP page itself (kept for a week) holds no live signature counts. Kept for a day, and refreshed when
// /api/sync-petitions changes a count (lib/mp-petitions.ts). A failed read throws, so an error is never cached as an
// empty list. The params are read; search params are not used.
// ENTRY 1046 C1 (owner approved 22:44, 4 Dec 2026): no saved copy on Vercel (no ISR write). The response is rendered per request
// and Vercel's CDN holds it for 86400 s instead (next.config.ts API_CDN), the same freshness as the old revalidate.
export const dynamic = 'force-dynamic';

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const memberId = parseInt(id, 10);
  if (Number.isNaN(memberId)) return NextResponse.json({ error: 'invalid id' }, { status: 400 });
  const answer = await loadMpPetitions(memberId);
  if (!answer) return NextResponse.json({ error: 'not found' }, { status: 404 });
  return NextResponse.json(answer);
}
