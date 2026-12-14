// Replace one group of rows (for example one department's ministers) without ever leaving the group empty
// (Fable review finding 5, owner approved 14 Nov 2026 under COWORK-TO-T1 ENTRY 51 and 57).
//
// The syncs used to delete the group and then insert the new rows, reading neither error: a failed insert left a
// department with no ministers until the next good run. Now: the old rows' ids are read, the new rows are inserted
// (every batch's error read), and only then are the old rows deleted by id. If an insert fails, the rows already
// inserted are removed again and the old rows stay; if the delete fails, the error is raised (the group briefly holds
// both sets, never none). Every failure throws a ReplaceRowsError, so the caller can answer 500.
import type { SupabaseClient } from '@supabase/supabase-js';
import { diffRows, massMark, type StoredRow } from './mark-gone';

export class ReplaceRowsError extends Error {}

const BATCH = 100;
const DELETE_CHUNK = 200;

async function oldIds(db: SupabaseClient, table: string, col: string, val: string): Promise<number[]> {
  const ids: number[] = [];
  for (let last = 0; ; ) {
    const { data, error } = await db.from(table).select('id').eq(col, val).gt('id', last).order('id', { ascending: true }).limit(1000);
    if (error) throw new ReplaceRowsError(`${table} read ${col}=${val}: ${error.message}`);
    const rows = (data ?? []) as { id: number }[];
    ids.push(...rows.map((r) => r.id));
    if (rows.length < 1000) return ids;
    last = rows[rows.length - 1].id;
  }
}

async function deleteIds(db: SupabaseClient, table: string, ids: number[]): Promise<string | null> {
  for (let i = 0; i < ids.length; i += DELETE_CHUNK) {
    const { error } = await db.from(table).delete().in('id', ids.slice(i, i + DELETE_CHUNK));
    if (error) return error.message;
  }
  return null;
}

export async function replaceRows(
  db: SupabaseClient,
  table: string,
  match: { col: string; val: string },
  rows: Record<string, unknown>[],
): Promise<{ inserted: number; deleted: number }> {
  const before = await oldIds(db, table, match.col, match.val);
  const added: number[] = [];
  for (let i = 0; i < rows.length; i += BATCH) {
    const { data, error } = await db.from(table).insert(rows.slice(i, i + BATCH)).select('id');
    if (error) {
      const undo = await deleteIds(db, table, added);
      throw new ReplaceRowsError(`${table} insert ${match.col}=${match.val}: ${error.message}; old rows kept${undo ? `; removing the ${added.length} rows already inserted also failed: ${undo}` : ''}`);
    }
    added.push(...((data ?? []) as { id: number }[]).map((r) => r.id));
  }
  const failed = await deleteIds(db, table, before);
  if (failed) throw new ReplaceRowsError(`${table} delete old rows ${match.col}=${match.val}: ${failed}; new rows written, old rows not all removed`);
  return { inserted: added.length, deleted: before.length };
}

// ENTRY 1358f (owner rule 1358c: no deletes), for tables with a gone_at column (ministers_hospitality): the group's CURRENT
// rows are compared with the new ones on `cols` (lib/mark-gone.ts). Unchanged rows stay; new rows are inserted (every batch's
// error read; on a failure this run's own inserted rows are removed again and nothing is marked); only then are the stored
// rows the source no longer lists MARKED gone. The group is never empty and nothing stored is deleted.
export async function replaceRowsMarking(
  db: SupabaseClient,
  table: string,
  match: { col: string; val: string },
  rows: Record<string, unknown>[],
  cols: readonly string[],
): Promise<{ inserted: number; kept: number; marked: number }> {
  const stored: StoredRow[] = [];
  for (let last = 0; ; ) {
    const { data, error } = await db.from(table).select(['id', ...cols].join(', ')).eq(match.col, match.val).is('gone_at', null).gt('id', last).order('id', { ascending: true }).limit(1000);
    if (error) throw new ReplaceRowsError(`${table} read ${match.col}=${match.val}: ${error.message}`);
    const page = (data ?? []) as unknown as StoredRow[];
    stored.push(...page);
    if (page.length < 1000) break;
    last = page[page.length - 1].id;
  }
  const { keepIds, goneIds, toInsert } = diffRows(stored, rows, cols);
  if (massMark(stored.length, goneIds.length)) throw new ReplaceRowsError(`${table} ${match.col}=${match.val}: ${goneIds.length} of ${stored.length} current rows would be marked gone (over 10 per cent): nothing written`);
  const added: number[] = [];
  for (let i = 0; i < toInsert.length; i += BATCH) {
    const { data, error } = await db.from(table).insert(toInsert.slice(i, i + BATCH)).select('id');
    if (error) {
      const undo = await deleteIds(db, table, added); // only rows this run inserted a moment ago
      throw new ReplaceRowsError(`${table} insert ${match.col}=${match.val}: ${error.message}; stored rows kept${undo ? `; removing the ${added.length} rows already inserted also failed: ${undo}` : ''}`);
    }
    added.push(...((data ?? []) as { id: number }[]).map((r) => r.id));
  }
  const at = new Date().toISOString();
  for (let i = 0; i < goneIds.length; i += DELETE_CHUNK) {
    const { error } = await db.from(table).update({ gone_at: at }).in('id', goneIds.slice(i, i + DELETE_CHUNK)).is('gone_at', null);
    if (error) throw new ReplaceRowsError(`${table} mark gone ${match.col}=${match.val}: ${error.message}; new rows written, stored rows not all marked`);
  }
  return { inserted: added.length, kept: keepIds.length, marked: goneIds.length };
}
