// ENTRY 976 1(a) (owner, 3 Dec 2026): the push hook lends node_modules from one fixed tree (push-main-wt, installed once with
// npm ci from main's lockfile) instead of whatever checkout runs the push. This checks that the tree fits the commit being pushed:
// every package the commit's package-lock.json lists must be installed at exactly that version, except optional packages and
// packages for another system (os, cpu), which npm leaves out (T2: 114 such entries on this Mac). Nothing is installed here.
//   node scripts/checks/lockfile-match.mjs <commit's package-lock.json> <tree's node_modules/.package-lock.json>
// Exit 0: the tree fits; 1: it does not (the differences are printed, at most 20); 2: a file could not be read.
import fs from 'fs';

export function lockMismatches(lock, installed) {
  const want = lock.packages ?? {}, have = installed.packages ?? {};
  const out = [];
  let checked = 0, leftOut = 0;
  for (const [key, entry] of Object.entries(want)) {
    if (key === '' || !key.startsWith('node_modules/')) continue; // the project itself, and workspace links
    const got = have[key];
    if (!got) {
      if (entry.optional || entry.devOptional || entry.os || entry.cpu) { leftOut++; continue; }
      out.push(`${key}: ${entry.version} in the lockfile, not installed`);
      continue;
    }
    checked++;
    if (got.version !== entry.version) out.push(`${key}: ${entry.version} in the lockfile, ${got.version} installed`);
  }
  return { mismatches: out, checked, leftOut };
}

// Run directly: compared by real path, since the hook's temporary folder is /var/... on the command line but /private/var/...
// to Node (on 3 Dec the check skipped itself in the hook's dry run and printed nothing).
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(new URL(import.meta.url).pathname)) {
  const [lockFile, installedFile] = process.argv.slice(2);
  let lock, installed;
  try { lock = JSON.parse(fs.readFileSync(lockFile, 'utf8')); installed = JSON.parse(fs.readFileSync(installedFile, 'utf8')); }
  catch (e) { console.error(`lockfile match: could not read the files (${e.message})`); process.exit(2); }
  const r = lockMismatches(lock, installed);
  if (r.mismatches.length) {
    console.error(`lockfile match: the lent node_modules does not fit this commit (${r.mismatches.length} differences):`);
    for (const m of r.mismatches.slice(0, 20)) console.error(`  ${m}`);
    process.exit(1);
  }
  console.log(`lockfile match: ${r.checked} packages at the lockfile's versions (${r.leftOut} optional or other-system packages not installed, as npm does)`);
}
