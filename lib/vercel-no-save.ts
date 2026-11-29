// Pages the R2 bucket serves (Cowork ENTRY 841, owner approved 29 Nov 2026): on Vercel they render per request and are not
// saved (no ISR write), and their per record reads skip the data cache (lib/data-cache-skip.ts, ENTRY 487). On the Mac
// (no VERCEL variable) this returns at once, so the nightly render and its build are exactly as before.
// Call it first in the page and in generateMetadata of a route the bucket holds.
import { connection } from 'next/server';
import { skipDataCache } from './data-cache-skip';

export async function noVercelSave(): Promise<void> {
  if (process.env.VERCEL !== '1') return;
  skipDataCache();
  await connection(); // "prerendering stops here" (next/server connection): rendered per request, nothing saved
}

// ENTRY 874 (2): a route that exports generateStaticParams is treated by Next as static at build, so noVercelSave()'s connection() at
// request time failed there (DYNAMIC_SERVER_USAGE, 500s on 29 Nov). On Vercel such a route exports no generateStaticParams at all (this
// returns undefined, and Next only takes the export when it is a function), so it renders per request like a route without one. On the Mac
// the function is exported as before and the nightly build is unchanged.
export function macOnlyParams<T>(fn: T): T {
  return (process.env.VERCEL === '1' ? undefined : fn) as T;
}
