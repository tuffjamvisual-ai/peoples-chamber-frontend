// Instant newsletter preview (Cowork ENTRY 1574 (2), owner 20 Dec 2026: "this is a ridiculously slow workflow").
// Renders an issue file ON THIS MAC with the site's own email code (lib/newsletter-issue.ts emailFor, the same call the
// live send route makes), so the owner sees the exact email within a minute: no deploy, no test send, nothing sent.
//
//   node scripts/newsletter/preview.mjs <issue.md> [--date YYYY-MM-DD] [--layout restrained|folder] [--people "Name=id,..."]
//   node scripts/newsletter/preview.mjs --watch <folder>      previews every new *.md version in the folder, once per md5
//
// Writes newsletter/previews/<date>-<md5 first 8>/ (Claude outputs, or --out <dir>): email.html, email.txt,
// 600-light.png, 600-dark.png, 390-light.png, 390-dark.png and type-audit.txt (every distinct text style at 600 and 390,
// light). The date comes from --date, else the YYYY-MM-DD in the file name. The layout is restrained unless --layout
// says otherwise (the design the owner approved and sent on 20 Dec 2026).
// Network: the email's own images (https://www.opengovt.uk/newsletter/..., MP pictures included) are served from this
// checkout's public/newsletter/ and never fetched from the site: a new image not yet deployed would otherwise be asked
// of www and its 404 cached for a year (vercel.json immutable header; T2 review, 20 Dec). One missing locally is
// answered 404 here and listed in type-audit.txt. Only Google's web fonts go out; everything else is blocked. No
// database, no Resend, no key is read.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createJiti } from 'jiti';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUTPUTS = '/Volumes/EDGE_SSD/opengovt-work/Claude outputs';
const args = process.argv.slice(2);
const opt = (n, d = null) => (args.includes(n) ? args[args.indexOf(n) + 1] : d);
const layout = opt('--layout', 'restrained');
if (layout !== 'restrained') { console.error(`--layout is restrained or left out (the folder layout is withdrawn, ENTRY 1574), not "${layout}".`); process.exit(1); }
const outBase = opt('--out', path.join(OUTPUTS, 'newsletter', 'previews'));
const people = (opt('--people', '') || '').split(',').map((x) => x.trim()).filter(Boolean).map((pair) => {
  const [name, id] = pair.split('=').map((s) => s.trim());
  if (!name || !/^\d+$/.test(id ?? '')) { console.error(`--people: "${pair}" is not Name=id.`); process.exit(1); }
  return { name, id: Number(id) };
});

const jiti = createJiti(import.meta.url, { alias: { '@': ROOT } });
const { parseIssue, emailFor, DEAD_TOKEN } = await jiti.import(path.join(ROOT, 'lib/newsletter-issue.ts'));

const FONTS = /^https:\/\/(fonts\.googleapis\.com|fonts\.gstatic\.com)\//;
const LOCAL = /^https:\/\/(www\.)?opengovt\.uk\/newsletter\/([^?#]+)/;
const PUBLIC_NL = path.join(ROOT, 'public', 'newsletter');
const TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', svg: 'image/svg+xml' };

export async function preview(file, { date = null, quiet = false } = {}) {
  const raw = fs.readFileSync(file, 'utf8');
  const md5 = crypto.createHash('md5').update(raw).digest('hex');
  const issueDate = date ?? path.basename(file).match(/\d{4}-\d{2}-\d{2}/)?.[0];
  if (!issueDate) throw new Error(`no date: give --date or put YYYY-MM-DD in the file name (${path.basename(file)})`);
  const dir = path.join(outBase, `${issueDate}-${md5.slice(0, 8)}`);
  fs.mkdirSync(dir, { recursive: true });
  const e = emailFor(parseIssue(raw), DEAD_TOKEN, '', issueDate, people, { layout: 'restrained' });
  const missingImages = new Set();
  fs.writeFileSync(path.join(dir, 'email.html'), e.html);
  fs.writeFileSync(path.join(dir, 'email.txt'), `Subject: ${e.subject}\n\n${e.text}`);
  const { chromium } = await import(path.join(ROOT, 'node_modules/playwright/index.mjs'));
  const browser = await chromium.launch();
  const audit = [`Preview of ${path.basename(file)} (md5 ${md5}), layout ${layout}, issue date ${issueDate}, made ${new Date().toISOString()}.`, `Subject: ${e.subject}`];
  try {
    for (const width of [600, 390]) for (const scheme of ['light', 'dark']) {
      const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: scheme });
      await page.route('**/*', (r) => {
        const u = r.request().url();
        if (u.startsWith('file:') || FONTS.test(u)) return r.continue();
        const m = u.match(LOCAL);
        if (!m) return r.abort();
        const f = path.resolve(PUBLIC_NL, decodeURIComponent(m[2]));
        if (!f.startsWith(PUBLIC_NL + path.sep) || !fs.existsSync(f)) { missingImages.add(u); return r.fulfill({ status: 404, body: '' }); }
        return r.fulfill({ status: 200, contentType: TYPES[path.extname(f).slice(1).toLowerCase()] ?? 'application/octet-stream', body: fs.readFileSync(f) });
      });
      await page.goto('file://' + path.join(dir, 'email.html'), { timeout: 60000 });
      await page.waitForTimeout(1200);
      await page.screenshot({ path: path.join(dir, `${width}-${scheme}.png`), fullPage: true });
      if (scheme === 'light') {
        const { styles, scroll } = await page.evaluate(() => {
          const m = new Map();
          for (const el of document.body.querySelectorAll('*')) {
            const own = [...el.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim()).map((n) => n.textContent.trim()).join(' ');
            if (!own) continue;
            const c = getComputedStyle(el);
            if (c.display === 'none' || c.visibility === 'hidden' || el.closest('[style*="display:none"]')) continue;
            const k = [c.fontFamily.split(',')[0].replace(/['"]/g, ''), c.fontSize, c.fontWeight, c.color, c.textTransform].join(' | ');
            const x = m.get(k) ?? { n: 0, samples: [] }; x.n++; if (x.samples.length < 3) x.samples.push(own.slice(0, 60)); m.set(k, x);
          }
          return { styles: [...m.entries()].sort((a, b) => parseFloat(b[0].split(' | ')[1]) - parseFloat(a[0].split(' | ')[1])), scroll: document.documentElement.scrollWidth - window.innerWidth };
        });
        audit.push('', `=== ${width}px (light): ${styles.length} distinct text styles; horizontal scroll ${scroll > 0 ? `${scroll}px (PROBLEM)` : 'none'} ===`, 'family | size | weight | colour | transform  (count) samples');
        for (const [k, x] of styles) audit.push(`${k}  (${x.n})`, ...x.samples.map((s) => `    ${s}`));
      }
      await page.close();
    }
  } finally { await browser.close(); }
  audit.splice(2, 0, missingImages.size ? `IMAGES MISSING from public/newsletter/ (shown blank; not deployed yet?): ${[...missingImages].join(', ')}` : 'Images: all served from public/newsletter/ in this checkout (none fetched from the site).');
  fs.writeFileSync(path.join(dir, 'type-audit.txt'), audit.join('\n') + '\n');
  if (missingImages.size) console.log(`WARNING: ${missingImages.size} image(s) not in public/newsletter/: ${[...missingImages].join(', ')}`);
  if (!quiet) console.log(`PREVIEW (nothing sent): ${path.basename(file)} md5 ${md5}, layout ${layout} -> ${dir}`);
  return { dir, md5 };
}

if (args.includes('--watch')) {
  // Polls the folder every 15 s; a file is previewed once per md5, and only after its size has been steady for one poll
  // (so a half-written file is never shown). Previews already on disk are not made again after a restart, and files last
  // changed before the watcher started are skipped (the folder holds every past issue).
  const folder = opt('--watch');
  const started = Date.now();
  const seen = new Map(); // file -> size at the last poll
  const done = new Set(fs.existsSync(outBase) ? fs.readdirSync(outBase) : []);
  console.log(`watching ${folder} for new issue versions (Ctrl-C to stop); previews in ${outBase}`);
  for (;;) {
    for (const f of fs.readdirSync(folder).filter((n) => /^opengovt-weekly-\d{4}-\d{2}-\d{2}.*\.md$/.test(n))) {
      const p = path.join(folder, f);
      const st = fs.statSync(p);
      if (st.mtimeMs < started) continue;
      const size = st.size;
      const steady = seen.get(p) === size; seen.set(p, size);
      if (!steady) continue;
      const date = f.match(/\d{4}-\d{2}-\d{2}/)[0];
      const md5 = crypto.createHash('md5').update(fs.readFileSync(p)).digest('hex');
      const key = `${date}-${md5.slice(0, 8)}`;
      if (done.has(key)) continue;
      done.add(key);
      try { await preview(p); } catch (err) { console.error(`${f}: preview failed: ${err.message}`); }
    }
    await new Promise((r) => setTimeout(r, 15000));
  }
} else {
  const file = args.find((a) => a.endsWith('.md'));
  if (!file) { console.error('Give the issue file (.md), or --watch <folder>.'); process.exit(1); }
  await preview(file, { date: opt('--date') });
}
