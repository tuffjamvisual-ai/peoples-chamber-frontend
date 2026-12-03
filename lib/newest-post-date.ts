// ENTRY 893: the newest start or end date in lists of posts or memberships ({ startDate, endDate }) as '3 November 2026', never
// a date still to come; null when there is none. Pure (no database, no server-only import), so it has its own test
// (scripts/checks/record-dates-893.test.ts); lib/record-dates.ts re-exports it.
export function newestPostDate(lists: { startDate?: string | null; endDate?: string | null }[][], now: Date = new Date()): string | null {
  let newest: Date | null = null;
  for (const list of lists) for (const p of list ?? []) for (const v of [p.startDate, p.endDate]) {
    if (!v) continue;
    const d = new Date(v);
    if (!Number.isNaN(d.getTime()) && d <= now && (!newest || d > newest)) newest = d;
  }
  return newest ? newest.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/London' }) : null;
}
