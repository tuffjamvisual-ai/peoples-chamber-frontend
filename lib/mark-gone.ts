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
