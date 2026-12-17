// Money on the donation pages (owner approved, ENTRY 1425, 17 Dec 2026): a single donation or a total under £10,000 is
// shown exactly (£2,500; pence only when there are some, £2,500.50), never rounded to '£3k'. Totals of £10,000 or more
// keep each page's rounded style, and a page that shows rounded totals says so (ROUNDED_NOTE).

export const EXACT_BELOW = 10_000;

export const ROUNDED_NOTE = 'Totals of £10,000 or more are rounded.';

function toNumber(v: number | string | null | undefined): number {
  if (v === null || v === undefined || v === '') return 0;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
}

// '£2,500', '£2,500.50', '£125,000': the exact amount, pence only when they are not zero.
export function exactPounds(v: number | string | null | undefined): string {
  const n = toNumber(v);
  const pence = Math.round(Math.abs(n) * 100) % 100 !== 0;
  const s = Math.abs(n).toLocaleString('en-GB', { minimumFractionDigits: pence ? 2 : 0, maximumFractionDigits: pence ? 2 : 0 });
  return `${n < 0 ? '-' : ''}£${s}`;
}

// Exact under £10,000; otherwise the page's own rounded style.
export function moneyExactUnder10k(v: number | string | null | undefined, rounded: (n: number) => string): string {
  const n = toNumber(v);
  return Math.abs(n) < EXACT_BELOW ? exactPounds(n) : rounded(n);
}

// The '£12k' / '£1.5m' style of the party pages, exact under £10,000.
export function fmtMoneyShort(v: number | string | null | undefined): string {
  return moneyExactUnder10k(v, (n) => {
    if (Math.abs(n) >= 1_000_000) return '£' + (n / 1_000_000).toFixed(1).replace(/\.0$/, '') + 'm';
    return '£' + Math.round(n / 1_000) + 'k';
  });
}

// Whole pounds with separators (£125,000), exact under £10,000 (pence kept there).
export function fmtMoneyWhole(v: number | string | null | undefined): string {
  return moneyExactUnder10k(v, (n) => '£' + Math.round(n).toLocaleString('en-GB'));
}
