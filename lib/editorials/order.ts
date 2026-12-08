// ENTRY 1252 (8 Dec 2026): article lists run newest first, including within one day. Order: publishedAt descending
// (the date, as before); on the same date, publishedTime descending (ENTRY 898: the time it was first published; set
// for pieces from 3 Dec 2026, so a piece with a time comes before one without); then registry order descending (the
// later registered piece first). Before this, same-day pieces kept registry order, so the newest of a day came last.
export type Orderable = { publishedAt: string; publishedTime?: string | null };

export function compareNewestFirst(a: Orderable, b: Orderable, aIndex: number, bIndex: number): number {
  const day = (b.publishedAt || '').localeCompare(a.publishedAt || '');
  if (day !== 0) return day;
  const ta = a.publishedTime ? Date.parse(a.publishedTime) : NaN;
  const tb = b.publishedTime ? Date.parse(b.publishedTime) : NaN;
  if (Number.isFinite(ta) && Number.isFinite(tb) && ta !== tb) return tb - ta;
  if (Number.isFinite(ta) !== Number.isFinite(tb)) return Number.isFinite(tb) ? 1 : -1;
  return bIndex - aIndex;
}

// A sorted copy. registryIndex gives each piece's registry position; by default its position in the list given, which
// for editorialSet().list and allEditorials() is registry order.
export function newestFirst<T extends Orderable>(list: readonly T[], registryIndex?: (e: T, i: number) => number): T[] {
  return list
    .map((e, i) => ({ e, i: registryIndex ? registryIndex(e, i) : i }))
    .sort((x, y) => compareNewestFirst(x.e, y.e, x.i, y.i))
    .map((x) => x.e);
}
