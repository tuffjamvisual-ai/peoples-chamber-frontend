// "Did you mean" for a search that found nothing (UX4j, owner approved, 10 Nov 2026): the closest MP, constituency,
// council or donor names to what was typed, from public.did_you_mean(q) (pg_trgm, a 0.2 similarity threshold set inside
// the function; current MPs only; up to 5 rows, best first). Server key only (lib/supabase). A failed call gives no
// suggestion rather than an error: the search page still shows "No results".
import { supabase } from '@/lib/supabase';
import { orderCloseNames } from '@/lib/search/query-understanding';
import { isOverriddenDonorName, isGoneDonorSlug } from '@/lib/donor-display-overrides';
import { loadDonorDisplayOverrides } from '@/lib/donor-display-overrides-load';

export type NameSuggestion = { kind: 'mp' | 'constituency' | 'council' | 'donor'; name: string; href: string };

const BASE: Record<NameSuggestion['kind'], string> = { mp: '/mps/', constituency: '/constituencies/', council: '/councils/', donor: '/donors/' };
export const KIND_LABEL: Record<NameSuggestion['kind'], string> = { mp: 'MP', constituency: 'constituency', council: 'council', donor: 'donor' };

export async function didYouMean(q: string): Promise<NameSuggestion[]> {
  const term = q.trim().slice(0, 100);
  if (term.length < 3) return [];
  try {
    await loadDonorDisplayOverrides(); // ENTRY 1425a: private donor display list (a failed read gives no suggestions)
    const { data, error } = await supabase.rpc('did_you_mean', { q: term });
    if (error || !Array.isArray(data)) return [];
    const seen = new Set<string>();
    // Equal scores put an MP before a donor of the same name (Cowork ENTRY 384 stage B2: 'badnoch' gave Kemi Badenoch the
    // donor first, as the function breaks ties by kind A to Z).
    return orderCloseNames(data as { kind: string; name: string; slug: string | number; score?: number | null }[])
      .filter((r) => r && r.kind in BASE && r.name && r.slug != null)
      // A donor shown in a shorter form (lib/donor-display-overrides.ts, ENTRY 1425) is never suggested: the database
      // function returns the registered name and old address.
      .filter((r) => !(r.kind === 'donor' && (isOverriddenDonorName(String(r.name)) || isGoneDonorSlug(String(r.slug)))))
      .map((r) => ({ kind: r.kind as NameSuggestion['kind'], name: String(r.name).trim(), href: `${BASE[r.kind as NameSuggestion['kind']]}${encodeURIComponent(String(r.slug))}` }))
      .filter((r) => (seen.has(r.href) ? false : (seen.add(r.href), true)));
  } catch {
    return [];
  }
}
