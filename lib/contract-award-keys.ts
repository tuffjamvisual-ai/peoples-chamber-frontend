// Which award notice a government_contracts row stands for (Cowork ENTRY 1298, 10 Dec 2026; migration
// 2026-12-10a-contract-award-key-1298.sql). Find a Tender reuses award ids ("1", "2", "3") across notices of one
// procurement, so (ocid, award_id, contract_id) alone let a later notice overwrite an earlier award. The key is now
// (ocid, award_id, contract_id, award_release):
//   - an award notice whose first supplier (normalised) matches an existing row of the same award keeps that row's
//     award_release, so it REPLACES it (a later stage of the same award, e.g. a contract details notice);
//   - an award notice with a new first supplier gets its own release id, so it ADDS a row (a reused award id);
//   - an amendment (awardUpdate / contractUpdate) REPLACES the latest row of the same award (T1 measured 939 of 1,794
//     amendments naming a new first supplier, so the supplier cannot decide it).
// Dynamic market notices (UK13 to UK16) are supplier admissions, not awards: they write no row here (the route still
// writes their contract_notices and contract_lots).

export const DYNAMIC_MARKET_NOTICES = new Set(['UK13', 'UK14', 'UK15', 'UK16']);

// A release that changes an award already made, rather than making one (OCDS tags). T2, 10 Dec 2026: the notices that
// blanked 652 suppliers are tagged contractTermination, contractAmendment, implementation and tenderCancellation, not
// awardUpdate or contractUpdate, so all of these count as amendments: they REPLACE the award's newest row.
export const AMENDING_TAGS = new Set(['awardUpdate', 'contractUpdate', 'contractAmendment', 'contractTermination', 'implementation', 'implementationUpdate', 'tenderCancellation', 'awardCancellation']);
export const isAmendingRelease = (tags: readonly string[] | null | undefined): boolean =>
  Array.isArray(tags) && tags.some((t) => AMENDING_TAGS.has(t)) && !tags.includes('award');

// The same normalisation as pg_temp.norm_supplier in the migration.
export function normSupplier(s: string | null | undefined): string {
  return String(s ?? '').toUpperCase().replace(/[^A-Z0-9 ]/g, ' ')
    .replace(/\b(LIMITED|LTD|PLC|LLP|UK|THE|CO|COMPANY|GROUP)\b/g, '')
    .replace(/\s+/g, ' ').trim();
}

export type KeyedRow = { ocid: string; award_id: string; contract_id: string; supplier: string | null };
export type ReleaseInfo = { releaseId: string; date: string; amendment: boolean };
export type Existing = { ocid: string; award_id: string; contract_id: string; supplier: string | null; award_release: string | null; awarded_date?: string | null; updated_at?: string | null };

const pairKey = (r: { ocid: string; award_id: string; contract_id: string }) => `${r.ocid}\u0000${r.award_id}\u0000${r.contract_id}`;

// rows: each with the release it came from. Returns the same rows with award_release set, in the same order.
export function assignAwardReleases<T extends KeyedRow>(rows: { row: T; rel: ReleaseInfo }[], existing: Existing[]): (T & { award_release: string })[] {
  // Per award: its known rows, oldest first, from the table, then from this page in date order.
  const known = new Map<string, { release: string; s0: string }[]>();
  // Oldest award first by the award's own date (T2, 10 Dec: the migration's restored older awards are written later than
  // the rows they sit beside, so updated_at alone would make an old award look like the newest); updated_at breaks ties.
  const when = (e: Existing) => `${e.awarded_date ?? ''}|${e.updated_at ?? ''}`;
  for (const e of [...existing].sort((a, b) => when(a).localeCompare(when(b)))) {
    const k = pairKey(e);
    const list = known.get(k) ?? [];
    list.push({ release: e.award_release ?? '', s0: normSupplier(e.supplier) });
    known.set(k, list);
  }
  const order = rows.map((x, i) => ({ ...x, i })).sort((a, b) => a.rel.date.localeCompare(b.rel.date) || a.i - b.i);
  const out: (T & { award_release: string })[] = new Array(rows.length);
  for (const { row, rel, i } of order) {
    const k = pairKey(row);
    const list = known.get(k) ?? [];
    const s0 = normSupplier(row.supplier);
    let release: string;
    if (rel.amendment) {
      release = list.length ? list[list.length - 1].release : rel.releaseId;
      if (!list.length) list.push({ release, s0 });
    } else {
      const same = [...list].reverse().find((x) => x.s0 === s0);
      if (same) release = same.release;
      else { release = rel.releaseId; list.push({ release, s0 }); }
    }
    known.set(k, list);
    out[i] = { ...row, award_release: release };
  }
  return out;
}

// ENTRY 1299 (T2, 10 Dec 2026): 652 rows lost their supplier when a later notice for the same award (a UK11 termination,
// UK10 amendment or UK9 implementation notice) carried no suppliers. A row keeps its stored supplier when the incoming
// one is empty; a cancellation still writes its status, and a named new supplier still replaces the old one.
export function keepStoredSuppliers<T extends KeyedRow & { award_release: string }>(rows: T[], existing: Existing[]): T[] {
  const stored = new Map<string, string>();
  for (const e of existing) {
    const s = (e.supplier ?? '').trim();
    if (s) stored.set(`${pairKey(e)}\u0000${e.award_release ?? ''}`, s);
  }
  return rows.map((r) => {
    if ((r.supplier ?? '').trim()) return r;
    const s = stored.get(`${pairKey(r)}\u0000${r.award_release}`);
    return s ? { ...r, supplier: s } : r;
  });
}
