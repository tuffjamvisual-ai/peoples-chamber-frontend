// ENTRY 1222 and 1222a (owner, 7 Dec 2026 16:24: "related articles must be removed from all articles unless they are
// specifically related"; Cowork 16:30): the one test for whether another article is related to a piece, used by
// lib/explore-next.ts (the Related list) and lib/related-links.ts editorialRelated. Besides a hand picked readNext
// (always related), an article is related ONLY if
//   (a) it shares at least one specific NAME with the piece: a person, organisation or place (Burnham, NS&I,
//       Manchester City), found in the standfirst and summary (headlines are Title Case, so they are not read), or
//   (b) it is in the same subject group (lib/editorials/subjects.ts; groups are kept narrow, ENTRY 1222a (2)).
// Shared common words never qualify, and a shared topic hub alone no longer does. Nothing qualifies: no link.

import { subjectsOf } from '@/lib/editorials/subjects';

type Piece = { slug: string; headline?: string; standfirst?: string | null; summary?: string | null };

// T2 7 Dec 2026 (from the 178-piece table): a shared name counts only when it is in BOTH pieces' headline or summary,
// i.e. what each piece is about, not a passing mention in a standfirst.
const keyText = (p: Piece) => `${p.headline || ''} ${p.summary || ''}`.toLowerCase().replace(/[’']/g, "'");

const hasWord = (text: string, name: string) => new RegExp(`(^|[^a-z0-9&])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^a-z0-9&])`).test(text);

// Subject groups (lib/editorials/subjects.ts) count on their own when true (ENTRY 1222a (1) as written); when false a
// shared group only ranks links that already share a name (T2 option (a)). Cowork ENTRY 1222b (7 Dec 2026): false.
export const SUBJECT_GROUP_ALONE = false;

// Government departments: so many pieces name one that sharing it says little (T2: MoD alone gave 17 links). For Cowork
// to decide; left out of names while true.
export const DEPARTMENTS_GENERIC = true;
const DEPARTMENTS = new Set('mod dwp mhclg dfe dhsc defra desnz dsit dcms dft fcdo hmrc hmt moj dbt dluhc beis fco dfid ho mhra ukhsa'.split(' '));

// News organisations quoted as sources are not what a piece is about.
const MEDIA = new Set('bbc itv sky channel guardian times telegraph observer independent mirror sun mail express reuters ft financial economist spectator press association pa news politico'.split(' '));

// Capitalised words that are not specific names: sentence words, titles, parties, the countries of the UK, and bodies
// so common in this site's reporting that sharing them says nothing (Parliament, the NHS, the Home Office, councils,
// the sitting Prime Minister), and capitalised subject words (Universal Credit, Spending Review, AI). Numbers never count.
const GENERIC = new Set(`a an the this that these those it its in on at for to of by from with and or but not no yes as if
so we our they their he she his her him them there here what who why how when where which while after before since
during over under about into one two three four five six seven eight nine ten first second last new more most only also
mr mrs ms dr sir lord lady baroness dame professor prime minister ministers secretary state chancellor mp mps peer peers
government parliament parliamentary commons lords house committee select chair inquiry act bill law laws order rules
labour conservative conservatives tory tories reform liberal democrat democrats lib dem green greens snp plaid party
uk britain british england english scotland scottish wales welsh northern ireland irish great london
january february march april may june july august september october november december
monday tuesday wednesday thursday friday saturday sunday
council councils county borough district city town authority authorities combined metropolitan
department departments office ministry agency service services national royal public health care trust trusts
nhs treasury whitehall downing street number home cabinet foreign justice defence education transport
freedom information foi court courts high supreme crown appeal tribunal police force forces
north south east west central greater open govt opengovt report reports data figures
commissioner commission ombudsman work pensions universal credit budget spending review plan help buy finance housing
safety mayor ai send id eu european union keir starmer digital online`.split(/\s+/).filter(Boolean));

// First names alone (Andy, Peter) are not specific; they count only inside the full name.
const FIRST = new Set(`andy peter john james david michael richard robert william thomas paul mark simon stephen steve chris
christopher matthew daniel jonathan nick nicholas tony gordon keir rishi boris theresa liz kemi rachel yvette angela
wes ed lisa bridget shabana pat jess emily sarah jane anne mary helen claire kate catherine elizabeth victoria`.split(/\s+/).filter(Boolean));

const CAP = /^(?:[A-Z][A-Za-z&’'-]*|[A-Z0-9&]{2,})$/;
const ALLCAPS = /^[A-Z0-9&]{2,}$/;

/** The specific names (people, organisations, places) in a piece's standfirst and summary, lower case. A name of
 *  several words is kept whole and also as each of its specific words ('manchester city' and 'manchester'). */
export function namesOf(p: Piece): Set<string> {
  const out = new Set<string>();
  const text = `${p.standfirst || ''}. ${p.summary || ''}`.replace(/[“”"()[\]]/g, ' ');
  for (const sentence of text.split(/(?<=[.!?:;])\s+|\s[-–—]\s/)) {
    const toks = sentence.split(/\s+/).map((t) => t.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9&]+$/g, '').replace(/[’']s$/, '')).filter(Boolean);
    let run: string[] = [];
    const flush = () => {
      while (run.length && /^(of|and|for|the)$/i.test(run[run.length - 1])) run.pop();
      while (run.length && /^(the|of|and|for)$/i.test(run[0])) run.shift();
      const keep = run.filter((t) => !/^(of|and|for|the)$/i.test(t) && !GENERIC.has(t.toLowerCase()) && !MEDIA.has(t.toLowerCase()) && !(DEPARTMENTS_GENERIC && DEPARTMENTS.has(t.toLowerCase())) && /[A-Za-z]/.test(t) && !/^\d/.test(t));
      if (keep.length) {
        if (run.length > 1 && keep.length) out.add(run.join(' ').toLowerCase());
        for (const t of keep) {
          const l = t.toLowerCase();
          if ((t.length > 2 || ALLCAPS.test(t)) && !FIRST.has(l) && !MEDIA.has(l) && !(DEPARTMENTS_GENERIC && DEPARTMENTS.has(l))) out.add(l);
        }
      }
      run = [];
    };
    toks.forEach((t, i) => {
      const cap = CAP.test(t);
      // The first word of a sentence is capitalised anyway: it counts only as part of a longer name or in capitals (NS&I).
      if (cap && (i > 0 || CAP.test(toks[1] || '') || ALLCAPS.test(t))) run.push(t);
      else if (run.length && /^(of|and|for|the)$/.test(t) && CAP.test(toks[i + 1] || '')) run.push(t);
      else flush();
    });
    flush();
  }
  return out;
}

export type RelatedWhy = { names: string[]; subjects: string[] };

/** Why other is related to piece (the names and subject groups they share), or null. */
export function relatedBy(piece: Piece, other: Piece, mine: Set<string> = namesOf(piece)): RelatedWhy | null {
  const theirs = namesOf(other);
  const a = keyText(piece), b = keyText(other);
  const names = [...mine].filter((n) => theirs.has(n) && hasWord(a, n) && hasWord(b, n));
  const mySubjects = new Set(subjectsOf(piece.slug));
  const subjects = subjectsOf(other.slug).filter((s) => mySubjects.has(s));
  return names.length || (SUBJECT_GROUP_ALONE && subjects.length) ? { names, subjects } : null;
}

/** The related articles in a list: most shared names first, then shared subject groups, then newest. */
export function relatedArticles<T extends Piece & { publishedAt?: string }>(piece: Piece, list: T[], skip: Set<string> = new Set()): T[] {
  const mine = namesOf(piece);
  return list
    .filter((e) => e.slug !== piece.slug && !skip.has(e.slug))
    .map((e) => ({ e, r: relatedBy(piece, e, mine) }))
    .filter((x): x is { e: T; r: RelatedWhy } => x.r !== null)
    .sort((a, b) => b.r.names.length - a.r.names.length || b.r.subjects.length - a.r.subjects.length || (b.e.publishedAt || '').localeCompare(a.e.publishedAt || ''))
    .map((x) => x.e);
}
