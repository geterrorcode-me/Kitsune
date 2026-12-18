// Regression guards for the MegaPlay provider (added 2026-12-17).
//
// Why it exists: MegaPlay (megaplay.buzz) carries INDONESIAN subtitle tracks
// on some titles (Spy x Family ep1 via its data-id file: incl. `Indonesian`).
// Coverage follows the individual file: One Piece ep1's file is English-only.
// An earlier draft wrongly claimed One Piece had 37 tracks incl. Indonesian
// by querying getSources with the settings `cid` — cid is a different id
// space and returns another title's file (frame-verified 2026-12-18).
// Its contract was verified live from this host before any code was written:
//   GET /stream/ani/{anilistId}/{ep}/{sub|dub}   -> player page with data-id
//   Stream extraction belongs to the shared extractor in
//   src/lib/providers/extractors/megaplay.js, resolving by data-id exactly
//   like the site's own player (`$("#megaplay-player").data("id")`).
// Subtitle hosts (mysubsplay.com) 403 any request
// carrying an Origin header, so the tracks must ride /api/proxy with the
// stream's Referer — the player already proxies its default track.
//
// Offline source guards, same style as tests/animeheaven-provider.test.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const SRC = readFileSync(new URL("../src/lib/providers/providers/megaplay.js", import.meta.url), "utf8");
const INDEX = readFileSync(new URL("../src/lib/providers/index.js", import.meta.url), "utf8");
const STRATEGY = readFileSync(new URL("../src/lib/providers/core/episode-strategy.js", import.meta.url), "utf8");
const EPISODE_CACHE = readFileSync(new URL("../src/lib/providers/core/episode-cache.js", import.meta.url), "utf8");
const HEALTH = readFileSync(new URL("../src/app/api/health/route.ts", import.meta.url), "utf8");
const KNOWN = readFileSync(new URL("../src/query/get-all-episodes.ts", import.meta.url), "utf8");
const EXTRACTOR = readFileSync(new URL("../src/lib/providers/extractors/megaplay.js", import.meta.url), "utf8");

test("provider: targets megaplay.buzz", () => {
  assert.match(SRC, /const BASE = "https:\/\/megaplay\.buzz"/, "BASE must be https://megaplay.buzz");
  assert.match(SRC, /\/stream\/ani\//, "player resolution must use the /stream/ani/{anilistId} route — the site keys shows by AniList id, no title search");
  assert.match(EXTRACTOR, /getSources/, "shared extractor must resolve the site's getSources endpoint");
});

test("provider: episode ids follow the house pattern", () => {
  assert.match(
    SRC,
    /watch\/megaplay\/\$\{anilistId\}\/\$\{audio\}\/megaplay-\$\{n\}/,
    "episode ids must be watch/megaplay/<anilistId>/<audio>/megaplay-<n> so the shared UI plumbing recognises them"
  );
  assert.match(SRC, /episodeMeta\(/, "episode titles must come from episodeMeta (AniZip), never raw page text");
});

test("provider: uses the shared extractor by data-id, never by settings cid", () => {
  // Regression guard (frame-verified 2026-12-18): for /stream/ani/21/1/sub,
  // getSources by data-id plays One Piece ep1 (Luffy frame at 10:00), while
  // getSources by settings cid plays a different anime entirely. The site's
  // own player uses `$("#megaplay-player").data("id")`, so the extractor
  // must resolve by data-id and the provider must not reintroduce cid.
  assert.match(SRC, /extractMegaPlayDetails\(/, "megaplay provider must delegate stream extraction to the shared extractor");
  assert.doesNotMatch(SRC, /preferCid/, "provider must not prefer settings cid — it resolves to another title's file");
  assert.doesNotMatch(EXTRACTOR, /preferCid/, "shared extractor must not carry a cid-preference path");
  assert.match(EXTRACTOR, /data-id=/, "shared extractor must resolve the file by the player element's data-id");
  assert.doesNotMatch(SRC, /aes-256-cbc|decryptEnc|getScriptStrings/, "provider must not duplicate the extractor's enc decryption");
  assert.match(SRC, /kind === "captions" \|\| t\.kind === "subtitles"/, "thumbnails kind must be filtered out of subtitle tracks");
});

test("provider: subtitles are proxied, never handed to the browser raw", () => {
  // Measured 2026-12-17: mysubsplay.com VTT 403s when an Origin header is
  // present — a browser <track> fetch can never load them directly. The
  // player proxies its default track with the stream referer; the provider
  // must still emit a referer on the stream so that proxy call has one.
  assert.match(SRC, /referer:\s*`\$\{BASE\}\/`/, "stream must carry referer https://megaplay.buzz/ for the proxy path");
  assert.match(SRC, /type:\s*"hls"/, "MegaPlay serves HLS master playlists, not progressive MP4");
});

test("provider: shared extractor sends XHR headers on getSources", () => {
  assert.match(EXTRACTOR, /X-Requested-With.*XMLHttpRequest/, "getSources requires XHR headers (measured: serves HTML to plain GET)");
});

test("registration: all six wiring points know megaplay", () => {
  assert.match(INDEX, /\/watch\/megaplay\//, "index.js must route /watch/megaplay/...");
  assert.match(STRATEGY, /megaplay:\s+\(\) => withCache\(`epv:megaplay:/, "episode-strategy providerFns must include megaplay — alias alone breaks the filtered route");
  assert.match(EPISODE_CACHE, /hasCurrentProviders[\s\S]*?"megaplay"/, "episode-cache hasCurrentProviders must include megaplay, otherwise old cached payloads hide it until TTL");
  assert.doesNotMatch(EPISODE_CACHE, /hasMegaplay/, "megaplay must use the shared hasCurrentProviders gate, not a one-off helper");
  assert.match(HEALTH, /"megaplay"/, "health route must list megaplay");
  assert.match(KNOWN, /"megaplay"/, "KNOWN_PROVIDERS must include megaplay or the server button never renders");
});

test("watch route: short TTL because the m3u8 host rotates", () => {
  assert.match(INDEX, /MEGAPLAY_WATCH_TTL/, "megaplay watch route must use an explicit short TTL");
  const m = INDEX.match(/const MEGAPLAY_WATCH_TTL = ([0-9_ *]+);/);
  assert.ok(m, "MEGAPLAY_WATCH_TTL constant not found");
  const ms = Function(`"use strict"; return (${m[1]});`)();
  assert.equal(ms, 60_000, `TTL must be 60s (got ${ms}ms) — the shared extractor may sign URLs with a ~90s token and hosts rotate; long TTL serves dead links`);
});
