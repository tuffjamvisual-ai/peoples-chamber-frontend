// Ask the live site to send the one off reminder to unconfirmed newsletter sign ups (Cowork ENTRY 863, owner approved
// 29 Nov 2026). The site sends (it holds the Resend key); this only posts the mode with the server secret (CRON_SECRET
// from .env.local, never printed). Rules: lib/newsletter-remind.ts.
//   node scripts/newsletter/remind-pending.mjs --mode test     ONE email to contact@opengovt.uk only
//   node scripts/newsletter/remind-pending.mjs --mode send     each pending, not yet reminded sign up, once (owner's word only)
// Prints counts, row ids and Resend ids; never an address.
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('dotenv').config({ path: path.join(process.cwd(), '.env.local'), quiet: true });
const args = process.argv.slice(2);
const mode = args.includes('--mode') ? args[args.indexOf('--mode') + 1] : null;
const site = args.includes('--site') ? args[args.indexOf('--site') + 1] : 'https://www.opengovt.uk';
if (mode !== 'test' && mode !== 'send') { console.error("--mode is 'test' or 'send'."); process.exit(1); }
const secret = process.env.CRON_SECRET;
if (!secret) { console.error('CRON_SECRET missing from .env.local'); process.exit(1); }
const res = await fetch(`${site}/api/newsletter/remind-pending`, {
  method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${secret}` }, body: JSON.stringify({ mode }),
});
const body = await res.json().catch(() => ({}));
console.log(`HTTP ${res.status} ${JSON.stringify(body)}`);
process.exit(res.ok ? 0 : 1);
