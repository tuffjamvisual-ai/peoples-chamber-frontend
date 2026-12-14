// ENTRY 1358e(4)/1358f (owner rule 1358c, 14 Dec 2026: no deletes). For feeds whose source has no stable row key (ministers'
// meetings; a hospitality publication's rows), the stored current rows are compared with the fresh ones on the listed
// columns, as a multiset: a stored row matched by an equal fresh row is KEPT as it is (with any enrichment written since);
// a stored row with no match is MARKED gone (gone_at); a fresh row with no match is INSERTED. Nothing is deleted, and an
// unchanged source writes nothing. Values compare as text, numbers as numbers, so '12.50' and 12.5 are the same.
export type StoredRow = { id: number } & Record<string, unknown>;

const canon = (v: unknown): string => {
  if (v == null || v === '') return '\u0000';
  if (typeof v === 'number') return String(v);
  const s = String(v).trim();
  return /^-?\d+(\.\d+)?$/.test(s) ? String(Number(s)) : s;
};
export const rowKey = (r: Record<string, unknown>, cols: readonly string[]) => JSON.stringify(cols.map((c) => canon(r[c])));

export function diffRows<T extends Record<string, unknown>>(stored: StoredRow[], fresh: T[], cols: readonly string[]): { keepIds: number[]; goneIds: number[]; toInsert: T[] } {
  const pool = new Map<string, number[]>();
  for (const r of stored) { const k = rowKey(r, cols); const a = pool.get(k); if (a) a.push(r.id); else pool.set(k, [r.id]); }
  const keepIds: number[] = [], toInsert: T[] = [];
  for (const r of fresh) { const a = pool.get(rowKey(r, cols)); if (a && a.length) keepIds.push(a.shift()!); else toInsert.push(r); }
  const goneIds = [...pool.values()].flat();
  return { keepIds, goneIds, toInsert };
}

// Mass-mark guard (T2 review of ENTRY 1358f): if a compare would mark more than 10 per cent of the current rows gone, the
// likely cause is a format change in the source or the columns compared (every row would look new: everything re-inserted,
// enrichment lost), not a real removal; the caller then writes nothing and reports. At least 5 rows must be marked before
// the guard applies, so one corrected entry in a small group (a hospitality publication of a dozen rows) still goes through.
export const MASS_MARK_SHARE = 0.1, MASS_MARK_MIN = 5;
export const massMark = (stored: number, marked: number) => marked >= MASS_MARK_MIN && marked > stored * MASS_MARK_SHARE;
