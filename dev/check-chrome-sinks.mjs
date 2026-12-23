// SECURITY.md "No data becomes script in chrome": a TRIPWIRE over the shipped scripts of a tree, not
// a proof. It sees names spelled out in the source; a name built at run time is not seen. Still
// missed after the 2026-12-12 audit: obj["inner" + "HTML"] and other computed member names, and
// setTimeout(stringVariable). Code review still owns the property.
//   node dev/check-chrome-sinks.mjs TREE
// 1. Deny list, outside whole-line comments: string-to-code and string-to-markup sinks, any use of
//    eval/Function, system-principal loads, indirect setAttribute.
// 2. Direct setAttribute calls name the attribute with a string literal or a module const bound to
//    one and used only as an attribute name (never on*). The one dynamic call allowed is the pinned line inside
//    setElementAttributes, which refuses on* (security.test.mjs tests that refusal).
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";

const tree = process.argv[2];
const dirs = ["scripts", "tidy-pinned-folders/scripts"];
const files = dirs.flatMap(dir => {
  const full = join(tree, dir);
  return existsSync(full)
    ? readdirSync(full, { recursive: true })
      .filter(f => /\.(mjs|js)$/.test(f) && !/(^|\/)tests\//.test(f) && !/(^|\/)validate-package\.mjs$/.test(f))
      .map(f => join(dir, f))
    : [];
});

const DENY = [
  [/\binnerHTML\b|\bouterHTML\b|insertAdjacentHTML|createContextualFragment|\bDOMParser\b/, "string-to-markup sink"],
  [/parseXULToFragment|setHTMLUnsafe|parseHTMLUnsafe|document\.write|\bsrcdoc\b/, "string-to-markup sink"],
  [/\beval\b|\bFunction\b|\.constructor\s*\(|loadSubScript|loadFrameScript\s*\(\s*["'`]data:|setTimeout\s*\(\s*["'`]|setInterval\s*\(\s*["'`]/, "string-to-code sink"],
  [/\boncommand\b|javascript:/i, "inline handler / javascript: URL"],
  [/getSystemPrincipal|addTrustedTab|openTrustedLinkIn|\bnodePrincipal\b/, "system-principal load"],
  [/setAttribute(NS|Node)?\b(?!\s*\()|\bcreateAttribute(NS)?\b/, "indirect setAttribute"],
];
const HELPER_CALL = "element.setAttribute(name, String(value));";
const problems = [];

// Whole-line comments only. A sink after code on the same line is flagged even if it sits in a
// trailing comment: move such a comment to its own line.
function codeLines(text) {
  const out = [];
  let inBlock = false;
  text.split("\n").forEach((line, i) => {
    const t = line.trim();
    if (inBlock) {
      if (t.includes("*/")) {
        inBlock = false;
        const rest = t.slice(t.indexOf("*/") + 2).trim();
        if (rest) out.push([i + 1, rest]);
      }
      return;
    }
    if (t.startsWith("//")) return;
    if (t.startsWith("/*")) {
      const end = t.indexOf("*/", 2);
      if (end < 0) { inBlock = true; return; }
      const rest = t.slice(end + 2).trim();
      if (rest) out.push([i + 1, rest]);
      return;
    }
    out.push([i + 1, line]);
  });
  return out;
}

function literalName(arg) {
  const m = /^(["'])([^"'`$\\]*)\1$/.exec(arg) || /^`([^`$\\]*)`$/.exec(arg);
  return m ? m[m.length - 1] : null;
}

for (const file of files) {
  const text = readFileSync(join(tree, file), "utf8");
  const lines = codeLines(text);
  const consts = new Map();
  for (const m of text.matchAll(/^const\s+([A-Z][A-Z0-9_]*)\s*=\s*(["'][^"'\n]*["'])\s*;/gm)) {
    consts.set(m[1], literalName(m[2]));
  }
  const helperStart = text.indexOf("export function setElementAttributes(");
  const helperEnd = helperStart < 0 ? -1 : text.indexOf("\n}\n", helperStart);
  const helperBody = helperStart < 0 ? "" : text.slice(helperStart, helperEnd);
  for (const [n, line] of lines) {
    for (const [re, what] of DENY) {
      if (re.test(line)) problems.push(`${file}:${n}: ${what}: ${line.trim()}`);
    }
    for (const m of line.matchAll(/\.setAttribute(NS)?\s*\(([^,)]*)(?:,([^,)]*))?/g)) {
      const arg = ((m[1] ? m[3] : m[2]) ?? "").trim();
      let name = literalName(arg);
      // A const counts only if the name is used nowhere but its column-0 declaration and as the first
      // argument of *Attribute(...) calls: no shadowing, parameter, reassignment or alias can rebind it.
      if (name === null && consts.has(arg)) {
        const all = (text.match(new RegExp(`\\b${arg}\\b`, "g")) || []).length;
        const asName = (text.match(new RegExp(`[A-Za-z]+Attribute(?:\\?\\.)?\\(\\s*${arg}\\s*[,)]`, "g")) || []).length;
        if (all === asName + 1) name = consts.get(arg);
      }
      if (name !== null) {
        if (/^on/i.test(name)) problems.push(`${file}:${n}: event-handler attribute "${name}": ${line.trim()}`);
        continue;
      }
      const inHelper = line.trim() === HELPER_CALL && helperBody.includes(HELPER_CALL)
        && text.split(HELPER_CALL).length === 2
        && /if \(\/\^on\/i\.test\(name\)\) \{\s*console\.warn\([^;]*;\s*continue;/.test(helperBody)
        && helperBody.indexOf("/^on/i.test(name)") < helperBody.indexOf(HELPER_CALL);
      if (!inHelper) problems.push(`${file}:${n}: attribute name is not a literal: ${line.trim()}`);
    }
  }
}

if (!files.length) {
  console.error(`FIX(sinks): no shipped scripts under ${dirs.join(" or ")} of ${tree}, so nothing was checked.`);
  process.exit(1);
}
if (problems.length) {
  console.error(problems.join("\n"));
  console.error("FIX(sinks): chrome code must not turn data into script (SECURITY.md). Build DOM with createElement +\n" +
    "     textContent + setElementAttributes, name attributes with literals, use addEventListener,\n" +
    "     load with loadPrincipalFor(url).");
  process.exit(1);
}
console.log(`chrome sinks: ${files.length} files clean`);
