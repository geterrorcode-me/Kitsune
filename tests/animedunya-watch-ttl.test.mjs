// Regression guard: animedunya fs* file dirs expire 30-35 min after scrape
// (measured 2026-12-14: dir 2AEWVSOVmt 200 @30m -> 404 @35m; cached dirs at
// 49/75/81m all 404). The default 2h WATCH_TTL therefore served dead stream
// and subtitle URLs for over an hour. The animedunya watch route must use a
// short TTL well under the measured lifetime.
// Offline source guard, same style as tests/mkissa-bootstrap.test.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const SRC = readFileSync(new URL("../src/lib/providers/index.js", import.meta.url), "utf8");

test("animedunya watch route passes an explicit TTL to cachedWatch", () => {
  const m = SRC.match(/`watch:animedunya:\$\{id\}:\$\{audio\}:\$\{ep\}`,\s*\(\) => animedunyaHandler\.fetch\(request\)(?:,\s*([A-Za-z_][A-Za-z0-9_]*))?/);
  assert.ok(m, "animedunya cachedWatch call not found in index.js");
  assert.ok(m[1], "animedunya route must pass an explicit TTL argument (fs dirs expire in 30-35m, default WATCH_TTL is 2h)");
});

test("ANIMEDUNYA_WATCH_TTL is between 1 and 15 minutes", () => {
  const def = SRC.match(/const\s+ANIMEDUNYA_WATCH_TTL\s*=\s*(\d[\d_]*)\s*(?:\*\s*60_000)?\s*;/);
  assert.ok(def, "ANIMEDUNYA_WATCH_TTL constant not defined in index.js");
  let ms = Number(def[1].replace(/_/g, ""));
  if (/\*\s*60_000/.test(def[0])) ms *= 60_000;
  assert.ok(ms >= 60_000, `ANIMEDUNYA_WATCH_TTL=${ms}ms is unreasonably short`);
  assert.ok(ms <= 15 * 60_000, `ANIMEDUNYA_WATCH_TTL=${ms}ms exceeds the 15m safety bound (files die at 30-35m)`);
});
