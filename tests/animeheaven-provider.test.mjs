// Regression guards for the AnimeHeaven provider (added 2026-12-17).
//
// Why it exists: 4 of the 12 providers are dead from this host's IP
// (anizone + animenosub = Cloudflare challenge, aniwaves = domain repurposed
// to ads, senshi.to = NXDOMAIN). animeheaven.me is the one source verified
// reachable from our IP (HTTP 200, ~280KB schedule page) and it is a new
// catalog we never had. Its contract was verified live from inside the
// container before any code was written:
//   GET /fastsearch.php?xhr=1&s=<title>  -> anchors href=/anime.php?<id>, title in .fastname
//   GET /anime.php?<id>                  -> inline gate('KEY') / gatea('KEY') per episode
//   GET /gate.php  Cookie: key=<KEY>     -> <video><source src="https://ct|sr.animeheaven.me/video.mp4?...">
// Streams are progressive MP4 (no HLS), so they ride the existing Range-streaming
// proxy path, and the signed MP4 URLs expire — hence a short watch-cache TTL.
//
// Offline source guards, same style as tests/reanime-referer.test.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const SRC = readFileSync(new URL("../src/lib/providers/providers/animeheaven.js", import.meta.url), "utf8");
const INDEX = readFileSync(new URL("../src/lib/providers/index.js", import.meta.url), "utf8");
const STRATEGY = readFileSync(new URL("../src/lib/providers/core/episode-strategy.js", import.meta.url), "utf8");
const EPISODE_CACHE = readFileSync(new URL("../src/lib/providers/core/episode-cache.js", import.meta.url), "utf8");
const HEALTH = readFileSync(new URL("../src/app/api/health/route.ts", import.meta.url), "utf8");
const KNOWN = readFileSync(new URL("../src/query/get-all-episodes.ts", import.meta.url), "utf8");

test("provider: targets animeheaven.me", () => {
  assert.match(SRC, /const BASE = "https:\/\/animeheaven\.me"/, "BASE must be https://animeheaven.me");
  assert.match(SRC, /fastsearch\.php/, "search must use the site's fastsearch.php endpoint");
  assert.match(SRC, /gate\.php/, "stream resolution must use the site's gate.php endpoint");
});

test("provider: episode ids follow the house pattern", () => {
  assert.match(
    SRC,
    /watch\/animeheaven\/\$\{anilistId\}\/sub\/animeheaven-\$\{(?:ep\.)?number\}/,
    "episode ids must be watch/animeheaven/<anilistId>/sub/animeheaven-<n> so the shared UI plumbing recognises them"
  );
  assert.match(SRC, /episodeMeta\(/, "episode titles must come from episodeMeta (AniZip), never raw page text");
});

test("provider: gate request carries the episode key cookie", () => {
  assert.match(SRC, /gate\.php/, "gate endpoint required");
  assert.match(SRC, /key=\$\{/, "gate.php is session-bound: the episode key must be sent as a key= cookie");
});

test("provider: plain fetch is the primary path, wreq only a fallback", () => {
  // Measured 2026-12-17: plain fetch answers fastsearch in <1s while the wreq
  // client gets tcp connect timeouts, and the site has no Cloudflare challenge.
  // anizone/animedunya do it the other way round (wreq first); animeheaven must not.
  const order = SRC.search(/await fetchWithTimeout\(target/);
  const wreq = SRC.search(/await wreqFetch\(target/);
  assert.ok(order > 0, "plain fetchWithTimeout(target) must be used");
  assert.ok(wreq > order, `plain fetch must come FIRST (fetch at ${order}, wreqFetch at ${wreq}) — the wreq client cannot connect to this host`);
  assert.match(SRC, /FETCH_TIMEOUT_MS/, "plain fetches must be time-bounded");
  assert.match(SRC, /AbortController/, "plain fetches must abort on timeout");
});

test("provider: streams are mp4 with a referer for the signed CDN hosts", () => {
  assert.match(SRC, /type:\s*"mp4"/, "AnimeHeaven only serves progressive MP4; forcing hls would break playback");
  assert.match(SRC, /referer/, "signed ct./sr.animeheaven.me URLs need a referer for the proxy path");
});

test("provider: distinguishes 'unreachable' from 'not confident'", () => {
  assert.match(SRC, /failures/, "search failures must be collected — the site refusing connections must not be reported as a title-match failure");
  assert.match(SRC, /search unreachable/, "the error message must say the upstream was unreachable when every query failed");
});

test("provider: picks the real episode by measured size, not page order", () => {
  assert.match(SRC, /probeSize/, "gate.php lists a ~15s preview MP4 first; the real episode must be chosen by measured content-length (measured 2026-12-17: preview 2,391,446B vs episode 261,817,853B)");
  assert.match(SRC, /Range: "bytes=0-0"/, "size probe must use a 1-byte range request, not a full download");
});

test("registration: all five wiring points know animeheaven", () => {
  assert.match(INDEX, /\/watch\/animeheaven\//, "index.js must route /watch/animeheaven/...");
  assert.match(STRATEGY, /animeheaven:\s+\(\) => withCache\(`epv:animeheaven:/, "episode-strategy providerFns must include animeheaven — alias alone breaks the filtered route with 'b is not a function'");
  assert.match(EPISODE_CACHE, /animeheaven/, "episode-cache.js hasCurrentProviders must know animeheaven, otherwise old cached payloads hide it until TTL");
  assert.match(HEALTH, /"animeheaven"/, "health route must list animeheaven");
  assert.match(KNOWN, /"animeheaven"/, "KNOWN_PROVIDERS must include animeheaven or the server button never renders");
});

test("watch handler: upstream failures become JSON 500s, not thrown errors", () => {
  assert.match(SRC, /return await handleWatch\(/, "watch errors must be caught by the handler");
  assert.match(SRC, /json\(\{ error: error\.message, stack: error\.stack \}, 500\)/, "watch failures must return JSON 500");
});

test("watch route: short TTL because the MP4 urls are signed", () => {
  assert.match(INDEX, /ANIMEHEAVEN_WATCH_TTL/, "animeheaven watch route must use an explicit short TTL");
  const m = INDEX.match(/const ANIMEHEAVEN_WATCH_TTL = ([0-9_ *]+);/);
  assert.ok(m, "ANIMEHEAVEN_WATCH_TTL constant not found");
  const ms = Function(`"use strict"; return (${m[1]});`)();
  assert.ok(ms >= 60_000 && ms <= 15 * 60_000, `TTL must be 1-15 min (got ${ms}ms) — signed MP4 urls die, long TTL serves dead links`);
});