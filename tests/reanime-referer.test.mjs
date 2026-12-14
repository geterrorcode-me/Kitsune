// Regression guard: REANIME subtitle files (fernbucket.cc for HD-2,
// lostdreamland.cc for HD-1) are gated by Referer/Origin: without a
// *.flixcloud.cc referer they return HTTP 404 {"error":"Item not found"}
// even though the files exist (measured 2026-12-14: 404 bare, 200 with a
// flixcloud Referer or Origin, for all 5 tracks on both hosts). The player
// sends the stream referer (sources[0].referer) as the /api/proxy referer
// for subtitle fetches, so handleWatch3 must emit a stream referer derived
// from the embed (dataLink) origin — reanime was the only provider that
// omitted it, making every REANIME subtitle fail silently (404 via proxy,
// empty subtitle DOM, no console error).
// Offline source guard, same style as tests/animedunya-watch-ttl.test.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const SRC = readFileSync(new URL("../src/lib/providers/providers/reanime.js", import.meta.url), "utf8");

test("cleanStreams sets a referer field on every stream", () => {
  const m = SRC.match(/const cleanStreams = streams\.map\([\s\S]*?\)\)\.filter\(/);
  assert.ok(m, "cleanStreams map block not found in reanime.js");
  assert.match(m[0], /referer\s*:/, "cleanStreams must set referer (flixcloud subtitle hosts 404 without a flixcloud Referer/Origin)");
});

test("stream referer derives from the embed dataLink origin", () => {
  const m = SRC.match(/referer\s*:\s*`\$\{\s*new URL\(source\.dataLink\)\.origin\s*\}\/`/);
  assert.ok(m, "referer must be `${new URL(source.dataLink).origin}/` so it tracks the actual embed origin (flixcloud.cc)");
});
