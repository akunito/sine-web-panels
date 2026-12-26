// The finder as a user works it: real keys from wtype in a headless sway, on the real Zen. A user
// name with a password must cause no http request and no DNS lookup; addresses open; words are searched.
// needs: sway
const { Subprocess } = ChromeUtils.importESModule("resource://gre/modules/Subprocess.sys.mjs");
const fails = [], seen = [];
const until = async (what, ready, tries = 80) => {
  for (let i = 0; i < tries; i++) { const v = ready(); if (v) return v; await sleep(50); }
  throw new Error("never happened: " + what);
};
const wtypePath = await Subprocess.pathSearch("wtype");
const wtype = async (...args) => {
  const p = await Subprocess.call({ command: wtypePath, arguments: args, stderr: "stdout" });
  const said = await p.stdout.readString();
  const { exitCode } = await p.wait();
  if (exitCode) throw new Error("wtype: " + said);
};
// Every http(s) request the browser starts, but for Firefox's own updates of its lists. None is sent:
// the address is all this drive judges.
const requests = [];
const watcher = { observe(subject) {
  const channel = subject.QueryInterface(Ci.nsIHttpChannel);
  if (!/\.mozilla\.(net|org|com)$/.test(channel.URI.host)) requests.push(channel.URI.spec);
  channel.cancel(Cr.NS_BINDING_ABORTED);
} };
// Host names looked up; Firefox announces them only with this pref on.
const lookups = [];
const dnsWatcher = { observe(_subject, _topic, host) { lookups.push(host); } };
Services.prefs.setBoolPref("network.dns.notifyResolution", true);
const d = w.document, tip = Cc["@mozilla.org/text-input-processor;1"].createInstance(Ci.nsITextInputProcessor);
const finder = () => d.getElementById("sine-web-panels-finder");
const isOpen = () => finder() && !finder().hidden;
// The shortcut goes in through Firefox's own input processor: the mod reads event.code, and wtype's
// made-up keymap gives every key a wrong one.
const shortcut = () => {
  tip.beginInputTransactionForTests(w);
  const key = (k, code) => new w.KeyboardEvent("", { key: k, code });
  const ctrl = key("Control", "ControlLeft"), alt = key("Alt", "AltLeft"), p = key("p", "KeyP");
  tip.keydown(ctrl); tip.keydown(alt); tip.keydown(p); tip.keyup(p); tip.keyup(alt); tip.keyup(ctrl);
};
const enter = async text => {
  const before = new Set(w.gBrowser.tabs), from = requests.length;
  shortcut();
  await until("finder open", isOpen);
  const input = finder().querySelector("input");
  await until("finder focused", () => d.activeElement === input);
  // On a busy machine Zen drops a key now and then (measured with three at once, 2026-12-24).
  for (let tries = 0; input.value !== text; tries++) {
    if (tries === 3) throw new Error(`typed "${text}" three times, the box holds "${input.value}"`);
    input.select();
    // Zen 1.27.1b loses keys around a full-width character from wtype. People type those with an
    // input method, so that is the way in here too.
    if (/^[ -~]*$/.test(text)) await wtype("-s", "200", "-d", "8", "--", text);
    else { tip.beginInputTransactionForTests(w); tip.commitCompositionWith(text); }
    await until("typed", () => input.value === text, 10).catch(() => {});
  }
  const label = finder().querySelector(".sine-web-panels-finder-open .sine-web-panels-finder-label")?.textContent;
  await wtype("-s", "250", "-k", "Return");
  await until("finder closed", () => !isOpen());
  const isNew = t => !before.has(t);
  if (/^(Open|Search)/.test(label)) await until("a request for " + text, () => requests.length > from, 60).catch(() => {});
  else await sleep(400);
  const tabs = w.gBrowser.tabs.filter(isNew);
  const result = { text, label, tabs: tabs.length, requests: requests.slice(from) };
  for (const t of tabs) w.gBrowser.removeTab(t);
  await sleep(50);
  return result;
};

w.focus();
Services.obs.addObserver(watcher, "http-on-opening-request");
Services.obs.addObserver(dnsWatcher, "dns-resolution-request");
try {
  for (const text of [
    "bob@example.com:hunter2", "bob@example.com hunter2", "bob@example.com:12345", "user:hunter2", "user:12345",
    "user:hunter2@", "user:@example.com", "user: hunter2@example.com", "user:hunter2%40example.com",
    "user:hunter2\uFF20example.com", "CORP\\bob:hunter2@example.com", "CORP/bob:hunter2",
    "user:hun@ter/2@example.com", "ssh root:hunter2", "password: hunter2", "user:P@hunter2", "https://user:hunter2",
    "bob@example.com / hunter2", "example.com/login user:hunter2",
    "https://example.com/login?next=/ bob@example.com hunter2",
    "user:pass@hunter2.example", "https://user:pass@hunter2.example/", "bob: hunter2",
    "first.last:12345", "example.com:8080/a", "https://bob@hunter2.example/",
  ]) {
    const r = await enter(text);
    seen.push(r);
    if (!/^Not (searched|opened)/.test(r.label) || r.tabs || r.requests.length) fails.push(r);
  }
  for (const [text, wanted] of [
    ["localhost:18999/Admin?Id=Ab", "http://localhost:18999/Admin?Id=Ab"],
    ["127.0.0.1:18999", "http://127.0.0.1:18999/"],
    ["http://localhost:18999/@vite/client", "http://localhost:18999/@vite/client"],
    ["http://example.com:8080/a", "http://example.com:8080/a"],
  ]) {
    const r = await enter(text);
    seen.push(r);
    if (!r.label.startsWith("Open ") || r.tabs !== 1 || !r.requests.includes(wanted) || r.requests.some(u => u.includes("hunter2"))) fails.push(r);
  }
  for (const text of ["who is ada", "note: buy milk", "site:example.com milk", "Star Wars: Milk"]) {
    const r = await enter(text);
    seen.push(r);
    if (!r.label.startsWith("Search for") || r.tabs !== 1 || !r.requests.some(u => /ada|milk/i.test(u))) fails.push(r);
  }
} finally {
  await sleep(500);
  Services.obs.removeObserver(watcher, "http-on-opening-request");
  Services.obs.removeObserver(dnsWatcher, "dns-resolution-request");
}
// Whatever came late, or was no http request. "ter", "user" and "corp" are hosts of the texts above.
const leaked = [...requests.filter(u => /hunter2/i.test(u)), ...lookups.filter(h => /hunter2|^(user|corp|ter|first\.last)$/i.test(h))];
if (leaked.length) fails.push({ leaked });
return { pass: !fails.length, fails, lookups, seen };
