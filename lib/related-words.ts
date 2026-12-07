// ENTRY 1222 (owner, 7 Dec 2026 16:24: "related articles must be removed from all articles unless they are specifically
// related"; ENTRY 1171 proposal steps 1 to 3): the one test for whether another article counts as related to a piece.
// Besides a hand picked readNext (always related), an article is related only when it shares a subject group or a topic
// hub with the piece AND at least MIN_SHARED significant words of headline and standfirst. Significant: names, places
// and subjects; not dates, months, years, numbers or everyday words such as 'before', 'record', 'three' or 'told'.
// Used by lib/explore-next.ts (the Related list) and lib/related-links.ts editorialRelated (its topic links).

export const MIN_SHARED = 2;

const STOP = new Set(`the and for with that this from into over what when who how why are was were has have its their they
but not more than after about which will been government minister ministers britain british england english national
january february march april may june july august september october november december monday tuesday wednesday thursday
friday saturday sunday year years month months week weeks day days today before record records three four five six seven
eight nine ten twelve hundred thousand million billion first second last told says said say tell tells new now still
just also only even some many most much every each other again against under while where there these those then them
being made make makes take takes taken given give gives found finds show shows shown know knew known could would should
must might did does done whose whom very same such own per cent percent page pages report reports figure figures data
public people time times part whole case cases plan plans left came come comes went going city town whitehall
warned warning still answer answers asked question questions`.split(/\s+/).filter(Boolean));

const norm = (w: string) => w.replace(/(ing|ed|es|s)$/, '');
const STOP_STEMS = new Set([...STOP].map(norm));

/** The significant words of a piece's headline and standfirst (lower case, crudely stemmed). */
export function significantWords(e: { headline: string; standfirst?: string | null }): Set<string> {
  const out = new Set<string>();
  for (const raw of `${e.headline} ${e.standfirst || ''}`.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9\s]/g, ' ').split(/\s+/)) {
    if (raw.length <= 3 || /\d/.test(raw) || STOP.has(raw)) continue;
    const w = norm(raw);
    if (w.length > 2 && !STOP_STEMS.has(w)) out.add(w);
  }
  return out;
}

/** How many significant words two pieces share. */
export function sharedWords(a: Set<string>, b: { headline: string; standfirst?: string | null }): number {
  let n = 0;
  for (const w of significantWords(b)) if (a.has(w)) n++;
  return n;
}
