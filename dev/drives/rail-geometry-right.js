// ZEN-25: an open panel must sit beside the rail, never under it. This half: rail on the right.
//   dev/zen-smoke --tree DIR --drive dev/drives/rail-geometry-right.js
// Docked/peeked, plus wide saved width, window resize, side switch, drag, keyboard open, finder,
// themes and content fullscreen. Every step asserts real rects.
// rail-geometry-left.js and rail-geometry-right.js differ only in the side named here and in SIDE
// (each drive runs alone, there is no import): change both.
const SIDE = "right", OTHER = SIDE === "left" ? "right" : "left";
const d = w.document, root = d.documentElement, q = s => d.querySelector(s);
const prefs = Services.prefs;
const fails = [], steps = [], started = w.performance.now();
const rect = e => {
  if (!e) return null;
  const r = e.getBoundingClientRect();
  return [r.left, r.top, r.right, r.bottom].map(v => Math.round(v * 10) / 10);
};
const near = (a, b, tolerance = 1) => Math.abs(a - b) <= tolerance;
const same = (a, b) => !!a && !!b && a.every((v, i) => near(v, b[i]));
const mod = () => q("#sine-web-panels-root");
const rail = () => q("#sine-web-panels-rail");
const page = () => q("#zen-appcontent-wrapper");
const frame = () => q(".sine-web-panels-overlay .browserContainer");
// The rail re-renders its buttons on every change: always re-query.
const button = () => q('.sine-web-panels-panel-button[data-item-id="panel-smoke"]');
const isOpen = () => mod().hasAttribute("open");
const expect = (step, ok, what, seen) => {
  if (!ok) fails.push(`${step}: ${what}${seen === undefined ? "" : ` (${JSON.stringify(seen)})`}`);
};

// Settled = the measured boxes repeat over four samples and no transition attribute is left.
const settle = async () => {
  let last = "", repeats = 0;
  for (let i = 0; i < 60; i++) {
    await sleep(50);
    const now = JSON.stringify([rect(rail()), rect(frame()), rect(page()), w.innerWidth]);
    const busy = ["opening", "closing", "switching", "resizing"].some(a => mod().hasAttribute(a));
    repeats = now === last && !busy ? repeats + 1 : 0;
    last = now;
    if (repeats === 4) return;
  }
  throw new Error("layout never settled: " + last);
};

const until = async (what, ready) => {
  for (let i = 0; i < 100; i++) { if (ready()) return; await sleep(30); }
  throw new Error("never happened: " + what);
};
// For "nothing moves": samples a box from before an action until 300ms after it settled, so a
// late move and one that comes back both show. Returns the first box that differed, or null.
const watch = async (box, action) => {
  const before = box();
  let moved = null;
  const sample = () => { const now = box(); if (!moved && !same(before, now)) moved = now ?? "gone"; };
  const timer = w.setInterval(sample, 15);
  try { await action(); await sleep(300); sample(); } finally { w.clearInterval(timer); }
  return moved;
};

// The setters below return at once when there is nothing to change: whatever changed the layout
// last has settled already.
const setOpen = async open => {
  if (isOpen() === open) return;
  button().click();
  await settle();
  if (isOpen() !== open) throw new Error("panel did not " + (open ? "open" : "close"));
};
const setCollapsed = async collapsed => {
  if (mod().hasAttribute("collapsed") === collapsed) return;
  q("#sine-web-panels-toggle").click();
  await settle();
};
const peek = async () => {
  const edge = q("#sine-web-panels-edge"), r = edge.getBoundingClientRect();
  edge.dispatchEvent(new w.PointerEvent("pointerenter", { clientX: r.left + 2, clientY: 300 }));
  await until("rail peeking", () => mod().hasAttribute("peeking"));
  await settle();
};
const setSide = async side => {
  if (mod().getAttribute("side") === side) return;
  const before = rect(page());
  // The rail takes the side Zen's own sidebar is not on, and the page moves with both.
  prefs.setBoolPref("zen.tabs.vertical.right-side", side === "left");
  await until(`rail on the ${side}`, () => mod().getAttribute("side") === side && !same(before, rect(page())));
  await settle();
};
const resizeWindow = async (width, height) => {
  // resizeTo sets the outer size; the inner one came out ~10px smaller on Xvfb.
  w.resizeTo(width, height);
  await until(`window ${width} wide`, () => near(w.innerWidth, width, 16));
  await settle();
};
const setWidth = async width => {
  prefs.setStringPref("sine.web-panels.width", String(width));
  w.dispatchEvent(new w.Event("resize"));
  if (isOpen()) await settle();
};
const key = (code, extra = {}) =>
  root.dispatchEvent(new w.KeyboardEvent("keydown", { code, bubbles: true, cancelable: true, ctrlKey: true, altKey: true, ...extra }));
const alpha = color => {
  if (color === "transparent") return 0;
  const slash = /\/\s*([\d.]+)\s*\)/.exec(color) ?? /^rgba\([^,]+,[^,]+,[^,]+,\s*([\d.]+)\)/.exec(color);
  return slash ? Number(slash[1]) : 1;
};

// The whole contract, for whatever state the window is in right now.
const check = step => {
  const side = mod().getAttribute("side"), left = side === "left";
  const [r, p, c] = [rect(rail()), rect(frame()), rect(page())];
  const card = rect(q("#tabbrowser-tabpanels"));
  const nav = rect(q(".sine-web-panels-overlay .sine-web-panels-nav-button:not([hidden])"));
  const grip = rect(q("#sine-web-panels-resizer"));
  const win = [w.innerWidth, w.innerHeight].map(Math.round);
  const e = { step, side, rail: r, panel: p, nav, resizer: grip, page: c, win };
  steps.push(e);
  if (!r || !p || !nav || !grip) { expect(step, false, "missing element", e); return e; }
  const gap = left ? p[0] - r[2] : r[0] - p[2];
  // Zen insets the page's card from the wrapper by its own element separation, on that edge only
  // when nothing of Zen's is there. The mod adds 6px to it.
  e.gap = Math.round(gap * 10) / 10;
  const wanted = 6 + (left ? card[0] - c[0] : c[2] - card[2]);
  expect(step, left ? near(r[0], 6) : near(r[2], win[0] - 6), "rail not at its own edge", r);
  expect(step, gap > 0, "panel intersects the rail or is on the wrong side", { rail: r, panel: p });
  expect(step, near(gap, wanted), `gap to the rail is not ${wanted}px`, e.gap);
  expect(step, p[0] >= 0 && p[1] >= 0 && p[2] <= win[0] && p[3] <= win[1], "panel leaves the window", p);
  expect(step, near(p[1] - card[1], 6) && near(card[3] - p[3], 6), "panel not 6px inside the page's card vertically", { panel: p, card });
  // Page side: the panel, the 8px grip, then buttons ending at the 46px lane, still over the page.
  expect(step, left ? near(grip[0], p[2]) : near(grip[2], p[0]), "resizer not on the outer edge", grip);
  expect(step, left ? near(nav[2], p[2] + 46) : near(nav[0], p[0] - 46), "nav buttons not on the outer edge", nav);
  expect(step, left ? nav[2] <= c[2] + 1 : nav[0] >= c[0] - 1, "nav buttons leave the page area", { nav, page: c });
  // Reachable: what the pointer hits over the rail is the rail.
  const b = button().getBoundingClientRect();
  const hit = d.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
  e.railHit = !!hit?.closest?.("#sine-web-panels-rail");
  expect(step, e.railHit, "rail button is covered", hit?.id || hit?.className);
  return e;
};

const run = async (name, body) => {
  try { await body(name); } catch (error) { expect(name, false, String(error)); }
};

w.moveTo(0, 0);
await resizeWindow(1480, 880);
await run(`${SIDE}/setup`, async () => { await setCollapsed(false); await setSide(SIDE); await setWidth(420); });

let docked = null;
await run(`${SIDE}/docked`, async n => { await setOpen(true); docked = check(n).panel; });
await run(`${SIDE}/docked wide`, async n => { await setWidth(1506); check(n); });
await run(`${SIDE}/docked resized`, async n => {
  await resizeWindow(1000, 760); check(n);
  await resizeWindow(1480, 880); check(`${n} back`);
});
await run(`${SIDE}/docked closed`, async () => { await setWidth(420); await setOpen(false); });

await run(`${SIDE}/peeked`, async n => {
  await setCollapsed(true);
  const still = async (what, action) => {
    const moved = await watch(() => rect(page()), action);
    expect(n, !moved, `${what} moved the page`, moved);
  };
  await still("peeking", peek);
  await still("opening", () => setOpen(true));
  const e = check(n);
  expect(n, same(e.panel, docked), "panel is not where the docked rail puts it", { peeked: e.panel, docked });
  await setWidth(1506); check(`${n} wide`);
  await resizeWindow(1000, 760); check(`${n} resized`);
  await resizeWindow(1480, 880); await setWidth(420);

  // The rail stays up while its panel is open, and is opaque whatever the theme's background is.
  rail().dispatchEvent(new w.PointerEvent("pointerleave"));
  await sleep(800); // The mod's own delay before sliding out is 320ms: nothing to wait for but time.
  expect(n, mod().hasAttribute("peeking"), "rail slid away under its open panel");
  e.railBackground = {};
  for (const [theme, value] of Object.entries({
    own: "", gradient: "linear-gradient(red, blue)", translucent: "rgba(20, 200, 20, 0.2)",
  })) {
    for (const node of [root, d.body, q("#browser")]) {
      if (value) node.style.setProperty("--zen-main-browser-background", value, "important");
      else node.style.removeProperty("--zen-main-browser-background");
    }
    const seen = w.getComputedStyle(rail()).backgroundColor;
    e.railBackground[theme] = seen;
    expect(n, alpha(seen) === 1, `rail is see-through with a ${theme} theme background`, seen);
  }
  for (const node of [root, d.body, q("#browser")]) node.style.removeProperty("--zen-main-browser-background");

  await still("closing", () => setOpen(false));
});

// Ctrl+Alt+1 opens a panel with the rail still hidden; peeking then must not slide it over.
await run(`${SIDE}/keyboard while hidden`, async n => {
  await setCollapsed(false); await setCollapsed(true);
  key("Digit1"); await settle();
  if (!isOpen()) throw new Error("shortcut opened nothing");
  const moved = await watch(() => rect(frame()), peek);
  check(n);
  expect(n, !moved, "peeking moved the open panel", moved);
  await setOpen(false);
});
await run(`${SIDE}/finder while hidden`, async n => {
  const finder = q("#sine-web-panels-finder");
  key("KeyP"); await until("finder open", () => !finder.hidden && finder.getBoundingClientRect().width > 0);
  const f = rect(finder), r = rect(rail());
  expect(n, SIDE === "left" ? near(f[0], 48) : near(f[2], w.innerWidth - 48), "finder not beside the rail", { finder: f, rail: r });
  root.dispatchEvent(new w.KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true }));
});

for (const collapsed of [false, true]) {
  await run(`${SIDE}/drag ${collapsed ? "peeked" : "docked"}`, async n => {
    await setCollapsed(collapsed);
    if (collapsed) await peek();
    await setOpen(true);
    const start = rect(frame()), grip = q("#sine-web-panels-resizer"), out = SIDE === "left" ? 1 : -1;
    const x = SIDE === "left" ? start[2] + 4 : start[0] - 4;
    const send = (type, target, dx) => target.dispatchEvent(new w.PointerEvent(type, { bubbles: true, button: 0, clientX: x + dx * out, clientY: 300 }));
    send("pointerdown", grip, 0);
    send("pointermove", w, 130); // Handled in the dispatch, measured with a forced layout.
    const moved = rect(frame());
    expect(n, near(moved[2] - moved[0], start[2] - start[0] + 130), "130px of pointer is not 130px of width", { start, moved });
    expect(n, near(SIDE === "left" ? moved[2] - start[2] : start[0] - moved[0], 130), "outer edge does not follow the pointer", { start, moved });
    send("pointermove", w, 5000); send("pointerup", w, 5000); await settle();
    check(`${n} to the limit`);
    await setWidth(420); await setOpen(false);
  });
}

for (const collapsed of [false, true]) {
  await run(`${SIDE}/side switch ${collapsed ? "peeked" : "docked"}`, async n => {
    await setCollapsed(collapsed);
    if (collapsed) await peek();
    await setWidth(1506); await setOpen(true);
    await setSide(OTHER); check(n);
    await setSide(SIDE); check(`${n} back`);
    await setWidth(420); await setOpen(false);
  });
}

// From inside the panel's own page, as a video would.
for (const collapsed of [false, true]) {
  await run(`${SIDE}/fullscreen ${collapsed ? "peeked" : "docked"}`, async n => {
    prefs.setBoolPref("full-screen-api.allow-trusted-requests-only", false);
    // Measured 2026-12-23: with no window manager on Xvfb, Zen 1.27.1b aborts every content
    // fullscreen request, ordinary tabs included, unless Gecko leaves the X window alone.
    prefs.setBoolPref("full-screen-api.ignore-widgets", true);
    await setCollapsed(collapsed);
    if (collapsed) await peek();
    await setWidth(1506); await setOpen(true);
    const before = rect(frame());
    const mm = w.gBrowser.selectedBrowser.messageManager;
    mm.loadFrameScript("data:,content.document.documentElement.requestFullscreen()", false);
    await until("content fullscreen", () => root.hasAttribute("inDOMFullscreen") && mod().hasAttribute("fullscreen"));
    await settle();
    const box = rect(q(".sine-web-panels-overlay browser")), win = [0, 0, w.innerWidth, w.innerHeight];
    steps.push({ step: n, browser: box, win });
    // The X window does not resize here, so play the resize a real one sends while the rail's
    // strip is released: the width it computes must not survive the way back.
    w.dispatchEvent(new w.Event("resize"));
    expect(n, same(box, win), "fullscreen panel does not fill the window", { box, win });
    mm.loadFrameScript("data:,content.document.exitFullscreen()", false);
    await until("fullscreen left", () => !root.hasAttribute("inDOMFullscreen") && !mod().hasAttribute("fullscreen"));
    await settle();
    const e = check(`${n} left`);
    expect(n, same(before, e.panel), "panel did not come back to its box", { before, after: e.panel });
    await setWidth(420); await setOpen(false);
  });
}

// Leave the reported state on screen for the screenshot: rail hidden, peeked, wide panel.
// On 1.22.1b the page's own text comes out clipped there, with or without the rail fix.
await run("final state", async () => { await setCollapsed(true); await setWidth(1506); await peek(); await setOpen(true); });
expect("matrix", steps.length === 18, "not every step was measured", steps.length);
return { pass: fails.length === 0, checked: steps.length, ms: Math.round(w.performance.now() - started), fails, steps };
