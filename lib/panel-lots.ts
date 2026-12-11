// ENTRY 1318 (owner approved 11 Dec 2026, option (a)): per-supplier panel lots are listed, not added to an organisation's
// 'awarded' total. A panel lot = the same procurement, title and value awarded separately to 2 or more suppliers, each award
// carrying the whole lot's value (contract_awards.panel_lot, migration 2026-12-11a). The public words are all here:
// the line is the owner's own (approved 11:42); the other three strings were approved by the owner on 11 Dec 2026 13:56 (ENTRY 1318c).
export const panelLine = (lotValue: string, suppliers: number) => `on a panel lot worth up to ${lotValue}, shared with ${suppliers} suppliers`;
export const panelPlacesText = (n: number) => `${n.toLocaleString('en-GB')} panel lot place${n === 1 ? '' : 's'}`;
export const seeAllText = (n: number) => `All ${n.toLocaleString('en-GB')} contracts, framework places and panel lots`;
export const PANEL_NOT_ADDED = 'Panel lots, where several suppliers share one contract\'s value, are not added.';

type LotRow = { panel_lot?: boolean | null; ocid: string | null; title: string | null; value: number | null };
// One row per panel lot (a supplier can hold two awards of the same lot): the first row of each lot is kept, other rows as they are.
export function onePerLot<T extends LotRow>(rows: T[]): T[] {
  const seen = new Set<string>();
  return rows.filter((r) => {
    if (!r.panel_lot) return true;
    const k = `${r.ocid}\u0000${r.title}\u0000${r.value}`;
    if (seen.has(k)) return false;
    seen.add(k); return true;
  });
}
