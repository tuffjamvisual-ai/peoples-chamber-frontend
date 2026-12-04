import { NextResponse } from 'next/server'
import { hyphenatePersonName } from '@/lib/no-em-dash';
import { supabase } from '@/lib/supabase';

// ENTRY 1046 C1 (owner approved 22:44, 4 Dec 2026): no saved copy on Vercel (no ISR write). The response is rendered per request
// and Vercel's CDN holds it for 3600 s instead (next.config.ts API_CDN), the same freshness as the old revalidate.
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const slug = searchParams.get('slug');

  if (!slug) return NextResponse.json({ error: 'slug required' }, { status: 400 });
  // L9 (security review, owner approved 14 Nov 2026, COWORK-TO-T1 ENTRY 59): GOV.UK slugs are lower-case letters, digits and hyphens only.
  if (!/^[a-z0-9-]{1,120}$/.test(slug)) return NextResponse.json({ error: 'invalid slug' }, { status: 400 });

  try {
    // Try Supabase first
    const { data: cached } = await supabase
      .from('agency_cache')
      .select('*')
      .eq('slug', slug)
      .single();

    if (cached) {
      return NextResponse.json({
        name: cached.name,
        description: cached.description,
        body: cached.body,
        acronym: cached.acronym,
        ministers: cached.ministers || [],
        boardMembers: cached.board_members || [],
        parentOrgs: cached.parent_orgs || [],
        featuredDocs: cached.featured_docs || [],
        socialMedia: cached.social_media || [],
      });
    }

    // Fallback to GOV.UK API
    const res = await fetch(`https://www.gov.uk/api/content/government/organisations/${slug}`, { next: { revalidate: 3600 } });
    // GOV.UK's names, titles, description and body word for word (owner, 5 Nov 2026).
    const data = await res.json();

    const name = data.title || '';
    const description = data.description || '';
    const body = data.details?.body?.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() || '';
    const acronym = data.details?.acronym || '';

    const ministers = (data.links?.ordered_ministers || []).map((m: any) => {
      const currentRole = m.links?.role_appointments?.find((r: any) => r.details?.current);
      return {
        name: hyphenatePersonName(m.title || ''),
        role: currentRole?.links?.role?.[0]?.title || '',
        slug: m.base_path?.replace('/government/people/', '') || '',
      };
    }).filter((m: any) => m.role);

    const boardMembers = (data.links?.ordered_board_members || []).map((m: any) => {
      const currentRole = m.links?.role_appointments?.find((r: any) => r.details?.current);
      return {
        name: hyphenatePersonName(m.title || ''),
        role: currentRole?.links?.role?.[0]?.title || '',
        slug: m.base_path?.replace('/government/people/', '') || '',
      };
    }).filter((m: any) => m.role);

    const featuredDocs = (data.details?.ordered_featured_documents || []).map((d: any) => ({
      title: d.title,
      url: `https://www.gov.uk${d.href}`,
      summary: d.summary?.replace(/<[^>]+>/g, '').trim() || '',
      type: d.document_type,
    }));

    const socialMedia = (data.details?.social_media_links || []).map((s: any) => ({
      service: s.service_type,
      url: s.href,
    }));

    const parentOrgs = (data.links?.ordered_parent_organisations || []).map((o: any) => ({
      name: o.title,
      slug: o.base_path?.replace('/government/organisations/', '') || '',
    }));

    return NextResponse.json({ name, description, body, acronym, ministers, boardMembers, featuredDocs, socialMedia, parentOrgs });

  } catch (error) {
    return NextResponse.json({ error: 'Failed to fetch' }, { status: 500 });
  }
}
