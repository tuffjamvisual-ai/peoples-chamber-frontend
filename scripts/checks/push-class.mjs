// ENTRY 976 2 (owner, 3 Dec 2026): proportionate push checks. A push is class A (layout) or class B (no layout change), worked
// out here from the diff itself, never from a flag alone (T2). Class B runs the build, page checks, journeys, sitemap dates, hub
// coverage and QA1, and skips the visual compare and the mobile rules, which run every night against the live site instead.
// Class A keeps every check. A push is class A when any of these holds (T2's list, PLAN-976):
//   - a changed file is a stylesheet (.css, .scss), a font (.woff, .woff2, .ttf, .otf, or anything under public/fonts/),
//     app/layout.tsx, anything under app/components/, a Tailwind or PostCSS config, next.config.*, vercel.json, middleware.* or proxy.ts;
//   - a changed or removed line of any app/**/*.tsx or app/**/*.jsx file is JSX markup (an element tag) or sets className or style;
//   - a changed file is one of the lib/ scripts that change the page in the browser, or a changed line of any app/ or lib/ .ts or
//     .tsx file uses document., classList or .style. (T2);
//   - a commit message of the push signs off "Layout change approved" (not quoted, not after "awaiting" or "until");
//   - the diff cannot be read (then A, never B).
// PUSH_CLASS=A asks for the full set. PUSH_CLASS=B is only a request: it is refused (the push is stopped) when the diff says A.
//   node scripts/checks/push-class.mjs <base> <head>   prints the class and why, exit 0 (for a look without pushing)
import fs from 'fs';
import { execFileSync } from 'child_process';

const git = (...a) => execFileSync('git', a, { encoding: 'utf8', maxBuffer: 1 << 26 });
const FILE_RULES = [
  [/\.(css|scss)$/i, 'a stylesheet'],
  [/\.(woff2?|ttf|otf)$/i, 'a font file'],
  [/^public\/fonts\//, 'a font file'],
  [/^app\/layout\.tsx$/, 'the root layout'],
  [/^app\/components\//, 'a shared component'],
  [/^(tailwind|postcss)\.config\.[cm]?[jt]s$/, 'the CSS build config'],
  [/^next\.config\.[cm]?[jt]s$/, 'next.config'],
  [/^vercel\.json$/, 'vercel.json'],
  [/^(middleware|proxy)\.[jt]s$/, 'the request proxy'],
  // T2 on a8309781: lib/ scripts that run in the page and change it without JSX.
  [/^lib\/(phone-enhance|cookie-consent|search-note|use-page-path)\.tsx?$/, 'a script that changes the page in the browser'],
  [/^lib\/search\/use-list-nav\.tsx?$/, 'a script that changes the page in the browser'],
];
// A diff line that is JSX markup: an element tag opening or closing (<div, </div, <Link, <>, </>), or className= / style=.
const MARKUP = /<\/?[A-Za-z][\w.:-]*[\s>/]|<\/?>|\bclassName\s*=|\bstyle\s*=\s*\{/;
// T2 on a8309781: a diff line in any app/ or lib/ .ts/.tsx file that changes the page from script (document., classList, .style.).
const DOM = /\bdocument\.|\bclassList\b|\.style\./;

// The owner's sign-off "Layout change approved" anywhere in a message (it often sits mid-line, as in ef27fe2b and 6a6d4767,
// T2), except where it is quoted (a mention, as in a8309781) or follows "awaiting" or "until" (still to come, as in 98f432ee).
export function signOffs(messages) {
  let n = 0;
  for (const m of String(messages).matchAll(/Layout change approved/g)) {
    const before = messages.slice(Math.max(0, m.index - 40), m.index);
    if (/["'\u2018\u201c`]\s*$/.test(before)) continue;
    if (/\b(awaiting|until)\b[^.;\n]*$/i.test(before)) continue;
    n++;
  }
  return n;
}

export function classify({ base, head }) {
  const reasons = [];
  let files;
  try { files = git('diff', '--name-only', `${base}..${head}`).split('\n').filter(Boolean); }
  catch (e) { return { cls: 'A', reasons: [`the diff could not be read (${String(e.message).split('\n')[0]})`], files: [] }; }
  for (const f of files) for (const [re, what] of FILE_RULES) if (re.test(f)) { reasons.push(`${f}: ${what}`); break; }
  for (const f of files.filter((x) => /^(app|lib)\/.*\.(tsx?|jsx)$/.test(x))) {
    let diff;
    try { diff = git('diff', '-U0', `${base}..${head}`, '--', f); } catch { reasons.push(`${f}: its diff could not be read`); continue; }
    const lines = diff.split('\n').filter((l) => /^[+-]/.test(l) && !/^(\+\+\+|---) /.test(l)).map((l) => l.slice(1));
    const markup = /^app\/.*\.(tsx|jsx)$/.test(f) ? lines.filter((l) => MARKUP.test(l)) : [];
    const dom = lines.filter((l) => DOM.test(l));
    if (markup.length) reasons.push(`${f}: ${markup.length} markup line(s), e.g. ${markup[0].slice(0, 100).trim()}`);
    if (dom.length) reasons.push(`${f}: ${dom.length} line(s) changing the page from script, e.g. ${dom[0].slice(0, 100).trim()}`);
  }
  try {
    if (signOffs(git('log', '--format=%B', `${base}..${head}`))) reasons.push('a commit says "Layout change approved"');
  } catch { reasons.push('the commit messages could not be read'); }
  return { cls: reasons.length ? 'A' : 'B', reasons, files };
}

// The class the checks run at, with a hand request: A is always allowed; B only when the diff says B.
export function decide(found, asked = '') {
  const want = String(asked || '').toUpperCase();
  if (want === 'A') return { cls: 'A', note: 'PUSH_CLASS=A: the full set asked for' };
  if (want === 'B' && found.cls === 'A') return { refuse: `PUSH_CLASS=B refused: the diff makes this push class A (${found.reasons.join('; ')})` };
  return { cls: found.cls, note: found.cls === 'B' ? 'class B: no stylesheet, font, shared layout, config or markup change' : `class A: ${found.reasons.join('; ')}` };
}

// Run directly: compared by real path, since the hook's temporary folder is /var/... on the command line but /private/var/...
// to Node (on 3 Dec the check skipped itself in the hook's dry run and printed nothing).
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(new URL(import.meta.url).pathname)) {
  const [base, head] = process.argv.slice(2);
  const r = classify({ base: base || 'origin/main', head: head || 'HEAD' });
  console.log(`push class ${r.cls} (${r.files.length} files)${r.reasons.length ? `:\n  ${r.reasons.join('\n  ')}` : ''}`);
}
