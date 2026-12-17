// Runs once when a server instance starts, before it handles requests (Next.js instrumentation). Reads the private donor
// display list (ENTRY 1425a) so names are replaced from the first request on. A failed read here is logged, not thrown:
// a throw would stop the whole instance (every page answering 500, T2 17 Dec 2026). The pages and routes that show donor
// names each await loadDonorDisplayOverrides() themselves and fail closed if the list has never been read.
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    try {
      const { loadDonorDisplayOverrides } = await import('./lib/donor-display-overrides-load');
      await loadDonorDisplayOverrides();
    } catch (e) {
      console.error('[instrumentation] donor display list not read at start; pages read it themselves:', (e as Error).message);
    }
  }
}
