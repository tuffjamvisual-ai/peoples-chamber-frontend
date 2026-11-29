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
