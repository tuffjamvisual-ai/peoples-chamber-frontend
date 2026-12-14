// ENTRY 1358e(4): the Lords votes, EDM and petition writers MARK rows the source dropped (gone_at), never delete, and an
// upserted row clears gone_at. A recording stand-in for the Supabase client; no database or network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeLordsDivision } from '../../lib/lords-votes';
import { writeEdm } from '../../lib/edms';
import { writePetitionChanges } from '../../lib/petitions';
import { diffRows, massMark } from '../../lib/mark-gone';
import { replaceRowsMarking } from '../../lib/replace-rows';
import { writeSnapshot } from '../../lib/school-inspections';

type Call = { table: string; ops: [string, unknown[]][] };
function fakeDb(reads: Record<string, unknown> = {}) {
  const calls: Call[] = [];
  const db = {
    from(table: string) {
      const c: Call = { table, ops: [] }; calls.push(c);
      const q: Record<string, unknown> = {};
      for (const m of ['select', 'upsert', 'update', 'delete', 'insert', 'eq', 'neq', 'is', 'in', 'not', 'limit', 'order', 'gt'])
        q[m] = (...a: unknown[]) => { c.ops.push([m, a]); return q; };
      q.maybeSingle = () => { c.ops.push(['maybeSingle', []]); return Promise.resolve({ data: reads[`${table}:one`] ?? null, error: null }); };
      q.then = (res: (v: unknown) => unknown) => res({ data: reads[table] ?? [], error: null });
      return q;
    },
  };
  return { db: db as never, calls };
}
const ops = (calls: Call[], table: string) => calls.filter((c) => c.table === table).flatMap((c) => c.ops.map(([m]) => m));

test('Lords votes: stale votes marked gone, upserts clear gone_at, no delete', async () => {
  const { db, calls } = fakeDb();
  await writeLordsDivision(db, { division: { division_id: 7 }, votes: [{ division_id: 7, member_id: 1, vote: 'Content' } as never] });
  assert.ok(!ops(calls, 'lords_division_votes').includes('delete'));
  const up = calls.find((c) => c.table === 'lords_division_votes' && c.ops[0][0] === 'upsert')!;
  assert.equal((up.ops[0][1][0] as { gone_at: unknown }[])[0].gone_at, null);
  const mark = calls.find((c) => c.table === 'lords_division_votes' && c.ops[0][0] === 'update')!;
  assert.ok('gone_at' in (mark.ops[0][1][0] as object));
  assert.deepEqual(mark.ops.find(([m]) => m === 'is')![1], ['gone_at', null]);
});

test('EDMs: stale signatures marked gone; an empty list marks nothing; no delete', async () => {
  const a = fakeDb();
  await writeEdm(a.db, { edm: { id: 3 }, signatures: [{ edm_id: 3, member_id: 9 } as never] });
  assert.ok(!ops(a.calls, 'early_day_motion_signatures').includes('delete'));
  assert.ok(ops(a.calls, 'early_day_motion_signatures').includes('update'));
  const b = fakeDb();
  await writeEdm(b.db, { edm: { id: 3 }, signatures: [] });
  assert.deepEqual(ops(b.calls, 'early_day_motion_signatures'), []);
});

test('Petitions: a dropped constituency is marked gone; a returning one is upserted with gone_at null; no delete', async () => {
  const { db, calls } = fakeDb({
    'petitions:one': { id: 5, action: 'x' },
    petition_constituency_signatures: [{ constituency_gss_code: 'E1', constituency_name: 'A', signature_count: 1, rank_in_petition: 1, share_of_petition_pct: 1 }],
  });
  const row = { petition_id: 5, constituency_gss_code: 'E2', constituency_name: 'B', signature_count: 2, rank_in_petition: 1, share_of_petition_pct: 1 };
  await writePetitionChanges(db, { petition: { id: 5, action: 'x' }, constRows: [row as never] });
  const t = 'petition_constituency_signatures';
  assert.ok(!ops(calls, t).includes('delete'));
  const read = calls.find((c) => c.table === t && c.ops[0][0] === 'select')!;
  assert.deepEqual(read.ops.find(([m]) => m === 'is')![1], ['gone_at', null]); // gone rows are not "current", so a return is a change
  const up = calls.find((c) => c.table === t && c.ops[0][0] === 'upsert')!;
  assert.equal((up.ops[0][1][0] as { gone_at: unknown }[])[0].gone_at, null);
  const mark = calls.find((c) => c.table === t && c.ops[0][0] === 'update')!;
  assert.deepEqual(mark.ops.find(([m]) => m === 'in')![1], ['constituency_gss_code', ['E1']]);
});

test('diffRows: unchanged kept, dropped marked, new inserted; duplicates counted; 12.50 equals 12.5', () => {
  const stored = [{ id: 1, a: 'x', v: '12.50' }, { id: 2, a: 'x', v: '12.50' }, { id: 3, a: 'gone', v: null }];
  const fresh = [{ a: 'x', v: 12.5 }, { a: 'new', v: 1 }];
  const d = diffRows(stored, fresh, ['a', 'v']);
  assert.deepEqual(d.keepIds, [1]);
  assert.deepEqual(d.goneIds.sort(), [2, 3]); // two equal stored rows, one fresh: one of them is gone
  assert.deepEqual(d.toInsert, [{ a: 'new', v: 1 }]);
  assert.deepEqual(diffRows(stored.slice(0, 1), [{ a: 'x', v: 12.5 }], ['a', 'v']).toInsert, []); // unchanged source writes nothing
});

test('hospitality replaceRowsMarking: reads current rows, inserts only new, marks dropped, never deletes', async () => {
  const { db, calls } = fakeDb({ ministers_hospitality: [{ id: 10, donor: 'A' }, { id: 11, donor: 'B' }] });
  const r = await replaceRowsMarking(db, 'ministers_hospitality', { col: 'source_publication_slug', val: 's' }, [{ donor: 'A' }, { donor: 'C' }], ['donor']);
  assert.equal(r.kept, 1); assert.equal(r.marked, 1); // (the stand-in's insert answers with its read rows, so inserted is not checked)
  const t = 'ministers_hospitality';
  assert.ok(!ops(calls, t).includes('delete'));
  const read = calls.find((c) => c.table === t && c.ops[0][0] === 'select')!;
  assert.deepEqual(read.ops.find(([m]) => m === 'is')![1], ['gone_at', null]);
  const ins = calls.find((c) => c.table === t && c.ops[0][0] === 'insert')!;
  assert.deepEqual(ins.ops[0][1][0], [{ donor: 'C' }]);
  const mark = calls.find((c) => c.table === t && c.ops[0][0] === 'update')!;
  assert.deepEqual(mark.ops.find(([m]) => m === 'in')![1], ['id', [11]]);
});

test('schools: closed schools marked gone (not deleted); upserts clear gone_at', async () => {
  const { db, calls } = fakeDb();
  await writeSnapshot(db, [{ urn: '1', school_name: 'S' } as never], '2026-12-01');
  const t = 'school_inspections';
  assert.ok(!ops(calls, t).includes('delete'));
  const up = calls.find((c) => c.table === t && c.ops[0][0] === 'upsert')!;
  assert.equal((up.ops[0][1][0] as { gone_at: unknown }[])[0].gone_at, null);
  const mark = calls.find((c) => c.table === t && c.ops[0][0] === 'update')!;
  assert.deepEqual(mark.ops.find(([m]) => m === 'neq')![1], ['snapshot_date', '2026-12-01']);
  assert.deepEqual(mark.ops.find(([m]) => m === 'is')![1], ['gone_at', null]);
});

test('mass-mark guard: over 10 per cent (and at least 5) refuses; replaceRowsMarking writes nothing then', async () => {
  assert.equal(massMark(21521, 2153), true); assert.equal(massMark(21521, 2152), false);
  assert.equal(massMark(12, 1), false); assert.equal(massMark(12, 4), false); assert.equal(massMark(40, 5), true);
  const stored = Array.from({ length: 20 }, (_, i) => ({ id: i + 1, donor: `D${i}` }));
  const { db, calls } = fakeDb({ ministers_hospitality: stored });
  await assert.rejects(replaceRowsMarking(db, 'ministers_hospitality', { col: 'source_publication_slug', val: 's' }, stored.map((r) => ({ donor: r.donor + 'x' })), ['donor']), /over 10 per cent/);
  assert.deepEqual(ops(calls, 'ministers_hospitality').filter((m) => m !== 'select' && m !== 'eq' && m !== 'is' && m !== 'gt' && m !== 'order' && m !== 'limit'), []);
});
