import { NextResponse } from 'next/server';
import { fetchMajorProject, ratingText, dateText, costText } from '@/lib/major-projects';

// One major project's years and the department's commentary (owner, 4 Nov 2026), loaded when its card is opened on a phone,
// so the list page stays small. Cached for a day like the list; a failed read throws, so an error is never cached.
// ENTRY 1046 C1 (owner approved 22:44, 4 Dec 2026): no saved copy on Vercel (no ISR write). The response is rendered per request
// and Vercel's CDN holds it for 86400 s instead (next.config.ts API_CDN), the same freshness as the old revalidate.
export const dynamic = 'force-dynamic';

export async function GET(_request: Request, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const { project } = await fetchMajorProject(decodeURIComponent(key));
  if (!project) return NextResponse.json({ years: [] }, { status: 404 });
  return NextResponse.json({
    id: project.id,
    years: [...project.years].reverse().map((y) => ({
      year: y.report_year,
      dataAsAt: y.data_as_at,
      rating: ratingText(y),
      end: dateText(y.end_date, y.end_text),
      cost: costText(y),
      commentary: [['Rating', y.rating_narrative], ['Schedule', y.schedule_narrative], ['Cost', y.cost_narrative]].filter(([, t]) => t),
    })),
  });
}
