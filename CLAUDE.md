# sine-web-panels — Zen browser Sine mod (Web Panels + Tidy Pinned Folders)

Plain ES-module chrome scripts, no build, no dependencies. Ships from **upstream** `dehyde/sine-web-panels` `main` (Diego is co-maintainer; the dotfiles flake pins an upstream rev). Plane project: ZEN.

## Gate
`dev/gate` (fast, ~2 s: package validation, `node --test`, SECURITY.md sink check, tests-with-change, `git diff --check`, gate self-test) runs in the pre-push hook. `dev/gate --full` adds the real Zen smoke (~8 s, DESK/X13 only). Not enabled by default: setup once per clone with `git config core.hooksPath .githooks`, or per push `git -c core.hooksPath=.githooks push …`.

## Branches: methodology never goes upstream
- Our fork's `main` (origin) = upstream `main` + methodology-only commits (`CLAUDE.md`, `.claude/`, `.githooks/`, `dev/`). Never commit mod files there directly; sync with `git merge upstream/main` (never rebase/force-push main).
- Work in a worktree on a branch off `main`. For the upstream PR: `git rebase --onto upstream/main main <branch>`, then push it to `upstream`. The pre-push hook refuses methodology files on any ref except origin `main`, `methodology/*`, `wip/*`.
- No CONTRIBUTING.md upstream. PR text: short, plain, in Diego's own words; he reads it before it is posted (`~/.claude/projects/-home-akunito--dotfiles/memory/feedback_upstream_pr_process.md`).

## Rules the gate does not cover
- Untestable behaviour means pulling a pure function out of the class (`clampWebPanelWidth` is the model); the fake chrome window is `scripts/tests/helpers/chrome-window.mjs`.
- Zen internals the mod depends on (`deck-selected`, `hideTab`, `gZenWorkspaces`) change without notice: verify on the real browser, not only in the fake window.

## Verify on the real surface
`dev/zen-smoke` loads the working tree's mod into a throwaway Zen profile on Xvfb (only the real profile's `chrome/` is copied), drives it over Marionette, prints JSON evidence and two screenshots, then deletes the profile. `"pass": true` = rail rendered, panel opened on its own site in a `webIsolated=` process, closed back out of the tab strip. For a feature, write a drive script and run `dev/zen-smoke --drive check.js` (details: `.claude/skills/verify-web-panels/SKILL.md`). Evidence to report: the JSON, the screenshot paths, and the same run failing before the fix when that is possible. DESK_W11 cannot run it (WSL is NAT): see memory `reference_zen_marionette_testing_w11.md`.
