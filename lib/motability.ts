// PIP claimants with a Motability Scheme contract, by council and constituency (Cowork ENTRY 1297, owner approved
// 10 Dec 2026). Source: DWP FOI2026/117867 (10 December 2026), its workbook copied row for row into
// lib/data/motability-117867.json (tables T1 and T2 and the six notes, word for word). Figures are DWP's, rounded to
// the nearest 10; a censored value ("[c]", fewer than 5) is kept as null and shown as "[c]", never as a number.
// The two tables are separate roundings, so their totals differ slightly and are never presented as one figure.
import 'server-only';
import { supabaseAdminRead as db } from '@/lib/supabase-admin';
import { cachedQuery } from '@/lib/tagged-read';
import { tableTags } from '@/lib/source-tags';
import raw from '@/lib/data/motability-117867.json';

type RawRow = [string, string, number | string, number | string];
type Raw = { source: string; notes: string[]; councils: RawRow[]; constituencies: RawRow[] };
const DATA = raw as Raw;

export type MotabilityRow = {
  code: string;
  name: string;
  jul2025: number | null; // null = "[c]" in DWP's table
  jul2026: number | null;
  href: string | null; // the council page, or the constituency's MP page
  hrefLabel: string | null; // the MP's name for a constituency row
};

export const MOTABILITY_NOTES: string[] = DATA.notes;

const num = (v: number | string): number | null => (typeof v === 'number' ? v : null);

export function motabilityTotals(rows: MotabilityRow[]) {
  const sum = (k: 'jul2025' | 'jul2026') => rows.reduce((s, r) => s + (r[k] ?? 0), 0);
  return { jul2025: sum('jul2025'), jul2026: sum('jul2026') };
}

export async function motabilityTables(): Promise<{ councils: MotabilityRow[]; constituencies: MotabilityRow[] }> {
  const [councils, mps] = await Promise.all([
    cachedQuery(['motability-council-slugs'], tableTags('councils'), () => db.from('councils').select('gss_code, slug').not('gss_code', 'is', null)),
    cachedQuery(['motability-current-mps'], tableTags('mps'), () => db.from('mps').select('member_id, display_name, name, constituency_gss_code').eq('current_member', true).not('constituency_gss_code', 'is', null)),
  ]);
  if (councils.error || mps.error) throw new Error(`motability: ${(councils.error ?? mps.error)?.message}`);
  const councilSlug = new Map(((councils.data ?? []) as { gss_code: string; slug: string }[]).map((c) => [c.gss_code, c.slug]));
  const mpBySeat = new Map(((mps.data ?? []) as { member_id: number; display_name: string | null; name: string; constituency_gss_code: string }[])
    .map((m) => [m.constituency_gss_code, m]));
  return {
    councils: DATA.councils.map(([code, name, a, b]) => {
      const slug = councilSlug.get(code);
      return { code, name, jul2025: num(a), jul2026: num(b), href: slug ? `/councils/${slug}` : null, hrefLabel: null };
    }),
    constituencies: DATA.constituencies.map(([code, name, a, b]) => {
      const mp = mpBySeat.get(code);
      return { code, name, jul2025: num(a), jul2026: num(b), href: mp ? `/mps/${mp.member_id}` : null, hrefLabel: mp ? (mp.display_name || mp.name) : null };
    }),
  };
}
