# The push hook (owner approved 16 Nov 2026, COWORK-TO-T1 ENTRY 185)

`pre-push` runs the push checks from the code being pushed, never from whatever branch the checkout happens to be on:

1. It refuses a commit that is not built on origin/main (rebase first).
2. It checks the pushed commit out on its own into a temporary worktree. It clones `node_modules` and the turbopack cache from the fixed lent tree (APFS clones, instant) and copies `.env.local` from the main checkout (removed with the worktree). See ENTRY 976 below.
3. It runs that commit's own `scripts/checks/mobile-audit-prepush.mjs` inside the worktree: the layout lock, A16, then the check build (with the saved fetch-cache, ENTRY 167), the page checks, the rendered checks and, for class A, the visual comparison. Every script and setting comes from the pushed commit.

## ENTRY 976 (owner, 3 Dec 2026: "fix this once and for all")

**The lent tree.**
- `node_modules` always comes from `/Users/johnnybot/push-main-wt` (`PUSH_LEND_TREE` overrides it). That is a worktree of origin/main, installed once with `npm ci` from its own lockfile.
- It never comes from the checkout that happens to run the push. On 3 Dec the main checkout, on an old branch, lacked a package and a push failed its build.
- Before anything is copied, `scripts/checks/lockfile-match.mjs` checks that every package in the pushed commit's `package-lock.json` is installed at exactly that version. Optional and other-system packages may be absent.
- If they do not match, the push is refused with the fix: `cd /Users/johnnybot/push-main-wt && git checkout --detach origin/main && npm ci`. Do this only for an approved lockfile change.
- `.env.local` comes from the main checkout (`PUSH_ENV_FILE` overrides it).

**Classes.** `scripts/checks/push-class.mjs` works the class out from the diff; no flag alone decides it.
- **Class A** when any of these holds:
  - a changed file is a stylesheet, a font, `app/layout.tsx`, `app/components/**`, a Tailwind or PostCSS config, `next.config.*`, `vercel.json`, `middleware.*` or `proxy.ts`;
  - a changed line in `app/**/*.tsx` is JSX markup or sets `className`/`style`;
  - a commit says "Layout change approved";
  - the diff cannot be read.
- **Class B** otherwise.
- **What runs.** Class B runs the build, page checks, journeys, sitemap dates, hub coverage and QA1. It skips the visual compare and the mobile rules, which run every night against what is live (daily QA 05:17 `visual-compare.mjs --nightly`, mobile rules 02:30) and report in STATUS. Class A runs everything.
- **Asking for a class.** `PUSH_CLASS=A` or `PUSH_FULL=1` asks for A. `PUSH_CLASS=B` is refused when the diff says A.
- **Checking first.** To see the class without pushing: `node scripts/checks/push-class.mjs origin/main HEAD`.

**Time limits.**
- Each step runs in its own process group with a limit of about twice its 3 Dec time:

  | Step | Limit |
  |---|---|
  | build | 12 min |
  | page checks | 10 min |
  | journeys | 4 min |
  | sitemap dates | 3 min |
  | hub coverage | 3 min |
  | QA1 | 15 min |
  | visual compare | 25 min |
  | mobile rules | 20 min |
  | fast lane rendered checks | 10 min |

- **On a timeout.** Only that step's group is stopped (TERM, then KILL after 10 s), and the push is refused naming the step. The server is stopped and the temporary folder removed.
- **On a stopped hook.** A Ctrl-C or TERM to the hook does the same for the running step's group and the server's, then exits 1. Nothing is left behind.
- **Progress lines.** The start and end of every step is one `T1 PUSH CHECKS <hash>: <step> ...` line in STATUS.md, and STATE-T1.md is rewritten.
- **Test settings.** `PUSH_STATUS_FILE`, `PUSH_STATE_FILE` (empty turns either off) and `PUSH_LIMIT_SCALE`.

**Testing a hook change without pushing.** Run the hook by hand with git's input:

```sh
printf 'refs/heads/x %s refs/heads/t1-hooktest 0000000000000000000000000000000000000000\n' "$(git rev-parse HEAD)" | sh scripts/git-hooks/pre-push origin test
```

`PUSH_CHECKS_DRY=1` stops before the build (once the pushed commit has this branch's mobile-audit-prepush.mjs).

## The fast lane (owner approved, Cowork ENTRY 404)

After the layout lock and A16 (which always run), `mobile-audit-prepush.mjs` asks `scripts/checks/fast-lane.mjs` whether every file the push changes against origin/main is on the fast lane list (share image routes, the share image helpers when only share image routes import them at any depth, share image assets, images named nowhere in `app/`, `lib/` or a `.css` file, newsletter issues, `lib/council-byelections.ts`, `public/robots.txt`, and no "Layout change approved" in any commit message of the push). The rule is in `Claude outputs/audit/fastlane-404/RULE.md`.

- `FAST LANE: <n> files (<kinds>)`: the build, then only the sample share images (200, image/png, 1200 x 630), the sample pages (200, og:image and twitter:image) and A2 and A3 on those pages. When a helper, asset or font changes, one page of every share image kind is sampled.
- `FULL: <reason>`: exactly the checks above, unchanged. `PUSH_FULL=1` forces it.

Either way it writes `push-lane-<hash>.txt` (one line for STATUS) and `push-lane-<hash>.json` (the samples) in the push check log folder and prints the path. To see the decision without pushing: `node scripts/checks/fast-lane.mjs --base origin/main --head <hash>`; the rule's tests: `node --test scripts/checks/fast-lane.test.mjs`.

After a fast lane push, run the skipped checks against the live site from a worktree of the pushed commit, straight after the push (it keeps before pictures while the deploy builds, waits for Vercel's Ready, then checks at one page a second):

```sh
node scripts/checks/fast-lane-after.mjs --sha <pushed hash>
```

Exit 0 clean; 2 a hard failure (a page or image not 200, a reader journey, A2/A3 on the sample pages): revert the push at once; 3 visual differences or checks not on the hard list: read the report first; 4 could not check. It never reverts by itself. Keep PUSH.lock until it has finished (RULE.md section 7 point 6).

The installed hook (`~/opengovt-backup/git-hooks/pre-push`) needs no change for the fast lane: it already runs the pushed commit's own `mobile-audit-prepush.mjs`.

## Installing it (a repository setting, not a file in any branch)

So that switching the checkout's branch can never change the hook, keep it outside the checkout:

```sh
mkdir -p ~/opengovt-backup/git-hooks
git show origin/main:scripts/git-hooks/pre-push > ~/opengovt-backup/git-hooks/pre-push
chmod +x ~/opengovt-backup/git-hooks/pre-push
git config core.hooksPath ~/opengovt-backup/git-hooks
```

Repeat the `git show` line when this file changes on main.

## The nightly mobile rules run (MOB-RULES, Cowork ENTRY 260 and 283)

`scripts/checks/mobile-rules-nightly.sh` checks every page type of a local build of origin/main at 02:30 London (report only), skipping Sunday mornings while the weekly sweep runs. It writes `Claude outputs/audit/mobile-rules-nightly/<date>.md` and one STATUS line, holds `PUSH.lock` while it runs (waiting up to 60 minutes for a push to finish, else it skips that night), and builds in its own worktree like the push checks.

Like the hook, it is started from outside the checkout and always runs origin/main's copy:

```sh
mkdir -p ~/opengovt-backup/mobile-rules-nightly
cat > ~/opengovt-backup/mobile-rules-nightly/run.sh <<'SH'
#!/bin/bash
cd /Users/johnnybot/peoples-chamber-frontend || exit 1
git fetch -q origin main || exit 1
git show origin/main:scripts/checks/mobile-rules-nightly.sh > ~/opengovt-backup/mobile-rules-nightly/current.sh || exit 1
exec bash ~/opengovt-backup/mobile-rules-nightly/current.sh
SH
chmod +x ~/opengovt-backup/mobile-rules-nightly/run.sh
```

and a launchd job, `~/Library/LaunchAgents/uk.opengovt.mobile-rules-nightly.plist`, running `/bin/zsh -lc ~/opengovt-backup/mobile-rules-nightly/run.sh` at Hour 2, Minute 30 (the Mac's clock is London time), with its output in `~/opengovt-backup/mobile-rules-nightly/launchd.log`; load it with `launchctl load ~/Library/LaunchAgents/uk.opengovt.mobile-rules-nightly.plist`.
