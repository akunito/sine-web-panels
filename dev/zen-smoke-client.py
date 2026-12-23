# Marionette client and verdict of dev/zen-smoke (python3 -I, standard library only).
#   zen-smoke-client.py run PROFILE ZEN_PID SHOT.png [DRIVE.js] [--strict-drive]
#   zen-smoke-client.py judge EVIDENCE.json [--strict-drive]     verdict only, no browser (gate-selftest)
# Exit: 0 pass, 1 the mod failed, 2 cannot run. Everything up to and including "a browser window
# exists" is setup (2: the mod was not tested). After that any failure is red (1), except that a test
# page which does not load, with nothing else wrong, is a 2.
import base64, json, os, socket, sys, time

CONNECT_TIMEOUT = 60
SCRIPT_TIMEOUT = 90
LOAD_TIMEOUT = 20
PAGE = "https://example.com/"


class CannotRun(Exception):
    pass


# --- verdict --------------------------------------------------------------
def judge_geometry(geo):
    """The open panel's page against the rail, in chrome CSS px, once both stopped moving."""
    if not isinstance(geo, dict) or not all(isinstance(geo.get(k), dict) for k in ("rail", "panel", "window")):
        return ["not measured: %s" % json.dumps(geo)]
    rail, panel, win, side = geo["rail"], geo["panel"], geo["window"], geo.get("side")
    bad = []
    if geo.get("settled") is not True:
        bad.append("rail or panel still moving after 3 s")
    for name, r in (("rail", rail), ("panel", panel)):
        if r["right"] - r["left"] <= 0 or r["bottom"] - r["top"] <= 0:
            bad.append("%s has no size" % name)
        elif r["left"] < 0 or r["top"] < 0 or r["right"] > win["width"] or r["bottom"] > win["height"]:
            bad.append("%s is outside the window" % name)
    dx = min(rail["right"], panel["right"]) - max(rail["left"], panel["left"])
    dy = min(rail["bottom"], panel["bottom"]) - max(rail["top"], panel["top"])
    if dx > 0 and dy > 0:
        bad.append("panel covers the rail by %gx%g px" % (dx, dy))
    # Nearer the rail's window edge than the opposite one, for the rail and for the panel.
    if side not in ("left", "right"):
        bad.append("rail side is %r" % (side,))
    else:
        for name, r in (("rail", rail), ("panel", panel)):
            nearer = "left" if r["left"] < win["width"] - r["right"] else "right"
            if nearer != side:
                bad.append("%s sits on the %s, the rail's side is %s" % (name, nearer, side))
    return bad


def load_problem(ev):
    """Why the panel's page never arrived, when that is the network's doing; else None.
    currentURI and remoteType name the intended site even on Firefox's error page; the window
    global's documentURI does not (measured with a dead proxy, Zen 1.27.1b, 2026-12-23).
    Only for a panel sent to the right page: any other address is the mod's doing."""
    if ev.get("panelTab") is not True or not str(ev.get("panelUrl")).startswith(PAGE):
        return None
    doc = str(ev.get("panelDocument"))
    if doc.startswith(("about:neterror", "about:certerror", "about:httpsonlyerror")):
        return "the panel's page did not load: %s" % doc[:200]
    if ev.get("panelLoading") is True:
        return "the panel's page is still loading after %d s" % LOAD_TIMEOUT
    return None


def judge(ev, has_drive, strict_drive):
    """Failed checks. With a load_problem only the ones that do not need the page or what follows it."""
    bad = []

    def need(ok, name, what):
        if not ok:
            bad.append("FIX(%s): %s" % (name, what))

    need("error" not in ev, "smoke-error", ev.get("error"))
    need(ev.get("rail") is True, "rail", "the rail never rendered; look for a load error of the mod in zen.log")
    need(ev.get("buttons") == 1, "buttons", "%r rail buttons, the profile seeds 1" % ev.get("buttons"))
    need(ev.get("panelTab") is True, "panel-tab", "clicking the button opened no panel tab")
    need(str(ev.get("panelUrl", "")).startswith(PAGE), "panel-url", "panel is at %r%s" % (
        ev.get("panelUrl"), ", still loading after %d s (network?)" % LOAD_TIMEOUT if ev.get("panelLoading") else ""))
    need(ev.get("active") is True, "active", "the open panel's button is not marked active")
    for g in judge_geometry(ev.get("geometry")):
        need(False, "geometry", g)
    if load_problem(ev):
        return bad
    need(str(ev.get("panelDocument", "")).startswith(PAGE), "panel-document", "the panel's document is %r" % ev.get("panelDocument"))
    need(str(ev.get("remoteType", "")).startswith("webIsolated"), "isolation", "panel runs in %r, not webIsolated=" % ev.get("remoteType"))
    after = ev.get("afterClose") or {}
    need("error" not in after, "close-error", after.get("error"))
    need(after.get("inStrip") is False, "close-strip", "the closed panel's tab is in the tab strip (%r)" % after.get("inStrip"))
    need(after.get("selectedIsPanel") is False, "close-selection", "the closed panel's tab is still selected (%r)" % after.get("selectedIsPanel"))
    if has_drive:
        d = ev.get("drive")
        said = json.dumps(d)
        said = said if len(said) <= 600 else said[:600] + "… (all of it is in the evidence)"
        verdict = d.get("pass") if isinstance(d, dict) else None
        need(verdict is not False, "drive", "the drive failed: %s" % said)
        need(verdict is not None or not strict_drive, "drive-verdict", "a gated drive must return {pass: true|false}, got %s" % said)
        need(verdict in (True, False, None), "drive-verdict", "pass must be a boolean, got %r" % (verdict,))
    return bad


# --- Marionette -----------------------------------------------------------
class Marionette:
    def __init__(self, profile, pid):
        # marionette.port=0: Zen picks a free port and writes it to this file in the profile.
        # Measured on Zen 1.22.1b and 1.27.1b, 2026-12-23.
        port_file = os.path.join(profile, "MarionetteActivePort")
        deadline = time.time() + CONNECT_TIMEOUT
        self.buf = b""
        self.mid = 0
        while True:
            try:
                self.sock = socket.create_connection(("127.0.0.1", int(open(port_file).read())), timeout=5)
                break
            except (OSError, ValueError):
                pass
            try:
                os.kill(pid, 0)
            except OSError:
                raise CannotRun("Zen (pid %d) exited before Marionette listened" % pid)
            if time.time() > deadline:
                raise CannotRun("Marionette did not listen within %d s" % CONNECT_TIMEOUT)
            time.sleep(0.1)
        self.sock.settimeout(SCRIPT_TIMEOUT + 10)
        self.read()  # server hello

    def recv(self):
        data = self.sock.recv(65536)
        if not data:
            raise RuntimeError("Zen closed the Marionette connection")
        return data

    def read(self):
        while b":" not in self.buf:
            self.buf += self.recv()
        n, rest = self.buf.split(b":", 1)
        n = int(n)
        while len(rest) < n:
            rest += self.recv()
        self.buf = rest[n:]
        return json.loads(rest[:n])

    def cmd(self, name, params=None):
        self.mid += 1
        body = json.dumps([0, self.mid, name, params or {}]).encode()
        self.sock.sendall(str(len(body)).encode() + b":" + body)
        while True:
            msg = self.read()
            if msg[1] == self.mid:
                if msg[2]:
                    raise RuntimeError("%s failed: %s" % (name, msg[2]))
                return msg[3]

    def script(self, body):
        """Body of an async chrome function: w = browser window, sleep(ms)."""
        return self.cmd("WebDriver:ExecuteAsyncScript", {"args": [], "script": (
            "const resolve = arguments[arguments.length - 1];\n"
            "const sleep = ms => new Promise(r => setTimeout(r, ms));\n"
            "(async () => { try { const w = Services.wm.getMostRecentWindow('navigator:browser');\n"
            "resolve(await (async () => {\n" + body + "\n})()); } catch (e) { resolve({ pass: false, error: String(e) }); } })();")})["value"]

    def screenshot(self, path):
        png = self.cmd("WebDriver:TakeScreenshot", {"full": True})["value"]
        with open(path, "wb") as f:
            f.write(base64.b64decode(png))
        return path


WAIT_WINDOW = r"""
for (let i = 0; i < 120; i++) {
  const win = Services.wm.getMostRecentWindow("navigator:browser");
  if (win?.document.getElementById("sine-web-panels-rail")) break;
  await sleep(250);
}
return !!Services.wm.getMostRecentWindow("navigator:browser");
"""

OPEN = r"""
const ev = { rail: false, buttons: 0 };
ev.zen = Services.appinfo.version;
ev.rail = !!w.document.getElementById("sine-web-panels-rail");
const buttons = w.document.querySelectorAll(".sine-web-panels-panel-button");
ev.buttons = buttons.length;
if (!buttons.length) return ev;
// Open an ordinary page first, as a real window has: a fresh window holds only Zen's empty
// New Tab, and the mod needs an ordinary tab to hand the selection back to on close.
const page = w.gBrowser.addTab("about:robots", { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });
w.gBrowser.selectedTab = page;
await sleep(500);
w.document.querySelector('.sine-web-panels-panel-button[data-item-id="panel-smoke"]').click();
let tab = null;
for (let i = 0; i < 80; i++) {
  tab = w.gBrowser.tabs.find(t => t.getAttribute("sine-web-panel-id") === "panel-smoke");
  if (tab && !tab.linkedBrowser.webProgress?.isLoadingDocument
      && /^(https:\/\/example\.com\/|about:\w+error)/.test(tab.linkedBrowser.browsingContext?.currentWindowGlobal?.documentURI?.spec)) break;
  await sleep(250);
}
ev.panelTab = !!tab;
if (tab) {
  ev.panelDocument = tab.linkedBrowser.browsingContext?.currentWindowGlobal?.documentURI?.spec ?? null;
  ev.panelLoading = !!tab.linkedBrowser.webProgress?.isLoadingDocument;
  ev.panelUrl = tab.linkedBrowser?.currentURI?.spec ?? null;
  ev.remoteType = tab.linkedBrowser?.remoteType ?? null;
  ev.selected = w.gBrowser.selectedTab === tab;
  ev.deckSelected = !!tab.linkedBrowser?.closest?.(".browserSidebarContainer")?.classList.contains("deck-selected");
  // The page's own <browser>, not the box the mod positions: it is what covers the rail on screen.
  const rect = node => { const { left, top, right, bottom } = node.getBoundingClientRect(); return { left, top, right, bottom }; };
  const measure = () => ({
    side: w.document.getElementById("sine-web-panels-root").getAttribute("side"),
    rail: rect(w.document.getElementById("sine-web-panels-rail")),
    panel: rect(tab.linkedBrowser),
    window: { width: w.innerWidth, height: w.innerHeight },
  });
  // Settled = five equal samples in a row (400 ms, the open animation takes 75 ms).
  let last = "", same = 0;
  for (let i = 0; i < 30 && same < 4; i++) {
    const now = JSON.stringify(measure());
    same = now === last ? same + 1 : 0;
    last = now;
    await sleep(100);
  }
  ev.geometry = { ...measure(), settled: same >= 4 };
}
// The rail re-renders its buttons on every change: re-query, never reuse a captured one.
ev.tabs = w.gBrowser.tabs.map(t => ({ label: t.label, panel: t.getAttribute("sine-web-panel-id"), inStrip: t.checkVisibility() }));
ev.active = w.document.querySelector('.sine-web-panels-panel-button[data-item-id="panel-smoke"]')?.getAttribute("active") === "true";
return ev;
"""

# While open, the panel's tab IS gBrowser.selectedTab (SECURITY.md), so check the strip after
# closing. Measured 2026-12-12 (Zen 1.22.1b): the closed panel's tab reports tab.hidden === false
# yet is not drawn in the strip; checkVisibility() is the signal that matches the screenshot.
CLOSE = r"""
w.document.querySelector('.sine-web-panels-panel-button[data-item-id="panel-smoke"]').click();
await sleep(1000);
const tab = w.gBrowser.tabs.find(t => t.getAttribute("sine-web-panel-id") === "panel-smoke");
return { tabKept: !!tab, inStrip: tab ? tab.checkVisibility() : null, selectedIsPanel: w.gBrowser.selectedTab === tab,
         selectedUrl: w.gBrowser.selectedBrowser.currentURI.spec };
"""


def run(profile, pid, shot, drive, strict):
    try:
        m = Marionette(profile, pid)
        m.cmd("WebDriver:NewSession", {"capabilities": {}})
        m.cmd("Marionette:SetContext", {"value": "chrome"})
        m.cmd("WebDriver:SetTimeouts", {"script": SCRIPT_TIMEOUT * 1000})
        if m.script(WAIT_WINDOW) is not True:
            raise CannotRun("Marionette sees no browser window")
    except (RuntimeError, OSError) as e:
        raise CannotRun(str(e))

    ev = {}
    try:
        ev = m.script(OPEN)
        time.sleep(1.5)  # let the page paint before the screenshot
        ev["screenshot"] = m.screenshot(shot)
        if not load_problem(ev):
            ev["afterClose"] = m.script(CLOSE) if ev.get("panelTab") else {"skipped": "panel never opened"}
            ev["afterClose"]["screenshot"] = m.screenshot(shot.replace(".png", "-closed.png"))
        if drive and not load_problem(ev):
            try:
                ev["drive"] = m.script(open(drive).read())
            except RuntimeError as e:
                if "script timeout" not in str(e):
                    raise
                ev["drive"] = {"pass": False, "error": "TIMEOUT: the drive did not finish within %d s; that says nothing about the mod" % SCRIPT_TIMEOUT}
            ev["driveScreenshot"] = m.screenshot(shot.replace(".png", "-drive.png"))
    except (RuntimeError, OSError) as e:
        ev["error"] = str(e)
    bad = judge(ev, bool(drive), strict)
    ev["failures"] = bad
    ev["pass"] = not bad and not load_problem(ev)
    print(json.dumps(ev, indent=2))
    try:
        m.cmd("Marionette:Quit", {"flags": ["eForceQuit"]})
    except (RuntimeError, OSError):
        pass
    return ev, bad


def main(argv):
    strict = "--strict-drive" in argv
    argv = [a for a in argv if a != "--strict-drive"]
    if argv[0] == "judge":
        with open(argv[1]) as f:
            ev = json.load(f)
        bad = judge(ev, "drive" in ev, strict)
    else:
        ev, bad = run(argv[1], int(argv[2]), argv[3], argv[4] if len(argv) > 4 else "", strict)
    for line in bad:
        print("zen-smoke: " + line, file=sys.stderr)
    if not bad and load_problem(ev):
        raise CannotRun(load_problem(ev))
    return 1 if bad else 0


try:
    sys.exit(main(sys.argv[1:]))
except CannotRun as e:
    print("zen-smoke: cannot run: %s" % e, file=sys.stderr)
    sys.exit(2)
