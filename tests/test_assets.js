"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "../app");
const checked = new Set();
function check(file) {
  assert(fs.existsSync(file), `Missing asset: ${file}`);
  if (checked.has(file)) return;
  checked.add(file);
  const ext = path.extname(file);
  if (![".html", ".css"].includes(ext)) return;
  const text = fs.readFileSync(file, "utf8");
  const pattern = ext === ".html"
    ? /(?:src|href)="([^"]+)"/g
    : /url\(["']?([^"')]+)["']?\)/g;
  for (const match of text.matchAll(pattern)) {
    const ref = match[1];
    if (/^(?:#|data:|https?:|\/)/.test(ref)) continue;
    check(path.resolve(path.dirname(file), ref));
  }
}
check(path.join(root, "index.html"));
console.log(`PASS: ${checked.size} local page, stylesheet, script and font references resolve.`);
