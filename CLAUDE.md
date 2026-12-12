# sine-web-panels — Zen browser Sine mod (Web Panels + Tidy Pinned Folders)

Plain ES-module chrome scripts, no build, no dependencies. Ships from **upstream** `dehyde/sine-web-panels` `main` (Diego is co-maintainer; the dotfiles flake pins an upstream rev). Plane project: ZEN.

## Gate
`dev/gate` (fast, ~3 s: package validation, `node --test`, SECURITY.md sink tripwire, tests-with-change, `git diff --check`, gate self-test). `dev/gate --full` adds the real Zen smoke (~10 s, DESK/X13 only). The pre-push hook (`dev/pre-push-policy`: ref policy, then `dev/gate` on each pushed commit) is opt-in per clone: `dev/install-hook` puts it in the clone's common hooks dir so it runs whatever branch is checked out. Re-run it after the policy changes.

## Branches: methodology never goes upstream
- Our fork's `main` (origin) = upstream `main` + methodology-only commits (`CLAUDE.md`, `.claude/`, `dev/`). Mod changes never land there; sync with `git merge upstream/main` (never rebase or force-push main).
- Work in a worktree on a branch off `origin/main`, gate it (`dev/gate`), then build the PR branch and check it:
  `git fetch --multiple origin upstream && git rebase --onto upstream/main origin/main <branch>`
  `git diff --name-only upstream/main <branch> -- CLAUDE.md .claude .githooks dev` must print nothing.
- The PR head is always that rebased branch pushed to `upstream` (Diego is co-maintainer). Never open a PR from `main` or `methodology/*`, and never use GitHub's "Contribute" or "Sync fork → Discard commits" buttons on the fork.
- No CONTRIBUTING.md upstream. PR text: short, plain, in Diego's own words; he reads it before it is posted (`~/.claude/projects/-home-akunito--dotfiles/memory/feedback_upstream_pr_process.md`).

## Rules the gate does not cover
- Untestable behaviour means pulling a pure function out of the class (`clampWebPanelWidth` is the model); the fake chrome window is `scripts/tests/helpers/chrome-window.mjs`.
- Zen internals the mod depends on (`deck-selected`, `hideTab`, `gZenWorkspaces`) change without notice: verify on the real browser, not only in the fake window.

## Verify on the real surface
`dev/zen-smoke` loads the working tree's mod into a throwaway Zen profile on Xvfb (only the real profile's `chrome/` is copied), drives it over Marionette, prints JSON evidence and two screenshots, then deletes the profile. `"pass": true` = rail rendered, panel opened on its own site in a `webIsolated=` process, closed back out of the tab strip. For a feature, write a drive script and run `dev/zen-smoke --drive check.js` (details: `.claude/skills/verify-web-panels/SKILL.md`). Evidence to report: the JSON, the screenshot paths, and the same run failing before the fix when that is possible. DESK_W11 cannot run it (WSL is NAT): see memory `reference_zen_marionette_testing_w11.md`.
