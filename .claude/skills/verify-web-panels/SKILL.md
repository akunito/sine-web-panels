---
name: verify-web-panels
description: Verify a sine-web-panels change in the real Zen browser (Linux: DESK/X13) — throwaway profile on Xvfb, Marionette chrome-context drive script, JSON + screenshot evidence. Use before calling any mod change done.
---

# Verify the mod in Zen

1. **Doctor + smoke** (from the worktree under test): `dev/zen-smoke`. It refuses with a reason when `zen-beta`, `Xvfb`, `python3` or a Sine-enabled Zen profile is missing. Exit 0 and `"pass": true` = the mod loaded, the seeded panel (`https://example.com/`) opened in a `webIsolated=` process with its button `active`, and on close its tab left the strip and the selection went back to the ordinary tab. A JS error at load shows as `"rail": false, "buttons": 0` plus the tail of `zen.log`.
2. **Drive the feature**: write the body of an async function to a file in the scratchpad. In scope: `w` (the browser window), `sleep(ms)`, `Services`. Return an object; `pass: false` or a throw fails the run. Then run `dev/zen-smoke --drive FILE.js`. The result is the `"drive"` key of the JSON, and the screenshot is `*-drive.png`. Example:
   ```js
   w.document.querySelector('.sine-web-panels-panel-button[data-item-id="panel-smoke"]').click();
   await sleep(1500);
   const tab = w.gBrowser.tabs.find(t => t.getAttribute("sine-web-panel-id") === "panel-smoke");
   return { pass: tab?.linkedBrowser.currentURI.spec.startsWith("https://example.com"), url: tab?.linkedBrowser.currentURI.spec };
   ```
3. **Evidence**: paste the JSON and look at the screenshots (Read the PNGs). For a bug fix, run the same drive script on the old tree too (`--tree` pointing at a `git worktree` of the base) and show it failing.
4. **Cleanup** is automatic: Zen quits, Xvfb is killed, and the profile is deleted unless `--keep` is given. `--keep` leaves the profile path on stderr; delete it after use.

Measured gotchas (Zen 1.22.1b, DESK):
- The rail re-renders its buttons on every change. Re-query a button after any action; never reuse one captured earlier.
- While a panel is open its tab is `gBrowser.selectedTab`. After it closes, `tab.hidden` still reads `false` but the tab is not drawn: use `tab.checkVisibility()`.
- A remote `<browser>` never fires `load` in the parent. Poll `linkedBrowser.currentURI` or use a progress listener.
- A lazily restored tab reports its saved URL in `currentURI` before it loads.
- Real input (hover, drag, wheel) needs `WebDriver:PerformActions`; `element.click()` covers buttons only.
- Restart and session tests: `browser.startup.page=3`, quit with `eAttemptQuit`. The profile `lock` symlink outlives the process.
- More notes, including Windows: memory `reference_zen_marionette_testing_w11.md`.
