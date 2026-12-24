# sine-web-panels — Zen browser Sine mod (Web Panels + Tidy Pinned Folders)

Plain ES-module chrome scripts, no build, no dependencies. Ships from **upstream** `dehyde/sine-web-panels` `main` (Diego is co-maintainer; the dotfiles flake pins an upstream rev). Plane project: ZEN.

## Gate
Exit 0 green, 1 red, 2 cannot run with the reason (never green; the pre-push hook refuses it too).
- `dev/gate`, ~9 s: package validation, `node --test` (a skipped or todo test is red), SECURITY.md sink tripwire, tests-with-change, `git diff --check`, gate self-test.
- `dev/gate --full`, DESK/X13 only (51 s on X13, 2026-12-23): adds the real Zen, `dev/zen-smoke` alone and once per `dev/drives/*.js`, 3 at a time. `--tree DIR` judges another worktree with this gate; `ZEN_BIN` picks another Zen.
- **After a Zen bump run `dev/gate --full` first**, before any other work. `dev/zen-versions` lists the versions it passed on; when the Zen here is not among them, the gate's last line carries a WARNING. After a green run record it with `dev/gate --full --record-zen` (this working tree only, no `--range`, no `GATE_NO_TEST`) and commit the file.
- The pre-push hook (`dev/pre-push-policy`: ref policy, then the fast tier on each pushed commit) is opt-in per clone: `dev/install-hook` puts it in the clone's common hooks dir so it runs whatever branch is checked out. Re-run it after the policy changes: it replaces an older hook of ours and refuses a foreign one. Without an `upstream/main` ref the hook refuses every ref except origin `main` and `methodology/*`.

## Branches: methodology never goes upstream
- Our fork's `main` (origin) = upstream `main` + methodology-only commits (`CLAUDE.md`, `.claude/`, `dev/`). Mod changes never land there; sync with `git merge upstream/main` (never rebase or force-push main).
- Work in a worktree on a branch off `origin/main`, gate it (`dev/gate`), then build the PR branch and check it:
  `git fetch --multiple origin upstream && git rebase --onto upstream/main origin/main <branch>`
  `git diff --name-only upstream/main <branch> -- CLAUDE.md .claude .githooks dev` must print nothing.
- The PR head is always that rebased branch pushed to `upstream` (Diego is co-maintainer). Never open a PR from `main` or `methodology/*`, and never use GitHub's "Contribute" or "Sync fork → Discard commits" buttons on the fork.
- No CONTRIBUTING.md upstream. PR text: short, plain, in Diego's own words; he reads it before it is posted (`~/.claude/projects/-home-akunito--dotfiles/memory/feedback_upstream_pr_process.md`).

## Orchestration
- Workers and audits run on Opus: this repo is outside the Sonnet scope.
- One worktree and branch per part. The plan (each part's files, acceptance command and state) is a file in the project memory's `archive/`, never in this repo: the fork is public, and a plan names unreleased defects and private matters.
- The author of a part never audits it. An audit finding counts once it is confirmed in the code.
- Diego approves the PR text before it is posted.
- Never touch the running Zen or its profile: tests use `dev/zen-smoke`'s throwaway one.

## Rules the gate does not cover
- Untestable behaviour means pulling a pure function out of the class (`clampWebPanelWidth` is the model); the fake chrome window is `scripts/tests/helpers/chrome-window.mjs`.
- Zen internals the mod depends on (`deck-selected`, `hideTab`, `gZenWorkspaces`) change without notice: verify on the real browser, not only in the fake window.

## Verify on the real surface
**Rule (Diego, 2026-12-24): every change a user can see or trigger is tried in the real Zen the way a user does it, before it is pushed.** Real keys and clicks, in a headless sway of its own, never on his session; unit tests and calls into the mod do not count for this. The same run must fail on the code before the change. A drive with the line `// needs: sway` gets that surface, with `wtype` for the keyboard (`dev/drives/finder-sign-in.js` is the model).

`dev/zen-smoke` (~7 s) loads the working tree's mod into a throwaway Zen profile on Xvfb (only the real profile's `chrome/` is copied), drives it over Marionette, prints JSON evidence and two screenshots, then deletes the profile. `"pass": true` = rail rendered, panel opened on its own site in a `webIsolated=` process, beside the rail and inside the window, closed back out of the tab strip. For a feature, write a drive script and run `dev/zen-smoke --drive check.js`; keep it in `dev/drives/` when it guards something that can break again (details: `.claude/skills/verify-web-panels/SKILL.md`). Evidence to report: the JSON, the screenshot paths, and the same run failing before the fix when that is possible. DESK_W11 cannot run it (WSL is NAT): see memory `reference_zen_marionette_testing_w11.md`.
