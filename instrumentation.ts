// Runs once when a server instance starts, before it handles requests (Next.js instrumentation). Reads the private donor
// display list (ENTRY 1425a) so names are replaced from the first request on.
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { loadDonorDisplayOverrides } = await import('./lib/donor-display-overrides-load');
    await loadDonorDisplayOverrides();
  }
}
