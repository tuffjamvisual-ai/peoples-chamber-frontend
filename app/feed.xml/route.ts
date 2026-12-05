import { billSummary } from '@/lib/bill-summary';
// /feed.xml, RSS 2.0: The latest Open Govt investigations, plus the 50 most recently updated MP profiles and bill stages.
// Investigations come from the editorials table (the 20 newest by publishedAt; briefings are left out, as they
// do not appear elsewhere in the feed); MPs and bills from the mps and bill tables. Every item is sorted by date,
// newest first, and rendered as one <item> block.
//
// Added 2026-06-05 as SEO Phase 1 Task 4; investigations added 29 Oct 2026 (owner's approval). ISR cached for 30 min.

import { supabase } from '@/lib/supabase';
import { displayMpName } from '@/lib/mp-name';
import { allEditorials } from '@/lib/editorials-source';
import { withoutLeadingLabel } from '@/lib/bio-labels';
import { isLaw } from '@/lib/bill-status';

// ENTRY 1084: no saved copy on Vercel (force-dynamic); the bucket's copy answers readers (C7 put-files) and Vercel's CDN holds this
// answer for 30 minutes when the bucket has none, purged by the 'editorials' tag a publish refreshes (Vercel-Cache-Tag).
export const dynamic = 'force-dynamic';

const SITE = 'https://www.opengovt.uk';

function xmlEscape(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function rfc822(iso: string | Date | null | undefined): string {
  if (!iso) return new Date().toUTCString();
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  if (Number.isNaN(d.getTime())) return new Date().toUTCString();
  return d.toUTCString();
}

function firstSentence(text: string | null | undefined, max = 240): string {
  if (!text) return '';
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return '';
  const period = cleaned.indexOf('.');
  let head = period > 0 ? cleaned.slice(0, period + 1) : cleaned;
  if (head.length > max) head = head.slice(0, max - 1).trimEnd() + '…';
  return head;
}

type FeedItem = {
  title: string;
  link: string;
  description: string;
  pubDate: string;
  pubDateSort: number;
};

async function fetchMpItems(): Promise<FeedItem[]> {
  // Failed reads throw (owner's approval, 21 Oct 2026), so the feed is never published without its items.
  const { data: mpRows, error: mpErr } = await supabase
    .from('mps')
    .select('member_id, display_name, name, party, constituency, updated_at')
    .eq('current_member', true)
    .order('updated_at', { ascending: false, nullsFirst: false })
    .range(0, 24);
  if (mpErr) throw new Error(`feed mps: ${mpErr.message}`);
  if (!mpRows || mpRows.length === 0) return [];

  // Bios are keyed by member_id. One join query gets us the prose for
  // the description first-sentence.
  const ids = mpRows.map((m: { member_id: number }) => m.member_id);
  const { data: bios, error: bioErr } = await supabase
    .from('mp_biography')
    .select('member_id, political_bio')
    .in('member_id', ids)
    // Hidden biographies are never read (owner, 3 Nov 2026; lib/mp-biography.ts).
    .eq('bio_visible', true);
  if (bioErr) throw new Error(`feed biographies: ${bioErr.message}`);
  const bioByMember = new Map<number, string>();
  (bios || []).forEach((b: { member_id: number; political_bio: string | null }) => {
    // A leading paragraph label (**Label.**) is skipped, so the lead is the first sentence after it (DR3); later labels are
    // plain "Label." (DR2). A biography without labels is unchanged.
    if (b.political_bio) bioByMember.set(b.member_id, withoutLeadingLabel(b.political_bio));
  });

  return mpRows.map(
    (m: {
      member_id: number;
      display_name: string | null;
      name: string | null;
      party: string | null;
      constituency: string | null;
      updated_at: string | null;
    }) => {
      const fullName = displayMpName(m.display_name || m.name) || `MP ${m.member_id}`;
      const subtitle = [m.party, m.constituency ? `MP for ${m.constituency}` : null]
        .filter(Boolean)
        .join(', ');
      const bioLead = firstSentence(bioByMember.get(m.member_id));
      const description = [subtitle, bioLead].filter(Boolean).join('. ');
      const ts = m.updated_at ? new Date(m.updated_at).getTime() : Date.now();
      return {
        title: `${fullName}${subtitle ? `, ${subtitle}` : ''}`,
        link: `${SITE}/mps/${m.member_id}`,
        description,
        pubDate: rfc822(m.updated_at),
        pubDateSort: ts,
      };
    },
  );
}

async function fetchBillItems(): Promise<FeedItem[]> {
  const { data: billRows, error: billErr } = await supabase
    .from('bill')
    .select('id, title, description, long_title, current_stage, sponsor_name, last_update, is_act')
    .is('hidden_reason', null)
    .or(
      'commons_division_id.not.is.null,is_act.eq.true,current_stage.not.is.null',
    )
    .order('last_update', { ascending: false, nullsFirst: false })
    .range(0, 24);
  if (billErr) throw new Error(`feed bills: ${billErr.message}`);
  if (!billRows || billRows.length === 0) return [];

  return billRows.map(
    (b: {
      id: number;
      title: string;
      description: string | null;
      long_title: string | null;
      current_stage: string | null;
      sponsor_name: string | null;
      last_update: string | null;
      is_act: boolean | null;
    }) => {
      const lead = firstSentence(billSummary(b), 200);
      const statusBits: string[] = [];
      if (isLaw(b)) statusBits.push('Now an Act of Parliament');
      else if (b.current_stage) statusBits.push(`Currently at ${b.current_stage}`);
      if (b.sponsor_name) statusBits.push(`sponsored by ${b.sponsor_name}`);
      const description = [lead, statusBits.join('; ')].filter(Boolean).join(' ');
      const ts = b.last_update ? new Date(b.last_update).getTime() : 0;
      return {
        title: b.title,
        link: `${SITE}/bills/${b.id}`,
        description,
        pubDate: rfc822(b.last_update),
        pubDateSort: ts,
      };
    },
  );
}

// The 20 newest investigations, at the same address the sitemap lists. Description: the piece's summary, else its
// standfirst (the rule article lists use).
async function investigationItems(): Promise<FeedItem[]> {
  return (await allEditorials())
    .filter((e) => e.kind !== 'briefing')
    .sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime())
    .slice(0, 20)
    .map((e) => ({
      title: e.headline,
      link: `${SITE}/editorials/${e.slug}`,
      description: e.summary?.trim() ? e.summary : e.standfirst,
      pubDate: rfc822(e.publishedAt),
      pubDateSort: new Date(e.publishedAt).getTime() || 0,
    }));
}

export async function GET() {
  const [mpItems, billItems] = await Promise.all([fetchMpItems(), fetchBillItems()]);

  // The 50 MP and bill items as before, then every item, investigations included, newest first.
  const updates = [...mpItems, ...billItems]
    .sort((a, b) => b.pubDateSort - a.pubDateSort)
    .slice(0, 50);
  const merged = [...(await investigationItems()), ...updates].sort((a, b) => b.pubDateSort - a.pubDateSort);

  const itemsXml = merged
    .map(
      (it) => `    <item>
      <title>${xmlEscape(it.title)}</title>
      <link>${xmlEscape(it.link)}</link>
      <description>${xmlEscape(it.description)}</description>
      <pubDate>${it.pubDate}</pubDate>
      <guid isPermaLink="true">${xmlEscape(it.link)}</guid>
    </item>`,
    )
    .join('\n');

  const buildDate = rfc822(new Date());
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>opengovt, Recent Updates</title>
    <link>${SITE}/</link>
    <description>The latest opengovt investigations, plus the 50 most recently updated MP profiles and bill stages.</description>
    <language>en-GB</language>
    <lastBuildDate>${buildDate}</lastBuildDate>
    <atom:link href="${SITE}/feed.xml" rel="self" type="application/rss+xml" />
${itemsXml}
  </channel>
</rss>`;

  return new Response(xml, {
    headers: {
      'Content-Type': 'application/rss+xml; charset=utf-8',
      'Cache-Control': 'public, s-maxage=1800, stale-while-revalidate=86400',
      'Vercel-CDN-Cache-Control': 'max-age=1800, stale-while-revalidate=86400',
      'Vercel-Cache-Tag': 'editorials',
    },
  });
}
