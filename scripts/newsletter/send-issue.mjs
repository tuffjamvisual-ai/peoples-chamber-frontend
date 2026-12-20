// Ask the live site to preview, test or send one issue of opengovt Weekly (T1-NLSEND, COWORK-TO-T1 ENTRY 43, 53,
// 14 Nov 2026). The site sends (it holds the Resend key); this script only posts the issue to
// POST https://www.opengovt.uk/api/newsletter/send-issue with the server secret (CRON_SECRET from .env.local, never
// printed). The rules (who receives what, no double send, limits) are in lib/newsletter-send.ts.
//
//   node scripts/newsletter/send-issue.mjs <issue.md> --date 2026-11-15                 preview: writes HTML and text,
//                                                                                       prints the recipient COUNT
//   node scripts/newsletter/send-issue.mjs <issue.md> --date 2026-11-15 --mode test     ONE email to contact@opengovt.uk
//   node scripts/newsletter/send-issue.mjs <issue.md> --date 2026-11-15 --mode send     every confirmed subscriber
//   Every mode is the restrained layout (ENTRY 1574 (3)); --layout restrained is still accepted, anything else refused.
// A send passes the one gate first (scripts/newsletter/send-gate.mjs, ENTRY 1574 (4)): T2's pass, a logged test and the
//   owner's approval of that test, all for this file's exact md5; each is printed before anything is posted. A test
//   that the site confirms is logged in newsletter/TEST-LOG.md (Claude outputs).
// --people "Name=id,..." adds the named MPs' caricatures (see below).
// --no-sent-check: send even though the site cannot read Resend's list of sent emails (its key is sending-only); the
//   same issue is still not sent twice within 24 hours (Resend's Idempotency-Key). Only on the owner's explicit word.
// --out <file.html> sets where the preview is written (default scripts/newsletter/preview/preview.html).
// --site <url> posts to another deployment (default https://www.opengovt.uk).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { checkGate, testLogPath, testLogRow } from './send-gate.mjs';

const require = createRequire(import.meta.url);
const PHOTO_VERSION = '2026-11-29'; // must equal lib/newsletter-layout.ts PHOTO_VERSION (scripts/checks/newsletter-layout.test.ts)
require('dotenv').config({ path: path.join(process.cwd(), '.env.local'), quiet: true });

const args = process.argv.slice(2);
const opt = (name, dflt) => (args.includes(name) ? args[args.indexOf(name) + 1] : dflt);
const file = args.find((a) => a.endsWith('.md'));
const mode = opt('--mode', 'preview');
const issueDate = opt('--date', null);
const site = opt('--site', 'https://www.opengovt.uk');
const out = opt('--out', path.join(process.cwd(), 'scripts/newsletter/preview/preview.html'));
if (!file || !issueDate) { console.error('Give the issue file (.md) and --date YYYY-MM-DD.'); process.exit(1); }
if (!['preview', 'test', 'send'].includes(mode)) { console.error("--mode is 'preview', 'test' or 'send'."); process.exit(1); }
// ENTRY 1574 (3): the restrained layout in every mode; the folder layout is withdrawn. Printed BEFORE anything is posted.
const layout = opt('--layout', 'restrained');
if (layout !== 'restrained') { console.error("--layout is 'restrained' or left out (the folder layout is withdrawn, ENTRY 1574)."); process.exit(1); }
console.log(`Layout: ${layout} (mode ${mode}).`);
const issueBytes = fs.readFileSync(file);
const issueText = issueBytes.toString('utf8');
const md5 = crypto.createHash('md5').update(issueBytes).digest('hex'); // of the file's bytes, as 'md5 -q' prints it
console.log(`Issue file: ${path.basename(file)}, md5 ${md5}.`);
// ENTRY 1574 (4): the one gate before a subscriber send.
if (mode === 'send') {
  const g = checkGate(md5);
  console.log(`Gate, T2 pass: ${g.found.t2 ? g.found.t2.slice(0, 160) : 'NOT FOUND'}`);
  console.log(`Gate, test: ${g.found.test ? `Resend id ${g.found.test.id}, ${g.found.test.layout}, ${g.found.test.at}` : 'NOT FOUND'}`);
  console.log(`Gate, owner: ${g.found.owner ? g.found.owner.slice(0, 160) : 'NOT FOUND'}`);
  if (!g.ok) { console.error(`REFUSED, nothing sent: ${g.missing.join('; ')}.`); process.exit(2); }
}
// --people "Danny Kruger=4858,Andy Burnham=1427": the MPs and peers named in the issue with their Members API ids, for
// their caricatures (ENTRY 71). Each name is checked against the Members API (the send stops on a mismatch, never
// guesses), and a person whose picture is not yet on www.opengovt.uk/newsletter/mps/ is left without one.
const people = [];
for (const pair of (opt('--people', '') || '').split(',').map((x) => x.trim()).filter(Boolean)) {
  const [name, idText] = pair.split('=').map((x) => x.trim());
  const id = Number(idText);
  if (!name || !Number.isInteger(id) || id <= 0) { console.error(`--people: "${pair}" is not Name=id.`); process.exit(1); }
  const m = await fetch(`https://members-api.parliament.uk/api/Members/${id}`);
  const official = m.ok ? (await m.json()).value?.nameDisplayAs : null;
  if (!official || official.toLowerCase() !== name.toLowerCase()) { console.error(`--people: Members API id ${id} is "${official ?? 'not found'}", not "${name}". Stopped.`); process.exit(1); }
  // The same address the email uses (lib/newsletter-layout.ts PHOTO_VERSION; a test keeps the two equal): the plain
  // address of some pictures is a stuck 404 in the Worker's cache (ENTRY 844).
  const photo = await fetch(`https://www.opengovt.uk/newsletter/mps/${id}.jpg?v=${PHOTO_VERSION}`, { method: 'HEAD' });
  if (photo.ok) people.push({ name, id }); else console.log(`${name} (${id}): no picture on the site yet, shown without one.`);
  await new Promise((r) => setTimeout(r, 1000));
}
const secret = process.env.CRON_SECRET;
if (!secret) { console.error('CRON_SECRET is not in .env.local.'); process.exit(1); }

const res = await fetch(new URL('/api/newsletter/send-issue', site), {
  method: 'POST',
  headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({ mode, issueDate, people, allowUnchecked: args.includes('--no-sent-check'), issue: issueText, layout }),
});
const body = await res.json().catch(() => ({}));
if (res.ok && body.layout !== layout) console.error(`WARNING: the site used layout ${body.layout ?? 'unknown'}, not ${layout}.`);
if (!res.ok) { console.error(`Stopped (${res.status}): ${body.error ?? 'no answer'}`); process.exit(1); }
if (mode === 'preview') {
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, body.html);
  fs.writeFileSync(out.replace(/\.html$/, '.txt'), `Subject: ${body.subject}\n\n${body.text}`);
  console.log(`PREVIEW ONLY, nothing sent. "${body.subject}". Confirmed subscribers: ${body.recipients}. Layout: ${body.layout}. Double-send check: ${body.sentCheck}. Written: ${out} (and .txt).`);
} else if (mode === 'test') {
  console.log(`TEST SENT: 1 email to ${body.to} only. Resend id ${body.id}. Layout: ${body.layout}. Unsubscribe link: ${body.unsubscribeLink}.`);
  if (body.id) {
    fs.appendFileSync(testLogPath(), testLogRow({ md5, id: body.id, layout: body.layout, issueDate }));
    console.log(`Logged in ${testLogPath()}: md5 ${md5}, Resend id ${body.id}.`);
  }
} else {
  console.log(`SENT to ${body.sent} of ${body.recipients} confirmed subscribers. Layout: ${body.layout}.`);
}
