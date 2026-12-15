// Regression guard: MKISSA "tidak bisa diklik" (measured 2026-12-14).
// mkissa handleWatch emitted ONLY `sources` (embed pages: iframe/player
// types) with no `streams` key, while get-episode-data.ts reads ONLY
// data.streams. Result: frontend sources=[] -> auto-advance bounced the
// MKISSA click to the next provider instantly (CDP: watch/mkissa 200 ->
// megaplay fallback -> REANIME stream, no console error).
// Fix layers (option 3):
//  1. Provider: extraction successes (extractedUrl hls/mp4) are ALSO emitted
//     as `streams` so the normal Artplayer path can play them.
//  2. Frontend: mapper falls back to data.sources (embed pages) when streams
//     is empty, and video-player-section renders embed-only sources as an
//     iframe instead of bouncing the provider selection away.
// Offline source guard, same style as tests/reanime-referer.test.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const MKISSA = readFileSync(new URL("../src/lib/providers/providers/mkissa.js", import.meta.url), "utf8");
const MAPPER = readFileSync(new URL("../src/query/get-episode-data.ts", import.meta.url), "utf8");
const SECTION = readFileSync(new URL("../src/app/anime/watch/video-player-section.tsx", import.meta.url), "utf8");

test("provider: handleWatch derives hls/mp4 streams from extractedUrls", () => {
  const m = MKISSA.match(/async function handleWatch[\s\S]*?watchMemoryCache\.set/);
  assert.ok(m, "handleWatch block not found in mkissa.js");
  assert.match(m[0], /extractedUrl/, "handleWatch must use extraction results (extractedUrl)");
  assert.match(m[0], /streams/, "handleWatch must emit a streams array alongside sources");
  assert.match(m[0], /isActive\s*:\s*true/, "derived streams must carry isActive: true (mapper's embed-intent filter requires it)");
});

test("provider: derived streams keep the mkissa.to referer headers", () => {
  const m = MKISSA.match(/const streams = sources\.filter[\s\S]*?\.map\([\s\S]*?\)\)/);
  assert.ok(m, "streams derivation block not found in handleWatch");
  assert.match(m[0], /headers|referer/i, "derived streams must carry referer/headers so the proxy can fetch gated hosts");
});

test("frontend: mapper falls back to data.sources when streams are empty", () => {
  assert.match(MAPPER, /data\?\.\s*sources/, "get-episode-data must read data.sources as fallback (mkissa embed-only payload)");
});

test("frontend: embed sources get their own field and type, not hls defaults", () => {
  assert.match(MAPPER, /embedSources/, "mapper must expose embedSources for iframe-only providers");
  const m = MAPPER.match(/const embedSources[^\n]*\n/);
  assert.ok(m && /type\s*:\s*s\.type/.test(MAPPER.slice(MAPPER.indexOf("const embedSources"), MAPPER.indexOf("const embedSources") + 900)),
    "embedSources entries must preserve the source type (iframe/player) instead of forcing hls");
});

test("frontend: auto-advance does not bounce embed-only providers", () => {
  assert.match(SECTION, /hasEmbedSource/, "video-player-section must know about embed-only sources before auto-advancing");
  const m = SECTION.match(/useEffect\(\(\) => \{[\s\S]{0,700}?tryNextProviderOrFallback\(\)/);
  assert.ok(m, "auto-advance effect not found");
  assert.match(m[0], /!hasEmbedSource/, "auto-advance must be suppressed when an embed source exists");
});

test("frontend: embed-only sources render as an iframe, not Artplayer", () => {
  assert.match(SECTION, /embedSourceUrl/, "video-player-section must render an embed iframe branch");
  const m = SECTION.match(/const showEmbedPlayer[\s\S]{0,1200}/);
  assert.ok(m && /<iframe/.test(m[0]), "embed branch must render an <iframe>");
});
