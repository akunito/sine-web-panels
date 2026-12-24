---
name: verify-web-panels
description: Verify a sine-web-panels change in the real Zen browser (Linux: DESK/X13) — throwaway profile on Xvfb, Marionette chrome-context drive script, JSON + screenshot evidence. Use before calling any mod change done.
---

# Verify the mod in Zen

1. **Doctor + smoke** (from the worktree under test): `dev/zen-smoke`. Exit 0 = pass, 1 = the mod failed, 2 = cannot run (no Zen, Xvfb, python3 or Sine-enabled profile, no browser window over Marionette, or example.com did not load; the reason is on stderr). When example.com does not load, the checks that do not need the page (rail, button and its `active` state, panel tab, address, geometry) are still judged and any failure among them is a 1. A server that never answers can end in a 1 with "still loading after 20 s (network?)". Report a 2 as NOT RUN. Pass = the mod loaded, the seeded panel (`https://example.com/`) opened in a `webIsolated=` process with its button `active`, its page is inside the window, on the rail's side and does not intersect the rail (`"geometry"`: the rects, in chrome CSS px), and on close its tab left the strip and the selection went back to the ordinary tab. `"failures"` names every check that failed; `"pass": false` with an empty list is the page that did not load. A JS error at load shows as `"rail": false, "buttons": 0` plus the tail of `zen.log`.
2. **Drive the feature**: write the body of an async function to a file in the scratchpad. In scope: `w` (the browser window), `sleep(ms)`, `Services`. Return `{ pass: true|false, … }`; `pass: false` or a throw fails the run, and the script has 90 s (over it the run is red and says `TIMEOUT`, which is no verdict on the mod). Then run `dev/zen-smoke --drive FILE.js`. The result is the `"drive"` key of the JSON, and the screenshot is `*-drive.png`. Example:
   ```js
   w.document.querySelector('.sine-web-panels-panel-button[data-item-id="panel-smoke"]').click();
   await sleep(1500);
   const tab = w.gBrowser.tabs.find(t => t.getAttribute("sine-web-panel-id") === "panel-smoke");
   return { pass: tab?.linkedBrowser.currentURI.spec.startsWith("https://example.com"), url: tab?.linkedBrowser.currentURI.spec };
   ```
   A drive worth keeping goes in `dev/drives/NAME.js`: `dev/gate --full` runs the base smoke and every drive there, each in its own Zen (3 at once) with its own evidence dir, and fails a drive that returns no boolean `pass`.
   **As a user** (the project's rule for anything a user can trigger): put the line `// needs: sway` in the drive. Zen then runs on Wayland in its own headless sway (own runtime dir, no session bus, so nothing of the live session is in reach) and the drive types through `wtype`, started with `Subprocess`. Model: `dev/drives/finder-sign-in.js`.
3. **Another Zen**: `ZEN_BIN=/nix/store/…-zen-beta-<version>/bin/zen-beta dev/zen-smoke` (or `dev/gate --full`) runs that binary, so an old and a new version can be compared on one tree. `dev/zen-smoke --version` prints the version it would run.
4. **Evidence**: paste the JSON and look at the screenshots (Read the PNGs). For a bug fix, run the same drive script on the old tree too (`--tree` pointing at a `git worktree` of the base) and show it failing.
5. **Cleanup** is automatic: Zen quits, Xvfb is killed, and the profile is deleted unless `--keep` is given. `--keep` leaves the profile path on stderr; delete it after use.

Measured gotchas (Zen 1.22.1b, DESK, unless a line says otherwise):
- `wtype` in the headless sway (2026-12-24): begin with `-s 200`, without a pause the first keys are lost; its keymap is made up, so `event.code` is wrong and a shortcut the mod reads by `code` goes in through `nsITextInputProcessor`; Zen 1.27.1b loses keys around a full-width character, use `commitCompositionWith`. Compare the input's value before pressing Enter.
- Firefox fetches its own lists from `*.mozilla.net` at any moment: leave them out when a drive counts requests.
- Zen 1.27.1b ignores `-remote-allow-system-access` and wants `MOZ_REMOTE_ALLOW_SYSTEM_ACCESS=1` in the environment (2026-12-23); the smoke sets both.
- Zen 1.27.1b lays the open panel out against the window, 1.22.1b against the page card: the same mod code put the panel beside the rail on 1.22.1b and over it on 1.27.1b (2026-12-23). Every other smoke check passed, so for anything visual assert rects.
- `currentURI` and `remoteType` name the intended site even when the panel shows Firefox's error page; `browsingContext.currentWindowGlobal.documentURI` is `about:neterror?…` then (Zen 1.27.1b, dead proxy, 2026-12-23).
- The rail re-renders its buttons on every change. Re-query a button after any action; never reuse one captured earlier.
- While a panel is open its tab is `gBrowser.selectedTab`. After it closes, `tab.hidden` still reads `false` but the tab is not drawn: use `tab.checkVisibility()`.
- A remote `<browser>` never fires `load` in the parent. Poll `linkedBrowser.currentURI` or use a progress listener.
- A lazily restored tab reports its saved URL in `currentURI` before it loads.
- Real input (hover, drag, wheel) needs `WebDriver:PerformActions`; `element.click()` covers buttons only.
- Restart and session tests: `browser.startup.page=3`, quit with `eAttemptQuit`. The profile `lock` symlink outlives the process.
- More notes, including Windows: memory `reference_zen_marionette_testing_w11.md`.
